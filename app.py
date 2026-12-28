"""AI-recruiter: een sollicitatiegesprek oefenen met een AI, met je stem.

Stroom:  microfoon -> Whisper (spraak naar tekst) -> taalmodel -> stem en gezicht
"""
import base64
import json
import os
import time

import requests
from dotenv import load_dotenv
from flask import Flask, Response, jsonify, render_template, request

load_dotenv()

# De AI-diensten. Kies er een met PROVIDER in .env en herstart de app.
PROVIDERS = {
    "groq": {
        "key": "GROQ_API_KEY",
        "url": os.getenv("GROQ_URL", "https://api.groq.com/openai/v1"),
        "chat_model": os.getenv("CHAT_MODEL", "openai/gpt-oss-120b"),
        "speech_model": os.getenv("SPEECH_MODEL", "whisper-large-v3-turbo"),
        "max_tokens": 1500,
    },
    "gemini": {
        "key": "GEMINI_API_KEY",
        "url": os.getenv("GEMINI_URL", "https://generativelanguage.googleapis.com/v1beta"),
        "chat_model": os.getenv("GEMINI_CHAT_MODEL", "gemini-helium"),
        "backup_model": os.getenv("GEMINI_BACKUP_MODEL", "gemini-3.5-flash-lite"),  # bij drukte
        "speech_model": os.getenv("GEMINI_SPEECH_MODEL", "gemini-transcribe-1"),
        "voice_model": os.getenv("GEMINI_VOICE_MODEL", "gemini-3.8-flash-lite-tts"),
        "max_tokens": 4000,  # hoger, want bij Gemini telt het denkwerk mee
    },
}
PROVIDER = os.getenv("PROVIDER", "groq").strip().lower()
if PROVIDER not in PROVIDERS:
    raise SystemExit(f"Onbekende PROVIDER '{PROVIDER}' in .env. Kies uit: {', '.join(PROVIDERS)}.")
AI = PROVIDERS[PROVIDER]

# Anam maakt het menselijke gezicht. Zonder key toont de app een getekend gezicht.
ANAM_URL = os.getenv("ANAM_URL", "https://api.anam.ai/v1")
ANAM_KEY = os.getenv("ANAM_API_KEY", "")
if ANAM_KEY.startswith("plak_hier"):
    ANAM_KEY = ""

MAX_QUESTIONS = 5
MAX_WAIT = 10       # seconden wachten op het gewone model als er een reserve is
BACKUP_TIME = 300   # seconden bij het reservemodel blijven na drukte
backup_until = 0    # tot wanneer we het reservemodel gebruiken

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 20 * 1024 * 1024  # max. 20 MB audio

