'use strict';
const INK = '#3a0f08', CREAM = '#fff1d0', MAROON = '#5a1209';
// Warna segmen dan warna tulisannya; urutannya menjaga beda terang-gelap antartetangga.
const palette = [['#12736c',CREAM],['#f7b92c',INK],['#fff1d0',INK],['#1e4e8c',CREAM]];
const initialItems = ['Kopi susu','Matcha','Cokelat','Es teh','Jus jeruk','Americano','Taro','Lemon tea','Boba','Susu stroberi'];
const MAX_ITEMS = 1000;
let items = [];
let revision = 0;
let pendingRound = null;
let history = [];
let loading = true;
let saving = false;
let count = 1;
let spinning = false;
let rotation = 0;
let lastResults = [];
const $ = id => document.getElementById(id);
const svgNS = 'http://www.w3.org/2000/svg';

function svgNode(tag, attributes){
  const node = document.createElementNS(svgNS, tag);
  for(const [name, value] of Object.entries(attributes)) node.setAttribute(name, String(value));
  return node;
}

function segmentColors(index){
  // Segmen terakhir bertetangga dengan segmen pertama; hindari dua warna sama berdampingan.
  if(items.length > 1 && items.length % 4 === 1 && index === items.length - 1) return palette[1];
  return palette[index % 4];
}

function drawRim(){
  $('wheel-rim').append(svgNode('circle', { r: 247, fill: MAROON }));
  for(let i = 0; i < 40; i++){
    const angle = i * 9 * Math.PI / 180;
    $('wheel-rim').append(svgNode('circle', { class: i % 2 ? 'bulb alt' : 'bulb', cx: (237 * Math.cos(angle)).toFixed(1), cy: (237 * Math.sin(angle)).toFixed(1), r: 4.4, fill: i % 2 ? CREAM : '#f7b92c' }));
  }
}

const WHEEL_RADIUS = 227;
// Kupon ke-0 berada tepat di penunjuk (sisi kiri) saat rotasi 0, dan namanya terbaca mendatar di sana.
function drawWheel() {
  const wheel = $('wheel');
  wheel.replaceChildren();
  const n = items.length;
  wheel.setAttribute('aria-label', n <= 40 ? `Roda undian berisi ${n} kupon: ${items.join(', ')}` : `Roda undian berisi ${n} kupon`);
  if (n <= 1) wheel.append(svgNode('circle', { r: WHEEL_RADIUS, fill: n ? palette[2][0] : '#e3cd9b' }));
  if (!n) return;
  const step = 360/n;
  const labels = items.map(name => { const chars = Array.from(name); return chars.length > 18 ? chars.slice(0,17).join('')+'…' : name; });
  const longest = Math.max(4, ...labels.map(label => Array.from(label).length));
  const fontSize = Math.min(24, 2*Math.PI*170/n*.62, 126/(longest*.54)).toFixed(1);
  const point = degrees => `${(WHEEL_RADIUS*Math.cos(degrees*Math.PI/180)).toFixed(2)} ${(WHEEL_RADIUS*Math.sin(degrees*Math.PI/180)).toFixed(2)}`;
  labels.forEach((label,i) => {
    const [fill, ink] = n === 1 ? palette[2] : segmentColors(i);
    if (n > 1) wheel.append(svgNode('path', { d: `M0 0 L${point(180+(i-.5)*step)} A${WHEEL_RADIUS} ${WHEEL_RADIUS} 0 0 1 ${point(180+(i+.5)*step)} Z`, fill, stroke: MAROON, 'stroke-width': 2 }));
    const text = svgNode('text', { transform: `rotate(${i*step})`, x: -188, y: 0, 'dominant-baseline': 'central', 'font-size': fontSize, fill: ink });
    text.textContent = label;
    wheel.append(text);
  });
}

function renderItems() {
  $('item-list').replaceChildren();
  items.forEach((name,i) => {
    const row = document.createElement('div');row.className='item-row';
    const dot = document.createElement('span');dot.className='item-dot';dot.style.background=segmentColors(i)[0];
    const text=document.createElement('span');text.className='item-name';text.textContent=name;text.title=name;
    const remove=document.createElement('button');remove.className='remove-item';remove.textContent='×';remove.setAttribute('aria-label',`Hapus ${name}`);remove.addEventListener('click',()=>{if(isLocked())return;updateItems(items.filter((_,index)=>index!==i)).catch(showError);});
    row.append(dot,text,remove);$('item-list').append(row);
  });
  if(!items.length){const p=document.createElement('p');p.className='note';p.textContent='Belum ada kupon. Tambahkan satu per satu, atau pakai “Buat nomor urut”.';$('item-list').append(p);}
  $('list-count').textContent=items.length;
  $('wheel-count').textContent=`${items.length} kupon`;
}

function isLocked(){return loading||saving||spinning||Boolean(pendingRound);}

// Di atas 50 kupon nama di roda tidak terbaca, jadi rol selalu dipakai. Sampai 50, panitia boleh memilih.
const WHEEL_MAX_ITEMS = 50;
let prefersSlot = false;
function getEffectiveMode(){
  return prefersSlot || items.length > WHEEL_MAX_ITEMS ? 'slot' : 'wheel';
}

// Lebih dari 3 pemenang (atau >1 di layar sempit) tidak muat berjajar: pakai kotak satu baris per pemenang.
const narrowScreen=matchMedia('(max-width:600px)');
let compactReels=false;
narrowScreen.addEventListener?.('change',()=>{if(!spinning&&getEffectiveMode()==='slot')renderSlotReels();});

function slotReelItem(name,locked=false){
  const item=document.createElement('div');item.className=`slot-reel-item${locked?' locked':''}`;
  const label=document.createElement('span');const length=Array.from(name).length;label.className=`slot-reel-name${length>24?' long':length<=5?' short':''}`;label.textContent=name;
  item.append(label);return item;
}

function renderSlotReels(){
  const container = $('slot-reels');
  if(!container) return;
  container.replaceChildren();
  const reelCount = Math.min(count, Math.max(1, items.length));
  compactReels = reelCount > 3 || (reelCount > 1 && narrowScreen.matches);
  container.className = `slot-reels count-${reelCount > 3 ? 'many' : reelCount}`;
  $('slot-window').classList.toggle('compact', compactReels);
  $('slot-subtext').textContent = compactReels ? 'Saat rol berhenti, setiap kotak berisi satu pemenang' : 'Pemenang adalah kupon di garis kuning saat rol berhenti';

  for(let r = 0; r < reelCount; r++){
    const reel = document.createElement('div');
    reel.className = `slot-reel${reelCount === 1 ? ' single' : ''}`;
    reel.dataset.reelIndex = String(r);

    const strip = document.createElement('div');
    strip.className = 'slot-reel-strip';

    const centerIdx = items.length ? (r % items.length) : 0;
    const topIdx = items.length ? (centerIdx - 1 + items.length) % items.length : 0;
    const bottomIdx = items.length ? (centerIdx + 1) % items.length : 0;

    const centerName = items[centerIdx] || '—';
    if(compactReels) strip.append(slotReelItem(centerName));
    else strip.append(slotReelItem(items[topIdx] || '—'), slotReelItem(centerName, true), slotReelItem(items[bottomIdx] || '—'));

    reel.append(strip);
    container.append(reel);
  }
}

