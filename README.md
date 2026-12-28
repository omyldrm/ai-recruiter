# AI-recruiter

Oefen een sollicitatiegesprek met een AI-recruiter, met je stem. Kies een persoonlijkheid,
beantwoord 5 vragen en krijg feedback. Achteraf kan je het hele gesprek nalezen en downloaden.

**Hoe het werkt:** microfoon → Whisper (spraak naar tekst) → gpt-oss-120b (vragen en feedback) → stem van de browser.
Whisper en het taalmodel draaien via de API van Groq. De app zelf is Python (Flask) met HTML en JavaScript.

## Starten (Windows, PowerShell)

1. Maak een API-key op https://console.groq.com/keys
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

## Goed om te weten

- Je stemopname en antwoorden gaan naar Groq. De app zelf bewaart niets.
- Zet `.env` nooit op GitHub (staat al in `.gitignore`).
- Een opname stopt vanzelf na 2 minuten.
- De scores zijn om te oefenen, niet om echte kandidaten te beoordelen.
- Nieuwe persoonlijkheid? Voeg een blok toe aan `PERSONAS` in `app.py`.
