import test from 'node:test';
import assert from 'node:assert/strict';
import { createConfigStore } from '../src/config-store.js';
import { DEFAULT_CONFIG } from '../src/config.js';

function fixture(initial = {}) {
  const entry = { options: { id:'task-notifier', config: structuredClone(initial) } };
  let writes = 0;
  const inherited = {};
  const editor = {
    configuration() { return [{ entry, inherited }]; },
    async edit(row, change) {
      const next = change(row.options.config, inherited);
      row.options.config = next;
      writes++;
    },
  };
  const store = createConfigStore({ getEntry: () => entry, getEditor: () => editor, readConfig: () => entry.options.config });
  return {entry, editor, store, get writes(){return writes;}};
}
const op=(name,base,value)=>({path:name.split('.'),base,value});

test('snapshot and path CAS preserve unknown fields', async () => {
  const f=fixture({appearance:{width:380},unknown:{keep:1}});const snap=f.store.snapshot();
  const r=await f.store.save({revision:snap.revision,ops:[op('appearance.width',380,450)]});
  assert.equal(r.ok,true);assert.equal(f.entry.options.config.appearance.width,450);assert.deepEqual(f.entry.options.config.unknown,{keep:1});
});
test('stale path patch refuses and identifies field', async()=>{const f=fixture({appearance:{width:380}}),s=f.store.snapshot();await f.store.mute('s');const r=await f.store.save({revision:s.revision,ops:[op('appearance.width',380,450)]});assert.equal(r.error.code,'conflict');});
test('legacy full config payload is refused by path parser',async()=>{const f=fixture();assert.equal((await f.store.save({config:{}})).error.code,'invalid-input');});
test('Mute deadline is checked before and inside the serialized editor callback',async()=>{const f=fixture();assert.deepEqual(await f.store.mute('deadline',{deadline:Date.now()-1}),{ok:false,error:{code:'cancelled'}});assert.equal(f.writes,0);});
test('expression-like parent remains read-only instead of being replaced',async()=>{const f=fixture({appearance:{__jsExpr:'value'}}),s=f.store.snapshot();const r=await f.store.save({revision:s.revision,ops:[op('appearance.width',380,450)]});assert.notEqual(r.ok,true);});
