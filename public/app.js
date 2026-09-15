'use strict';
const palette = ['#c9f587','#9dc462','#e5ebcb','#718b53','#b0cf90','#4b6941','#d8e6ac','#91b77a','#e7f6ca','#62834d'];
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

function drawWheel() {
  const wheel = $('wheel');
  wheel.replaceChildren();
  const n = items.length;
  wheel.setAttribute('aria-label', n <= 40 ? `Roda undian berisi ${n} kupon peserta: ${items.join(', ')}` : `Roda undian berisi ${n} kupon peserta`);
  if (!n) { const c = document.createElementNS(svgNS,'circle'); c.setAttribute('cx','250'); c.setAttribute('cy','250'); c.setAttribute('r','250'); c.setAttribute('fill','#29352b'); wheel.append(c); return; }
  const step = 360/n;
  const strokeWidth = n > 120 ? '0.3' : n > 60 ? '0.6' : '1.1';
  items.forEach((name,i) => {
    const start = (-90+i*step)*Math.PI/180;
    const end = (-90+(i+1)*step)*Math.PI/180;
    const segment = document.createElementNS(svgNS,n === 1 ? 'circle' : 'path');
    if (n===1) { segment.setAttribute('cx','250');segment.setAttribute('cy','250');segment.setAttribute('r','250'); }
    else segment.setAttribute('d', `M250 250 L${250+250*Math.cos(start)} ${250+250*Math.sin(start)} A250 250 0 ${step>180?1:0} 1 ${250+250*Math.cos(end)} ${250+250*Math.sin(end)} Z`);
    segment.setAttribute('fill',palette[i%palette.length]);
    segment.setAttribute('stroke','#1e2c1c');segment.setAttribute('stroke-width',strokeWidth);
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

  const pegCount = n <= 36 ? Math.max(12, n) : 24;
  const pegStep = 360 / pegCount;
  const rimPegsGroup = document.createElementNS(svgNS, 'g');
  rimPegsGroup.setAttribute('class', 'wheel-pegs');

  const rimCircle = document.createElementNS(svgNS, 'circle');
  rimCircle.setAttribute('cx', '250');
  rimCircle.setAttribute('cy', '250');
  rimCircle.setAttribute('r', '244');
  rimCircle.setAttribute('fill', 'none');
  rimCircle.setAttribute('stroke', '#111912');
  rimCircle.setAttribute('stroke-width', '4');
  rimPegsGroup.append(rimCircle);

  for (let p = 0; p < pegCount; p++) {
    const angle = (-90 + p * pegStep) * Math.PI / 180;
    const px = 250 + 242 * Math.cos(angle);
    const py = 250 + 242 * Math.sin(angle);
    const peg = document.createElementNS(svgNS, 'circle');
    peg.setAttribute('cx', px.toFixed(1));
    peg.setAttribute('cy', py.toFixed(1));
    peg.setAttribute('r', '3.5');
    peg.setAttribute('fill', p % 4 === 0 ? '#c7f780' : '#f0f4ea');
    peg.setAttribute('stroke', '#162013');
    peg.setAttribute('stroke-width', '1.2');
    rimPegsGroup.append(peg);
  }

  const hubGroup = document.createElementNS(svgNS, 'g');
  hubGroup.setAttribute('class', 'wheel-hub-accents');
  const hubCircle = document.createElementNS(svgNS, 'circle');
  hubCircle.setAttribute('cx', '250');
  hubCircle.setAttribute('cy', '250');
  hubCircle.setAttribute('r', '76');
  hubCircle.setAttribute('fill', 'none');
  hubCircle.setAttribute('stroke', '#182315');
  hubCircle.setAttribute('stroke-width', '4');
  hubGroup.append(hubCircle);

  for (let h = 0; h < 8; h++) {
    const hAngle = (-90 + h * 45) * Math.PI / 180;
    const hx = 250 + 76 * Math.cos(hAngle);
    const hy = 250 + 76 * Math.sin(hAngle);
    const hDot = document.createElementNS(svgNS, 'circle');
    hDot.setAttribute('cx', hx.toFixed(1));
    hDot.setAttribute('cy', hy.toFixed(1));
    hDot.setAttribute('r', '3');
    hDot.setAttribute('fill', h % 2 === 0 ? '#c7f780' : '#889f78');
    hubGroup.append(hDot);
  }

  wheel.append(rimPegsGroup, hubGroup);
}

function renderItems() {
  $('item-list').replaceChildren();
  items.forEach((name,i) => {
    const row = document.createElement('div');row.className='item-row';
    const dot = document.createElement('span');dot.className='item-dot';dot.style.background=palette[i%10];
    const text=document.createElement('span');text.className='item-name';text.textContent=name;text.title=name;
    const number=document.createElement('span');number.className='item-index';number.textContent=String(i+1).padStart(2,'0');
    const remove=document.createElement('button');remove.className='remove-item';remove.textContent='×';remove.setAttribute('aria-label',`Hapus ${name}`);remove.addEventListener('click',()=>{if(isLocked())return;updateItems(items.filter((_,index)=>index!==i)).catch(showError);});
    row.append(dot,text,number,remove);$('item-list').append(row);
  });
  if(!items.length){const p=document.createElement('p');p.className='field-note';p.textContent='Daftar kupon masih kosong. Tambahkan kupon pertamamu atau buat rentang angka.';$('item-list').append(p);}
  $('list-count').textContent=items.length;
  $('wheel-count').textContent=`${items.length} kupon`;
}

function isLocked(){return loading||saving||spinning||Boolean(pendingRound);}

let userManualMode = null;
function getEffectiveMode(){
  return userManualMode || (items.length > 50 ? 'slot' : 'wheel');
}

function renderSlotReels(){
  const container = $('slot-reels');
  if(!container) return;
  container.replaceChildren();
  const reelCount = Math.min(count, Math.max(1, items.length));
  container.className = `slot-reels count-${reelCount > 3 ? 'many' : reelCount}`;

  for(let r = 0; r < reelCount; r++){
    const reel = document.createElement('div');
    reel.className = `slot-reel${reelCount === 1 ? ' single' : ''}`;
    reel.dataset.reelIndex = String(r);

    const strip = document.createElement('div');
    strip.className = 'slot-reel-strip';

    const centerIdx = items.length ? (r % items.length) : 0;
    const topIdx = items.length ? (centerIdx - 1 + items.length) % items.length : 0;
    const bottomIdx = items.length ? (centerIdx + 1) % items.length : 0;

    const displayItems = [
      items[topIdx] || '—',
      items[centerIdx] || (items.length ? items[0] : '—'),
      items[bottomIdx] || '—'
    ];

    displayItems.forEach((name, idx) => {
      const itemDiv = document.createElement('div');
      itemDiv.className = `slot-reel-item${idx === 1 ? ' locked' : ''}`;
      itemDiv.textContent = name;
      strip.append(itemDiv);
    });

    reel.append(strip);
    container.append(reel);
  }
}

async function animateSlotReels(results){
  const container = $('slot-reels');
  if(!container) return;
  const reels = Array.from(container.querySelectorAll('.slot-reel'));
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ITEM_HEIGHT = 72;
  const maxDur = reduced ? 60 : (2300 + (reels.length - 1) * 450);
  const ticker = startSlotTicker(maxDur);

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
    rollItems.forEach(name => {
      const itemDiv = document.createElement('div');
      itemDiv.className = 'slot-reel-item';
      itemDiv.textContent = name;
      strip.append(itemDiv);
    });

    const sampleItem = strip.querySelector?.('.slot-reel-item') || strip.children?.[0];
    const itemHeight = (sampleItem && sampleItem.offsetHeight) ? sampleItem.offsetHeight : (isFullscreenActive ? 90 : 72);
    const targetY = -(rollLength - 2 - 1) * itemHeight;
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
        strip.style.transform = `translateY(${targetY}px)`;
        const targetEl = strip.children[rollLength - 2];
        if(targetEl) targetEl.classList.add('locked');
        anim.cancel();
        playRatchetClick(true);
      });
    } else {
      strip.style.transform = `translateY(${targetY}px)`;
      const targetEl = strip.children[rollLength - 2];
      if(targetEl) targetEl.classList.add('locked');
      playRatchetClick(true);
      return Promise.resolve();
    }
  });

  await Promise.all(reelAnimations);
  ticker.stop();
}

