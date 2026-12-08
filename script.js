"use strict";

const STORAGE_KEY = "svegliaCuffie";
const DB_NAME = "SvegliaCuffieDB";
const DEFAULT_MUSIC = "https://cdn.pixabay.com/download/audio/2022/03/10/audio_2c8c7c2e2a.mp3?filename=clair-de-lune-debussy-ambient-piano-11679.mp3";
const DAY_NAMES = ["Dom", "Lun", "Mar", "Mer", "Gio", "Ven", "Sab"];
const HEADPHONE_LABEL = /bluetooth|airpods|headphones?|cuffie|beats|sony|jbl|bose|earbuds?|earphones?|galaxy buds|pixel buds/i;
const player = document.getElementById("player");
let alarms = loadAlarms();
let headphonesConnected = false;
let manualHeadphonesEnabled = false;
let selectedOutputId = null;
let selectedOutputLabel = "";
let myMusicURL = null;
let audioCtx = null;
let staSuonando = false;
let lastMinuteTriggered = "";
let detectionInProgress = false;

function loadAlarms() {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    if (!Array.isArray(value)) return [];
    return value.filter(a => a && typeof a.time === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(a.time) && Array.isArray(a.days))
      .map(a => ({
        name: typeof a.name === "string" && a.name.trim() ? a.name.trim().slice(0, 60) : "Whisper Wake",
        time: a.time,
        days: [...new Set(a.days.filter(d => Number.isInteger(d) && d >= 0 && d <= 6))],
        on: a.on !== false,
        music: typeof a.music === "string" ? a.music.slice(0, 100) : "Musica predefinita"
      })).filter(a => a.days.length);
  } catch (_) { return []; }
}

function save() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(alarms)); }
  catch (_) { alert("Impossibile salvare le sveglie nel browser."); }
  render();
}

function render() {
  const list = document.getElementById("alarmList");
  document.getElementById("emptyState").classList.toggle("hidden", alarms.length > 0);
  list.replaceChildren();
  alarms.forEach((alarm, index) => {
    const card = document.createElement("div");
    card.className = "alarm-card";
    const left = document.createElement("div");
    left.className = "alarm-left";
    const name = document.createElement("span");
    name.className = "alarm-name";
    name.textContent = alarm.name;
    const time = document.createElement("span");
    time.className = "alarm-time";
    time.textContent = alarm.time;
    const days = document.createElement("span");
    days.className = "alarm-days";
    const dayText = alarm.days.length === 7 ? "Tutti i giorni" : alarm.days.slice().sort().map(d => DAY_NAMES[d]).join(" · ");
    days.textContent = `${dayText} • 🎵 ${alarm.music}`;
    left.append(name, time, days);

    const right = document.createElement("div");
    right.className = "alarm-right";
    const label = document.createElement("label");
    label.className = "switch";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = alarm.on;
    checkbox.setAttribute("aria-label", `Attiva ${alarm.name}`);
    checkbox.addEventListener("change", () => { alarm.on = checkbox.checked; save(); });
    label.append(checkbox, document.createElement("span"));
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "delete-btn";
    remove.textContent = "🗑️";
    remove.setAttribute("aria-label", `Elimina ${alarm.name}`);
    remove.addEventListener("click", () => {
      if (confirm(`Eliminare "${alarm.name}"?`)) { alarms.splice(index, 1); save(); }
    });
    right.append(label, remove);
    card.append(left, right);
    list.append(card);
  });
}

function openModal(id) { document.getElementById(id).classList.remove("hidden"); }
function closeModal(id) { document.getElementById(id).classList.add("hidden"); }

function saveAlarm() {
  const name = document.getElementById("newName").value.trim().slice(0, 60) || "Whisper Wake";
  const time = document.getElementById("newTime").value;
  const days = [...document.querySelectorAll("#dayPicker .day.active")].map(button => Number(button.dataset.day));
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time) || days.length === 0) {
    alert("Scegli un orario valido e almeno un giorno.");
    return;
  }
  alarms.push({ name, time, days, on: true, music: document.getElementById("musicName").textContent });
  save();
  closeModal("addModal");
}

function updatePill() {
  const pill = document.getElementById("statusPill");
  pill.className = headphonesConnected ? "pill on" : "pill off";
  document.getElementById("statusDot").textContent = headphonesConnected ? "🟢" : "🔴";
  document.getElementById("statusText").textContent = headphonesConnected
    ? `Cuffie attive${selectedOutputLabel ? `: ${selectedOutputLabel}` : " (modalità manuale)"}`
    : "Cuffie non rilevate";
  const manualButton = document.getElementById("manualHeadphonesButton");
  if (manualButton) {
    manualButton.setAttribute("aria-pressed", String(manualHeadphonesEnabled));
    manualButton.textContent = manualHeadphonesEnabled ? "🔴 Disattiva cuffie manualmente" : "🎧 Attiva cuffie manualmente";
  }
  if (!headphonesConnected) stopAlarm();
}