async function animateSlotReels(results){
  const container = $('slot-reels');
  if(!container) return;
  const reels = Array.from(container.querySelectorAll('.slot-reel'));
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let lastStrip = null, rowHeight = 72;

  const reelAnimations = reels.map((reel, rIdx) => {
    const strip = reel.querySelector('.slot-reel-strip');
    if(!strip) return Promise.resolve();
    const targetName = results[rIdx % results.length]?.name || (items[0] || '1');

    const rollLength = reduced ? 3 : (18 + rIdx * 5);
    const rollItems = [];
    for(let i = 0; i < rollLength; i++){
      const randIdx = (rIdx * 7 + i * 3) % items.length;
      rollItems.push(items[randIdx] || String(i + 1));
    }
    rollItems[rollLength - 3] = items[(items.indexOf(targetName) - 1 + items.length) % items.length] || '—';
    rollItems[rollLength - 2] = targetName;
    rollItems[rollLength - 1] = items[(items.indexOf(targetName) + 1) % items.length] || '—';

    strip.replaceChildren();
    rollItems.forEach(name => strip.append(slotReelItem(name)));

    const sampleItem = strip.querySelector?.('.slot-reel-item') || strip.children?.[0];
    const itemHeight = (sampleItem && sampleItem.offsetHeight) ? sampleItem.offsetHeight : (isFullscreenActive ? 90 : 72);
    lastStrip = strip;rowHeight = itemHeight;
    const rowsAbove = compactReels ? 0 : 1;
    const targetY = -(rollLength - 2 - rowsAbove) * itemHeight;
    // Posisi akhir memakai persen supaya tetap pas bila ukuran layar berubah setelah rol berhenti.
    const restY = `translateY(${-(rollLength - 2 - rowsAbove) / rollLength * 100}%)`;
    const duration = reduced ? 60 : (2300 + rIdx * 450);

    if(typeof strip.animate === 'function'){
      strip.style.filter = reduced ? 'none' : 'blur(1.5px)';
      const anim = strip.animate([
        { transform: 'translateY(0px)' },
        { transform: `translateY(${targetY}px)` }
      ], {
        duration,
        easing: 'cubic-bezier(.12,.82,.22,1)',
        fill: 'forwards'
      });
      return anim.finished.then(() => {
        strip.style.filter = 'none';
        strip.style.transform = restY;
        const targetEl = strip.children[rollLength - 2];
        if(targetEl) targetEl.classList.add('locked');
        anim.cancel();
        playWinnerBell();
      });
    } else {
      strip.style.transform = restY;
      const targetEl = strip.children[rollLength - 2];
      if(targetEl) targetEl.classList.add('locked');
      playWinnerBell();
      return Promise.resolve();
    }
  });

  const ticker = startTicker(lastStrip, matrix => Math.floor(-matrix.m42 / rowHeight));
  await Promise.all(reelAnimations);
  ticker.stop();
}

function renderControls() {
  const locked=isLocked();
  // Pilihan jumlah tidak ikut dimatikan saat menyimpan supaya tidak berkedip; setCount sudah menolak klik saat terkunci.
  const countLocked=loading||spinning||Boolean(pendingRound);
  document.querySelectorAll('.setup button,.setup input,.setup textarea').forEach(el=>{el.disabled=locked;});
  document.querySelectorAll('[data-count]').forEach(button=>{button.disabled=countLocked;button.setAttribute('aria-pressed',String(Number(button.dataset.count)===count));});
  $('result-count').value=count;$('result-count').disabled=countLocked;
  $('decrease').disabled=countLocked||count<=1;$('increase').disabled=countLocked||count>=10;
  $('mode-wheel').disabled = locked;
  $('mode-slot').disabled = locked;
  $('fullscreen-toggle').disabled = locked;
  const unavailable=items.length<count;
  const isEditing=!$('editor').hidden||!$('range-panel').hidden;
  $('spin-button').disabled=locked||unavailable||isEditing;
  $('rollback-all').disabled=locked||!history.length;
  $('clear-history').disabled=locked||!history.length;
  if(!spinning){
    $('spin-label').textContent=loading?'Memuat…':'Putar!';
    $('spin-status').textContent=loading?'Memuat daftar kupon…':pendingRound?'Simpan atau batalkan hasil dulu.':!$('editor').hidden?'Simpan daftar kupon dulu untuk mulai mengundi.':!$('range-panel').hidden?'Terapkan atau batalkan nomor urut dulu.':!items.length?(history.length?'Semua kupon sudah menang. Tambahkan kupon untuk mengundi lagi.':'Belum ada kupon. Isi daftar kupon dulu untuk mulai mengundi.'):unavailable?`Kurang ${count-items.length} kupon lagi, atau kurangi jumlah pemenang.`:'Semua kupon punya peluang menang yang sama.';
  }
}

let isFullscreenActive = false;
function toggleFullscreen(force){
  isFullscreenActive = typeof force === 'boolean' ? force : !isFullscreenActive;
  if(document.body?.classList?.toggle){
    document.body.classList.toggle('is-fullscreen', isFullscreenActive);
  }
  $('fullscreen-text').textContent = isFullscreenActive ? 'Keluar layar penuh' : 'Layar penuh';

  try {
    const docEl = document.documentElement;
    const rfs = docEl?.requestFullscreen || docEl?.webkitRequestFullscreen || docEl?.mozRequestFullScreen || docEl?.msRequestFullscreen;
    const efs = document.exitFullscreen || document.webkitExitFullscreen || document.mozCancelFullScreen || document.msExitFullscreen;
    const isNative = Boolean(document.fullscreenElement || document.webkitFullscreenElement || document.mozFullScreenElement);

    if(isFullscreenActive){
      if(rfs && !isNative){
        const p = rfs.call(docEl);
        if(p && typeof p.catch === 'function') p.catch(()=>{});
      }
    } else {
      if(efs && isNative){
        const p = efs.call(document);
        if(p && typeof p.catch === 'function') p.catch(()=>{});
      }
    }
  } catch(e) {}
}

$('fullscreen-toggle').addEventListener('click', () => toggleFullscreen());
// Klik mouse/sentuh tidak menahan fokus di tombol panggung, supaya Spasi tetap memutar undian. Fokus keyboard (detail 0) dibiarkan.
document.querySelectorAll('.count-row button,.stage-tools button').forEach(button=>button.addEventListener('click',event=>{if(event.detail>0)button.blur();}));

try {
  const onFsChange = () => {
    const isNativeFull = Boolean(document.fullscreenElement || document.webkitFullscreenElement || document.mozFullScreenElement);
    if(isNativeFull !== isFullscreenActive){
      toggleFullscreen(isNativeFull);
    }
  };
  document.addEventListener?.('fullscreenchange', onFsChange);
  document.addEventListener?.('webkitfullscreenchange', onFsChange);
  document.addEventListener?.('mozfullscreenchange', onFsChange);
} catch(e) {}

