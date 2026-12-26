import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import worker from '../server/worker.js';
import { LocalD1 } from '../scripts/sqlite-d1.mjs';
import { startApp } from './app-harness.mjs';

function client(db) {
  return async (path, body) => {
    const result = await worker.fetch(
      new Request(`https://wheel.test/api/${path}`, { method: body ? 'POST' : 'GET', body: body ? JSON.stringify(body) : undefined }),
      { DB: db, LOCAL_PREVIEW_USER: 'user' }
    );
    return { status: result.status, ...(await result.json()) };
  };
}

async function drawAndArchive(api, items, count) {
  const configured = await api('configure', { items, count, revision: (await api('state')).revision });
  const requestId = crypto.randomUUID();
  await api('spin', { requestId, revision: configured.revision });
  return api('close', { roundId: requestId });
}

// Tab lain menyimpan perubahan tepat sebelum batch dijalankan.
function interleaveBeforeBatch(db) {
  const batch = db.batch.bind(db);
  db.batch = async statements => {
    db.batch = batch;
    db.db.exec('UPDATE wheel_state SET revision = revision + 1');
    return batch(statements);
  };
}

for (const [name, path, payload] of [
  ['rollback all', 'rollback', () => ({ all: true })],
  ['rollback round', 'rollback', round => ({ roundId: round.id })],
  ['rollback item', 'rollback', round => ({ roundId: round.id, item: round.results[0] })],
  ['clear all', 'clear-history', () => ({ all: true })],
  ['clear round', 'clear-history', round => ({ roundId: round.id })],
  ['reset', 'reset', () => ({})],
]) test(`${name}: a conflicting tab must not lose winners`, async () => {
  const db = new LocalD1();
  const api = client(db);
  const before = await drawAndArchive(api, ['A', 'B', 'C', 'D'], 2);
  interleaveBeforeBatch(db);
  const conflict = await api(path, { ...payload(before.history[0]), revision: before.revision });
  assert.equal(conflict.status, 409);
  const after = await api('state');
  assert.deepEqual(after.history, before.history);
  assert.deepEqual(after.items, before.items);
  db.close();
});

test('cancel discards a pending result without recording winners', async () => {
  const db = new LocalD1();
  const api = client(db);
  const initial = await api('state');
  const requestId = crypto.randomUUID();
  await api('spin', { requestId, revision: initial.revision });
  assert.equal((await api('cancel', { roundId: 'other-round' })).status, 409);
  const cancelled = await api('cancel', { roundId: requestId });
  assert.equal(cancelled.status, 200);
  assert.equal(cancelled.pending, null);
  assert.deepEqual(cancelled.items, initial.items);
  assert.equal(cancelled.history.length, 0);
  assert.equal((await api('cancel', { roundId: requestId })).status, 200, 'retry after a lost response is harmless');

  const saved = await drawAndArchive(api, ['A', 'B'], 1);
  assert.equal((await api('cancel', { roundId: saved.history[0].id })).status, 409, 'saved winners cannot be cancelled');
  assert.equal((await api('state')).history.length, 1);
  db.close();
});

test('LocalD1 creates a missing database folder', () => {
  const root = mkdtempSync(join(tmpdir(), 'easyspin-'));
  const file = join(root, 'work', 'preview.sqlite');
  new LocalD1(file).close();
  assert(existsSync(file));
  rmSync(root, { recursive: true });
});

test('coupon ranges keep leading zeros and accept a repeated prefix', async () => {
  const app = await startApp();
  const range = text => app.run(`(() => { const r = parseRange(${JSON.stringify(text)}); return r && JSON.stringify(generateRangeItems(r)); })()`);
  const ends = text => { const list = JSON.parse(range(text)); return [list.length, list[0], list.at(-1)]; };
  assert.deepEqual(ends('1-200'), [200, '1', '200']);
  assert.deepEqual(ends('001-200'), [200, '001', '200']);
  assert.deepEqual(ends('A001-A200'), [200, 'A001', 'A200']);
  assert.deepEqual(ends('Kupon 1 sampai Kupon 100'), [100, 'Kupon 1', 'Kupon 100']);
  assert.deepEqual(ends('098-101'), [4, '098', '101']);
  assert.deepEqual(ends('010-008'), [3, '010', '008']);
  assert.equal(range('A001-B200'), null);
  assert.equal(range('1-A200'), null);
  app.close();
});

test('adding a past winner asks first: skip, keep, or cancel', async () => {
  const app = await startApp();
  await app.tool('configure_wheel', { items: ['A', 'B'], count: 1 });
  await app.tool('spin_wheel');
  await app.tool('close_wheel_results');
  const [winner] = app.read().history[0].results;
  const [remaining] = app.read().items;
  const submitEditor = async (names, choose) => {
    app.fire('edit-toggle');
    app.elements['items-input'].value = names.join('\n');
    const saving = app.fire('save-items');
    await app.until(() => app.elements['ask-dialog'].open);
    choose();
    await saving;
  };

  await submitEditor([remaining, winner.toLowerCase(), 'C'], () => app.fire('ask-dialog', 'cancel'));
  assert.deepEqual([...app.read().items], [remaining], 'cancel keeps the list');
  assert.equal(app.elements.editor.hidden, false, 'cancel keeps the draft open');

  await submitEditor([remaining, winner, 'C'], () => app.fire('ask-confirm'));
  assert.deepEqual([...app.read().items], [remaining, 'C'], 'skip leaves the winner out');

  await submitEditor([remaining, winner, 'C'], () => app.fire('ask-alt'));
  assert.deepEqual([...app.read().items], [remaining, winner, 'C'], 'keep adds the winner back');
  app.close();
});