function renderControls() {
  const locked=isLocked();
  document.querySelectorAll('.settings-panel button,.settings-panel input,.settings-panel textarea').forEach(el=>{el.disabled=locked;});
  document.querySelectorAll('[data-count]').forEach(button=>{const selected=Number(button.dataset.count)===count;button.classList.toggle('active',selected);button.setAttribute('aria-pressed',String(selected));});
  document.querySelectorAll('[data-fs-count]').forEach(button=>{const selected=Number(button.dataset.fsCount)===count;button.classList.toggle('active',selected);button.setAttribute('aria-pressed',String(selected));});
  $('mode-wheel').disabled = locked;
  $('mode-slot').disabled = locked;
  $('fullscreen-toggle').disabled = locked;
  $('exit-fullscreen').disabled = locked;
  const fsText = $('fullscreen-text');
  if(fsText) fsText.textContent = isFullscreenActive ? 'Keluar' : 'Layar penuh';
  $('result-count').value=count;
  const unavailable=items.length<count;
  const isEditing=!$('editor').hidden||!$('range-panel').hidden;
  $('spin-button').disabled=locked||unavailable||isEditing;
  $('decrease').disabled=locked||count<=1;$('increase').disabled=locked||count>=10;
  $('spin-note').textContent=`${count} pemenang hadiah · tanpa pengulangan`;
  $('rollback-all').disabled=locked||!history.length;
  if($('clear-history')) $('clear-history').disabled=locked||!history.length;
  const isSlot = getEffectiveMode() === 'slot';
  if(!spinning){
    $('spin-label').textContent=loading?'Memuat kupon…':saving?'Menyimpan…':isSlot?'Putar rol kupon sekarang':'Putar undian sekarang';
    $('spin-status').textContent=loading?'Memuat daftar kupon peserta…':pendingRound?'Tutup pop-up pemenang untuk melanjutkan undian.':!$('editor').hidden?'Simpan daftar kupon untuk mulai mengundi.':!$('range-panel').hidden?'Terapkan rentang kupon untuk mulai mengundi.':!items.length?'Semua kupon peserta sudah menang! Tambahkan kupon baru untuk mengundi lagi.':unavailable?`Tambahkan ${count-items.length} kupon peserta lagi atau kurangi jumlah pemenang.`:'Semua nomor kupon & peserta memiliki peluang menang yang sama.';
  }
}

