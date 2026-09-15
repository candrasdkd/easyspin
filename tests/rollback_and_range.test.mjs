import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../server/worker.js';
import { LocalD1 } from '../scripts/sqlite-d1.mjs';

function client(db, user = 'rollback-test-user') {
  return async (path, body) => {
    const result = await worker.fetch(
      new Request(`https://wheel.test/api/${path}`, {
        method: body ? 'POST' : 'GET',
        headers: {
          ...(user ? { 'oai-authenticated-user-id': user } : {}),
          'Content-Type': 'application/json',
        },
        body: body ? JSON.stringify(body) : undefined,
      }),
      { DB: db }
    );
    return { status: result.status, ...(await result.json()) };
  };
}

test('rollback single item returns it to wheel and updates round in history', async () => {
  const db = new LocalD1();
  const api = client(db);
  let current = await api('state');

  // Configure 3 items: Kopi, Teh, Susu
  current = await api('configure', { items: ['Kopi', 'Teh', 'Susu'], count: 2, revision: current.revision });
  assert.equal(current.status, 200);

  // Spin 2 items
  const requestId = crypto.randomUUID();
  const round = await api('spin', { requestId, revision: current.revision });
  assert.equal(round.status, 200);
  assert.equal(round.pending.results.length, 2);

  // Close and archive to history
  const closed = await api('close', { roundId: requestId });
  assert.equal(closed.status, 200);
  assert.equal(closed.items.length, 1);
  assert.equal(closed.history.length, 1);
  const pickedNames = round.pending.results.map(r => r.name);
  assert.deepEqual(closed.history[0].results, pickedNames);

  // Rollback first item one by one
  const itemToRollback = pickedNames[0];
  const rolledBack1 = await api('rollback', {
    roundId: requestId,
    item: itemToRollback,
    revision: closed.revision,
  });
  assert.equal(rolledBack1.status, 200);
  assert.equal(rolledBack1.items.length, 2);
  assert(rolledBack1.items.includes(itemToRollback));
  assert.equal(rolledBack1.history.length, 1);
  assert.deepEqual(rolledBack1.history[0].results, [pickedNames[1]]);

  // Rollback second item (last item in round)
  const rolledBack2 = await api('rollback', {
    roundId: requestId,
    item: pickedNames[1],
    revision: rolledBack1.revision,
  });
  assert.equal(rolledBack2.status, 200);
  assert.equal(rolledBack2.items.length, 3);
  assert(rolledBack2.items.includes(pickedNames[1]));
  // Round should now be deleted because 0 items remain
  assert.equal(rolledBack2.history.length, 0);

  db.close();
});

test('rollback entire round restores all items and deletes round from history', async () => {
  const db = new LocalD1();
  const api = client(db);
  let current = await api('state');

  current = await api('configure', { items: ['Apel', 'Jeruk', 'Mangga', 'Pisang'], count: 3, revision: current.revision });
  const requestId = crypto.randomUUID();
  await api('spin', { requestId, revision: current.revision });
  const closed = await api('close', { roundId: requestId });
  assert.equal(closed.items.length, 1);
  assert.equal(closed.history.length, 1);

  // Rollback entire round
  const rolledBack = await api('rollback', {
    roundId: requestId,
    revision: closed.revision,
  });
  assert.equal(rolledBack.status, 200);
  assert.equal(rolledBack.items.length, 4);
  assert.equal(rolledBack.history.length, 0);

  db.close();
});

test('rollback all restores all items across multiple rounds', async () => {
  const db = new LocalD1();
  const api = client(db);
  let current = await api('state');

  current = await api('configure', { items: ['A', 'B', 'C', 'D', 'E', 'F'], count: 2, revision: current.revision });
  
  // Round 1
  const id1 = crypto.randomUUID();
  await api('spin', { requestId: id1, revision: current.revision });
  const after1 = await api('close', { roundId: id1 });

  // Round 2
  const id2 = crypto.randomUUID();
  await api('spin', { requestId: id2, revision: after1.revision });
  const after2 = await api('close', { roundId: id2 });

  assert.equal(after2.items.length, 2);
  assert.equal(after2.history.length, 2);

  // Rollback all
  const rolledBackAll = await api('rollback', {
    all: true,
    revision: after2.revision,
  });
  assert.equal(rolledBackAll.status, 200);
  assert.equal(rolledBackAll.items.length, 6);
  assert.equal(rolledBackAll.history.length, 0);

  db.close();
});

