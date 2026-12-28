// De microfoon: neemt je antwoord op en laat het omzetten in tekst.
// Met automatisch luisteren start de opname zodra de recruiter klaar is, en stopt ze als je zwijgt.
const MAX_SECONDS = 120;    // langste opname per antwoord
const PAUSE_SECONDS = 2.5;  // zo lang stil = je antwoord is klaar
const WAIT_SECONDS = 20;    // zo lang wachten we tot je begint te praten
const LOUD = 0.05;          // luider dan dit is altijd praten, ook als je meteen begint
let autoListen = localStorage.getItem("autoListen") !== "off";
let micBlocked = false;

const clock = s => Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");

// Meet hoe luid het is: 0 is stil, 1 is het luidst.
function volumeMeter(stream) {
  const context = new AudioContext(), meter = context.createAnalyser(), wave = new Float32Array(meter.fftSize);
  context.createMediaStreamSource(stream).connect(meter);
  return {
    level() {
      meter.getFloatTimeDomainData(wave);
      return Math.sqrt(wave.reduce((sum, value) => sum + value * value, 0) / wave.length);
    },
    close: () => context.close(),
  };
}

async function listen() {
  if (busy || recorder) return;
  setBusy(true, "Microfoon starten...");
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
  catch {
    micBlocked = true; // niet bij elke vraag opnieuw proberen
    $("you").textContent = "Geen toegang tot je microfoon. Geef toestemming via het slotje naast het adres, of typ je antwoord.";
    return setBusy(false, READY);
  }
  micBlocked = false;
  const chunks = [], media = new MediaRecorder(stream), meter = volumeMeter(stream), started = Date.now();
  const recent = []; // het volume van de laatste 3 seconden
  let send = true, spoke = false, lastSound = started, loud = 0;
  media.ondataavailable = e => chunks.push(e.data);
  media.onstop = () => { if (send) run(() => transcribe(new Blob(chunks, { type: media.mimeType }))); };

  const timer = setInterval(() => {
    const now = Date.now(), level = meter.level(), quiet = (now - lastSound) / 1000;
    // Tussen woorden door hoor je alleen de achtergrond, zoals een ventilator. Het stilste moment
    // van de laatste 3 seconden is dus de ruis. Praten is duidelijk luider dan dat.
    if (now - started > 500) recent.push(level); // de microfoon moet eerst op gang komen
    if (recent.length > 30) recent.shift();
    loud = recent.length && level > Math.max(0.008, Math.min(LOUD, Math.min(...recent) * 3)) ? loud + 1 : 0;
    if (loud >= 2) { spoke = true; lastSound = now; } // één tik van je toetsenbord telt niet
    $("level").firstElementChild.style.width = Math.min(100, level * 400) + "%";

    const seconds = Math.floor((now - started) / 1000);
    if (autoListen && !spoke) $("you").textContent = "Ik luister. Begin maar te praten.";
    else if (autoListen && quiet > 1) $("you").textContent = "Klaar? Ik verstuur je antwoord zo. Praat gerust verder.";
    else $("you").textContent = `Opname ${clock(seconds)} van ${clock(MAX_SECONDS)}`;

    if (seconds >= MAX_SECONDS || (autoListen && spoke && quiet >= PAUSE_SECONDS)) recorder.finish(true);
    else if (autoListen && !spoke && seconds >= WAIT_SECONDS) {
      recorder.finish(false);
      $("you").textContent = "Ik hoor niets. Staat de juiste microfoon aan? Druk op de knop om opnieuw te proberen, of typ je antwoord.";
    }
  }, 100);

  recorder = {
    // Stopt de opname. Met true versturen we ze, met false gooien we ze weg.
    finish(sendIt) {
      send = sendIt;
      recorder = null;
      clearInterval(timer);
      meter.close();
      media.stop();
      stream.getTracks().forEach(track => track.stop());
      $("level").hidden = true;
      $("mic").classList.remove("rec");
      $("you").textContent = "";
      setBusy(sendIt, sendIt ? "Schrijft mee..." : READY);
    },
  };
  media.start();
  $("level").hidden = false;
  $("mic").classList.add("rec");
  setBusy(false, "Verstuur antwoord (spatiebalk)");
}

async function transcribe(audio) {
  setBusy(true, "Schrijft mee...");
  const type = audio.type, form = new FormData();
  form.append("audio", audio, type.includes("mp4") ? "audio.mp4" : type.includes("ogg") ? "audio.ogg" : "audio.webm");
  form.append("job", $("job").value.trim());
  form.append("cv", cv); // helpt om namen en vaktermen juist te verstaan
  const { text } = await post("/api/transcribe", form);
  if (text) return answer(text);
  $("you").textContent = "Ik kon je niet verstaan. Druk op de knop en probeer opnieuw.";
  setBusy(false, READY);
}

// Jouw beurt: begin vanzelf te luisteren, of wacht op de knop.
function yourTurn() {
  setBusy(false, READY);
  $("mic").focus();
  if (autoListen && !micBlocked) listen();
}

function toggleMic() {
  if (recorder) recorder.finish(true);
  else listen();
}
$("mic").onclick = toggleMic;
document.addEventListener("keydown", e => {
  if (e.code !== "Space" || e.repeat || $("talk").hidden || e.target.matches("input, button:not(#mic)")) return;
  e.preventDefault();
  toggleMic();
});
// Voorkomt dat de spatiebalk ook nog eens op de knop klikt.
$("mic").addEventListener("keyup", e => { if (e.code === "Space") e.preventDefault(); });
// Begin je te typen, dan stopt de opname.
$("typed").addEventListener("input", () => recorder?.finish(false));

function showAutoListen() { $("auto").textContent = "Automatisch luisteren: " + (autoListen ? "aan" : "uit"); }
showAutoListen();
$("auto").onclick = () => {
  autoListen = !autoListen;
  localStorage.setItem("autoListen", autoListen ? "on" : "off");
  showAutoListen();
  if (autoListen) listen();
};