# Een persoonlijkheid toevoegen? Zet hier een blok bij, de rest volgt vanzelf.
# rate en pitch zijn voor de browserstem; voice en mood voor de Gemini-stem; avatar is het gezicht bij Anam.
PERSONAS = {
    "streng": {
        "name": "Mevrouw De Smet",
        "role": "De strenge HR-manager",
        "color": "#e5484d",
        "brows": 14,
        "rate": 0.95,
        "pitch": 0.8,
        "voice": "Gacrux",
        "mood": "strict, dry and formal",
        "avatar": "edcb8f1a-334f-4cdb-871c-5c513db806a7",
        "style": "Je bent streng, droog en moeilijk te overtuigen. Je spreekt de kandidaat "
                 "aan met 'u'. Je prikt door vage antwoorden heen en vraagt om bewijs.",
    },
    "startup": {
        "name": "Kevin",
        "role": "De veel te enthousiaste startup-CEO",
        "color": "#8e4ec6",
        "brows": -12,
        "rate": 1.15,
        "pitch": 1.25,
        "voice": "Fenrir",
        "mood": "very excited, fast and energetic",
        "avatar": "ecfb2ddb-80ec-4526-88a7-299a4738957c",
        "style": "Je bent extreem enthousiast en gebruikt te veel Engelse startup-termen. "
                 "Alles is 'disruptive'. Toch stel je echte, bruikbare vragen.",
    },
    "nonkel": {
        "name": "Nonkel Luc",
        "role": "De nonkel op het familiefeest",
        "color": "#f08c00",
        "brows": -4,
        "rate": 1.0,
        "pitch": 0.9,
        "voice": "Algenib",
        "mood": "jovial, amused and relaxed",
        "avatar": "81b70170-2e80-4e4b-a6fb-e04ac110dc4b",
        "style": "Je bent een joviale Vlaamse nonkel op een familiefeest. Je begrijpt weinig "
                 "van computers, vergelijkt alles met vroeger en vraagt of er wel geld mee te "
                 "verdienen valt. Je bent grappig, nooit kwetsend.",
    },
    "coach": {
        "name": "Sofie",
        "role": "De rustige recruiter voor beginners",
        "color": "#30a46c",
        "brows": -8,
        "rate": 0.95,
        "pitch": 1.1,
        "voice": "Sulafat",
        "mood": "warm, calm and encouraging",
        "avatar": "6dbc1e47-7768-403e-878a-94d7fcc3677b",
        "style": "Je bent warm, rustig en geduldig. Je stelt eenvoudige, realistische vragen en "
                 "helpt met een kleine hint als een antwoord te kort is. Je maakt geen grappen.",
    },
    "techlead": {
        "name": "Bram",
        "role": "De kritische technische lead",
        "color": "#3e8ed0",
        "brows": 6,
        "rate": 1.05,
        "pitch": 0.85,
        "voice": "Iapetus",
        "mood": "down-to-earth and curious",
        "avatar": "8a339c9f-0666-46bd-ab27-e90acd0409dc",
        "style": "Je bent nuchter en nieuwsgierig. Je vraagt naar echte projecten, gemaakte keuzes, "
                 "fouten en hoe de kandidaat een probleem aanpakt. Pas de vaktermen aan de functie "
                 "aan en vraag nooit om code voor te lezen.",
    },
    "haast": {
        "name": "Meneer Peeters",
        "role": "De directeur zonder tijd",
        "color": "#d6409f",
        "brows": 10,
        "rate": 1.25,
        "pitch": 0.95,
        "voice": "Orus",
        "mood": "rushed, impatient and brisk",
        "avatar": "19d18eb0-5346-4d50-a77f-26b3723ed79d",
        "style": "Je hebt altijd haast en moet zo naar een andere vergadering. Je spreekt de "
                 "kandidaat aan met 'u', stelt korte, directe vragen en wil meteen de kern horen.",
    },
}


class ApiError(Exception):
    """Fout met een boodschap die we aan de gebruiker mogen tonen."""


class OverloadedError(ApiError):
    """De AI-dienst heeft het te druk (code 503) of antwoordt te traag."""


@app.errorhandler(ApiError)
def show_error(error):
    return jsonify(error=str(error)), 502


def call_api(path, timeout=60, **kwargs):
    """Stuur een verzoek naar de gekozen AI-dienst en vertaal fouten naar duidelijke taal."""
    key = os.getenv(AI["key"], "")
    if not key or key.startswith("plak_hier"):
        raise ApiError(f"Geen API-key gevonden. Zet {AI['key']} in het bestand .env en herstart.")
    # Gemini leest de key uit x-goog-api-key, behalve op het adres dat OpenAI nabootst.
    if path.startswith("interactions"):
        headers = {"x-goog-api-key": key}
    else:
        headers = {"Authorization": f"Bearer {key}"}
    try:
        for wait in (1, 0):  # te druk? wacht 1 seconde en probeer nog een keer
            response = requests.post(f"{AI['url']}/{path}", timeout=timeout, headers=headers, **kwargs)
            if response.status_code != 503:
                break
            time.sleep(wait)
    except requests.Timeout:
        raise OverloadedError("De AI-dienst antwoordt te traag. Wacht even en probeer opnieuw.")
    except requests.RequestException:
        raise ApiError("Geen verbinding met de AI-dienst. Controleer je internet.")
    # Gemini geeft bij een foute key code 400 in plaats van 401.
    if response.status_code == 401 or "valid API key" in response.text:
        raise ApiError("De API-key klopt niet. Controleer het bestand .env.")
    if response.status_code == 429:
        raise ApiError("Limiet van de API bereikt. Wacht een minuut en probeer opnieuw.")
    if response.status_code == 503:
        raise OverloadedError("De AI-dienst is overbelast. Wacht even en probeer opnieuw.")
    if not response.ok:
        print(f"Fout van {PROVIDER}:", response.status_code, response.text)
        raise ApiError(f"De AI-dienst gaf fout {response.status_code}. Zie de terminal.")
    return response.json()