let isFullscreenActive = false;
function toggleFullscreen(force){
  isFullscreenActive = typeof force === 'boolean' ? force : !isFullscreenActive;
  if(document.body?.classList?.toggle){
    document.body.classList.toggle('is-fullscreen', isFullscreenActive);
  }
  const fsText = $('fullscreen-text');
  if(fsText) fsText.textContent = isFullscreenActive ? 'Keluar' : 'Layar penuh';
  const exitBtn = $('exit-fullscreen');
  if(exitBtn) exitBtn.hidden = !isFullscreenActive;
  const fsCountGroup = $('fs-count-group');
  if(fsCountGroup) fsCountGroup.hidden = !isFullscreenActive;
  const kbdHint = $('spin-kbd-hint');
  if(kbdHint) kbdHint.hidden = !isFullscreenActive;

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
$('exit-fullscreen').addEventListener('click', () => toggleFullscreen(false));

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

// Sound & Web Audio System
let soundEnabled = true;
try {
  if(typeof localStorage !== 'undefined'){
    soundEnabled = localStorage.getItem('putar_sound_enabled') !== 'false';
  }
} catch(e) {}

let audioCtx = null;
function getAudioContext(){
  if(!soundEnabled) return null;
  try {
    const AudioContextClass = typeof window !== 'undefined' ? (window.AudioContext || window.webkitAudioContext) : null;
    if(!AudioContextClass) return null;
    if(!audioCtx){
      audioCtx = new AudioContextClass();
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
  const btn = $('sound-toggle');
  const icon = $('sound-icon');
  const text = $('sound-text');
  if(!btn) return;
  if(icon) icon.textContent = soundEnabled ? '🔊' : '🔇';
  if(text) text.textContent = soundEnabled ? 'Suara' : 'Hening';
  btn.classList.toggle('is-muted', !soundEnabled);
  btn.setAttribute('aria-pressed', String(soundEnabled));
  btn.title = soundEnabled ? 'Suara efek aktif (Klik untuk membisukan)' : 'Suara dibisukan (Klik untuk membunyikan)';
}

function toggleSound(force){
  soundEnabled = typeof force === 'boolean' ? force : !soundEnabled;
  try {
    if(typeof localStorage !== 'undefined'){
      localStorage.setItem('putar_sound_enabled', String(soundEnabled));
    }
  } catch(e) {}
  updateSoundUI();
  if(soundEnabled){
    getAudioContext();
    playTick(600, 0.02, 0.15);
  }
}

if($('sound-toggle')){
  $('sound-toggle').addEventListener('click', () => toggleSound());
  updateSoundUI();
}

// High quality procedural audio synthesizers
function playRatchetClick(isFinal = false){
  const ctx = getAudioContext();
  if(!ctx) return;
  try {
    const now = ctx.currentTime;
    
    // 1. Transient click/snap (burst of shaped white noise)
    const bufLen = Math.floor(ctx.sampleRate * (isFinal ? 0.024 : 0.012));
    const noiseBuf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for(let i = 0; i < bufLen; i++){
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufLen * 0.35));
    }
    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = noiseBuf;
    const bandpass = ctx.createBiquadFilter();
    bandpass.type = 'bandpass';
    bandpass.frequency.setValueAtTime(isFinal ? 3400 : (2200 + Math.random() * 500), now);
    bandpass.Q.setValueAtTime(2.2, now);
    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(isFinal ? 0.28 : 0.16, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + (isFinal ? 0.024 : 0.012));
    noiseSrc.connect(bandpass);
    bandpass.connect(noiseGain);
    noiseGain.connect(ctx.destination);
    noiseSrc.start(now);

    // 2. Resonant wooden wheel body thump
    const bodyOsc = ctx.createOscillator();
    const bodyGain = ctx.createGain();
    bodyOsc.type = 'triangle';
    const startFreq = isFinal ? 380 : (280 + Math.random() * 40);
    bodyOsc.frequency.setValueAtTime(startFreq, now);
    bodyOsc.frequency.exponentialRampToValueAtTime(65, now + (isFinal ? 0.035 : 0.018));
    bodyGain.gain.setValueAtTime(isFinal ? 0.22 : 0.14, now);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, now + (isFinal ? 0.035 : 0.018));
    bodyOsc.connect(bodyGain);
    bodyGain.connect(ctx.destination);
    bodyOsc.start(now);
    bodyOsc.stop(now + (isFinal ? 0.04 : 0.02));

    // 3. If final stop: add a bright crystal bell chime (winner locked!)
    if(isFinal){
      const chimeOsc = ctx.createOscillator();
      const chimeGain = ctx.createGain();
      chimeOsc.type = 'sine';
      chimeOsc.frequency.setValueAtTime(1174.66, now);
      chimeGain.gain.setValueAtTime(0.20, now);
      chimeGain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
      chimeOsc.connect(chimeGain);
      chimeGain.connect(ctx.destination);
      chimeOsc.start(now);
      chimeOsc.stop(now + 0.35);
    }
  } catch(e) {}
}

