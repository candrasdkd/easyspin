import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import worker from '../server/worker.js';
import {LocalD1} from '../scripts/sqlite-d1.mjs';

test('fullscreen presentation mode toggles correctly via button, exit button, and WebMCP tool', async () => {
  const db = new LocalD1();
  const registry = new Map();
  const animations = [];

  class Element {
    constructor() {
      this.children = [];
      this.listeners = {};
      this.dataset = {};
      this.style = { setProperty() {} };
      this.classes = new Set();
      this.classList = {
        toggle: (cls, force) => {
          if (force === undefined) {
            if (this.classes.has(cls)) this.classes.delete(cls);
            else this.classes.add(cls);
          } else if (force) {
            this.classes.add(cls);
          } else {
            this.classes.delete(cls);
          }
          return this.classes.has(cls);
        },
        contains: cls => this.classes.has(cls)
      };
      this.hidden = false;
      this.open = false;
      this.attributes = {};
      this.value = '';
    }
    append(...children) {
      for (const child of children) {
        if (typeof child === 'object') child.parent = this;
        this.children.push(child);
      }
    }
    replaceChildren(...children) {
      this.children = [];
      this.append(...children);
    }
    set textContent(value) {
      this.text = value;
      this.children = [];
    }
    get textContent() {
      return this.text || this.children.map(child => typeof child === 'string' ? child : child.textContent).join('');
    }
    setAttribute(name, value) {
      this.attributes[name] = value;
    }
    addEventListener(name, fn) {
      this.listeners[name] = fn;
    }
    focus() {}
    remove() {
      if (this.parent) this.parent.children = this.parent.children.filter(child => child !== this);
    }
    showModal() { this.open = true; }
    close() { this.open = false; }
    animate() {
      let resolve;
      const finished = new Promise(r => { resolve = r; });
      animations.push(resolve);
      return { finished, cancel() {} };
    }
  }

  const html = readFileSync('public/index.html', 'utf8');
  const elements = {};
  for (const match of html.matchAll(/<[^>]*\bid="([^"]+)"[^>]*>/g)) {
    const e = new Element();
    e.hidden = /\bhidden\b/.test(match[0]);
    elements[match[1]] = e;
  }

  const presets = [1, 3, 10].map(count => {
    const e = new Element();
    e.dataset.count = String(count);
    return e;
  });

  const fsPresets = [1, 3, 5, 10].map(count => {
    const e = new Element();
    e.dataset.fsCount = String(count);
    return e;
  });

  const body = new Element();
  const globalListeners = {};

  const document = {
    getElementById: id => {
      assert(elements[id], `missing DOM element ${id}`);
      return elements[id];
    },
    createElement: () => new Element(),
    createElementNS: () => new Element(),
    createTextNode: text => {
      const node = new Element();
      node.textContent = text;
      return node;
    },
    querySelectorAll: selector => {
      if (selector === '[data-count]') return presets;
      if (selector === '[data-fs-count]') return fsPresets;
      return [];
    },
    body,
    modelContext: {
      registerTool: tool => registry.set(tool.name, tool)
    }
  };

  const context = vm.createContext({
    document,
    console,
    crypto,
    Intl,
    Uint32Array,
    AbortController,
    performance,
    matchMedia: () => ({ matches: true }),
    setTimeout: () => 0,
    addEventListener: (event, fn) => {
      globalListeners[event] = fn;
    },
    fetch: async (path, options = {}) => {
      return worker.fetch(
        new Request(`http://local.test${path}`, {
          ...options,
          headers: { ...options.headers, 'oai-authenticated-user-id': 'fs-test-user' }
        }),
        { DB: db }
      );
    }
  });

  vm.runInContext(readFileSync('public/app.js', 'utf8'), context);

  const read = () => registry.get('read_wheel').execute();
  async function until(predicate) {
    for (let i = 0; i < 100; i++) {
      if (predicate()) return;
      await new Promise(resolve => setImmediate(resolve));
    }
    assert.fail('Expected state was not reached');
  }

  await until(() => !read().loading);

  // Initial state: not in fullscreen
  assert.equal(body.classes.has('is-fullscreen'), false);
  assert.equal(elements['fullscreen-text'].textContent, 'Layar penuh');
  assert.equal(elements['exit-fullscreen'].hidden, true);
  assert.equal(elements['fs-count-group'].hidden, true);

  // Click fullscreen button to enter fullscreen
  elements['fullscreen-toggle'].listeners.click();
  assert.equal(body.classes.has('is-fullscreen'), true);
  assert.equal(elements['fullscreen-text'].textContent, 'Keluar');
  assert.equal(elements['exit-fullscreen'].hidden, false);
  assert.equal(elements['fs-count-group'].hidden, false);

  // Click exit button to leave fullscreen
  elements['exit-fullscreen'].listeners.click();
  assert.equal(body.classes.has('is-fullscreen'), false);
  assert.equal(elements['fullscreen-text'].textContent, 'Layar penuh');
  assert.equal(elements['exit-fullscreen'].hidden, true);

  // Keyboard shortcut: Press F to toggle fullscreen
  globalListeners.keydown({ key: 'f' });
  assert.equal(body.classes.has('is-fullscreen'), true);

  // Keyboard shortcut: Press Escape to exit fullscreen
  globalListeners.keydown({ key: 'Escape' });
  assert.equal(body.classes.has('is-fullscreen'), false);

  // Test WebMCP set_fullscreen tool
  const setFs = registry.get('set_fullscreen');
  assert(setFs, 'set_fullscreen tool must be registered');

  const toolRes1 = await setFs.execute({ active: true });
  assert.equal(toolRes1.isFullscreen, true);
  const toolRes2 = await setFs.execute({ active: false });
  assert.equal(toolRes2.isFullscreen, false);
  assert.equal(body.classes.has('is-fullscreen'), false);

  // Test sound toggle button
  assert(elements['sound-toggle'], 'sound-toggle button must exist');
  assert.equal(elements['sound-text'].textContent, 'Suara');
  elements['sound-toggle'].listeners.click();
  assert.equal(elements['sound-text'].textContent, 'Hening');
  assert.equal(elements['sound-icon'].textContent, '🔇');
  elements['sound-toggle'].listeners.click();
  assert.equal(elements['sound-text'].textContent, 'Suara');
  assert.equal(elements['sound-icon'].textContent, '🔊');

  db.close();
});
