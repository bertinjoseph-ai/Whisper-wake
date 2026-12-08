"use strict";

const STORAGE_KEY = "svegliaCuffie";
const DB_NAME = "SvegliaCuffieDB";
const DEFAULT_MUSIC = "https://cdn.pixabay.com/download/audio/2022/03/10/audio_2c8c7c2e2a.mp3?filename=clair-de-lune-debussy-ambient-piano-11679.mp3";
const DAY_NAMES = ["Dom", "Lun", "Mar", "Mer", "Gio", "Ven", "Sab"];

const player = document.getElementById("player");
let alarms = loadAlarms();
let headphonesConnected = false;
let myMusicURL = null;
let audioCtx = null;
let staSuonando = false;
let autoDetectAttivo = false;
let lastMinuteTriggered = "";

function loadAlarms() {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    if (!Array.isArray(value)) return [];
    return value.filter(a => a && typeof a.time === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(a.time)
      && Array.isArray(a.days)).map(a => ({
        name: typeof a.name === "string" && a.name.trim() ? a.name.trim().slice(0, 60) : "Whisper Wake",
        time: a.time,
        days: [...new Set(a.days.filter(d => Number.isInteger(d) && d >= 0 && d <= 6))],
        on: a.on !== false,
        music: typeof a.music === "string" ? a.music.slice(0, 100) : "Musica predefinita"
      })).filter(a => a.days.length);
  } catch (_) {
    return [];
  }
}

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(alarms));
  } catch (_) {
    alert("Impossibile salvare le sveglie nel browser.");
  }
  render();
}

function escapeHTML(value) {
  const span = document.createElement("span");
  span.textContent = String(value);
  return span.innerHTML;
}

function render() {
  const list = document.getElementById("alarmList");
  const empty = document.getElementById("emptyState");
  empty.classList.toggle("hidden", alarms.length > 0);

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
    const daysText = alarm.days.length === 7 ? "Tutti i giorni" : alarm.days.slice().sort().map(d => DAY_NAMES[d]).join(" · ");
    days.textContent = `${daysText} • 🎵 ${alarm.music}`;
    left.append(name, time, days);

    const right = document.createElement("div");
    right.className = "alarm-right";
    const label = document.createElement("label");
    label.className = "switch";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = alarm.on;
    checkbox.setAttribute("aria-label", `Attiva ${alarm.name}`);
    checkbox.addEventListener("change", () => toggleAlarm(index, checkbox.checked));
    const toggle = document.createElement("span");
    label.append(checkbox, toggle);

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "delete-btn";
    remove.textContent = "🗑️";
    remove.setAttribute("aria-label", `Elimina ${alarm.name}`);
    remove.addEventListener("click", () => deleteAlarm(index));
    right.append(label, remove);

    card.append(left, right);
    list.append(card);
  });
}

function toggleAlarm(index, value) {
  if (alarms[index]) alarms[index].on = value;
  save();
}

function deleteAlarm(index) {
  if (!alarms[index]) return;
  if (confirm(`Eliminare "${alarms[index].name}"?`)) {
    alarms.splice(index, 1);
    save();
  }
}

function openModal(id) {
  document.getElementById(id).classList.remove("hidden");
}

function closeModal(id) {
  document.getElementById(id).classList.add("hidden");
}

function saveAlarm() {
  const nameInput = document.getElementById("newName");
  const timeInput = document.getDocumentById ? null : document.getElementById("newTime");
  const name = nameInput.value.trim().slice(0, 60) || "Whisper Wake";
  const time = document.getElementById("newTime").value;
  const days = [...document.querySelectorAll("#dayPicker .day.active")]
    .map(button => Number.parseInt(button.dataset.day, 10))
    .filter(day => Number.isInteger(day));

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
    ? "Cuffie collegate - suonerà solo per te"
    : "Cuffie non collegate - non suonerà";
  document.getElementById("simCuffie").checked = headphonesConnected;
  if (!headphonesConnected) stopAlarm();
}

function setHeadphones(state) {
  headphonesConnected = Boolean(state);
  updatePill();
}

async function autoDetect() {
  if (!navigator.mediaDevices?.enumerateDevices) {
    setHeadphones(false);
    return;
  }
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const outputs = devices.filter(device => device.kind === "audiooutput" && (device.label || "").trim());
    const found = outputs.some(device => {
      const label = device.label.toLowerCase();
      return /bluetooth|airpods|headphone|headphones|cuffie|beats|sony|jbl|bose|earbud|earphone/.test(label);
    });
    setHeadphones(found);
  } catch (_) {
    setHeadphones(false);
  }
}

async function unlockDetection() {
  if (autoDetectAttivo || !navigator.mediaDevices?.getUserMedia) return;
  autoDetectAttivo = true;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach(track => track.stop());
    await autoDetect();
  } catch (_) {
    setHeadphones(false);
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
  document.getElementById("musicName").textContent = `${file.name} (tua canzone)`;
  saveSongToBrowser(file);
  alert(`Canzone caricata e salvata!\n${file.name}`);
}

function useDefault() {
  if (myMusicURL?.startsWith("blob:")) URL.revokeObjectURL(myMusicURL);
  myMusicURL = null;
  player.src = DEFAULT_MUSIC;
  player.load();
  document.getElementById("musicName").textContent = "Musica Classica Rilassante";
  if (window.indexedDB) indexedDB.deleteDatabase(DB_NAME);
}