test('supports creating and spinning 1-200 number range items up to 1000 items', async () => {
  const db = new LocalD1();
  const api = client(db);
  let current = await api('state');

  // Generate 1 to 200 numbers
  const numbers200 = Array.from({ length: 200 }, (_, i) => String(i + 1));
  current = await api('configure', { items: numbers200, count: 10, revision: current.revision });
  assert.equal(current.status, 200);
  assert.equal(current.items.length, 200);

  // Spin 10 numbers
  const requestId = crypto.randomUUID();
  const spin = await api('spin', { requestId, revision: current.revision });
  assert.equal(spin.status, 200);
  assert.equal(spin.pending.results.length, 10);

  // Close and archive
  const closed = await api('close', { roundId: requestId });
  assert.equal(closed.status, 200);
  assert.equal(closed.items.length, 190);
  assert.equal(closed.history.length, 1);

  // Rollback 1 number from history
  const rollTarget = closed.history[0].results[0];
  const rolledBack = await api('rollback', {
    roundId: requestId,
    item: rollTarget,
    revision: closed.revision,
  });
  assert.equal(rolledBack.status, 200);
  assert.equal(rolledBack.items.length, 191);
  assert(rolledBack.items.includes(rollTarget));

  db.close();
});

test('rollback validation: prevents rollback during pending round or with invalid inputs', async () => {
  const db = new LocalD1();
  const api = client(db);
  let current = await api('state');

  // Attempt rollback while round is pending
  const requestId = crypto.randomUUID();
  const round = await api('spin', { requestId, revision: current.revision });
  const duringPending = await api('rollback', { roundId: 'nonexistent', revision: round.revision });
  assert.equal(duringPending.status, 409);

  await api('close', { roundId: requestId });
  const afterClose = await api('state');

  // Stale revision check
  const stale = await api('rollback', { roundId: requestId, revision: 9999 });
  assert.equal(stale.status, 409);

  // Non-existent round
  const notFoundRound = await api('rollback', { roundId: 'does-not-exist', revision: afterClose.revision });
  assert.equal(notFoundRound.status, 404);

  // Non-existent item in valid round
  const notFoundItem = await api('rollback', { roundId: requestId, item: 'NoSuchItem', revision: afterClose.revision });
  assert.equal(notFoundItem.status, 404);

  db.close();
});

test('clear-history removes history entries without returning winner items to wheel', async () => {
  const db = new LocalD1();
  const api = client(db);
  let current = await api('state');

  // Configure 5 items
  current = await api('configure', { items: ['Kupon 001', 'Kupon 002', 'Kupon 003', 'Kupon 004', 'Kupon 005'], count: 2, revision: current.revision });
  assert.equal(current.items.length, 5);

  // Spin round 1 (2 winners)
  const req1 = crypto.randomUUID();
  await api('spin', { requestId: req1, revision: current.revision });
  const closed1 = await api('close', { roundId: req1 });
  assert.equal(closed1.items.length, 3);
  assert.equal(closed1.history.length, 1);

  // Spin round 2 (1 winner)
  const req2 = crypto.randomUUID();
  await api('spin', { requestId: req2, revision: closed1.revision });
  const closed2 = await api('close', { roundId: req2 });
  assert.equal(closed2.items.length, 1);
  assert.equal(closed2.history.length, 2);

  // Clear specific round 1
  const clearedRound1 = await api('clear-history', { roundId: req1, revision: closed2.revision });
  assert.equal(clearedRound1.status, 200);
  assert.equal(clearedRound1.history.length, 1);
  assert.equal(clearedRound1.history[0].id, req2);
  // Kupon items must NOT be restored to wheel!
  assert.equal(clearedRound1.items.length, 1);

  // Clear all remaining history
  const clearedAll = await api('clear-history', { all: true, revision: clearedRound1.revision });
  assert.equal(clearedAll.status, 200);
  assert.equal(clearedAll.history.length, 0);
  // Items must still NOT be restored
  assert.equal(clearedAll.items.length, 1);

  // Validation: cannot clear during pending spin
  const req3 = crypto.randomUUID();
  const spinning = await api('spin', { requestId: req3, revision: clearedAll.revision });
  const pendingClear = await api('clear-history', { all: true, revision: spinning.revision });
  assert.equal(pendingClear.status, 409);

  // Close spin
  await api('close', { roundId: req3 });
  const afterSpin = await api('state');

  // Stale revision check
  const staleClear = await api('clear-history', { all: true, revision: 99999 });
  assert.equal(staleClear.status, 409);

  // Non-existent roundId check
  const notFoundRoundClear = await api('clear-history', { roundId: 'non-existent-round-id', revision: afterSpin.revision });
  assert.equal(notFoundRoundClear.status, 404);

  db.close();
});
