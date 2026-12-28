// Het videogesprek: stem en gezicht van de recruiter, en je eigen camera.
// Alles hier heeft een reserve, zodat het gesprek altijd doorgaat:
//   stem:    Gemini -> stem van de browser
//   gezicht: live avatar (Anam) -> bewegende video -> getekend gezicht
const ANAM_SDK = "https://cdn.jsdelivr.net/npm/@anam-ai/js-sdk@4.31.0/+esm";
const AVATAR_WAIT = 12000; // langste wachttijd in ms op de live avatar
let aiVoice = FEATURES.voice, liveAvatar = FEATURES.avatar;
let lastVoice = {}, camera = null, callTimer = null;

// De recruiter staat stil terwijl de AI nadenkt, en beweegt vanaf het eerste woord.
function moveIdle(on) {
  if (on) $("idle").play().catch(() => {}); // geen video beschikbaar: de foto blijft staan
  else $("idle").pause();
}
function speaking(on) {
  $("talk").classList.toggle("speaking", on);
  if (on) moveIdle(true);
}
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// ---------- Stem ----------
// Haalt de Gemini-stem op als WAV. Lukt dat niet, dan gebruiken we de browserstem.
async function fetchVoice(text) {
  if (!aiVoice) return null;
  if (lastVoice.text === text) return lastVoice.audio; // herhalen kost geen nieuw verzoek
  try {
    const res = await fetch("/api/speak", { method: "POST", body: JSON.stringify({ persona, text }),
      headers: { "Content-Type": "application/json" } });
    if (!res.ok) throw new Error("geen AI-stem");
    lastVoice = { text, audio: await res.arrayBuffer() };
    return lastVoice.audio;
  } catch {
    aiVoice = false; // niet bij elke vraag opnieuw wachten
    return null;
  }
}
function playAudio(audio) {
  return new Promise(resolve => {
    const url = URL.createObjectURL(new Blob([audio], { type: "audio/wav" }));
    const player = new Audio(url);
    const finish = () => { speaking(false); URL.revokeObjectURL(url); resolve(); };
    player.onplaying = () => speaking(true);
    player.onended = player.onerror = finish;
    player.play().catch(finish);
  });
}
function dutchVoice() {
  const voices = speechSynthesis.getVoices().filter(v => v.lang.toLowerCase().startsWith("nl"));
  const score = v => (/natural/i.test(v.name) ? 2 : 0) + (/be$/i.test(v.lang) ? 1 : 0);
  return voices.sort((a, b) => score(b) - score(a))[0];
}
if (window.speechSynthesis) speechSynthesis.getVoices(); // laadt de lijst alvast
function browserSpeak(text) {
  return new Promise(resolve => {
    const voice = window.speechSynthesis && dutchVoice();
    if (!voice) return resolve();
    const u = new SpeechSynthesisUtterance(text), p = PERSONAS[persona];
    u.voice = voice; u.lang = voice.lang; u.rate = p.rate; u.pitch = p.pitch;
    const finish = () => { clearTimeout(timer); speaking(false); resolve(); };
    const timer = setTimeout(finish, 4000 + text.length * 110); // als de browser 'einde' vergeet
    u.onstart = () => speaking(true);
    u.onend = u.onerror = finish;
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  });
}
// Spreekt de tekst uit. 'live' is de avatar die ondertussen verbindt (of niets).
// onStart wordt uitgevoerd zodra stem en beeld klaar zijn.
async function speak(text, live, onStart = () => {}) {
  const audio = await fetchVoice(text);
  if (!audio) { stopAvatar(live); onStart(); return browserSpeak(text); }
  const avatar = await live;
  if (!avatar) { onStart(); return playAudio(audio); }
  try { await avatarSpeak(avatar, audio, onStart); }
  finally { await stopAvatar(live); }
}