def ask_model(messages, **options):
    global backup_until
    body = {"model": AI["chat_model"], "messages": messages,
            "max_completion_tokens": AI["max_tokens"], **options}
    if PROVIDER == "gemini" or "gpt-oss" in AI["chat_model"]:
        body["reasoning_effort"] = "low"  # sneller antwoord
    # Gemini begrijpt dezelfde verzoeken als Groq, maar op een ander adres.
    path = "openai/chat/completions" if PROVIDER == "gemini" else "chat/completions"
    start = time.time()
    if "backup_model" not in AI:
        result = call_api(path, json=body)
    else:
        result = None
        if start > backup_until:
            try:
                result = call_api(path, timeout=MAX_WAIT, json=body)
            except OverloadedError:
                backup_until = time.time() + BACKUP_TIME
                print(f"{body['model']} is te druk of te traag, we gebruiken even {AI['backup_model']}.")
        if result is None:
            body["model"] = AI["backup_model"]
            result = call_api(path, timeout=30, json=body)
    print(f"{body['model']}: antwoord na {time.time() - start:.1f} seconden")
    answer = result["choices"][0]["message"].get("content")
    if not answer:
        raise ApiError("De AI gaf een leeg antwoord. Probeer opnieuw.")
    return answer.strip()


def read_conversation():
    """Haal persona, functie en gesprek uit het verzoek."""
    data = request.get_json()
    persona = PERSONAS.get(data.get("persona"), PERSONAS["streng"])
    job = (data.get("job") or "junior developer")[:100]
    history = [{"role": m["role"], "content": str(m["content"])[:3000]}
               for m in data.get("history", []) if m.get("role") in ("user", "assistant")]
    return persona, job, history


@app.get("/")
def index():
    # Alleen wat de browser nodig heeft; de prompts blijven op de server.
    public = {key: {k: p[k] for k in ("name", "role", "color", "brows", "rate", "pitch")}
              for key, p in PERSONAS.items()}
    features = {"voice": "voice_model" in AI, "avatar": bool(ANAM_KEY)}
    return render_template("index.html", personas=public, max_questions=MAX_QUESTIONS, features=features)


def transcribe_groq(audio):
    result = call_api("audio/transcriptions",
                      files={"file": (audio.filename, audio.read(), audio.mimetype)},
                      data={"model": AI["speech_model"], "language": "nl", "temperature": "0"})
    return result["text"]


def transcribe_gemini(audio):
    """Gemini wil de opname als base64-tekst in JSON in plaats van als bestand."""
    result = call_api("interactions", json={
        "model": AI["speech_model"],
        "store": False,  # Google hoeft de opname niet te bewaren om ze later op te vragen
        "input": [{"type": "audio", "mime_type": audio.mimetype,
                   "data": base64.b64encode(audio.read()).decode()}],
        "generation_config": {"transcription_config": {"language_codes": ["nl-NL"]}},
    })
    return "".join(part.get("text", "")
                   for step in result.get("steps", []) if step.get("type") == "model_output"
                   for part in step.get("content", []))


@app.post("/api/transcribe")
def transcribe():
    audio = request.files["audio"]
    text = transcribe_gemini(audio) if PROVIDER == "gemini" else transcribe_groq(audio)
    return jsonify(text=text.strip())


@app.post("/api/chat")
def chat():
    persona, job, history = read_conversation()
    answers = sum(m["role"] == "user" for m in history)
    done = answers >= MAX_QUESTIONS

    if done:
        task = "Het gesprek is klaar. Reageer kort op het laatste antwoord en neem afscheid. Stel geen vraag."
    elif answers == 0:
        task = "Begroet de kandidaat kort, stel jezelf voor en stel je eerste vraag."
    else:
        task = (f"Dit wordt vraag {answers + 1} van {MAX_QUESTIONS}. Reageer eerst kort op wat de "
                "kandidaat net zei en stel dan precies één vraag. Vraag door als het antwoord vaag was.")

    system = (f"Je bent {persona['name']} en voert een sollicitatiegesprek in het Nederlands voor de "
              f"functie '{job}'. {persona['style']} {task} "
              "Gebruik maximaal 3 korte zinnen. Je tekst wordt voorgelezen: geen opmaak, lijstjes of "
              "emoji. Vraag nooit naar leeftijd, gezondheid, geloof, afkomst of gezinsplannen.")
    # Het model verwacht een bericht van de gebruiker om op te reageren.
    start = [{"role": "user", "content": "(De kandidaat komt binnen.)"}]
    return jsonify(text=ask_model([{"role": "system", "content": system}] + start + history), done=done)


