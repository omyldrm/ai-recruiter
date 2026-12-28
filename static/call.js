// Het videogesprek: stem en gezicht van de recruiter, en je eigen camera.
// Alles hier heeft een reserve, zodat het gesprek altijd doorgaat:
//   stem:    Gemini -> stem van de browser
//   gezicht: live avatar (Anam) -> bewegende video -> getekend gezicht
const ANAM_SDK = "https://cdn.jsdelivr.net/npm/@anam-ai/js-sdk@4.31.0/+esm";
const AVATAR_WAIT = 8000; // langste wachttijd in ms op de live avatar
let aiVoice = FEATURES.voice, liveAvatar = FEATURES.avatar;
let lastVoice = {}, camera = null, callTimer = null;

const speaking = on => $("talk").classList.toggle("speaking", on);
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
async function speak(text, live) {
  const audio = await fetchVoice(text);
  if (!audio) { stopAvatar(live); return browserSpeak(text); }
  const avatar = await live;
  if (!avatar) return playAudio(audio);
  try { await avatarSpeak(avatar, audio); }
  finally { stopAvatar(live); }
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
      await Promise.all([client.streamToVideoElement("live"), ready]);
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
  $("talk").classList.remove("live");
  await client?.stopStreaming().catch(() => {});
}
// Een WAV-bestand is een kop met info (zoals de samplerate) en daarna het geluid zelf.
function readWav(buffer) {
  const view = new DataView(buffer);
  let pos = 12;
  while (view.getUint32(pos) !== 0x64617461) pos += 8 + view.getUint32(pos + 4, true); // zoek "data"
  return { rate: view.getUint32(24, true), sound: new Uint8Array(buffer, pos + 8) };
}
async function avatarSpeak(client, audio) {
  const { rate, sound } = readWav(audio);
  const stream = client.createAgentAudioInputStream({ encoding: "pcm_s16le", sampleRate: rate, channels: 1 });
  $("talk").classList.add("live");
  for (let i = 0; i < sound.length; i += 9600) stream.sendAudioChunk(sound.slice(i, i + 9600));
  stream.endSequence();
  speaking(true);
  await sleep(sound.length / 2 / rate * 1000 + 1500); // 2 bytes per sample, plus de vertraging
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
