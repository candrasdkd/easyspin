import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../server/worker.js';
import { LocalD1 } from '../scripts/sqlite-d1.mjs';

function client(db,user='test-user'){
  return async(path,body)=>{
    const result=await worker.fetch(new Request(`https://wheel.test/api/${path}`,{method:body?'POST':'GET',headers:{...user?{'oai-authenticated-user-id':user}:{},'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined}),{DB:db});
    return {status:result.status,...await result.json()};
  };
}
for(const count of [1,3,10])test(`${count} results stay pending, then close removes them and keeps durable history`,async()=>{
  const db=new LocalD1();const api=client(db);let current=await api('state');
  current=await api('configure',{count,revision:current.revision});
  const before=[...current.items];const requestId=crypto.randomUUID();
  const round=await api('spin',{revision:current.revision,requestId});
  assert.equal(round.status,200);assert.equal(round.pending.results.length,count);
  assert.equal(new Set(round.pending.results.map(r=>r.name)).size,count);
  assert.deepEqual(round.items,before);assert.equal(round.history.length,0);
  assert.deepEqual((await api('state')).pending,round.pending,'reload must restore the pending popup');
  assert.equal((await api('configure',{items:['Overwrite'],revision:round.revision})).status,409);
  assert.equal((await api('spin',{requestId:crypto.randomUUID(),revision:round.revision})).status,409);
  const replay=await api('spin',{requestId,revision:current.revision});assert.equal(replay.pending.id,requestId);
  const closed=await api('close',{roundId:round.pending.id});assert.equal(closed.status,200);
  assert.equal(closed.pending,null);assert.equal(closed.items.length,10-count);assert.equal(closed.history.length,1);
  for(const result of round.pending.results)assert(!closed.items.includes(result.name));
  assert.deepEqual(closed.history[0].results,round.pending.results.map(r=>r.name));
  assert.deepEqual(await api('close',{roundId:round.pending.id}),closed,'retrying close must not archive twice');
  assert.deepEqual(await client(db)('state'),closed,'new client gets stored items and history');
  if(closed.items.length){const next=await api('spin',{revision:closed.revision,requestId:crypto.randomUUID()});for(const result of next.pending.results)assert(!closed.history[0].results.includes(result.name));}
  else assert.equal((await api('spin',{revision:closed.revision,requestId:crypto.randomUUID()})).status,400);
  db.close();
});
test('storage failure rolls back removal and history together',async()=>{
  const db=new LocalD1();const api=client(db);const current=await api('state');
  const round=await api('spin',{revision:current.revision,requestId:crypto.randomUUID()});
  db.db.exec("CREATE TRIGGER simulate_failure BEFORE UPDATE ON wheel_state WHEN NEW.pending IS NULL BEGIN SELECT RAISE(ABORT, 'simulated'); END");
  const failed=await api('close',{roundId:round.pending.id});assert.equal(failed.status,503);
  const after=await api('state');assert.deepEqual(after.items,round.items);assert.equal(after.history.length,0);assert.equal(after.pending.id,round.pending.id);
  db.db.exec('DROP TRIGGER simulate_failure');assert.equal((await api('close',{roundId:round.pending.id})).history.length,1);db.close();
});
test('account data is isolated and invalid or stale edits do not change it',async()=>{
  const db=new LocalD1();const a=client(db,'user-a');const b=client(db,'user-b');const original=await a('state');
  assert.equal((await client(db,null)('state')).status,401);
  assert.equal((await a('configure',{count:11,revision:original.revision})).status,400);
  const edited=await a('configure',{items:['A','B'],revision:original.revision});
  assert.equal((await a('configure',{items:['C'],revision:original.revision})).status,409);
  assert.deepEqual((await a('state')).items,['A','B']);assert.equal((await b('state')).items.length,10);
  assert.equal((await a('close',{roundId:'invalid'})).status,409);assert.equal(edited.history.length,0);db.close();
});