@app.post("/api/feedback")
def feedback():
    persona, job, history = read_conversation()
    transcript = "\n".join(
        f"{'Kandidaat' if m['role'] == 'user' else 'Recruiter'}: {m['content']}" for m in history)
    system = (f"Je bent een eerlijke sollicitatiecoach. Beoordeel de kandidaat voor de functie '{job}'. "
              "Baseer je alleen op het gesprek en verzin niets. Let niet op accent of kleine taalfouten, "
              "want de tekst komt uit spraakherkenning. Antwoord in het Nederlands, alleen met JSON: "
              '{"scores": {"Duidelijkheid": 0-10, "Concrete voorbeelden": 0-10, "Motivatie": 0-10}, '
              '"sterk": "één zin", "beter": "één zin met een concrete tip", '
              f'"quote": "één grappige slotzin in de stijl van {persona["name"]}"}}')
    raw = ask_model([{"role": "system", "content": system}, {"role": "user", "content": transcript}],
                    response_format={"type": "json_object"})
    try:
        result = json.loads(raw)
        scores = {str(k): max(0, min(10, round(float(v)))) for k, v in result["scores"].items()}
        return jsonify(scores=scores, sterk=result["sterk"], beter=result["beter"], quote=result["quote"])
    except (ValueError, KeyError, TypeError, AttributeError):
        raise ApiError("De feedback kwam niet goed door. Probeer opnieuw.")


@app.post("/api/speak")
def speak():
    """Zet de tekst van de recruiter om in een menselijke stem (alleen met Gemini)."""
    if "voice_model" not in AI:
        raise ApiError("Deze AI-dienst heeft geen stem.")
    data = request.get_json()
    persona = PERSONAS.get(data.get("persona"), PERSONAS["streng"])
    start = time.time()
    result = call_api("interactions", timeout=15, json={
        "model": AI["voice_model"],
        "store": False,
        "input": [{"type": "user_input", "content": [{
            "type": "text", "text": str(data["text"])[:1000],
            "annotations": [{"type": "speech_metadata", "style": persona["mood"]}]}]}],
        "response_format": {"type": "audio"},
        "generation_config": {"speech_config": [{"voice": persona["voice"]}]},
    })
    print(f"{AI['voice_model']}: stem na {time.time() - start:.1f} seconden")
    sound = [part["data"] for step in result.get("steps", []) if step.get("type") == "model_output"
             for part in step.get("content", []) if part.get("type") == "audio"]
    if not sound:
        raise ApiError("De AI gaf geen geluid terug.")
    return Response(base64.b64decode(sound[-1]), mimetype="audio/wav")


def anam(method, path, **kwargs):
    """Stuur een verzoek naar Anam. Bij een fout gebruikt de browser het getekende gezicht."""
    try:
        response = requests.request(method, f"{ANAM_URL}/{path}", timeout=10,
                                    headers={"Authorization": f"Bearer {ANAM_KEY}"}, **kwargs)
        if response.ok:
            return response.json()
        print("Fout van Anam:", response.status_code, response.text[:300])
    except requests.RequestException as error:
        print("Geen verbinding met Anam:", type(error).__name__)
    raise ApiError("Het gezicht van de recruiter is niet beschikbaar.")


@app.get("/api/avatar/<key>")
def avatar(key):
    """Foto en bewegende video van de recruiter, voor als die niet praat."""
    persona = PERSONAS.get(key, PERSONAS["streng"])
    data = anam("GET", f"avatars/{persona['avatar']}")
    return jsonify(image=data.get("imageUrl"), video=data.get("videoUrl"))


@app.post("/api/avatar/session")
def avatar_session():
    """Tijdelijke toegang voor de browser, zodat onze key op de server blijft."""
    persona = PERSONAS.get(request.get_json().get("persona"), PERSONAS["streng"])
    data = anam("POST", "auth/session-token", json={
        "personaConfig": {
            "avatarId": persona["avatar"],
            "avatarModel": "cara-4.1-express",
            "enableAudioPassthrough": True,  # wij leveren het geluid, Anam beweegt de lippen
            "maxSessionLengthSeconds": 120,
        },
        "sessionOptions": {"dataRetention": {"recording": False, "transcripts": False}},
    })
    return jsonify(token=data["sessionToken"])


if __name__ == "__main__":
    print("AI-dienst:", PROVIDER, "| menselijk gezicht:", "aan" if ANAM_KEY else "uit (geen ANAM_API_KEY)")
    app.run(port=5000)
