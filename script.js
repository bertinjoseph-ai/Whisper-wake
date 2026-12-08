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
let savedMusicBlob = null;
let savedMusicName = "Whisper-Wake-audio";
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
  savedMusicBlob = file;
  savedMusicName = file.name;
  player.src = myMusicURL;
  player.load();
  routeAudioToSelectedOutput();
  document.getElementById("musicName").textContent = `${file.name} (salvataggio in corso…)`;
  saveSongToBrowser(file);
}

function useDefault() {
  if (myMusicURL?.startsWith("blob:")) URL.revokeObjectURL(myMusicURL);
  myMusicURL = null;
  savedMusicBlob = null;
  savedMusicName = "Whisper-Wake-audio";
  player.src = DEFAULT_MUSIC;
  player.load();
  routeAudioToSelectedOutput();
  document.getElementById("musicName").textContent = "Musica Classica Rilassante";
  if (window.indexedDB) {
    const request = indexedDB.open(DB_NAME, 1);
    request.onsuccess = () => {
      const db = request.result;
      if (db.objectStoreNames.contains("musica")) {
        const tx = db.transaction("musica", "readwrite");
        tx.objectStore("musica").delete("canzoneDefault");
        tx.objectStore("musica").delete("nomeCanzone");
        tx.oncomplete = () => db.close();
      } else db.close();
    };
  }
}

function openMusicDatabase() {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) { reject(new Error("Questo browser non supporta l'archiviazione locale.")); return; }
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = event => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains("musica")) db.createObjectStore("musica");
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Apertura archivio non riuscita."));
    request.onblocked = () => reject(new Error("Archivio audio bloccato da un'altra scheda."));
  });
}

async function saveSongToBrowser(file) {
  let db;
  try {
    db = await openMusicDatabase();
    await new Promise((resolve, reject) => {
      const tx = db.transaction("musica", "readwrite");
      const store = tx.objectStore("musica");
      store.put(file, "canzoneDefault");
      store.put(file.name, "nomeCanzone");
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error || new Error("Salvataggio audio non riuscito."));
      tx.onabort = () => reject(tx.error || new Error("Salvataggio audio annullato."));
    });
    if (navigator.storage?.persist) {
      try { await navigator.storage.persist(); } catch (_) {}
    }
    document.getElementById("musicName").textContent = `${file.name} (salvata sul dispositivo)`;
  } catch (error) {
    console.error("Impossibile salvare il file audio localmente:", error);
    document.getElementById("musicName").textContent = `${file.name} (non salvata)`;
    alert("La canzone è caricata, ma il browser non è riuscito a salvarla sul dispositivo. Controlla lo spazio disponibile e le impostazioni del browser.");
  } finally {
    if (db) db.close();
  }
}

async function loadSavedSong() {
  let db;
  try {
    db = await openMusicDatabase();
    if (!db.objectStoreNames.contains("musica")) return;
    const { song, name } = await new Promise((resolve, reject) => {
      const tx = db.transaction("musica", "readonly");
      const store = tx.objectStore("musica");
      const songRequest = store.get("canzoneDefault");
      const nameRequest = store.get("nomeCanzone");
      tx.oncomplete = () => resolve({ song: songRequest.result, name: nameRequest.result });
      tx.onerror = () => reject(tx.error || new Error("Lettura archivio audio non riuscita."));
    });
    if (!song) return;
    let savedBlob = song;
    if (typeof song === "string" && song.startsWith("data:audio/")) {
      savedBlob = await (await fetch(song)).blob();
      const migration = db.transaction("musica", "readwrite");
      migration.objectStore("musica").put(savedBlob, "canzoneDefault");
    }
    if (!(savedBlob instanceof Blob)) throw new Error("Il file audio salvato non è valido.");
    if (myMusicURL?.startsWith("blob:")) URL.revokeObjectURL(myMusicURL);
    savedMusicBlob = savedBlob;
    savedMusicName = typeof name === "string" && name ? name : "Whisper-Wake-audio";
    myMusicURL = URL.createObjectURL(savedBlob);
    player.src = myMusicURL;
    player.load();
    document.getElementById("musicName").textContent = `${savedMusicName} (salvata sul dispositivo)`;
    await routeAudioToSelectedOutput();
  } catch (error) {
    console.warn("Caricamento della canzone salvata non riuscito:", error);
  } finally {
    if (db) db.close();
  }
}

async function exportSavedMusic() {
  if (!savedMusicBlob) {
    alert("Prima carica una canzone nelle impostazioni MUSICA.");
    return;
  }
  if (typeof navigator.share !== "function") {
    alert("Sul tuo browser/iPhone non è disponibile la condivisione. Apri l'app in Safari e riprova.");
    return;
  }
  try {
    const safeName = savedMusicName.replace(/[\\/:*?"<>|]/g, "-");
    const file = new File([savedMusicBlob], safeName, {
      type: savedMusicBlob.type || "audio/mpeg",
      lastModified: Date.now()
    });
    if (navigator.canShare && !navigator.canShare({ files: [file] })) {
      alert("Questo browser non può condividere file audio. Usa Safari sull'iPhone.");
      return;
    }
    await navigator.share({
      files: [file],
      title: "Salva audio Whisper Wake"
    });
  } catch (error) {
    if (error.name !== "AbortError") {
      console.error("Esportazione audio non riuscita:", error);
      alert("Impossibile aprire il menu Condividi. Riprova dall'app Safari.");
    }
  }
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

function getMinuteKey(date) {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}-${date.getHours()}-${date.getMinutes()}`;
}

function checkAlarms() {
  const now = new Date();
  const minuteKey = getMinuteKey(now);
  if (lastMinuteTriggered === minuteKey) return;

  const hhmm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  const due = alarms.some(alarm =>
    alarm.on &&
    alarm.time === hhmm &&
    alarm.days.includes(now.getDay())
  );

  if (!due) return;

  // If the page was inactive in the background, check again when it becomes visible.
  // The page must be running and the headphones must be active at trigger time.
  if (!headphonesConnected) {
    detectHeadphones();
    return;
  }

  lastMinuteTriggered = minuteKey;
  playSound();
}

function handleVisibilityChange() {
  if (document.visibilityState === "visible") {
    detectHeadphones();
    checkAlarms();
  }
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
    "export-music": exportSavedMusic,
    "choose-headphones": chooseHeadphones,
    "toggle-manual-headphones": setManualHeadphones
  };
  actions[element.dataset.action]?.();
});

document.querySelectorAll("#dayPicker .day").forEach(button => button.addEventListener("click", () => button.classList.toggle("active")));
document.getElementById("musicFile").addEventListener("change", loadMyMusic);
document.getElementById("volume").addEventListener("input", event => { player.volume = Number(event.target.value) / 100; });
if (navigator.mediaDevices?.addEventListener) navigator.mediaDevices.addEventListener("devicechange", detectHeadphones);
document.addEventListener("visibilitychange", handleVisibilityChange);
window.addEventListener("focus", checkAlarms);

player.src = DEFAULT_MUSIC;
player.volume = 0.7;
render();
updatePill();
loadSavedSong();
detectHeadphones();
setInterval(detectHeadphones, 5000);
setInterval(checkAlarms, 1000);
