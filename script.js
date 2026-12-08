// CONTROLLO CUFFIE MANUALE - FIX WHISPER WAKE
let cuffieCollegate = false;

function aggiornaStatoCuffie() {
  const el = document.getElementById('hpStatus');
  if (!el) return;
  if (cuffieCollegate) {
    el.className = 'headphone-status ok';
    el.innerHTML = '✅ Cuffie collegate - suonerà solo per te';
    el.style.borderColor = '#00ff88';
    el.style.color = '#00ff88';
  } else {
    el.className = 'headphone-status';
    el.innerHTML = '⚠️ Cuffie NON collegate - Tocca qui per dire che le hai messe';
    el.style.borderColor = '#ff5555';
    el.style.color = '#ff5555';
    el.style.cursor = 'pointer';
    el.onclick = () => {
      cuffieCollegate = !cuffieCollegate;
      aggiornaStatoCuffie();
    };
  }
}

// Controllo automatico quando cambi dispositivo
if (navigator.mediaDevices) {
  navigator.mediaDevices.addEventListener('devicechange', () => {
    // Safari non lo rileva bene, quindi chiediamo a te
    aggiornaStatoCuffie();
  });
}

// All'avvio, parte come NON collegate per sicurezza
document.addEventListener('DOMContentLoaded', aggiornaStatoCuffie);
setTimeout(aggiornaStatoCuffie, 500);
let alarms = JSON.parse(localStorage.getItem('svegliaCuffie') || '[]');
let headphonesConnected = false;
let audioCtx = null, myMusicURL = null;
let autoDetectAttivo = false;
let staSuonando = false;
const player = document.getElementById('player');
const DEFAULT_MUSIC = "https://cdn.pixabay.com/download/audio/2022/03/10/audio_2c8c7c2e2a.mp3?filename=clair-de-lune-debussy-ambient-piano-11679.mp3";
player.src = DEFAULT_MUSIC;

function save(){ localStorage.setItem('svegliaCuffie', JSON.stringify(alarms)); render(); }
function render(){
  const list = document.getElementById('alarmList');
  const empty = document.getElementById('emptyState');
  if(alarms.length===0){ list.innerHTML=''; empty.style.display='block'; return; }
  empty.style.display='none';
  list.innerHTML = alarms.map((a,i)=>{
    const daysTxt = a.days.length===7 ? 'Tutti i giorni' : a.days.map(d=>['Dom','Lun','Mar','Mer','Gio','Ven','Sab'][d]).join(' · ');
    return `<div class="alarm-card">
      <div class="alarm-left"><span class="alarm-name">${a.name}</span><span class="alarm-time">${a.time}</span><span class="alarm-days">${daysTxt} • 🎵 ${a.music}</span></div>
      <div class="alarm-right"><label class="switch"><input type="checkbox" ${a.on?'checked':''} onchange="toggleAlarm(${i},this.checked)"><span></span></label><button class="delete-btn" onclick="deleteAlarm(${i})">🗑️</button></div>
    </div>`;
  }).join('');
}
function toggleAlarm(i,v){ alarms[i].on=v; save(); }
function deleteAlarm(i){ if(confirm('Eliminare questa sveglia?')){ alarms.splice(i,1); save(); } }
function openAdd(){ document.getElementById('addModal').classList.remove('hidden'); }
function closeAdd(){ document.getElementById('addModal').classList.add('hidden'); }
function openSettings(){ document.getElementById('settingsPage').classList.remove('hidden'); }
function closeSettings(){ document.getElementById('settingsPage').classList.add('hidden'); }
function saveAlarm(){
  const name = document.getElementById('newName').value || 'Whisper Wake';
  const time = document.getElementById('newTime').value;
  const days = [...document.querySelectorAll('#addModal .day.active')].map(b=>parseInt(b.dataset.day));
  if(!time || days.length===0){ alert('Scegli ora e giorni'); return; }
  alarms.push({name, time, days, on:true, music: document.getElementById('musicName').innerText});
  save(); closeAdd();
}
document.querySelectorAll('#addModal .day').forEach(b=> b.onclick = ()=> b.classList.toggle('active'));

// CUFFIE AUTO
function updatePill(){
  const pill = document.getElementById('statusPill');
  if(!pill) return;
  pill.className = headphonesConnected ? 'pill on' : 'pill off';
  document.getElementById('statusDot').innerText = headphonesConnected ? '🟢' : '🔴';
  document.getElementById('statusText').innerText = headphonesConnected ? 'Cuffie collegate - suonerà solo per te' : 'Cuffie non collegate - non suonerà';
  const sim = document.getElementById('simCuffie');
  if(sim) sim.checked = headphonesConnected;
  if(!headphonesConnected) stopAlarm();
}
function setHeadphones(stato){
  if(stato !== headphonesConnected){
    headphonesConnected = stato;
    updatePill();
  }
}
async function autoDetect(){
  try{
    const devices = await navigator.mediaDevices.enumerateDevices();
    let found = false;
    for(let d of devices){
      if(d.kind === 'audiooutput'){
        let label = (d.label || '').toLowerCase();
        if(label.includes('bluetooth') || label.includes('airpods') || label.includes('headphone') || label.includes('cuffie') || label.includes('beats') || label.includes('sony') || label.includes('jbl') || label.includes('bose')){ found = true; }
        if(devices.filter(x=>x.kind==='audiooutput').length > 1 && label !== '' && label !== 'default'){ found = true; }
      }
    }
    if(found) setHeadphones(true);
  }catch(e){}
}
async function sbloccaRilevamento(){
  if(autoDetectAttivo) return;
  autoDetectAttivo = true;
  try{
    const stream = await navigator.mediaDevices.getUserMedia({audio:true});
    stream.getTracks().forEach(t=>t.stop());
    autoDetect();
  }catch(e){}
}
if(navigator.mediaDevices && navigator.mediaDevices.addEventListener){
  navigator.mediaDevices.addEventListener('devicechange', autoDetect);
}
setInterval(autoDetect, 2000);
document.addEventListener('click', sbloccaRilevamento, {once:true});
document.addEventListener('touchstart', sbloccaRilevamento, {once:true});
function updateSim(){ headphonesConnected = document.getElementById('simCuffie').checked; updatePill(); }