function saveSongToBrowser(file) {
  if (!window.indexedDB) return;
  const reader = new FileReader();
  reader.onload = () => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = event => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains("musica")) db.createObjectStore("musica");
    };
    request.onsuccess = event => {
      const db = event.target.result;
      const transaction = db.transaction("musica", "readwrite");
      const store = transaction.objectStore("musica");
      store.put(reader.result, "canzoneDefault");
      store.put(file.name, "nomeCanzone");
      transaction.oncomplete = () => db.close();
    };
  };
  reader.onerror = () => alert("Impossibile leggere il file selezionato.");
  reader.readAsDataURL(file);
}

function loadSavedSong() {
  if (!window.indexedDB) return;
  const request = indexedDB.open(DB_NAME, 1);
  request.onupgradeneeded = event => {
    const db = event.target.result;
    if (!db.objectStoreNames.contains("musica")) db.createObjectStore("musica");
  };
  request.onsuccess = event => {
    const db = event.target.result;
    if (!db.objectStoreNames.contains("musica")) {
      db.close();
      return;
    }
    const transaction = db.transaction("musica", "readonly");
    const store = transaction.objectStore("musica");
    const song = store.get("canzoneDefault");
    const name = store.get("nomeCanzone");
    song.onsuccess = () => {
      if (typeof song.result === "string") {
        myMusicURL = song.result;
        player.src = song.result;
      }
    };
    name.onsuccess = () => {
      if (typeof name.result === "string") {
        document.getElementById("musicName").textContent = `${name.result} (salvata)`;
      }
    };
    transaction.oncomplete = () => db.close();
  };
}

function unlockAudio() {
  if (!audioCtx) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (AudioContextClass) audioCtx = new AudioContextClass();
  }
  if (audioCtx?.state === "suspended") audioCtx.resume().catch(() => {});
  unlockDetection();
}

function playSound() {
  if (!headphonesConnected || staSuonando) return;
  unlockAudio();
  staSuonando = true;
  document.getElementById("stopBar").classList.remove("hidden");

  if (myMusicURL) {
    player.volume = Number(document.getElementById("volume").value) / 100;
    player.play().catch(() => stopAlarm());
    return;
  }

  const notes = [523.25, 587.33, 659.25, 783.99, 880, 783.99, 659.25, 587.33];
  let index = 0;
  if (window.melodyTimer) clearInterval(window.melodyTimer);

  function playNote() {
    if (!headphonesConnected || !audioCtx) return;
    const oscillator = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    oscillator.type = "sine";
    oscillator.frequency.value = notes[index % notes.length];
    gain.gain.setValueAtTime(0, audioCtx.currentTime);
    gain.gain.linearRampToValueAtTime(0.3 * player.volume, audioCtx.currentTime + 0.1);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 1.5);
    oscillator.connect(gain);
    gain.connect(audioCtx.destination);
    oscillator.start();
    oscillator.stop(audioCtx.currentTime + 1.6);
    index += 1;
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

function stopAlarmFromButton() {
  stopAlarm();
  alert("Sveglia fermata ✅ Buongiorno!");
}

function testNow() {
  unlockAudio();
  if (!headphonesConnected) {
    if (confirm("Hai le cuffie Bluetooth collegate ora?")) setHeadphones(true);
    else return;
  }
  playSound();
}

function checkAlarms() {
  const now = new Date();
  const hhmm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  const today = now.getDay();

  if (lastMinuteTriggered === hhmm) return;
  alarms.forEach(alarm => {
    if (alarm.on && alarm.time === hhmm && alarm.days.includes(today) && headphonesConnected) {
      lastMinuteTriggered = hhmm;
      playSound();
    }
  });
}

document.querySelectorAll("[data-action]").forEach(element => {
  element.addEventListener("click", event => {
    event.preventEvent = true;
  });
});

document.addEventListener("click", event => {
  const element = event.target.closest("[data-action]");
  if (!element) return;
  const action = element.dataset.action;
  const actions = {
    "open-settings": () => openModal("settingsPage"),
    "close-settings": () => closeModal("settingsPage"),
    "open-add": () => openModal("addModal"),
    "close-add": () => closeModal("addModal"),
    "save-alarm": saveAlarm,
    "stop-alarm": stopAlarmFromButton,
    "test-now": testNow,
    "use-default": useDefault
  };
  actions[action]?.();
});

document.querySelectorAll("#dayPicker .day").forEach(button => {
  button.addEventListener("click", () => button.classList.toggle("active"));
});

document.getElementById("simCuffie").addEventListener("change", event => setHeadphones(event.target.checked));
document.getElementById("musicFile").addEventListener("change", loadMyMusic);
document.getElementById("volume").addEventListener("input", event => {
  player.volume = Number(event.target.value) / 100;
});

document.addEventListener("click", unlockDetection, { once: true });
document.addEventListener("touchstart", unlockDetection, { once: true, passive: true });
if (navigator.mediaDevices?.addEventListener) {
  navigator.mediaDevices.addEventListener("devicechange", autoDetect);
}

player.src = DEFAULT_MUSIC;
player.volume = 0.7;
render();
updatePill();
autoDetect();
loadSavedSong();
setInterval(autoDetect, 5000);
setInterval(checkAlarms, 1000);