// ---------- Live avatar ----------
// We verbinden alleen terwijl de recruiter praat: dat spaart de gratis minuten.
// Geeft de avatar terug, of null als het niet lukt.
async function startAvatar() {
  if (!liveAvatar || !aiVoice) return null;
  let client, tooLate = false;
  try {
    const connect = async () => {
      const [sdk, { token }] = await Promise.all([import(ANAM_SDK), post("/api/avatar/session", { persona })]);
      if (tooLate) return; // anders loopt er ongemerkt een sessie door
      client = sdk.createClient(token, { disableInputAudio: true });
      const ready = new Promise((resolve, reject) => {
        client.addListener(sdk.AnamEvent.SESSION_READY, resolve);
        client.addListener(sdk.AnamEvent.CONNECTION_CLOSED, () => reject(new Error("verbinding gesloten")));
      });
      // Pas klaar als er echt beeld is, anders praat de recruiter al voor je iets ziet.
      const picture = new Promise(resolve => $("live").requestVideoFrameCallback(resolve));
      await Promise.all([client.streamToVideoElement("live"), ready, picture]);
    };
    await Promise.race([connect(), sleep(AVATAR_WAIT).then(() => { throw new Error("te traag"); })]);
    return client;
  } catch (e) {
    console.warn("Live avatar niet beschikbaar:", e.message);
    liveAvatar = false;
    tooLate = true;
    client?.stopStreaming().catch(() => {});
    return null;
  }
}
async function stopAvatar(live) {
  const client = await live;
  if (!client) return;
  $("live").muted = true; // eerst stil en uit beeld, dan pas de verbinding verbreken
  $("talk").classList.remove("live");
  await sleep(300);
  await client.stopStreaming().catch(() => {});
  $("live").srcObject = null; // anders telt het oude beeld bij de volgende vraag als nieuw
}
// Haalt het geluid uit een WAV-bestand en maakt het klaar voor de avatar.
function prepareSound(buffer) {
  const view = new DataView(buffer), rate = view.getUint32(24, true);
  let pos = 12;
  while (view.getUint32(pos) !== 0x64617461) pos += 8 + view.getUint32(pos + 4, true); // zoek "data"
  // Lees precies zoveel als het bestand zegt: wat erna komt is geen geluid en klinkt als gekraak.
  const start = pos + 8, size = Math.min(view.getUint32(pos + 4, true), buffer.byteLength - start);
  const voice = new Int16Array(buffer.slice(start, start + size - size % 2));
  const fade = Math.min(voice.length, Math.round(rate * 0.04)); // zacht uitdoven tegen een tik op het einde
  for (let i = 1; i <= fade; i++) voice[voice.length - i] *= (i - 1) / fade;
  // Stilte ervoor (zodat het eerste woord niet wegvalt) en erna.
  const before = Math.round(rate * 0.5), after = Math.round(rate * 0.3);
  const sound = new Int16Array(before + voice.length + after);
  sound.set(voice, before);
  return { rate, seconds: voice.length / rate, sound: new Uint8Array(sound.buffer) };
}
// Wacht tot er echt geluid uit de verbinding komt (of tot maxWait milliseconden voorbij zijn).
async function waitForSound(stream, maxWait) {
  const context = new AudioContext(), stop = Date.now() + maxWait;
  try {
    const meter = context.createAnalyser(), wave = new Float32Array(meter.fftSize);
    context.createMediaStreamSource(stream).connect(meter);
    while (Date.now() < stop) {
      meter.getFloatTimeDomainData(wave);
      if (wave.some(value => Math.abs(value) > 0.01)) return;
      await sleep(30);
    }
  } catch { await sleep(1000); } // meten lukt niet: reken op een normale vertraging
  finally { context.close(); }
}
async function avatarSpeak(client, audio, onStart) {
  const { rate, seconds, sound } = prepareSound(audio);
  const stream = client.createAgentAudioInputStream({ encoding: "pcm_s16le", sampleRate: rate, channels: 1 });
  $("live").muted = false;
  for (let i = 0; i < sound.length; i += 9600) stream.sendAudioChunk(sound.slice(i, i + 9600));
  stream.endSequence();
  // Vanaf het eerste geluid weten we precies hoelang de stem nog duurt.
  await waitForSound($("live").srcObject, 5000);
  $("talk").classList.add("live"); // nu pas in beeld, anders zie je de mond bewegen zonder geluid
  onStart();
  speaking(true);
  await sleep(seconds * 1000 + 200);
  speaking(false);
}

// ---------- Begin en einde van het gesprek ----------
async function startCall() {
  const start = Date.now();
  callTimer = setInterval(() => { $("calltime").textContent = clock(Math.floor((Date.now() - start) / 1000)); }, 500);
  toggleCamera();
  if (!FEATURES.avatar) return;
  try {
    const res = await fetch("/api/avatar/" + persona);
    if (!res.ok) throw new Error("geen avatar");
    const { image, video } = await res.json();
    $("idle").poster = image;
    if (video) $("idle").src = video;
    $("talk").classList.add("human");
  } catch { liveAvatar = false; } // het getekende gezicht blijft staan
}
function endCall() {
  clearInterval(callTimer);
  if (camera) toggleCamera();
}

// ---------- Eigen camera ----------
// Je beeld blijft in de browser en wordt nergens naartoe gestuurd.
async function toggleCamera() {
  if (camera) {
    camera.getTracks().forEach(track => track.stop());
    camera = null;
  } else {
    try { camera = await navigator.mediaDevices.getUserMedia({ video: true }); }
    catch { camera = null; } // geen camera of geen toestemming: gewoon verder zonder beeld
  }
  if (camera && $("talk").hidden) return toggleCamera(); // gesprek al voorbij
  $("self").srcObject = camera;
  $("self").hidden = !camera;
  $("camera").textContent = camera ? "Camera uit" : "Camera aan";
}
$("camera").onclick = toggleCamera;
$("hangup").onclick = () => location.reload();