// MUSICA - SALVATA PER SEMPRE
function loadMyMusic(e){
  const f = e.target.files[0];
  if(!f) return;
  myMusicURL = URL.createObjectURL(f);
  player.src = myMusicURL;
  player.load();
  document.getElementById('musicName').innerText = "🎵 " + f.name + " (tua canzone)";
  salvaCanzoneNelTelefono(f);
  alert("Canzone caricata e salvata! ✅\n" + f.name + "\nOra è la tua canzone di default.");
}
function useDefault(){ myMusicURL=null; player.src=DEFAULT_MUSIC; document.getElementById('musicName').innerText='Musica Classica Rilassante'; try{ indexedDB.deleteDatabase('SvegliaCuffieDB'); }catch(e){} }
function setVolume(v){ player.volume=v/100; }
function salvaCanzoneNelTelefono(file){
  const reader = new FileReader();
  reader.onload = function(){
    try{
      const request = indexedDB.open('SvegliaCuffieDB', 1);
      request.onupgradeneeded = function(e){
        const db = e.target.result;
        if(!db.objectStoreNames.contains('musica')) db.createObjectStore('musica');
      };
      request.onsuccess = function(e){
        const db = e.target.result;
        const tx = db.transaction('musica', 'readwrite');
        tx.objectStore('musica').put(reader.result, 'canzoneDefault');
        tx.objectStore('musica').put(file.name, 'nomeCanzone');
      };
    }catch(err){}
  };
  reader.readAsDataURL(file);
}
function caricaCanzoneSalvata(){
  try{
    const request = indexedDB.open('SvegliaCuffieDB', 1);
    request.onsuccess = function(e){
      const db = e.target.result;
      if(!db.objectStoreNames.contains('musica')) return;
      const tx = db.transaction('musica', 'readonly');
      const store = tx.objectStore('musica');
      const getCanzone = store.get('canzoneDefault');
      const getNome = store.get('nomeCanzone');
      getCanzone.onsuccess = function(){
        if(getCanzone.result){ player.src = getCanzone.result; myMusicURL = getCanzone.result; }
      };
      getNome.onsuccess = function(){
        if(getNome.result){ document.getElementById('musicName').innerText = "🎵 " + getNome.result + " (salvata)"; }
      };
    };
  }catch(e){}
}

// AUDIO
function sbloccaAudio(){
  if(!audioCtx) audioCtx=new (window.AudioContext||window.webkitAudioContext)();
  if(audioCtx.state==='suspended') audioCtx.resume();
  sbloccaRilevamento();
}
function playSound(){
  sbloccaAudio();
  staSuonando = true;
  const bar = document.getElementById('stopBar');
  if(bar) bar.classList.remove('hidden');
  if(myMusicURL){ player.src=myMusicURL; player.play().catch(()=>{}); return; }
  const notes=[523.25,587.33,659.25,783.99,880,783.99,659.25,587.33]; let i=0;
  if(window.melodyTimer) clearInterval(window.melodyTimer);
  function playNote(){
    const o=audioCtx.createOscillator(), g=audioCtx.createGain();
    o.type='sine'; o.frequency.value=notes[i%notes.length];
    g.gain.setValueAtTime(0,audioCtx.currentTime);
    g.gain.linearRampToValueAtTime(0.3,audioCtx.currentTime+0.1);
    g.gain.exponentialRampToValueAtTime(0.001,audioCtx.currentTime+1.5);
    o.connect(g); g.connect(audioCtx.destination);
    o.start(); o.stop(audioCtx.currentTime+1.6); i++;
  }
  playNote(); window.melodyTimer=setInterval(playNote,1200);
}
function stopAlarm(){ player.pause(); player.currentTime=0; if(window.melodyTimer) clearInterval(window.melodyTimer); }
function fermaSvegliaOra(){
  stopAlarm();
  staSuonando = false;
  document.getElementById('stopBar').classList.add('hidden');
  alert("Sveglia fermata ✅ Buongiorno!");
}
if (!cuffieCollegate) {
  alert('⚠️ PRIMA COLLEGA LE CUFFIE!\n\nLe hai staccate, se faccio la prova ora suona dal telefono e sveglia tutti!\n\n1. Collega le cuffie\n2. Tocca il riquadro verde in alto\n3. Poi fai la prova');
  return;
}
function testNow(){
  sbloccaAudio();
  sbloccaRilevamento();
  if(!headphonesConnected){
    let ok = confirm("Hai le cuffie Bluetooth collegate ora?\nPremi OK se le hai, così la attivo da sola.");
    if(ok){ setHeadphones(true); } else { return; }
  }
  playSound();
}
setInterval(()=>{
  const now=new Date(); const hhmm=now.toTimeString().slice(0,5); const today=now.getDay();
  alarms.forEach(a=>{
    if(a.on && a.time===hhmm && a.days.includes(today)){
      if(headphonesConnected) playSound();
    }
  });
},1000);

render(); updatePill(); autoDetect(); caricaCanzoneSalvata();