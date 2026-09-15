import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import worker from '../server/worker.js';
import {LocalD1} from '../scripts/sqlite-d1.mjs';

test('all results appear together; every close route archives, and a failed save keeps the popup open',async()=>{
  const db=new LocalD1();const animations=[];const registry=new Map();let failClose=false;
  class Element{
    constructor(){this.children=[];this.listeners={};this.dataset={};this.style={setProperty(){}};this.classList={toggle(){}};this.hidden=false;this.open=false;this.attributes={};this.value='';}
    append(...children){for(const child of children){if(typeof child==='object')child.parent=this;this.children.push(child);}}
    replaceChildren(...children){this.children=[];this.append(...children);}
    set textContent(value){this.text=value;this.children=[];}
    get textContent(){return this.text||this.children.map(child=>typeof child==='string'?child:child.textContent).join('');}
    setAttribute(name,value){this.attributes[name]=value;}
    addEventListener(name,fn){this.listeners[name]=fn;}
    focus(){}
    remove(){if(this.parent)this.parent.children=this.parent.children.filter(child=>child!==this);}
    showModal(){this.open=true;}
    close(){this.open=false;}
    animate(){let resolve;const finished=new Promise(r=>{resolve=r;});animations.push(resolve);return {finished,cancel(){}};}
  }
  const html=readFileSync('public/index.html','utf8');const elements={};
  for(const match of html.matchAll(/<[^>]*\bid="([^"]+)"[^>]*>/g)){const e=new Element();e.hidden=/\bhidden\b/.test(match[0]);elements[match[1]]=e;}
  const presets=[1,3,10].map(count=>{const e=new Element();e.dataset.count=String(count);return e;});
  const document={getElementById:id=>{assert(elements[id],`missing DOM element ${id}`);return elements[id];},createElement:()=>new Element(),createElementNS:()=>new Element(),createTextNode:text=>{const node=new Element();node.textContent=text;return node;},querySelectorAll:selector=>selector==='[data-count]'?presets:[],body:new Element(),modelContext:{registerTool:tool=>registry.set(tool.name,tool)}};
  const context=vm.createContext({document,console,crypto,Intl,Uint32Array,AbortController,performance,matchMedia:()=>({matches:true}),setTimeout:()=>0,addEventListener(){},fetch:async(path,options={})=>{
    if(path==='/api/close'&&failClose)return Response.json({error:'Koneksi terputus. Coba lagi.'},{status:503});
    return worker.fetch(new Request(`http://local.test${path}`,{...options,headers:{...options.headers,'oai-authenticated-user-id':'dialog-user'}}),{DB:db});
  }});
  vm.runInContext(readFileSync('public/app.js','utf8'),context);
  const read=()=>registry.get('read_wheel').execute();
  async function until(predicate){for(let i=0;i<100;i++){if(predicate())return;await new Promise(resolve=>setImmediate(resolve));}assert.fail('Expected state was not reached');}
  await until(()=>!read().loading);
  await registry.get('configure_wheel').execute({count:3});
  const spin=registry.get('spin_wheel').execute();
  for(let i=0;i<3;i++){
    await until(()=>animations.length===i+1);
    assert.equal(elements['result-dialog'].open,false,'popup must wait for the full selection');
    assert.equal(elements['dialog-results'].children.length,0,'partial results must not be revealed');
    animations[i]();
  }
  await spin;
  assert.equal(elements['result-dialog'].open,true);assert.equal(elements['dialog-results'].children.length,3);
  assert.equal(read().items.length,10);assert.equal(read().history.length,0);
  failClose=true;await elements['close-results'].listeners.click();
  assert.equal(elements['result-dialog'].open,true);assert.equal(read().items.length,10);assert.equal(read().history.length,0);
  assert.match(elements['dialog-error'].textContent,/Koneksi/);
  failClose=false;await elements['close-result-x'].listeners.click();
  assert.equal(elements['result-dialog'].open,false);assert.equal(read().items.length,7);assert.equal(read().history.length,1);
  assert.equal(elements['history'].children.length,1);
  await registry.get('configure_wheel').execute({count:1});
  const next=registry.get('spin_wheel').execute();await until(()=>animations.length===4);animations[3]();await next;
  let prevented=false;elements['result-dialog'].listeners.cancel({preventDefault(){prevented=true;}});
  await until(()=>!elements['result-dialog'].open);
  assert(prevented);assert.equal(read().items.length,6);assert.equal(read().history.length,2);
  assert.equal(elements['clear-history'].hidden, false, 'clear-history button must be visible when history exists');
  await elements['clear-history'].listeners.click();
  assert.equal(elements['clear-confirm-dialog'].open, true, 'clear confirmation modal must open');
  await elements['do-clear-btn'].listeners.click();
  await until(() => read().history.length === 0);
  assert.equal(read().items.length, 6, 'clear-history must not restore winners to wheel');
  assert.equal(elements['clear-history'].hidden, true, 'clear-history button must be hidden when history is empty');
  assert.equal(elements['rollback-all'].hidden, true, 'rollback-all button must be hidden when history is empty');
  db.close();
});
