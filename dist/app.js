'use strict';
const palette = ['#c9f587','#9dc462','#e5ebcb','#718b53','#b0cf90','#4b6941','#d8e6ac','#91b77a','#e7f6ca','#62834d'];
const initialItems = ['Kopi susu','Matcha','Cokelat','Es teh','Jus jeruk','Americano','Taro','Lemon tea','Boba','Susu stroberi'];
let items = [...initialItems];
let count = 1;
let spinning = false;
let rotation = 0;
let lastResults = [];
const $ = id => document.getElementById(id);
const svgNS = 'http://www.w3.org/2000/svg';
function drawWheel() {
  const wheel = $('wheel');
  wheel.replaceChildren();
  wheel.setAttribute('aria-label', `Roda berisi ${items.length} pilihan: ${items.join(', ')}`);
  const n = items.length;
  if (!n) { const c = document.createElementNS(svgNS,'circle'); c.setAttribute('cx','250'); c.setAttribute('cy','250'); c.setAttribute('r','250'); c.setAttribute('fill','#29352b'); wheel.append(c); return; }
  const step = 360/n;
  items.forEach((name,i) => {
    const start = (-90+i*step)*Math.PI/180;
    const end = (-90+(i+1)*step)*Math.PI/180;
    const segment = document.createElementNS(svgNS,n === 1 ? 'circle' : 'path');
    if (n===1) { segment.setAttribute('cx','250');segment.setAttribute('cy','250');segment.setAttribute('r','250'); }
    else segment.setAttribute('d', `M250 250 L${250+250*Math.cos(start)} ${250+250*Math.sin(start)} A250 250 0 ${step>180?1:0} 1 ${250+250*Math.cos(end)} ${250+250*Math.sin(end)} Z`);
    segment.setAttribute('fill',palette[i%palette.length]);
    segment.setAttribute('stroke','#1e2c1c');segment.setAttribute('stroke-width','1.1');
    wheel.append(segment);
    if(n<=40){
      const text = document.createElementNS(svgNS,'text');
      const mid = -90+(i+.5)*step;
      text.setAttribute('transform',`rotate(${mid} 250 250)`);
      text.setAttribute('x','464');text.setAttribute('y','250');text.setAttribute('text-anchor','end');text.setAttribute('dominant-baseline','middle');
      text.setAttribute('fill',[3,5,9].includes(i%10)?'#f2f6e9':'#25351e');
      text.setAttribute('font-size',n>20?'12':n>14?'15':'18');text.setAttribute('font-family','DM Sans, sans-serif');text.setAttribute('font-weight','600');
      const chars = Array.from(name);text.textContent=chars.length>16?chars.slice(0,15).join('')+'…':name;
      wheel.append(text);
    }
  });
}
function renderItems() {
  $('item-list').replaceChildren();
  items.forEach((name,i) => {
    const row = document.createElement('div');row.className='item-row';
    const dot = document.createElement('span');dot.className='item-dot';dot.style.background=palette[i%10];
    const text=document.createElement('span');text.className='item-name';text.textContent=name;text.title=name;
    const number=document.createElement('span');number.className='item-index';number.textContent=String(i+1).padStart(2,'0');
    const remove=document.createElement('button');remove.className='remove-item';remove.textContent='×';remove.setAttribute('aria-label',`Hapus ${name}`);remove.addEventListener('click',()=>{if(spinning)return;updateItems(items.filter((_,index)=>index!==i));});
    row.append(dot,text,number,remove);$('item-list').append(row);
  });
  if(!items.length){const p=document.createElement('p');p.className='field-note';p.textContent='Daftar masih kosong. Tambahkan item pertamamu.';$('item-list').append(p);}
  $('list-count').textContent=items.length;
  $('wheel-count').textContent=`${items.length} item`;
}
function renderControls() {
  document.querySelectorAll('[data-count]').forEach(button => {
    const selected=Number(button.dataset.count)===count;button.classList.toggle('active',selected);button.setAttribute('aria-pressed',String(selected));
  });
  $('result-count').value=count;
  const unavailable=items.length<count;
  $('spin-button').disabled=spinning||unavailable||!$('editor').hidden;
  $('decrease').disabled=spinning||count<=1;$('increase').disabled=spinning||count>=10;
  $('spin-note').textContent=`${count} hasil acak · tanpa pengulangan`;
  if(!spinning)$('spin-status').textContent=!$('editor').hidden?'Simpan daftar untuk mulai memutar.':unavailable?`Tambahkan ${count-items.length} item lagi untuk memilih ${count} hasil.`:'Semua pilihan punya peluang yang sama.';
}
function refresh(){drawWheel();renderItems();renderControls();}
function setCount(value){if(spinning)return;count=Math.max(1,Math.min(10,Math.trunc(Number(value))||1));renderControls();}
document.querySelectorAll('[data-count]').forEach(button=>button.addEventListener('click',()=>setCount(button.dataset.count)));
$('decrease').addEventListener('click',()=>setCount(count-1));
$('increase').addEventListener('click',()=>setCount(count+1));
$('result-count').addEventListener('change',event=>setCount(event.target.value));
function clearResults(){lastResults=[];$('results').replaceChildren();$('results-count').textContent='0';$('result-caption').textContent='Kejutan kecil menantimu';const empty=document.createElement('div');empty.className='empty-results';const arrow=document.createElement('span');arrow.textContent='↗';arrow.setAttribute('aria-hidden','true');const p=document.createElement('p');p.textContent='Hasil pilihanmu akan muncul di sini.';empty.append(arrow,p);$('results').append(empty);}
function updateItems(next){items=next;rotation=0;$('wheel').style.transform='rotate(0deg)';clearResults();refresh();}
function validateItems(lines){
  const unique=[];const seen=new Set();
  for(const line of lines){const name=line.trim();if(!name)continue;if(Array.from(name).length>80)throw new Error('Nama item maksimal 80 karakter.');const key=name.toLocaleLowerCase('id');if(!seen.has(key)){seen.add(key);unique.push(name);}}
  if(unique.length>100)throw new Error('Daftar maksimal 100 item. Hasil tetap maksimal 10.');
  return unique;
}
function toggleEditor(open){if(spinning)return;$('editor').hidden=!open;$('item-list').hidden=open;$('add-form').hidden=open;$('edit-toggle').hidden=open;$('input-error').textContent='';$('edit-error').textContent='';if(open){$('items-input').value=items.join('\n');$('items-input').focus();}renderControls();}
$('edit-toggle').addEventListener('click',()=>toggleEditor(true));
$('cancel-edit').addEventListener('click',()=>toggleEditor(false));
$('save-items').addEventListener('click',()=>{try{const next=validateItems($('items-input').value.split(/\r?\n/));toggleEditor(false);updateItems(next);}catch(error){$('edit-error').textContent=error.message;}});
$('add-form').addEventListener('submit',event=>{event.preventDefault();if(spinning)return;const name=$('new-item').value.trim();$('input-error').textContent='';if(!name){$('input-error').textContent='Tulis nama item terlebih dahulu.';return;}try{const next=validateItems([...items,name]);if(next.length===items.length){$('input-error').textContent='Item ini sudah ada di daftar.';return;}updateItems(next);$('new-item').value='';$('new-item').focus();$('item-list').scrollTop=$('item-list').scrollHeight;}catch(error){$('input-error').textContent=error.message;}});
function randomInt(max){
  const buffer=new Uint32Array(1);const limit=Math.floor(4294967296/max)*max;
  do{crypto.getRandomValues(buffer);}while(buffer[0]>=limit);
  return buffer[0]%max;
}
function pickIndices(total,amount){const pool=Array.from({length:total},(_,i)=>i);for(let i=0;i<amount;i++){const j=i+randomInt(total-i);[pool[i],pool[j]]=[pool[j],pool[i]];}return pool.slice(0,amount);}
function setBusy(value){
  spinning=value;document.body.classList.toggle('busy',value);
  document.querySelectorAll('.settings-panel button,.settings-panel input,.settings-panel textarea').forEach(el=>{el.disabled=value;});
  renderControls();
}
async function animateTo(index,first){
  const center=(index+.5)*(360/items.length);
  const target=(360-center)%360;
  const delta=(target-(rotation%360)+360)%360;
  const next=rotation+(first?4:2)*360+delta;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const duration=reduced?60:first?3100:1050;
  const wheel=$('wheel');
  if(typeof wheel.animate==='function'){
    const animation=wheel.animate([{transform:`rotate(${rotation}deg)`},{transform:`rotate(${next}deg)`}],{duration,easing:'cubic-bezier(.16,.75,.15,1)',fill:'forwards'});
    await animation.finished;
    rotation=next%360;wheel.style.transform=`rotate(${rotation}deg)`;animation.cancel();
  }else{
    const start=performance.now();const from=rotation;
    await new Promise(resolve=>{function frame(time){const progress=Math.min(1,(time-start)/duration);wheel.style.transform=`rotate(${from+(next-from)*(1-Math.pow(1-progress,4))}deg)`;if(progress<1)requestAnimationFrame(frame);else resolve();}requestAnimationFrame(frame);});
    rotation=next%360;wheel.style.transform=`rotate(${rotation}deg)`;
  }
}
function revealResult(name,index,color){
  const card=document.createElement('div');card.className='result-card';
  const number=document.createElement('span');number.className='result-number';const dot=document.createElement('span');dot.className='item-dot';dot.style.background=color;number.append(dot,document.createTextNode(`PILIHAN ${String(index+1).padStart(2,'0')}`));
  const title=document.createElement('strong');title.textContent=name;card.append(number,title);$('results').append(card);
  $('results-count').textContent=index+1;
}
function celebrate(){if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;const layer=$('confetti');layer.replaceChildren();for(let i=0;i<38;i++){const piece=document.createElement('i');piece.style.setProperty('--x',`${randomInt(100)}%`);piece.style.setProperty('--c',palette[i%10]);piece.style.setProperty('--delay',`${randomInt(450)}ms`);piece.style.setProperty('--drift',`${randomInt(160)-80}px`);layer.append(piece);}setTimeout(()=>layer.replaceChildren(),2400);}
async function spin(){
  if(spinning)throw new Error('Roda masih berputar. Tunggu hingga selesai.');
  if(!$('editor').hidden)throw new Error('Simpan atau batalkan edit daftar terlebih dahulu.');
  if(items.length<count)throw new Error(`Butuh minimal ${count} item untuk ${count} hasil.`);
  const chosen=pickIndices(items.length,count);lastResults=[];setBusy(true);
  $('results').replaceChildren();$('results-count').textContent='0';$('result-caption').textContent='Roda sedang memilih…';
  const pending=document.createElement('div');pending.className='pending-result';pending.textContent='Tunggu sebentar, pilihan pertama sedang diputar…';$('results').append(pending);
  try{
    for(let i=0;i<chosen.length;i++){
      $('spin-status').textContent=`Memilih hasil ${i+1} dari ${count}…`;
      $('spin-label').textContent=`Memutar ${i+1} / ${count}`;
      await animateTo(chosen[i],i===0);
      pending.remove();const name=items[chosen[i]];lastResults.push(name);revealResult(name,i,palette[chosen[i]%10]);
    }
    $('result-caption').textContent=`${count} pilihan, sudah terpilih!`;
    celebrate();
    return {results:[...lastResults],count:lastResults.length};
  }finally{
    setBusy(false);$('spin-label').textContent='Putar lagi';
    $('spin-status').textContent=lastResults.length===count?`${count} hasil terpilih. Mau coba sekali lagi?`:'Putaran terhenti. Silakan coba lagi.';
  }
}
$('spin-button').addEventListener('click',()=>spin().catch(error=>{$('spin-status').textContent=error.message;}));
// Expose the same actions to browsers that support WebMCP.
function registerWheelTools(){
  if(!document.modelContext?.registerTool)return;
  const lifecycle=new AbortController();
  const registry=[
    {name:'read_wheel',title:'Baca roda pilihan',description:'Baca daftar item, jumlah hasil yang dipilih, status putaran, dan hasil terakhir.',inputSchema:{type:'object',properties:{},additionalProperties:false},annotations:{readOnlyHint:true,untrustedContentHint:true},execute:()=>({items:[...items],count,spinning,results:[...lastResults]})},
    {name:'configure_wheel',title:'Atur roda pilihan',description:'Ubah daftar item dan/atau jumlah hasil 1 sampai 10 pada roda yang terlihat. Mengganti daftar menghapus hasil lama. Tidak memutar roda.',inputSchema:{type:'object',properties:{items:{type:'array',maxItems:100,items:{type:'string',maxLength:80}},count:{type:'integer',minimum:1,maximum:10}},additionalProperties:false},annotations:{readOnlyHint:false,untrustedContentHint:true},execute:input=>{
      if(spinning)throw new Error('Tunggu hingga putaran selesai.');
      if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(key=>!['items','count'].includes(key)))throw new Error('Pengaturan tidak valid.');
      if(input.count!==undefined&&(!Number.isInteger(input.count)||input.count<1||input.count>10))throw new Error('Jumlah hasil harus bilangan bulat 1–10.');
      let next;if(input.items!==undefined){if(!Array.isArray(input.items)||input.items.length>100||input.items.some(item=>typeof item!=='string'))throw new Error('Daftar item tidak valid.');next=validateItems(input.items);}
      toggleEditor(false);if(next!==undefined)updateItems(next);if(input.count!==undefined)setCount(input.count);
      return{items:[...items],count};
    }},
    {name:'spin_wheel',title:'Putar roda',description:'Putar roda yang terlihat dengan pengaturan saat ini, tunggu animasi selesai, lalu kembalikan hingga 10 hasil tanpa pengulangan.',inputSchema:{type:'object',properties:{},additionalProperties:false},annotations:{readOnlyHint:false,untrustedContentHint:true},execute:()=>spin()}
  ];
  for(const tool of registry){try{Promise.resolve(document.modelContext.registerTool(tool,{signal:lifecycle.signal})).catch(()=>{});}catch{}}
  addEventListener('pagehide',()=>lifecycle.abort(),{once:true});
}
refresh();
registerWheelTools();