function setManualHeadphones() {
  manualHeadphonesEnabled = !manualHeadphonesEnabled;
  if (manualHeadphonesEnabled) {
    // In manual mode use the device's current default audio output. Browser APIs
    // do not expose Bluetooth connection status on every platform.
    selectedOutputId = null;
    selectedOutputLabel = "";
    headphonesConnected = true;
    unlockAudio();
  } else {
    headphonesConnected = false;
    selectedOutputId = null;
    selectedOutputLabel = "";
    stopAlarm();
  }
  updatePill();
  if (!manualHeadphonesEnabled) detectHeadphones();
}

async function routeAudioToSelectedOutput() {
  if (!selectedOutputId) return;
  try {
    if (typeof player.setSinkId === "function") await player.setSinkId(selectedOutputId);
    if (audioCtx && typeof audioCtx.setSinkId === "function") await audioCtx.setSinkId(selectedOutputId);
  } catch (error) { console.warn("Impossibile instradare l'audio verso l'uscita selezionata.", error); }
}

function setConnected(device) {
  manualHeadphonesEnabled = false;
  selectedOutputId = device.deviceId;
  selectedOutputLabel = device.label || "uscita selezionata";
  headphonesConnected = true;
  updatePill();
  routeAudioToSelectedOutput();
}

async function detectHeadphones() {
  // Do not let background polling undo an explicit manual activation.
  if (manualHeadphonesEnabled || detectionInProgress) return;
  const mediaDevices = navigator.mediaDevices;
  if (!mediaDevices?.enumerateDevices) return;
  detectionInProgress = true;
  try {
    const devices = await mediaDevices.enumerateDevices();
    const outputs = devices.filter(device => device.kind === "audiooutput");
    if (selectedOutputId) {
      const selected = outputs.find(device => device.deviceId === selectedOutputId);
      if (selected) {
        selectedOutputLabel = selected.label || selectedOutputLabel;
        headphonesConnected = true;
        updatePill();
        return;
      }
      selectedOutputId = null;
      selectedOutputLabel = "";
    }
    const candidate = outputs.find(device => device.deviceId && HEADPHONE_LABEL.test(device.label || ""));
    if (candidate) setConnected(candidate);
    else {
      headphonesConnected = false;
      updatePill();
    }
  } catch (error) {
    console.warn("Rilevamento delle uscite audio non disponibile.", error);
  } finally { detectionInProgress = false; }
}

async function chooseHeadphones() {
  const mediaDevices = navigator.mediaDevices;
  if (!mediaDevices || typeof mediaDevices.selectAudioOutput !== "function") {
    alert("Questo browser non supporta la selezione delle uscite audio. Puoi attivare manualmente le cuffie con il pulsante qui sopra; l'audio userà l'uscita predefinita del dispositivo.");
    return;
  }
  try {
    const device = await mediaDevices.selectAudioOutput();
    setConnected(device);
    await routeAudioToSelectedOutput();
  } catch (error) {
    if (error.name !== "NotAllowedError") console.error("Selezione uscita audio non riuscita:", error);
  }
}

function loadMyMusic(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  if (!file.type.startsWith("audio/") && !/\.(wav|mp3|m4a|aac|ogg)$/i.test(file.name)) {
    alert("Seleziona un file audio valido.");
    event.target.value = "";
    return;
  }
  if (myMusicURL?.startsWith("blob:")) URL.revokeObjectURL(myMusicURL);
  myMusicURL = URL.createObjectURL(file);
  player.src = myMusicURL;
  player.load();
  routeAudioToSelectedOutput();
  document.getElementById("musicName").textContent = `${file.name} (tua canzone)`;
  saveSongToBrowser(file);
}

function useDefault() {
  if (myMusicURL?.startsWith("blob:")) URL.revokeObjectURL(myMusicURL);
  myMusicURL = null;
  player.src = DEFAULT_MUSIC;
  player.load();
  routeAudioToSelectedOutput();
  document.getElementById("musicName").textContent = "Musica Classica Rilassante";
  if (window.indexedDB) indexedDB.deleteDatabase(DB_NAME);
}

function saveSongToBrowser(file) {
  if (!window.indexedDB) return;
  const reader = new FileReader();
  reader.onload = () => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = event => {
      if (!event.target.result.objectStoreNames.contains("musica")) event.target.result.createObjectStore("musica");
    };
    request.onsuccess = event => {
      const db = event.target.result;
      const tx = db.transaction("musica", "readwrite");
      tx.objectStore("musica").put(reader.result, "canzoneDefault");
      tx.objectStore("musica").put(file.name, "nomeCanzone");
      tx.oncomplete = () => db.close();
      tx.onerror = () => { db.close(); alert("Non è stato possibile salvare il file audio."); };
    };
  };
  reader.onerror = () => alert("Impossibile leggere il file selezionato.");
  reader.readAsDataURL(file);
}

