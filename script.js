"use strict";

const KEY = "whisperWakeAlarms";
const $ = id => document.getElementById(id);
const player = $("player");
const DAYS = ["Dom","Lun","Mar","Mer","Gio","Ven","Sab"];
let alarms = load();
let audioUnlocked = false;
let ringing = false;
let lastMinute = "";

function load(){ try { const value=JSON.parse(localStorage.getItem(KEY)||"[]"); return Array.isArray(value)?value.filter(a=>a&&/^([01]\d|2[0-3]):[0-5]\d$/.test(a.time)&&Array.isArray(a.days)):[];} catch{return [];} }
function save(){ localStorage.setItem(KEY,JSON.stringify(alarms)); render(); }

function render(){
  const list=$("alarmList"); list.replaceChildren();
  $("alarmCount").textContent=`${alarms.filter(a=>a.on).length} attiv${alarms.filter(a=>a.on).length===1?"a":"e"}`;
  if(!alarms.length){ const empty=document.createElement("div"); empty.className="empty"; empty.innerHTML="<div>⏰</div><strong>Nessuna sveglia</strong><br><small>Premi + per crearne una</small>"; list.append(empty); }
  alarms.forEach((alarm,index)=>{
    const card=document.createElement("article");card.className="alarm-card";
    const left=document.createElement("div");left.className="alarm-info";
    left.innerHTML=`<span class="alarm-name"></span><strong class="alarm-time"></strong><span class="alarm-days"></span>`;
    left.querySelector(".alarm-name").textContent=alarm.name||"Sveglia";left.querySelector(".alarm-time").textContent=alarm.time;
    left.querySelector(".alarm-days").textContent=alarm.days.length===7?"Ogni giorno":alarm.days.slice().sort().map(d=>DAYS[d]).join(" · ");
    const actions=document.createElement("div");actions.className="alarm-actions";
    const toggle=document.createElement("button");toggle.type="button";toggle.className=`toggle ${alarm.on?"on":""}`;toggle.setAttribute("aria-label",`Attiva ${alarm.name}`);toggle.addEventListener("click",()=>{alarm.on=!alarm.on;save();});
    const del=document.createElement("button");del.type="button";del.className="delete-button";del.textContent="✕";del.setAttribute("aria-label",`Elimina ${alarm.name}`);del.addEventListener("click",()=>{if(confirm(`Eliminare “${alarm.name}”?`)){alarms.splice(index,1);save();}});
    actions.append(toggle,del);card.append(left,actions);list.append(card);
  });
  updateNext();
}

function updateNext(){
  if(!alarms.length){$("nextAlarm").textContent="Nessuna sveglia";return;}
  const now=new Date(),candidates=[];
  alarms.filter(a=>a.on).forEach(a=>{const [h,m]=a.time.split(":").map(Number);a.days.forEach(d=>{const date=new Date(now);let diff=(d-date.getDay()+7)%7;date.setDate(date.getDate()+diff);date.setHours(h,m,0,0);if(date<=now)date.setDate(date.getDate()+7);candidates.push({date,name:a.name,time:a.time});});});
  candidates.sort((a,b)=>a.date-b.date);$("nextAlarm").textContent=candidates.length?`${candidates[0].time} · ${candidates[0].name}`:"Sveglie disattive";
}

function openModal(id){$(id).classList.remove("hidden");}
function closeModal(id){$(id).classList.add("hidden");}

function setupDays(){
  const picker=$("dayPicker");[1,2,3,4,5,6,0].forEach(d=>{const b=document.createElement("button");b.type="button";b.className="day active";b.dataset.day=d;b.textContent=DAYS[d];b.addEventListener("click",()=>b.classList.toggle("active"));picker.append(b);});
}

function saveAlarm(event){event.preventDefault();const name=$("alarmName").value.trim().slice(0,50)||"Sveglia",time=$("alarmTime").value;const days=[...document.querySelectorAll(".day.active")].map(b=>Number(b.dataset.day));if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)||!days.length)return;alarms.push({name,time,days,on:true});save();closeModal("addModal");}

async function unlockAudio(){try{await player.play();player.pause();audioUnlocked=true;$("statusText").textContent="Audio pronto";}catch(e){$("statusText").textContent="Audio da attivare";}}

function ring(name){
  if(ringing)return;ringing=true;$("ringingName").textContent=name||"Buongiorno";$("ringing").classList.remove("hidden");
  const volume=Number($("volume").value)/100;player.volume=volume;
  player.play().catch(()=>{});
}
function stop(){ringing=false;player.pause();player.currentTime=0;$("ringing").classList.add("hidden");}

function checkAlarms(){
  const now=new Date(),key=`${now.getFullYear()}-${now.getMonth()}-${now.getDate()}-${now.getHours()}-${now.getMinutes()}`;if(key===lastMinute)return;
  const time=`${String(now.getHours()).padStart(2,"0")}:${String(now.getMinutes()).padStart(2,"0")}`;
  const alarm=alarms.find(a=>a.on&&a.time===time&&a.days.includes(now.getDay()));if(alarm){lastMinute=key;ring(alarm.name);}
}

function updateClock(){const now=new Date();$("clock").textContent=`${String(now.getHours()).padStart(2,"0")}:${String(now.getMinutes()).padStart(2,"0")}`;$("date").textContent=new Intl.DateTimeFormat("it-IT",{weekday:"long",day:"numeric",month:"long"}).format(now);}

document.addEventListener("click",e=>{const el=e.target.closest("[data-action]");if(!el)return;const actions={"open-settings":()=>openModal("settingsModal"),"close-settings":()=>closeModal("settingsModal"),"open-add":()=>openModal("addModal"),"enable-audio":unlockAudio,"stop":stop};actions[el.dataset.action]?.();});
$("alarmForm").addEventListener("submit",saveAlarm);$("musicFile").addEventListener("change",e=>{const file=e.target.files?.[0];if(!file)return;player.src=URL.createObjectURL(file);player.load();unlockAudio();});$("volume").addEventListener("input",e=>player.volume=Number(e.target.value)/100);
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")checkAlarms();});

setupDays();render();updateClock();setInterval(updateClock,1000);setInterval(checkAlarms,1000);player.volume=.7;