function playTick(freq = 520, duration = 0.016, volume = 0.12){
  playRatchetClick(false);
}

function playFanfare(){
  const ctx = getAudioContext();
  if(!ctx) return;
  try {
    const now = ctx.currentTime;

    // 1. Confetti Cannon Pop (Low punch + airy explosion)
    const kickOsc = ctx.createOscillator();
    const kickGain = ctx.createGain();
    kickOsc.type = 'sine';
    kickOsc.frequency.setValueAtTime(160, now);
    kickOsc.frequency.exponentialRampToValueAtTime(36, now + 0.12);
    kickGain.gain.setValueAtTime(0.35, now);
    kickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    kickOsc.connect(kickGain);
    kickGain.connect(ctx.destination);
    kickOsc.start(now);
    kickOsc.stop(now + 0.15);

    const popLen = Math.floor(ctx.sampleRate * 0.08);
    const popBuf = ctx.createBuffer(1, popLen, ctx.sampleRate);
    const pData = popBuf.getChannelData(0);
    for(let i = 0; i < popLen; i++){
      pData[i] = (Math.random() * 2 - 1) * Math.exp(-i / (popLen * 0.25));
    }
    const popSrc = ctx.createBufferSource();
    popSrc.buffer = popBuf;
    const popFilter = ctx.createBiquadFilter();
    popFilter.type = 'highpass';
    popFilter.frequency.setValueAtTime(1800, now);
    const popGain = ctx.createGain();
    popGain.gain.setValueAtTime(0.22, now);
    popGain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    popSrc.connect(popFilter);
    popFilter.connect(popGain);
    popGain.connect(ctx.destination);
    popSrc.start(now);

    // 2. Celebratory Brass / Chime Chords
    const chords = [
      { time: 0.05, dur: 0.16, notes: [392.00, 587.33] },
      { time: 0.22, dur: 0.18, notes: [523.25, 659.25, 783.99] },
      { time: 0.42, dur: 1.35, notes: [392.00, 523.25, 659.25, 783.99, 1046.50] }
    ];

    chords.forEach(chord => {
      chord.notes.forEach(freq => {
        [-4, 4].forEach(detune => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          const filter = ctx.createBiquadFilter();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(freq, now + chord.time);
          osc.detune.setValueAtTime(detune, now + chord.time);

          filter.type = 'lowpass';
          filter.frequency.setValueAtTime(2800, now + chord.time);

          const peakVol = chord.dur > 1 ? 0.09 : 0.07;
          gain.gain.setValueAtTime(0.001, now + chord.time);
          gain.gain.linearRampToValueAtTime(peakVol, now + chord.time + 0.025);
          gain.gain.exponentialRampToValueAtTime(0.0005, now + chord.time + chord.dur);

          osc.connect(filter);
          filter.connect(gain);
          gain.connect(ctx.destination);

          osc.start(now + chord.time);
          osc.stop(now + chord.time + chord.dur);
        });
      });
    });

    // 3. Shimmering Bell Sparkles on Grand Finale
    const sparkles = [
      { time: 0.48, freq: 1318.51 },
      { time: 0.58, freq: 1567.98 },
      { time: 0.68, freq: 2093.00 },
      { time: 0.82, freq: 2637.02 }
    ];
    sparkles.forEach(s => {
      const sOsc = ctx.createOscillator();
      const sGain = ctx.createGain();
      sOsc.type = 'sine';
      sOsc.frequency.setValueAtTime(s.freq, now + s.time);
      sGain.gain.setValueAtTime(0.001, now + s.time);
      sGain.gain.linearRampToValueAtTime(0.08, now + s.time + 0.015);
      sGain.gain.exponentialRampToValueAtTime(0.0005, now + s.time + 0.45);
      sOsc.connect(sGain);
      sGain.connect(ctx.destination);
      sOsc.start(now + s.time);
      sOsc.stop(now + s.time + 0.45);
    });
  } catch(e) {}
}