function loadSavedSong() {
  if (!window.indexedDB) return;
  const request = indexedDB.open(DB_NAME, 1);
  request.onupgradeneeded = event => {
    if (!event.target.result.objectStoreNames.contains("musica")) event.target.result.createObjectStore("musica");
  };
  request.onsuccess = event => {
    const db = event.target.result;
    if (!db.objectStoreNames.contains("musica")) { db.close(); return; }
    const tx = db.transaction("musica", "readonly");
    const song = tx.objectStore("musica").get("canzoneDefault");
    const name = tx.objectStore("musica").get("nomeCanzone");
    song.onsuccess = () => { if (typeof song.result === "string") { myMusicURL = song.result; player.src = song.result; } };
    name.onsuccess = () => { if (typeof name.result === "string") document.getElementById("musicName").textContent = `${name.result} (salvata)`; };
    tx.oncomplete = () => { db.close(); routeAudioToSelectedOutput(); };
  };
}

function unlockAudio() {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!audioCtx && AudioContextClass) audioCtx = new AudioContextClass();
  if (audioCtx?.state === "suspended") audioCtx.resume().catch(() => {});
  routeAudioToSelectedOutput();
}

function playSound() {
  if (!headphonesConnected || staSuonando) return;
  unlockAudio();
  staSuonando = true;
  document.getElementById("stopBar").classList.remove("hidden");
  const volume = Number(document.getElementById("volume").value) / 100;
  if (myMusicURL) {
    player.volume = volume;
    routeAudioToSelectedOutput().then(() => player.play()).catch(() => stopAlarm());
    return;
  }
  if (!audioCtx) { stopAlarm(); return; }
  const notes = [523.25, 587.33, 659.25, 783.99, 880, 783.99, 659.25, 587.33];
  let index = 0;
  function playNote() {
    if (!headphonesConnected || !audioCtx) return;
    const oscillator = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    oscillator.type = "sine";
    oscillator.frequency.value = notes[index++ % notes.length];
    gain.gain.setValueAtTime(0, audioCtx.currentTime);
    gain.gain.linearRampToValueAtTime(0.3 * volume, audioCtx.currentTime + 0.1);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 1.5);
    oscillator.connect(gain);
    gain.connect(audioCtx.destination);
    oscillator.start();
    oscillator.stop(audioCtx.currentTime + 1.6);
  }
  playNote();
  window.melodyTimer = setInterval(playNote, 1200);
}

function stopAlarm() {
  player.pause();
  player.currentTime = 0;
  if (window.melodyTimer) clearInterval(window.melodyTimer);
  window.melodyTimer = null;
  staSuonando = false;
  document.getElementById("stopBar").classList.add("hidden");
}

function testNow() {
  if (!headphonesConnected) {
    alert("Attiva prima le cuffie manualmente oppure seleziona un'uscita audio.");
    return;
  }
  unlockAudio();
  playSound();
}

function checkAlarms() {
  const now = new Date();
  const minuteKey = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}-${now.getHours()}-${now.getMinutes()}`;
  const hhmm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  if (lastMinuteTriggered === minuteKey) return;
  const due = alarms.some(alarm => alarm.on && alarm.time === hhmm && alarm.days.includes(now.getDay()));
  if (due && headphonesConnected) { lastMinuteTriggered = minuteKey; playSound(); }
}

document.addEventListener("click", event => {
  const element = event.target.closest("[data-action]");
  if (!element) return;
  const actions = {
    "open-settings": () => openModal("settingsPage"),
    "close-settings": () => closeModal("settingsPage"),
    "open-add": () => openModal("addModal"),
    "close-add": () => closeModal("addModal"),
    "save-alarm": saveAlarm,
    "stop-alarm": () => { stopAlarm(); alert("Sveglia fermata ✅ Buongiorno!"); },
    "test-now": testNow,
    "use-default": useDefault,
    "choose-headphones": chooseHeadphones,
    "toggle-manual-headphones": setManualHeadphones
  };
  actions[element.dataset.action]?.();
});

document.querySelectorAll("#dayPicker .day").forEach(button => button.addEventListener("click", () => button.classList.toggle("active")));
document.getElementById("musicFile").addEventListener("change", loadMyMusic);
document.getElementById("volume").addEventListener("input", event => { player.volume = Number(event.target.value) / 100; });
if (navigator.mediaDevices?.addEventListener) navigator.mediaDevices.addEventListener("devicechange", detectHeadphones);

player.src = DEFAULT_MUSIC;
player.volume = 0.7;
render();
updatePill();
loadSavedSong();
detectHeadphones();
setInterval(detectHeadphones, 5000);
setInterval(checkAlarms, 1000);
