// De hele frontend-logica. PERSONAS en MAX komen uit index.html.
const MAX_SECONDS = 120; // langste opname per antwoord
const READY = "Antwoord (spatiebalk)";
const $ = id => document.getElementById(id);
let persona = "streng", history = [], recorder = null, busy = true, retryAction = null, report = "";

// ---------- Gezicht ----------
function face(p) {
  return `<svg viewBox="0 0 120 120" aria-hidden="true">
    <circle cx="60" cy="60" r="54" fill="${p.color}"/>
    <circle cx="42" cy="54" r="6" fill="#15171c"/><circle cx="78" cy="54" r="6" fill="#15171c"/>
    <g stroke="#15171c" stroke-width="5" stroke-linecap="round">
      <path d="M32 39h20" transform="rotate(${p.brows} 42 39)"/>
      <path d="M68 39h20" transform="rotate(${-p.brows} 78 39)"/></g>
    <rect class="mouth" x="44" y="78" width="32" height="8" rx="4" fill="#15171c"/></svg>`;
}
function choose(key) {
  persona = key;
  document.documentElement.style.setProperty("--c", PERSONAS[key].color);
  document.querySelectorAll(".card").forEach(c => c.setAttribute("aria-pressed", c.dataset.key === key));
}
for (const [key, p] of Object.entries(PERSONAS)) {
  const card = document.createElement("button");
  card.className = "card"; card.dataset.key = key;
  card.innerHTML = face(p) + `<b>${p.name}</b><span>${p.role}</span>`;
  card.onclick = () => choose(key);
  $("cards").append(card);
}
choose(persona);

// ---------- Hulpfuncties ----------
function show(id) { for (const s of ["setup", "talk", "result"]) $(s).hidden = s !== id; }
function setBusy(value, label) {
  busy = value;
  $("mic").disabled = $("send").disabled = $("repeat").disabled = value;
  $("mic").textContent = label;
}
// Voer een stap uit; bij een fout kan de gebruiker precies die stap herhalen.
async function run(step) {
  $("error").hidden = true;
  try { await step(); }
  catch (e) {
    retryAction = step;
    $("errortext").textContent = e.message;
    $("error").hidden = false;
    if (!$("talk").hidden) setBusy(true, "Er ging iets mis");
  }
}
$("retry").onclick = () => run(retryAction);

async function post(url, body) {
  const isForm = body instanceof FormData;
  let res;
  try {
    res = await fetch(url, { method: "POST", body: isForm ? body : JSON.stringify(body),
      headers: isForm ? {} : { "Content-Type": "application/json" } });
  } catch { throw new Error("De app draait niet meer. Start app.py opnieuw."); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Er ging iets mis. Kijk in de terminal.");
  return data;
}
const conversation = () => ({ persona, job: $("job").value.trim(), history });

// ---------- Stem van de recruiter ----------
function dutchVoice() {
  const voices = speechSynthesis.getVoices().filter(v => v.lang.toLowerCase().startsWith("nl"));
  const score = v => (/natural/i.test(v.name) ? 2 : 0) + (/be$/i.test(v.lang) ? 1 : 0);
  return voices.sort((a, b) => score(b) - score(a))[0];
}
if (window.speechSynthesis) speechSynthesis.getVoices(); // laadt de lijst alvast
function speak(text) {
  return new Promise(resolve => {
    const voice = window.speechSynthesis && dutchVoice();
    if (!voice) return resolve();
    const u = new SpeechSynthesisUtterance(text), p = PERSONAS[persona];
    u.voice = voice; u.lang = voice.lang; u.rate = p.rate; u.pitch = p.pitch;
    const finish = () => { clearTimeout(timer); $("talk").classList.remove("speaking"); resolve(); };
    const timer = setTimeout(finish, 4000 + text.length * 110); // als de browser 'einde' vergeet
    u.onstart = () => $("talk").classList.add("speaking");
    u.onend = u.onerror = finish;
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  });
}

// ---------- Gesprek ----------
async function recruiterTurn() {
  setBusy(true, "Denkt na...");
  const { text, done } = await post("/api/chat", conversation());
  history.push({ role: "assistant", content: text });
  const nr = history.filter(m => m.role === "assistant").length;
  $("who").textContent = PERSONAS[persona].name + (done ? "" : `, vraag ${nr} van ${MAX}`);
  $("line").textContent = text;
  showSteps(nr);
  setBusy(true, "Luister...");
  await speak(text);
  if (done) return run(showFeedback);
  setBusy(false, READY);
  $("mic").focus();
}
// Balkje bovenaan: een streepje per vraag, gekleurd als die al gesteld is.
function showSteps(count) {
  $("steps").replaceChildren(...Array.from({ length: MAX }, (_, i) => {
    const step = document.createElement("i");
    step.classList.toggle("on", i < count);
    return step;
  }));
}
// Leest de vraag opnieuw voor met de stem van de browser, dus zonder API-verzoek.
$("repeat").onclick = async () => {
  if (busy || recorder) return;
  setBusy(true, "Luister...");
  await speak($("line").textContent);
  setBusy(false, READY);
  $("mic").focus();
};
async function showFeedback() {
  setBusy(true, "Punten tellen...");
  const f = await post("/api/feedback", conversation());
  $("scores").replaceChildren(...Object.entries(f.scores).map(([name, value]) => {
    const row = document.createElement("div"), bar = document.createElement("div"), fill = document.createElement("i");
    const label = document.createElement("span"), num = document.createElement("b");
    row.className = "row"; bar.className = "bar";
    label.textContent = name; num.textContent = value + "/10"; fill.style.width = value * 10 + "%";
    bar.append(fill); row.append(label, bar, num);
    return row;
  }));
  for (const k of ["sterk", "beter", "quote"]) $(k).textContent = f[k];
  showTranscript(f);
  show("result");
  speak(f.quote);
}
// Zet het gesprek op de pagina en maak de tekst voor de download klaar.
function showTranscript(f) {
  const lines = history.map(m => (m.role === "user" ? "Jij" : PERSONAS[persona].name) + ": " + m.content);
  $("transcript").replaceChildren(...lines.map(line => {
    const p = document.createElement("p");
    p.textContent = line;
    return p;
  }));
  report = ["Sollicitatiegesprek: " + $("job").value.trim(),
    Object.entries(f.scores).map(([name, value]) => `${name}: ${value}/10`).join("\n"),
    "Sterk: " + f.sterk, "Kan beter: " + f.beter, ...lines].join("\n\n");
}
$("download").onclick = () => {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([report], { type: "text/plain;charset=utf-8" }));
  link.download = "sollicitatiegesprek.txt";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
};
function answer(text) {
  $("you").textContent = "Jij: " + text;
  history.push({ role: "user", content: text });
  return run(recruiterTurn);
}