test('results can be discarded and "return all" needs confirmation', async () => {
  const app = await startApp();
  await app.tool('spin_wheel');
  app.fire('discard-results');
  await app.until(() => app.elements['ask-dialog'].open);
  app.fire('ask-alt');
  await app.until(() => !app.elements['ask-dialog'].open);
  assert.equal(app.elements['result-dialog'].open, true, 'going back keeps the result');

  // Satu Esc bisa sampai ke kedua dialog; hasil tidak boleh ikut tersimpan.
  app.fire('discard-results');
  await app.until(() => app.elements['ask-dialog'].open);
  app.fire('ask-dialog', 'cancel');
  app.fire('result-dialog', 'cancel');
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(app.elements['result-dialog'].open, true);
  assert.equal(app.read().history.length, 0);

  app.fire('discard-results');
  await app.until(() => app.elements['ask-dialog'].open);
  app.fire('ask-confirm');
  await app.until(() => !app.elements['result-dialog'].open);
  assert.equal(app.read().items.length, 10);
  assert.equal(app.read().history.length, 0);

  await app.tool('spin_wheel');
  await app.tool('close_wheel_results');
  const declined = app.fire('rollback-all');
  app.fire('ask-alt');
  await declined;
  assert.equal(app.read().history.length, 1);
  const accepted = app.fire('rollback-all');
  app.fire('ask-confirm');
  await accepted;
  await app.until(() => app.read().history.length === 0);
  assert.equal(app.read().items.length, 10);
  app.close();
});

for (const [count, narrow, compact] of [[3, false, false], [3, true, true], [10, false, true]])
  test(`slot reels stop on the winners (${count} winners, ${narrow ? 'narrow' : 'wide'} screen)`, async () => {
    const app = await startApp({ narrow });
    await app.tool('configure_wheel', { items: Array.from({ length: 60 }, (_, i) => `Peserta ${i + 1}`), count });
    assert.equal(app.elements['slot-window'].classList.contains('compact'), compact);
    await app.tool('spin_wheel');
    const winners = app.read().pendingRound.results.map(result => result.name);
    const shown = app.elements['slot-reels'].children.map(reel => {
      const strip = reel.children[0];
      // Posisi akhir ditulis dalam persen dari tinggi strip.
      const offset = Math.round(-Number(strip.style.transform.match(/translateY\((-?[\d.]+)%\)/)[1]) / 100 * strip.children.length);
      return strip.children[offset + (compact ? 0 : 1)].textContent;
    });
    assert.deepEqual(shown, [...winners]);
    app.close();
  });

test('page loads nothing from the internet and every font file exists', () => {
  const page = readFileSync('public/index.html', 'utf8') + readFileSync('public/style.css', 'utf8');
  assert.doesNotMatch(page, /(?:src|href)="https?:|url\(["']?https?:|@import/, 'halaman harus bisa tampil tanpa internet');
  const fonts = new Set(page.match(/\/fonts\/[a-z0-9-]+\.woff2/g));
  assert.equal(fonts.size, 3);
  for (const font of fonts) assert.equal(readFileSync(`public${font}`).subarray(0, 4).toString(), 'wOF2', font);
});

test('more than 50 coupons always use the reels, whatever was picked before', async () => {
  const app = await startApp();
  const names = n => Array.from({ length: n }, (_, i) => `Peserta ${i + 1}`);
  const mode = () => (app.elements['slot-stage'].hidden ? 'roda' : 'rol');
  const fill = n => app.tool('configure_wheel', { items: names(n), count: 1 });

  await fill(50);
  assert.equal(mode(), 'roda');
  app.fire('mode-wheel');
  await fill(51);
  assert.equal(mode(), 'rol', 'pilihan Roda sebelumnya tidak boleh menahan perpindahan ke rol');
  assert.equal(app.elements['mode-switch'].hidden, true);

  await fill(50);
  assert.equal(mode(), 'roda', 'kembali ke roda tanpa memuat ulang');
  assert.equal(app.elements['mode-switch'].hidden, false);
  app.fire('mode-slot');
  assert.equal(mode(), 'rol', 'sampai 50 kupon rol masih boleh dipilih');
  app.close();
});

test('reset empties coupons and winners together, and never while a result is waiting', async () => {
  const db = new LocalD1();
  const api = client(db);
  const saved = await drawAndArchive(api, ['A', 'B', 'C', 'D'], 2);
  const requestId = crypto.randomUUID();
  const waiting = await api('spin', { requestId, revision: saved.revision });
  assert.equal((await api('reset', { revision: waiting.revision })).status, 409);
  const cancelled = await api('cancel', { roundId: requestId });
  assert.equal((await api('reset', { revision: cancelled.revision - 1 })).status, 409, 'halaman yang tertinggal tidak boleh menghapus');
  assert.equal((await api('state')).history.length, 1);

  const empty = await api('reset', { revision: cancelled.revision });
  assert.equal(empty.status, 200);
  const reloaded = await api('state');
  assert.deepEqual([reloaded.items, reloaded.history], [[], []], 'kupon contoh tidak boleh muncul lagi setelah dimuat ulang');
  db.close();
});

test('the reset button asks first and only deletes after confirmation', async () => {
  const app = await startApp();
  assert.equal(app.elements.reset.hidden, false);
  for (const [button, left] of [['ask-alt', 10], ['ask-confirm', 0]]) {
    app.fire('reset-all');
    await app.until(() => app.elements['ask-dialog'].open);
    assert.match(app.elements['ask-text'].textContent, /^10 kupon akan dihapus/);
    app.fire(button);
    await app.until(() => !app.elements['ask-dialog'].open && app.read().items.length === left);
  }
  await app.until(() => app.elements.reset.hidden);
  assert.match(app.elements['spin-status'].textContent, /Belum ada kupon/);
  app.close();
});