function startWheelTicker(duration){
  if(!soundEnabled || typeof performance === 'undefined' || typeof requestAnimationFrame !== 'function'){
    return { stop: ()=>{} };
  }
  let isRunning = true;
  const startTime = performance.now();
  let lastTickTime = 0;
  let nextGap = 32;

  function step(now){
    if(!isRunning) return;
    const elapsed = now - startTime;
    const progress = Math.min(1, elapsed / duration);
    if(progress >= 1) return;

    if(now - lastTickTime >= nextGap){
      lastTickTime = now;
      playRatchetClick(false);
      nextGap = 32 + Math.pow(progress, 2.8) * 320;
    }
    requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
  return {
    stop: () => { isRunning = false; }
  };
}

function startSlotTicker(duration){
  if(!soundEnabled || typeof performance === 'undefined' || typeof requestAnimationFrame !== 'function'){
    return { stop: ()=>{} };
  }
  let isRunning = true;
  const startTime = performance.now();
  let lastTickTime = 0;
  const interval = 55;

  function step(now){
    if(!isRunning) return;
    const elapsed = now - startTime;
    if(elapsed >= duration) return;

    if(now - lastTickTime >= interval){
      lastTickTime = now;
      playRatchetClick(false);
    }
    requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
  return {
    stop: () => { isRunning = false; }
  };
}

function refresh(){
  const mode = getEffectiveMode();
  const isSlot = mode === 'slot';
  $('wheel-stage').hidden = isSlot;
  $('slot-stage').hidden = !isSlot;
  $('mode-wheel').classList.toggle('active', !isSlot);
  $('mode-wheel').setAttribute('aria-selected', String(!isSlot));
  $('mode-slot').classList.toggle('active', isSlot);
  $('mode-slot').setAttribute('aria-selected', String(isSlot));

  if(isSlot){
    renderSlotReels();
  } else {
    drawWheel();
  }
  renderItems();
  renderControls();
}
$('mode-wheel').addEventListener('click',()=>{if(isLocked())return;userManualMode='wheel';refresh();});
$('mode-slot').addEventListener('click',()=>{if(isLocked())return;userManualMode='slot';refresh();});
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
document.querySelectorAll('[data-fs-count]').forEach(button=>button.addEventListener('click',()=>setCount(button.dataset.fsCount).catch(showError)));
$('decrease').addEventListener('click',()=>setCount(count-1).catch(showError));
$('increase').addEventListener('click',()=>setCount(count+1).catch(showError));
$('result-count').addEventListener('change',event=>setCount(event.target.value).catch(showError));

async function updateItems(next){await configure({items:next});}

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

function renderHistory(){
  const totalCount=history.reduce((total,round)=>total+round.results.length,0);
  $('history-count').textContent=totalCount;
  $('rollback-all').hidden=!history.length;
  if($('clear-history')) $('clear-history').hidden=!history.length;
  const list=$('history');list.replaceChildren();
  if(!history.length){const empty=document.createElement('div');empty.className='empty-results';const p=document.createElement('p');p.textContent='Belum ada pemenang tercatat. Pemenang akan masuk ke sini setelah pop-up undian ditutup.';empty.append(p);list.append(empty);return;}
  const date=new Intl.DateTimeFormat('id-ID',{dateStyle:'medium',timeStyle:'short'});
  history.forEach((round,i)=>{
    const entry=document.createElement('article');entry.className='history-round';
    const header=document.createElement('div');header.className='history-round-heading';
    const titleGroup=document.createElement('div');
    const title=document.createElement('h3');title.textContent=`Tarikan Hadiah ${history.length-i}`;
    const time=document.createElement('time');time.dateTime=round.createdAt;time.textContent=`${date.format(new Date(round.createdAt))} · ${round.results.length} pemenang`;
    titleGroup.append(title,time);
    const roundRollback=document.createElement('button');roundRollback.className='round-rollback-btn';roundRollback.type='button';
    roundRollback.title='Kembalikan seluruh pemenang di putaran ini ke undian';
    roundRollback.setAttribute('aria-label',`Kembalikan putaran ${history.length-i} ke undian`);
    roundRollback.innerHTML='<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M7 6H3v4M3 6l4.5 4.5a6 6 0 1 0 1.2-6.5"/></svg> Kembalikan ke undian';
    roundRollback.addEventListener('click',()=>rollback({roundId:round.id}).catch(showError));
    header.append(titleGroup,roundRollback);

    const names=document.createElement('div');names.className='history-items';
    round.results.forEach(name=>{
      const chip=document.createElement('div');chip.className='history-chip';
      const text=document.createElement('span');text.className='history-chip-name';text.textContent=name;text.title=name;
      const btn=document.createElement('button');btn.className='item-rollback-btn';btn.type='button';
      btn.setAttribute('aria-label',`Kembalikan ${name} ke undian`);
      btn.title=`Kembalikan ${name} ke undian (batal menang)`;
      btn.innerHTML='<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M7 6H3v4M3 6l4.5 4.5a6 6 0 1 0 1.2-6.5"/></svg>';
      btn.addEventListener('click',()=>rollback({roundId:round.id,item:name}).catch(showError));
      chip.append(text,btn);
      names.append(chip);
    });
    entry.append(header,names);list.append(entry);
  });
}
$('rollback-all').addEventListener('click',()=>rollback({all:true}).catch(showError));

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

function validateItems(lines){
  const unique=[];const seen=new Set();
  for(const line of lines){const name=line.trim();if(!name)continue;if(Array.from(name).length>80)throw new Error('Nama kupon/peserta maksimal 80 karakter.');const key=name.toLocaleLowerCase('id');if(!seen.has(key)){seen.add(key);unique.push(name);}}
  if(unique.length>MAX_ITEMS)throw new Error(`Daftar maksimal ${MAX_ITEMS} kupon. Pemenang tetap maksimal 10.`);
  return unique;
}

function parseRange(text){
  if(typeof text!=='string')return null;
  const trimmed=text.trim();
  const match=trimmed.match(/^([^\d]*?)(\d+)\s*(?:-|–|—|\.\.|\bto\b|\bsampai\b)\s*(\d+)([^\d]*)$/i);
  if(!match)return null;
  const prefix=match[1];
  const start=parseInt(match[2],10);
  const end=parseInt(match[3],10);
  const suffix=match[4];
  if(isNaN(start)||isNaN(end))return null;
  const count=Math.abs(end-start)+1;
  return {prefix,start,end,suffix,count};
}

function generateRangeItems(range){
  if(range.count>MAX_ITEMS)throw new Error(`Rentang maksimal ${MAX_ITEMS} item (kamu meminta ${range.count} item).`);
  const list=[];
  const step=range.start<=range.end?1:-1;
  for(let i=range.start;step>0?i<=range.end:i>=range.end;i+=step){
    list.push(`${range.prefix}${i}${range.suffix}`);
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
$('save-items').addEventListener('click',async()=>{try{const next=validateItems($('items-input').value.split(/\r?\n/));await updateItems(next);toggleEditor(false);}catch(error){$('edit-error').textContent=error.message;}});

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
    await updateItems(validated);
    toggleRangePanel(false);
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
    await updateItems(validated);
    toggleRangePanel(false);
  }catch(err){$('range-error').textContent=err.message;}
});

$('new-item').addEventListener('input',()=>{
  const val=$('new-item').value;
  const r=parseRange(val);
  if(r&&r.count>=2){
    $('range-hint-text').textContent=`${r.prefix}${r.start}–${r.end}${r.suffix} (${r.count} kupon)`;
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
    await updateItems(next);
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
  const center=(index+.5)*(360/items.length);
  const target=(360-center)%360;
  const delta=(target-(rotation%360)+360)%360;
  const next=rotation+(first?5:3)*360+delta;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const duration=reduced?60:first?3250:1150;
  const wheel=$('wheel');
  const ticker = startWheelTicker(duration);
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
    playRatchetClick(true);
  }
}
function revealResult(name,index,color){
  const card=document.createElement('div');card.className='result-card';
  const number=document.createElement('span');number.className='result-number';const dot=document.createElement('span');dot.className='item-dot';dot.style.background=color;number.append(dot,document.createTextNode(`PEMENANG ${String(index+1).padStart(2,'0')}`));
  const title=document.createElement('strong');title.textContent=name;card.append(number,title);$('dialog-results').append(card);
}
function celebrate(){playFanfare();if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;const layer=$('confetti');layer.replaceChildren();for(let i=0;i<38;i++){const piece=document.createElement('i');piece.style.setProperty('--x',`${randomInt(100)}%`);piece.style.setProperty('--c',palette[i%10]);piece.style.setProperty('--delay',`${randomInt(450)}ms`);piece.style.setProperty('--drift',`${randomInt(160)-80}px`);layer.append(piece);}setTimeout(()=>layer.replaceChildren(),2400);}
function showRound(){
  if(!pendingRound)return;
  $('dialog-results').replaceChildren();
  $('dialog-heading').textContent=`${pendingRound.results.length} Pemenang Hadiah! 🎉`;
  pendingRound.results.forEach((result,i)=>revealResult(result.name,i,palette[result.index%10]));
  $('dialog-error').textContent='';
  const dialog=$('result-dialog');if(!dialog.open)dialog.showModal();
  renderControls();
}
async function closeResults(){
  if(saving)return;
  if(!pendingRound)throw new Error('Tidak ada pemenang yang perlu disimpan.');
  saving=true;renderControls();$('close-results').disabled=true;$('close-result-x').disabled=true;$('close-results').textContent='Menyimpan pemenang…';$('dialog-error').textContent='';
  try{
    const data=await api('close',{roundId:pendingRound.id});
    applyState(data);rotation=0;$('wheel').style.transform='rotate(0deg)';
    $('result-dialog').close();$('connection-error').hidden=true;
    return {remaining:[...items],historyCount:history.length};
  }catch(error){$('dialog-error').textContent=error.message;throw error;}
  finally{saving=false;$('close-results').disabled=false;$('close-result-x').disabled=false;$('close-results').textContent='Simpan ke daftar pemenang';renderControls();if(!$('result-dialog').open)($('spin-button').disabled?$('new-item'):$('spin-button')).focus();}
}
const dismissResults=()=>closeResults().catch(()=>{});
$('close-results').addEventListener('click',dismissResults);
$('close-result-x').addEventListener('click',dismissResults);
$('result-dialog').addEventListener('cancel',event=>{event.preventDefault();dismissResults();});
$('result-dialog').addEventListener('click',event=>{if(event.target!==$('result-dialog'))return;const rect=event.target.getBoundingClientRect();if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)dismissResults();});
async function spin(){
  if(isLocked())throw new Error('Tunggu hingga undian selesai atau simpan pemenang sebelumnya.');
  if(!$('editor').hidden)throw new Error('Simpan atau batalkan edit daftar kupon terlebih dahulu.');
  if(!$('range-panel').hidden)throw new Error('Terapkan atau batalkan pengaturan rentang nomor kupon terlebih dahulu.');
  if(items.length<count)throw new Error(`Butuh minimal ${count} kupon peserta untuk ${count} pemenang.`);
  setBusy(true);
  try{
    const data=await api('spin',{revision,requestId:crypto.randomUUID()});
    applyState(data);$('connection-error').hidden=true;
    const mode = getEffectiveMode();
    if(mode === 'slot'){
      $('spin-status').textContent = 'Sedang mengundi pemenang doorprize…';
      $('spin-label').textContent = 'Mengundi pemenang…';
      await animateSlotReels(pendingRound.results);
    } else {
      for(let i=0;i<pendingRound.results.length;i++){
        $('spin-status').textContent=`Mengundi pemenang ${i+1} dari ${pendingRound.results.length}…`;
        $('spin-label').textContent=`Pemenang ${i+1} / ${pendingRound.results.length}`;
        await animateTo(pendingRound.results[i].index,i===0);
      }
    }
    showRound();celebrate();
    return {results:[...lastResults],count:lastResults.length,awaitingClose:true};
  }catch(error){showError(error);if(pendingRound)showRound();else await loadState();throw error;}
  finally{setBusy(false);}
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
    {name:'close_wheel_results',title:'Tutup hasil dan simpan riwayat',description:'Tutup pop-up hasil yang tampil, hapus semua item terpilih dari roda, dan simpan satu putaran ke riwayat.',inputSchema:{type:'object',properties:{},additionalProperties:false},annotations:{readOnlyHint:false,untrustedContentHint:true},execute:()=>closeResults()}
  ];
  for(const tool of registry){try{Promise.resolve(document.modelContext.registerTool(tool,{signal:lifecycle.signal})).catch(()=>{});}catch{}}
  addEventListener('pagehide',()=>lifecycle.abort(),{once:true});
}
refresh();
registerWheelTools();
loadState();