$("start").onclick = () => {
  $("face").innerHTML = face(PERSONAS[persona]);
  show("talk");
  run(recruiterTurn);
};
$("typeform").onsubmit = e => {
  e.preventDefault();
  const text = $("typed").value.trim();
  if (busy || recorder || !text) return;
  $("typed").value = "";
  answer(text);
};

// ---------- Microfoon ----------
const clock = s => Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
async function toggleMic() {
  if (recorder) { recorder.stop(); return; }
  if (busy) return;
  setBusy(true, "Microfoon starten...");
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
  catch {
    $("you").textContent = "Geen toegang tot je microfoon. Geef toestemming in de browser of typ je antwoord.";
    return setBusy(false, READY);
  }
  const chunks = [];
  recorder = new MediaRecorder(stream);
  recorder.ondataavailable = e => chunks.push(e.data);
  // Toon hoelang de opname loopt en stop vanzelf aan het maximum.
  const started = Date.now();
  const tick = () => {
    const seconds = Math.floor((Date.now() - started) / 1000);
    $("you").textContent = `Opname ${clock(seconds)} van ${clock(MAX_SECONDS)}`;
    if (seconds >= MAX_SECONDS && recorder.state === "recording") recorder.stop();
  };
  const timer = setInterval(tick, 250);
  recorder.onstop = () => {
    clearInterval(timer);
    $("you").textContent = "";
    const type = recorder.mimeType;
    stream.getTracks().forEach(t => t.stop());
    recorder = null;
    $("mic").classList.remove("rec");
    run(async () => {
      setBusy(true, "Schrijft mee...");
      const form = new FormData();
      form.append("audio", new Blob(chunks, { type }), type.includes("mp4") ? "audio.mp4" : type.includes("ogg") ? "audio.ogg" : "audio.webm");
      const { text } = await post("/api/transcribe", form);
      if (text) return answer(text);
      $("you").textContent = "Ik hoorde niets. Probeer opnieuw.";
      setBusy(false, READY);
    });
  };
  recorder.start();
  tick();
  setBusy(false, "Stop en verstuur (spatiebalk)");
  $("send").disabled = $("repeat").disabled = true;
  $("mic").classList.add("rec");
}
$("mic").onclick = toggleMic;
document.addEventListener("keydown", e => {
  if (e.code !== "Space" || e.repeat || $("talk").hidden || e.target.matches("input, #send, #retry, #repeat")) return;
  e.preventDefault();
  toggleMic();
});
// Voorkomt dat de spatiebalk ook nog eens op de knop klikt.
$("mic").addEventListener("keyup", e => { if (e.code === "Space") e.preventDefault(); });