try {
  addEventListener('keydown', event => {
    const activeEl = document.activeElement;
    const tag = activeEl?.tagName?.toLowerCase?.() || '';
    if(tag === 'input' || tag === 'textarea' || tag === 'button' || tag === 'select') return;
    if(document.querySelector?.('dialog[open]')) return;

    if(event.key === 'f' || event.key === 'F'){
      if(!event.ctrlKey && !event.metaKey && !event.altKey){
        event.preventDefault?.();
        toggleFullscreen();
        return;
      }
    }

    if(event.key === 'Escape'){
      const dialog = $('result-dialog');
      const confirmDlg = $('clear-confirm-dialog');
      if((!dialog || !dialog.open) && (!confirmDlg || !confirmDlg.open) && isFullscreenActive){
        event.preventDefault?.();
        toggleFullscreen(false);
        return;
      }
    }

    if(event.key === ' ' || event.code === 'Space'){
      const dialog = $('result-dialog');
      const confirmDlg = $('clear-confirm-dialog');
      if((!dialog || !dialog.open) && (!confirmDlg || !confirmDlg.open) && !isLocked()){
        event.preventDefault?.();
        spin().catch(showError);
        return;
      }
    }
  });
} catch(e) {}

let soundEnabled = true;
try {
  if(typeof localStorage !== 'undefined'){
    soundEnabled = localStorage.getItem('putar_sound_enabled') !== 'false';
  }
} catch(e) {}

let audioCtx = null, audioOut = null;
function getAudioContext(){
  if(!soundEnabled) return null;
  try {
    const AudioContextClass = typeof window !== 'undefined' ? (window.AudioContext || window.webkitAudioContext) : null;
    if(!AudioContextClass) return null;
    if(!audioCtx){
      audioCtx = new AudioContextClass();
      audioOut = createSoundOutput(audioCtx);
    }
    if(audioCtx.state === 'suspended'){
      audioCtx.resume().catch(()=>{});
    }
    return audioCtx;
  } catch(e) {
    return null;
  }
}

function updateSoundUI(){
  $('sound-text').textContent = soundEnabled ? 'Suara nyala' : 'Suara mati';
  $('sound-toggle').setAttribute('aria-pressed', String(soundEnabled));
}

function toggleSound(force){
  soundEnabled = typeof force === 'boolean' ? force : !soundEnabled;
  try {
    if(typeof localStorage !== 'undefined'){
      localStorage.setItem('putar_sound_enabled', String(soundEnabled));
    }
  } catch(e) {}
  updateSoundUI();
  if(audioOut) audioOut.gain.value = soundEnabled ? 1 : 0;
  if(soundEnabled) play(soundBell);
}

$('sound-toggle').addEventListener('click', () => toggleSound());
updateSoundUI();

// Nama acara hanya disimpan di browser ini.
try { $('event-name').value = localStorage.getItem('putar_event_name') || ''; } catch(e) {}
$('event-name').addEventListener('input', () => { try { localStorage.setItem('putar_event_name', $('event-name').value.trim()); } catch(e) {} });
$('event-name').addEventListener('keydown', event => { if(event.key === 'Enter' || event.key === 'Escape') $('event-name').blur(); });

