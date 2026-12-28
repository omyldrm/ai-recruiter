# AI-recruiter

Oefen een sollicitatiegesprek met een AI-recruiter, met je stem. Kies een persoonlijkheid,
beantwoord 5 vragen en krijg feedback. Achteraf kan je het hele gesprek nalezen en downloaden.

**Hoe het werkt:** microfoon → Whisper (spraak naar tekst) → gpt-oss-120b (vragen en feedback) → stem van de browser.
Whisper en het taalmodel draaien via de API van Groq. Je kan ook Google Gemini gebruiken (zie hieronder). De app zelf is Python (Flask) met HTML en JavaScript.

## Starten (Windows, PowerShell)

1. Maak een API-key op https://console.groq.com/keys (Groq) of https://aistudio.google.com/apikey (Gemini)
2. Voer uit in deze map:

```powershell
py -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
copy .env.example .env
notepad .env
```

3. Plak je key in `.env`, sla op en start:

```powershell
.venv\Scripts\python app.py
```

4. Open http://localhost:5000 in Microsoft Edge en sta de microfoon toe.

Stoppen: `Ctrl+C` in de terminal.

## Wisselen tussen Groq en Gemini

Zet in `.env` de dienst die je wil gebruiken en herstart de app:

```
PROVIDER=gemini
GEMINI_API_KEY=jouw_key
```

Met `PROVIDER=groq` ga je terug. Beide keys mogen tegelijk in `.env` staan.

## Menselijke stem en gezicht

- **Stem:** met `PROVIDER=gemini` praat elke recruiter met een eigen AI-stem. Lukt dat niet, dan neemt de stem van de browser het over.
- **Gezicht:** maak een gratis key op https://lab.anam.ai en zet `ANAM_API_KEY=jouw_key` in `.env`. Zonder key zie je een getekend gezicht. De lippen bewegen alleen mee met de Gemini-stem.

## Goed om te weten

- Je stemopname en antwoorden gaan naar de gekozen dienst (Groq of Google). De app zelf bewaart niets.
- Met een Anam-key gaat ook de stem van de recruiter naar Anam. Je eigen camerabeeld verlaat je browser niet.
- Bij de gratis versie van Gemini mag Google je gegevens gebruiken om zijn producten te verbeteren.
- Zet `.env` nooit op GitHub (staat al in `.gitignore`).
- Een opname stopt vanzelf na 2 minuten.
- De scores zijn om te oefenen, niet om echte kandidaten te beoordelen.
- Nieuwe persoonlijkheid? Voeg een blok toe aan `PERSONAS` in `app.py`.
