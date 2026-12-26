// Menjalankan public/app.js di DOM tiruan yang terhubung ke worker sungguhan.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import worker from '../server/worker.js';
import { LocalD1 } from '../scripts/sqlite-d1.mjs';

class Element {
  constructor() {
    this.children = []; this.listeners = {}; this.dataset = {}; this.attributes = {};
    this.style = { setProperty() {} }; this.hidden = false; this.open = false; this.value = '';
    const classes = new Set();
    this.classList = {
      toggle(name, force = !classes.has(name)) { classes[force ? 'add' : 'delete'](name); return force; },
      add: name => classes.add(name),
      contains: name => classes.has(name),
    };
  }
  append(...children) { this.children.push(...children); }
  replaceChildren(...children) { this.children = children; }
  set textContent(value) { this.text = value; this.children = []; }
  get textContent() { return this.text || this.children.map(child => child.textContent).join(''); }
  setAttribute(name, value) { this.attributes[name] = value; }
  addEventListener(name, fn) { this.listeners[name] = fn; }
  querySelector() { return this.children[0]; }
  querySelectorAll() { return this.children; }
  focus() {}
  blur() {}
  showModal() { this.open = true; }
  close() { this.open = false; }
  animate(frames) { this.frames = frames; return { finished: Promise.resolve(), cancel() {} }; }
}

export async function startApp({ narrow = false } = {}) {
  const db = new LocalD1();
  const tools = new Map();
  const elements = {};
  for (const match of readFileSync('public/index.html', 'utf8').matchAll(/<[^>]*\bid="([^"]+)"[^>]*>/g)) {
    elements[match[1]] = new Element();
    elements[match[1]].hidden = /\bhidden\b/.test(match[0]);
  }
  const document = {
    getElementById: id => { assert(elements[id], `missing DOM element ${id}`); return elements[id]; },
    createElement: () => new Element(),
    createElementNS: () => new Element(),
    createTextNode: text => { const node = new Element(); node.textContent = text; return node; },
    querySelectorAll: () => [],
    body: new Element(),
    modelContext: { registerTool: tool => tools.set(tool.name, tool) },
  };
  const context = vm.createContext({
    document, console, crypto, Intl, Uint32Array, AbortController, performance,
    matchMedia: query => ({ matches: query.includes('reduced-motion') || narrow }),
    setTimeout: (fn, delay) => { if (!delay) setImmediate(fn); return 0; },
    addEventListener() {},
    fetch: (path, options = {}) => worker.fetch(new Request(`http://local.test${path}`, options), { DB: db, LOCAL_PREVIEW_USER: 'app-user' }),
  });
  vm.runInContext(readFileSync('public/app.js', 'utf8'), context);

  const app = {
    elements,
    run: code => vm.runInContext(code, context),
    tool: (name, input = {}) => tools.get(name).execute(input),
    read: () => tools.get('read_wheel').execute(),
    fire: (id, type = 'click', event = {}) => elements[id].listeners[type]({ preventDefault() {}, ...event }),
    async until(predicate) {
      for (let i = 0; i < 200; i++) { if (predicate()) return; await new Promise(resolve => setImmediate(resolve)); }
      assert.fail('Expected state was not reached');
    },
    close: () => db.close(),
  };
  await app.until(() => !app.read().loading);
  return app;
}