// Suara pasar malam. Semuanya disintesis di browser: tidak ada file audio dan tidak butuh internet.
let noiseBuffer = null;
function getNoise(ctx){
  if(noiseBuffer?.sampleRate !== ctx.sampleRate){
    noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for(let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  return noiseBuffer;
}

function createSoundOutput(ctx){
  const input = ctx.createGain();
  // Kompresor menahan puncak saat beberapa bunyi menumpuk supaya tidak pecah di speaker.
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -12;limiter.ratio.value = 8;limiter.attack.value = .002;limiter.release.value = .15;
  input.connect(limiter);limiter.connect(ctx.destination);
  return input;
}

function fadeOut(ctx, out, at, peak, attack, decay){
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(.0001, at);
  gain.gain.exponentialRampToValueAtTime(peak, at + attack);
  gain.gain.exponentialRampToValueAtTime(.0001, at + attack + decay);
  gain.connect(out);
  return gain;
}

function tone(ctx, out, at, { type = 'sine', from, to = from, glide = .05, peak, attack = .002, decay }){
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(from, at);
  if(to !== from) osc.frequency.exponentialRampToValueAtTime(to, at + glide);
  osc.connect(fadeOut(ctx, out, at, peak, attack, decay));
  osc.start(at);osc.stop(at + attack + decay + .02);
}

function hiss(ctx, out, at, { filter = 'bandpass', freq, q = 1, peak, attack = .001, decay }){
  const source = ctx.createBufferSource();
  source.buffer = getNoise(ctx);source.loop = true;
  const shape = ctx.createBiquadFilter();
  shape.type = filter;shape.frequency.value = freq;shape.Q.value = q;
  source.connect(shape);shape.connect(fadeOut(ctx, out, at, peak, attack, decay));
  source.start(at, Math.random() * 1.5);source.stop(at + attack + decay + .02);
}

// Bilah kayu memukul paku roda.
function soundClack(ctx, out, at){
  const pitch = .94 + Math.random() * .12;
  hiss(ctx, out, at, { freq: 2100 * pitch, q: 2.5, peak: .9, decay: .028 });
  tone(ctx, out, at, { type: 'triangle', from: 860 * pitch, to: 560 * pitch, glide: .03, peak: .42, decay: .05 });
}

// Lonceng tiap pemenang; nadanya naik satu tingkat untuk pemenang berikutnya.
const BELL_SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21];
function soundBell(ctx, out, at, step = 0){
  const base = 880 * 2 ** (BELL_SCALE[step % BELL_SCALE.length] / 12);
  hiss(ctx, out, at, { filter: 'highpass', freq: 5000, peak: .12, decay: .02 });
  [[1, .2, 1.1], [2, .1, .8], [2.76, .1, .55], [5.4, .04, .25]].forEach(([ratio, peak, decay]) => tone(ctx, out, at, { from: base * ratio, peak, decay }));
}

// Gulungan drum yang makin keras selama undian berjalan.
function soundDrumRoll(ctx, out, at, length){
  const rate = ctx.sampleRate, buffer = ctx.createBuffer(1, Math.floor(rate * 1.6), rate), data = buffer.getChannelData(0);
  const strokes = 40;
  for(let s = 0; s < strokes; s++){
    const start = Math.floor((s + (Math.random() - .5) * .18) * data.length / strokes);
    const power = (s % 2 ? .72 : 1) * (.85 + Math.random() * .15);
    for(let i = 0; i < rate * .07; i++){
      const t = i / rate;
      const snare = (Math.random() * 2 - 1) * Math.exp(-t * 55) * .6, skin = Math.sin(2 * Math.PI * 190 * t) * Math.exp(-t * 42) * .5;
      data[(start + i + data.length) % data.length] += power * (snare + skin);
    }
  }
  const source = ctx.createBufferSource();
  source.buffer = buffer;source.loop = true;
  const tame = ctx.createBiquadFilter();
  tame.type = 'lowpass';tame.frequency.value = 5200;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(.1, at);
  gain.gain.linearRampToValueAtTime(.5, at + length);
  source.connect(tame);tame.connect(gain);gain.connect(out);
  source.start(at);
  return end => {
    gain.gain.cancelScheduledValues(end);
    gain.gain.setTargetAtTime(0, end, .025);
    source.stop(end + .25);
  };
}

function soundBrass(ctx, out, at, freq, length, peak){
  const gain = ctx.createGain(), filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';filter.Q.value = 1.2;
  filter.frequency.setValueAtTime(freq * 1.5, at);
  filter.frequency.exponentialRampToValueAtTime(freq * 6, at + .05);
  filter.frequency.exponentialRampToValueAtTime(freq * 3, at + length);
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(peak, at + .025);
  gain.gain.setValueAtTime(peak, at + length * .55);
  gain.gain.linearRampToValueAtTime(0, at + length);
  filter.connect(gain);gain.connect(out);
  for(const detune of [-7, 6]){
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';osc.frequency.value = freq;osc.detune.value = detune;
    osc.connect(filter);osc.start(at);osc.stop(at + length + .02);
  }
}

// Terompet "ta-ta-ta taa, ta TAAA", lalu orgel komidi putar.
function soundFanfare(ctx, out, at){
  const [C4, E4, G4, B4, C5, D5, E5, G5] = [261.63, 329.63, 392, 493.88, 523.25, 587.33, 659.25, 783.99];
  const score = [[0, .12, [E4, G4]], [.14, .12, [E4, G4]], [.28, .12, [E4, G4]], [.42, .3, [G4, C5, E5]], [.76, .14, [G4, B4, D5]], [.94, .95, [C4, G4, C5, E5, G5]]];
  for(const [start, length, notes] of score) for(const freq of notes) soundBrass(ctx, out, at + start, freq, length, notes.length > 3 ? .065 : .08);
  for(const [start, peak] of [[.42, .3], [.94, .42]]){
    tone(ctx, out, at + start, { from: 130, to: 48, glide: .12, peak, decay: .32 });
    hiss(ctx, out, at + start, { filter: 'lowpass', freq: 900, peak: peak * .4, decay: .05 });
  }
  hiss(ctx, out, at + .94, { filter: 'highpass', freq: 5200, peak: .2, attack: .004, decay: 1.7 });
  hiss(ctx, out, at + .94, { freq: 3300, q: .8, peak: .1, attack: .003, decay: .7 });
  [1046.5, 1318.5, 1568, 2093, 1568, 1318.5, 1568, 2093].forEach((freq, i) => {
    tone(ctx, out, at + 1.75 + i * .12, { from: freq, peak: .13, attack: .012, decay: i === 7 ? .8 : .16 });
    tone(ctx, out, at + 1.75 + i * .12, { from: freq * 2, peak: .045, attack: .012, decay: .12 });
  });
}

let bellStep = 0;
function play(sound, ...args){
  const ctx = getAudioContext();
  if(!ctx) return null;
  try { return sound(ctx, audioOut, ctx.currentTime, ...args); } catch(e) { return null; }
}
function playClack(){ if(audioCtx?.state === 'running') play(soundClack); }
function playWinnerBell(){ play(soundClack);play(soundBell, bellStep++); }
function startDrumRoll(length){
  bellStep = 0;
  const stop = play(soundDrumRoll, length);
  return () => { try { stop?.(audioCtx.currentTime); } catch(e) {} };
}

// Bunyi kayu mengikuti gerakan yang terlihat: satu bunyi tiap kali roda atau rol maju satu langkah.
function startTicker(element, readStep){
  if(!element || !soundEnabled || typeof requestAnimationFrame !== 'function') return { stop(){} };
  let running = true, lastStep = null, lastPlayed = 0;
  requestAnimationFrame(function frame(now){
    if(!running) return;
    const step = readStep(new DOMMatrixReadOnly(getComputedStyle(element).transform));
    if(lastStep !== null && step !== lastStep && now - lastPlayed >= 48){ lastPlayed = now;playClack(); }
    lastStep = step;
    requestAnimationFrame(frame);
  });
  return { stop(){ running = false; } };
}

function refresh(){
  const mode = getEffectiveMode();
  const isSlot = mode === 'slot';
  $('wheel-stage').hidden = isSlot;
  $('slot-stage').hidden = !isSlot;
  $('mode-switch').hidden = items.length > WHEEL_MAX_ITEMS;
  $('mode-wheel').setAttribute('aria-pressed', String(!isSlot));
  $('mode-slot').setAttribute('aria-pressed', String(isSlot));

  if(isSlot){
    renderSlotReels();
  } else {
    drawWheel();
  }
  renderItems();
  renderControls();
}
$('mode-wheel').addEventListener('click',()=>{if(isLocked())return;prefersSlot=false;refresh();});
$('mode-slot').addEventListener('click',()=>{if(isLocked())return;prefersSlot=true;refresh();});
function showError(error){$('connection-message').textContent=error.message;$('connection-error').hidden=false;}

async function api(path,body){
  const response=await fetch(`/api/${path}`,{method:body===undefined?'GET':'POST',headers:body===undefined?{}:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
  let data;try{data=await response.json();}catch{throw new Error('Belum bisa terhubung. Coba lagi tanpa menutup halaman.');}
  if(!response.ok)throw new Error(data.error||'Perubahan belum tersimpan. Coba lagi.');
  return data;
}

function applyState(data){items=data.items;count=data.count;revision=data.revision;pendingRound=data.pending;history=data.history;lastResults=pendingRound?pendingRound.results.map(r=>r.name):[];refresh();renderHistory();}

async function loadState(){
  loading=true;renderControls();
  try{applyState(await api('state'));loading=false;$('connection-error').hidden=true;renderControls();if(pendingRound)showRound();}
  catch(error){showError(error);renderControls();}
}
$('retry-load').addEventListener('click',()=>loadState());

async function configure(input){
  if(isLocked())throw new Error('Selesaikan hasil putaran terlebih dahulu.');
  saving=true;renderControls();
  try{const data=await api('configure',{...input,revision});rotation=0;$('wheel').style.transform='rotate(0deg)';applyState(data);$('connection-error').hidden=true;}
  finally{saving=false;renderControls();}
}

async function setCount(value){if(isLocked()){renderControls();return;}const next=Math.max(1,Math.min(10,Math.trunc(Number(value))||1));await configure({count:next});}
document.querySelectorAll('[data-count]').forEach(button=>button.addEventListener('click',()=>setCount(button.dataset.count).catch(showError)));
$('decrease').addEventListener('click',()=>setCount(count-1).catch(showError));
$('increase').addEventListener('click',()=>setCount(count+1).catch(showError));
$('result-count').addEventListener('change',event=>setCount(event.target.value).catch(showError));

async function updateItems(next){await configure({items:next});}

// Simpan daftar baru; tanya dulu kalau ada pemenang lama yang ikut masuk lagi. Mengembalikan false kalau dibatalkan.
async function saveNewItems(next){
  const current=new Set(items.map(nameKey));
  const winners=new Set(history.flatMap(round=>round.results.map(nameKey)));
  const returning=next.filter(name=>winners.has(nameKey(name))&&!current.has(nameKey(name)));
  if(returning.length){
    const sample=returning.slice(0,3).join(', ')+(returning.length>3?`, dan ${returning.length-3} lainnya`:'');
    const choice=await ask({title:returning.length===1?'Kupon ini sudah pernah menang':`${returning.length} kupon sudah pernah menang`,text:`${sample}. Kalau dimasukkan lagi, kupon ini bisa menang dua kali.`,confirm:'Lewati pemenang',alt:'Tetap masukkan',safe:'confirm'});
    if(choice==='cancel')return false;
    if(choice==='confirm'){
      const skipped=new Set(returning);next=next.filter(name=>!skipped.has(name));
      if(!next.length)throw new Error('Semua kupon itu sudah pernah menang, jadi daftar tidak diubah.');
      if(next.length===items.length&&next.every((name,i)=>name===items[i]))return true;
    }
  }
  await updateItems(next);
  return true;
}

async function rollback(payload){
  if(isLocked())throw new Error('Selesaikan hasil putaran terlebih dahulu.');
  saving=true;renderControls();
  try{
    const data=await api('rollback',{...payload,revision});
    rotation=0;$('wheel').style.transform='rotate(0deg)';
    applyState(data);$('connection-error').hidden=true;
  }finally{
    saving=false;renderControls();
  }
}

function isBackdropClick(event,dialog){
  if(event.target!==dialog)return false;
  const rect=dialog.getBoundingClientRect();
  return event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom;
}

// Dialog konfirmasi umum: menghasilkan 'confirm', 'alt', atau 'cancel' (Esc / klik di luar).
let settleAsk=null;
let askJustCancelled=false;
function ask({title,text,confirm,alt,safe='alt',danger=false}){
  settleAsk?.('cancel');
  const dialog=$('ask-dialog');
  $('ask-title').textContent=title;$('ask-text').textContent=text;
  $('ask-confirm').textContent=confirm;$('ask-alt').textContent=alt;
  $('ask-confirm').className=danger?'button-danger':'button-primary';
  return new Promise(resolve=>{
    settleAsk=choice=>{settleAsk=null;dialog.close();resolve(choice);};
    dialog.showModal();
    $(safe==='confirm'?'ask-confirm':'ask-alt').focus();
  });
}
$('ask-confirm').addEventListener('click',()=>settleAsk?.('confirm'));
$('ask-alt').addEventListener('click',()=>settleAsk?.('alt'));
$('ask-dialog').addEventListener('cancel',event=>{
  event.preventDefault();
  askJustCancelled=true;setTimeout(()=>{askJustCancelled=false;},0);
  settleAsk?.('cancel');
});
$('ask-dialog').addEventListener('close',()=>{if(!$('ask-dialog').open)settleAsk?.('cancel');});
$('ask-dialog').addEventListener('click',event=>{if(isBackdropClick(event,$('ask-dialog')))settleAsk?.('cancel');});

function renderHistory(){
  const totalCount=history.reduce((total,round)=>total+round.results.length,0);
  $('history-count').textContent=totalCount;
  $('rollback-all').hidden=!history.length;
  if($('clear-history')) $('clear-history').hidden=!history.length;
  $('reset').hidden=!history.length&&!items.length;
  const list=$('history');list.replaceChildren();
  if(!history.length){const empty=document.createElement('p');empty.className='history-empty';empty.textContent='Belum ada pemenang. Nama mereka muncul di sini setelah kamu menekan “Simpan pemenang”.';list.append(empty);return;}
  const date=new Intl.DateTimeFormat('id-ID',{dateStyle:'medium',timeStyle:'short'});
  history.forEach((round,i)=>{
    const entry=document.createElement('article');entry.className='history-round';
    const header=document.createElement('div');header.className='history-round-heading';
    const titleGroup=document.createElement('div');
    const title=document.createElement('h3');title.textContent=`Putaran ${history.length-i}`;
    const time=document.createElement('time');time.dateTime=round.createdAt;time.textContent=`${date.format(new Date(round.createdAt))} · ${round.results.length} pemenang`;
    titleGroup.append(title,time);
    const roundRollback=document.createElement('button');roundRollback.className='text-button';roundRollback.type='button';
    roundRollback.title='Kembalikan seluruh pemenang di putaran ini ke undian';
    roundRollback.setAttribute('aria-label',`Kembalikan putaran ${history.length-i} ke undian`);
    roundRollback.textContent='Kembalikan ke undian';
    roundRollback.addEventListener('click',()=>rollback({roundId:round.id}).catch(showError));
    header.append(titleGroup,roundRollback);

    const names=document.createElement('div');names.className='history-items';
    round.results.forEach(name=>{
      const chip=document.createElement('div');chip.className='history-chip';
      const text=document.createElement('span');text.className='history-chip-name';text.textContent=name;text.title=name;
      const btn=document.createElement('button');btn.className='item-rollback-btn';btn.type='button';
      btn.setAttribute('aria-label',`Kembalikan ${name} ke undian`);
      btn.title=`Kembalikan ${name} ke undian (batal menang)`;
      btn.innerHTML='<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M7.5 4 3.5 8l4 4M4 8h8a4.5 4.5 0 0 1 0 9H8"/></svg>';
      btn.addEventListener('click',()=>rollback({roundId:round.id,item:name}).catch(showError));
      chip.append(text,btn);
      names.append(chip);
    });
    entry.append(header,names);list.append(entry);
  });
}
$('rollback-all').addEventListener('click',async()=>{
  if(isLocked()||!history.length)return;
  const total=history.reduce((sum,round)=>sum+round.results.length,0);
  const choice=await ask({title:'Kembalikan semua pemenang?',text:`${total} pemenang akan masuk lagi ke undian dan daftar pemenang dikosongkan.`,confirm:'Ya, kembalikan semua',alt:'Batal'});
  if(choice==='confirm')rollback({all:true}).catch(showError);
});

async function resetAll(){
  if(isLocked())return;
  const winners=history.reduce((sum,round)=>sum+round.results.length,0);
  const contents=[items.length&&`${items.length} kupon`,winners&&`${winners} pemenang`].filter(Boolean).join(' dan ');
  if(!contents)return;
  const choice=await ask({title:'Hapus semua data?',text:`${contents} akan dihapus dan tidak bisa dikembalikan.`,confirm:'Ya, hapus semua',alt:'Batal',danger:true});
  if(choice!=='confirm'||isLocked())return;
  saving=true;renderControls();
  try{
    const data=await api('reset',{revision});
    rotation=0;$('wheel').style.transform='rotate(0deg)';
    applyState(data);$('connection-error').hidden=true;
  }finally{
    saving=false;renderControls();
  }
  toggleEditor(false);
}
$('reset-all').addEventListener('click',()=>resetAll().catch(showError));

async function clearHistory(payload={all:true}){
  if(isLocked())throw new Error('Selesaikan hasil putaran terlebih dahulu.');
  if(!history.length)return;
  saving=true;renderControls();
  try{
    const data=await api('clear-history',{...payload,revision});
    applyState(data);$('connection-error').hidden=true;
  }finally{
    saving=false;renderControls();
  }
}

function showClearConfirm(){
  if(isLocked()) return;
  if(!history.length) return;
  const dialog=$('clear-confirm-dialog');
  if(dialog && typeof dialog.showModal==='function'){
    dialog.showModal();
    const cancelBtn=$('cancel-clear-btn');
    if(cancelBtn && typeof cancelBtn.focus==='function') cancelBtn.focus();
  } else {
    clearHistory({all:true}).catch(showError);
  }
}

function hideClearConfirm(){
  const dialog=$('clear-confirm-dialog');
  if(dialog && dialog.open && typeof dialog.close==='function'){
    dialog.close();
  }
}

if($('clear-history')) $('clear-history').addEventListener('click',()=>showClearConfirm());
if($('cancel-clear-btn')) $('cancel-clear-btn').addEventListener('click',()=>hideClearConfirm());
if($('do-clear-btn')) $('do-clear-btn').addEventListener('click',()=>{
  hideClearConfirm();
  clearHistory({all:true}).catch(showError);
});

const clearConfirmDialog=$('clear-confirm-dialog');
if(clearConfirmDialog){
  clearConfirmDialog.addEventListener('click',event=>{
    if(event.target===clearConfirmDialog) hideClearConfirm();
  });
  clearConfirmDialog.addEventListener('cancel',event=>{
    event.preventDefault();
    hideClearConfirm();
  });
}

function nameKey(name){return name.toLocaleLowerCase('id');}

function validateItems(lines){
  const unique=[];const seen=new Set();
  for(const line of lines){const name=line.trim();if(!name)continue;if(Array.from(name).length>80)throw new Error('Nama kupon/peserta maksimal 80 karakter.');const key=nameKey(name);if(!seen.has(key)){seen.add(key);unique.push(name);}}
  if(unique.length>MAX_ITEMS)throw new Error(`Daftar maksimal ${MAX_ITEMS} kupon. Pemenang tetap maksimal 10.`);
  return unique;
}

function parseRange(text){
  if(typeof text!=='string')return null;
  const trimmed=text.trim();
  const match=trimmed.match(/^([^\d]*?)(\d+)\s*(?:-|–|—|\.\.|\bto\b|\bsampai\b)\s*([^\d]*?)(\d+)([^\d]*)$/i);
  if(!match)return null;
  const [,prefix,startText,repeatedPrefix,endText,suffix]=match;
  // Awalan boleh ditulis ulang (A001-A200), asal sama di kedua sisi.
  if(repeatedPrefix&&nameKey(repeatedPrefix.trim())!==nameKey(prefix.trim()))return null;
  const start=parseInt(startText,10);
  const end=parseInt(endText,10);
  if(isNaN(start)||isNaN(end))return null;
  const count=Math.abs(end-start)+1;
  // Nol di depan dipertahankan: 001-200 menghasilkan 001, 002, … 200.
  const width=Math.max(0,...[startText,endText].filter(text=>text.length>1&&text.startsWith('0')).map(text=>text.length));
  const label=number=>`${prefix}${String(number).padStart(width,'0')}${suffix}`;
  return {start,end,count,label};
}

function generateRangeItems(range){
  if(range.count>MAX_ITEMS)throw new Error(`Rentang maksimal ${MAX_ITEMS} item (kamu meminta ${range.count} item).`);
  const list=[];
  const step=range.start<=range.end?1:-1;
  for(let i=range.start;step>0?i<=range.end:i>=range.end;i+=step){
    list.push(range.label(i));
  }
  return list;
}

function isDefaultItems(){
  return items.length===initialItems.length&&items.every((v,i)=>v===initialItems[i]);
}

function toggleEditor(open){
  if(isLocked())return;
  $('editor').hidden=!open;
  $('range-panel').hidden=true;
  $('item-list').hidden=open;
  $('add-form').hidden=open;
  $('edit-toggle').hidden=open;
  $('range-toggle').hidden=open;
  $('input-error').textContent='';
  $('edit-error').textContent='';
  $('range-hint').hidden=true;
  if(open){$('items-input').value=items.join('\n');$('items-input').focus();}
  renderControls();
}
$('edit-toggle').addEventListener('click',()=>toggleEditor(true));
$('cancel-edit').addEventListener('click',()=>toggleEditor(false));
$('save-items').addEventListener('click',async()=>{try{const next=validateItems($('items-input').value.split(/\r?\n/));if(await saveNewItems(next))toggleEditor(false);}catch(error){$('edit-error').textContent=error.message;}});

function updateRangeBadge(){
  const r=parseRange($('range-input').value);
  if(r){
    $('range-badge').textContent=`${r.count} kupon`;
    $('apply-range-replace').textContent=`Ganti semua (${r.count} kupon)`;
  }else{
    $('range-badge').textContent='Format salah';
    $('apply-range-replace').textContent='Ganti semua';
  }
}

function toggleRangePanel(open){
  if(isLocked())return;
  $('range-panel').hidden=!open;
  if(open){
    $('editor').hidden=true;
    $('item-list').hidden=false;
    $('add-form').hidden=false;
    $('range-error').textContent='';
    updateRangeBadge();
    $('range-input').focus();
  }
  renderControls();
}
$('range-toggle').addEventListener('click',()=>toggleRangePanel($('range-panel').hidden));
$('cancel-range').addEventListener('click',()=>toggleRangePanel(false));
$('range-input').addEventListener('input',updateRangeBadge);
document.querySelectorAll('.range-preset').forEach(btn=>{
  btn.addEventListener('click',()=>{
    if(isLocked())return;
    $('range-input').value=btn.dataset.range;
    document.querySelectorAll('.range-preset').forEach(b=>b.classList.toggle('active',b===btn));
    updateRangeBadge();
  });
});

$('apply-range-replace').addEventListener('click',async()=>{
  if(isLocked())return;
  try{
    $('range-error').textContent='';
    const r=parseRange($('range-input').value);
    if(!r)throw new Error('Gunakan format rentang angka, contoh: 1-200');
    const list=generateRangeItems(r);
    const validated=validateItems(list);
    if(await saveNewItems(validated))toggleRangePanel(false);
  }catch(err){$('range-error').textContent=err.message;}
});

$('apply-range-append').addEventListener('click',async()=>{
  if(isLocked())return;
  try{
    $('range-error').textContent='';
    const r=parseRange($('range-input').value);
    if(!r)throw new Error('Gunakan format rentang angka, contoh: 1-200');
    const list=generateRangeItems(r);
    const base=isDefaultItems()?[]:items;
    const validated=validateItems([...base,...list]);
    if(await saveNewItems(validated))toggleRangePanel(false);
  }catch(err){$('range-error').textContent=err.message;}
});

$('new-item').addEventListener('input',()=>{
  const val=$('new-item').value;
  const r=parseRange(val);
  if(r&&r.count>=2){
    $('range-hint-text').textContent=`${r.label(r.start)} – ${r.label(r.end)} (${r.count} kupon)`;
    $('range-hint').hidden=false;
  }else{
    $('range-hint').hidden=true;
  }
});

$('add-form').addEventListener('submit',async event=>{
  event.preventDefault();
  if(isLocked())return;
  const name=$('new-item').value.trim();
  $('input-error').textContent='';
  $('range-hint').hidden=true;
  if(!name){$('input-error').textContent='Tulis nomor kupon atau nama peserta terlebih dahulu.';return;}
  try{
    const r=parseRange(name);
    let next;
    if(r&&r.count>=2){
      const generated=generateRangeItems(r);
      const base=isDefaultItems()?[]:items;
      next=validateItems([...base,...generated]);
    }else{
      next=validateItems([...items,name]);
      if(next.length===items.length){$('input-error').textContent='Nomor kupon / peserta ini sudah terdaftar.';return;}
    }
    if(!await saveNewItems(next))return;
    $('new-item').value='';
    $('new-item').focus();
    $('item-list').scrollTop=$('item-list').scrollHeight;
  }catch(error){$('input-error').textContent=error.message;}
});

function randomInt(max){
  const buffer=new Uint32Array(1);const limit=Math.floor(4294967296/max)*max;
  do{crypto.getRandomValues(buffer);}while(buffer[0]>=limit);
  return buffer[0]%max;
}
function setBusy(value){spinning=value;document.body.classList.toggle('busy',value);renderControls();}
async function animateTo(index,first){
  const target=(360-index*(360/items.length))%360;
  const delta=(target-(rotation%360)+360)%360;
  const next=rotation+(first?5:3)*360+delta;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const duration=reduced?60:first?3250:1150;
  const wheel=$('wheel');
  const ticker = startTicker(wheel, matrix => Math.floor(Math.atan2(matrix.b, matrix.a) * 180 / Math.PI / 9));
  try {
    if(typeof wheel.animate==='function'){
      const animation=wheel.animate([{transform:`rotate(${rotation}deg)`},{transform:`rotate(${next}deg)`}],{duration,easing:'cubic-bezier(.14,.78,.18,1)',fill:'forwards'});
      await animation.finished;
      rotation=next%360;wheel.style.transform=`rotate(${rotation}deg)`;animation.cancel();
    }else{
      const start=performance.now();const from=rotation;
      await new Promise(resolve=>{function frame(time){const progress=Math.min(1,(time-start)/duration);wheel.style.transform=`rotate(${from+(next-from)*(1-Math.pow(1-progress,4))}deg)`;if(progress<1)requestAnimationFrame(frame);else resolve();}requestAnimationFrame(frame);});
      rotation=next%360;wheel.style.transform=`rotate(${rotation}deg)`;
    }
  } finally {
    ticker.stop();
    playWinnerBell();
  }
}
function revealResult(name,index){
  const winner=document.createElement('div');winner.className='winner-name';winner.textContent=name;winner.style.setProperty('--i',index);$('dialog-results').append(winner);
}
// Cari ukuran huruf terbesar yang membuat semua nama pemenang muat di layar.
function fitWinners(){
  const box=$('dialog-results');if(!box.clientHeight)return;
  let low=20,high=Math.round(box.clientHeight*.92);
  box.style.overflowWrap='normal';
  while(low<high){
    const size=Math.ceil((low+high)/2);box.style.fontSize=`${size}px`;
    if(box.scrollHeight<=box.clientHeight&&box.scrollWidth<=box.clientWidth)low=size;else high=size-1;
  }
  box.style.fontSize=`${low}px`;box.style.overflowWrap='anywhere';
}
addEventListener('resize',()=>{if($('result-dialog').open)fitWinners();});
document.fonts?.ready?.then(()=>{if($('result-dialog').open)fitWinners();});
const CONFETTI_COLORS=['#12736c','#b92812','#fff1d0','#1e4e8c'];
function celebrate(){
  play(soundFanfare);
  const layer=$('confetti');layer.replaceChildren();
  // Jatuh lalu menetap di tepi layar supaya tidak menutupi nama dan tombol.
  for(let i=0;i<64;i++){
    const side=i%2?randomInt(15):85+randomInt(14);
    const piece=document.createElement('i');
    for(const [name,value] of [['--x',`${side}%`],['--y',`${2+randomInt(94)}%`],['--w',`${16+randomInt(3)*6}px`],['--r',`${randomInt(180)}deg`],['--c',CONFETTI_COLORS[randomInt(4)]],['--delay',`${randomInt(700)}ms`],['--drift',`${randomInt(160)-80}px`]])piece.style.setProperty(name,value);
    layer.append(piece);
  }
}
function showRound(){
  if(!pendingRound)return;
  $('dialog-results').replaceChildren();
  const total=pendingRound.results.length;
  $('dialog-heading').textContent=total===1?'Selamat, kamu menang!':`Selamat untuk ${total} pemenang!`;
  $('confetti').replaceChildren();
  $('dialog-results').classList.toggle('many',total>1);
  pendingRound.results.forEach((result,i)=>revealResult(result.name,i));
  $('dialog-error').textContent='';
  const dialog=$('result-dialog');if(!dialog.open)dialog.showModal();
  fitWinners();
  renderControls();
}
function setResultButtons(disabled){for(const id of ['close-results','discard-results'])$(id).disabled=disabled;}
function focusAfterRound(){if(!$('result-dialog').open)($('spin-button').disabled?$('new-item'):$('spin-button')).focus();}
async function closeResults(){
  if(saving)return;
  if(!pendingRound)throw new Error('Tidak ada pemenang yang perlu disimpan.');
  saving=true;renderControls();setResultButtons(true);$('close-results').textContent='Menyimpan…';$('dialog-error').textContent='';
  try{
    const data=await api('close',{roundId:pendingRound.id});
    applyState(data);rotation=0;$('wheel').style.transform='rotate(0deg)';
    $('result-dialog').close();$('connection-error').hidden=true;
    return {remaining:[...items],historyCount:history.length};
  }catch(error){$('dialog-error').textContent=error.message;throw error;}
  finally{saving=false;setResultButtons(false);$('close-results').textContent='Simpan pemenang';renderControls();focusAfterRound();}
}
// Batalkan hasil: tidak ada yang tercatat menang dan semua kupon tetap di undian.
async function discardResults(){
  if(saving)return;
  if(!pendingRound)throw new Error('Tidak ada hasil yang perlu dibatalkan.');
  saving=true;renderControls();setResultButtons(true);$('dialog-error').textContent='';
  try{
    applyState(await api('cancel',{roundId:pendingRound.id}));
    $('result-dialog').close();$('connection-error').hidden=true;
    return {remaining:[...items],historyCount:history.length};
  }catch(error){$('dialog-error').textContent=error.message;throw error;}
  finally{saving=false;setResultButtons(false);renderControls();focusAfterRound();}
}
$('discard-results').addEventListener('click',async()=>{
  if(saving||!pendingRound)return;
  const choice=await ask({title:'Batalkan hasil ini?',text:'Tidak ada pemenang yang dicatat dan semua kupon tetap ikut undian. Hasil yang dibatalkan tidak bisa dilihat lagi.',confirm:'Ya, batalkan hasil',alt:'Kembali'});
  if(choice==='confirm')discardResults().catch(()=>{});
});
const dismissResults=()=>closeResults().catch(()=>{});
$('close-results').addEventListener('click',dismissResults);
$('result-dialog').addEventListener('cancel',event=>{
  event.preventDefault();
  // Browser bisa meneruskan satu Esc ke dua dialog bertumpuk; Esc untuk konfirmasi tidak boleh ikut menyimpan pemenang.
  if(askJustCancelled){setTimeout(()=>{if(pendingRound)showRound();},0);return;}
  dismissResults();
});
async function spin(){
  if(isLocked())throw new Error('Tunggu hingga undian selesai atau simpan pemenang sebelumnya.');
  if(!$('editor').hidden)throw new Error('Simpan atau batalkan edit daftar kupon terlebih dahulu.');
  if(!$('range-panel').hidden)throw new Error('Terapkan atau batalkan pengaturan rentang nomor kupon terlebih dahulu.');
  if(items.length<count)throw new Error(`Butuh minimal ${count} kupon peserta untuk ${count} pemenang.`);
  setBusy(true);
  getAudioContext(); // Safari hanya mengizinkan suara kalau dibuka langsung saat tombol ditekan.
  let stopDrums=null;
  try{
    const data=await api('spin',{revision,requestId:crypto.randomUUID()});
    applyState(data);$('connection-error').hidden=true;
    const mode = getEffectiveMode();
    const others = pendingRound.results.length - 1;
    stopDrums = startDrumRoll(mode === 'slot' ? 2.3 + others * .45 : 3.25 + others * 1.15);
    if(mode === 'slot'){
      $('spin-status').textContent = 'Rol sedang berputar…';
      $('spin-label').textContent = 'Mengundi…';
      await animateSlotReels(pendingRound.results);
    } else {
      for(let i=0;i<pendingRound.results.length;i++){
        const total=pendingRound.results.length;$('spin-status').textContent=total===1?'Roda sedang berputar…':`Mengundi pemenang ${i+1} dari ${total}…`;
        $('spin-label').textContent=total===1?'Mengundi…':`Pemenang ${i+1} / ${total}`;
        await animateTo(pendingRound.results[i].index,i===0);
      }
    }
    showRound();celebrate();
    return {results:[...lastResults],count:lastResults.length,awaitingClose:true};
  }catch(error){showError(error);if(pendingRound)showRound();else await loadState();throw error;}
  finally{stopDrums?.();setBusy(false);}
}
$('spin-button').addEventListener('click',()=>spin().catch(showError));

// Expose the same actions to browsers that support WebMCP.
function registerWheelTools(){
  if(!document.modelContext?.registerTool)return;
  const lifecycle=new AbortController();
  const registry=[
    {name:'read_wheel',title:'Baca roda pilihan',description:'Baca item roda yang tersisa, jumlah hasil, status pop-up, dan riwayat putaran tersimpan.',inputSchema:{type:'object',properties:{},additionalProperties:false},annotations:{readOnlyHint:true,untrustedContentHint:true},execute:()=>({items:[...items],count,spinning,loading,pendingRound,history})},
    {name:'configure_wheel',title:'Atur roda pilihan',description:'Simpan daftar item dan/atau jumlah hasil 1–10. Riwayat tetap tersimpan. Tidak memutar roda.',inputSchema:{type:'object',properties:{items:{type:'array',maxItems:MAX_ITEMS,items:{type:'string',maxLength:80}},count:{type:'integer',minimum:1,maximum:10}},additionalProperties:false},annotations:{readOnlyHint:false,untrustedContentHint:true},execute:async input=>{
      if(isLocked())throw new Error('Tunggu hingga selesai atau tutup hasil sebelumnya.');
      if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(key=>!['items','count'].includes(key)))throw new Error('Pengaturan tidak valid.');
      if(input.count!==undefined&&(!Number.isInteger(input.count)||input.count<1||input.count>10))throw new Error('Jumlah hasil harus bilangan bulat 1–10.');
      let next;if(input.items!==undefined){if(!Array.isArray(input.items)||input.items.length>MAX_ITEMS||input.items.some(item=>typeof item!=='string'))throw new Error('Daftar item tidak valid.');next=validateItems(input.items);}
      toggleEditor(false);toggleRangePanel(false);await configure({...next!==undefined?{items:next}:{},...input.count!==undefined?{count:input.count}:{}});
      return{items:[...items],count};
    }},
    {name:'rollback_wheel_history',title:'Kembalikan riwayat ke roda',description:'Mengembalikan item individu, putaran tertentu, atau seluruh riwayat kembali ke roda pilihan.',inputSchema:{type:'object',properties:{roundId:{type:'string'},item:{type:'string'},all:{type:'boolean'}},additionalProperties:false},annotations:{readOnlyHint:false,untrustedContentHint:true},execute:async input=>rollback(input)},
    {name:'clear_wheel_history',title:'Hapus riwayat pemenang',description:'Menghapus riwayat pemenang tanpa mengembalikan item ke roda undian.',inputSchema:{type:'object',properties:{roundId:{type:'string'},all:{type:'boolean'}},additionalProperties:false},annotations:{readOnlyHint:false,untrustedContentHint:true},execute:async input=>clearHistory(input||{all:true})},
    {name:'spin_wheel',title:'Putar roda',description:'Putar roda hingga seluruh hasil muncul bersama di pop-up. Item tetap di roda sampai pop-up ditutup.',inputSchema:{type:'object',properties:{},additionalProperties:false},annotations:{readOnlyHint:false,untrustedContentHint:true},execute:()=>spin()},
    {name:'set_fullscreen',title:'Atur layar penuh',description:'Aktifkan atau nonaktifkan mode layar penuh khusus spin arena.',inputSchema:{type:'object',properties:{active:{type:'boolean'}},additionalProperties:false},annotations:{readOnlyHint:false,untrustedContentHint:true},execute:async input=>{toggleFullscreen(input?.active);return{isFullscreen:isFullscreenActive};}},
    {name:'close_wheel_results',title:'Tutup hasil dan simpan riwayat',description:'Tutup pop-up hasil yang tampil, hapus semua item terpilih dari roda, dan simpan satu putaran ke riwayat.',inputSchema:{type:'object',properties:{},additionalProperties:false},annotations:{readOnlyHint:false,untrustedContentHint:true},execute:()=>closeResults()},
    {name:'discard_wheel_results',title:'Batalkan hasil putaran',description:'Batalkan hasil yang sedang tampil: tidak ada yang tercatat menang dan semua item tetap di roda.',inputSchema:{type:'object',properties:{},additionalProperties:false},annotations:{readOnlyHint:false,untrustedContentHint:true},execute:()=>discardResults()}
  ];
  for(const tool of registry){try{Promise.resolve(document.modelContext.registerTool(tool,{signal:lifecycle.signal})).catch(()=>{});}catch{}}
  addEventListener('pagehide',()=>lifecycle.abort(),{once:true});
}
drawRim();
refresh();
registerWheelTools();
loadState();
