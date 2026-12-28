# AI-recruiter

Oefen een sollicitatiegesprek met een AI-recruiter, met je stem. Kies een persoonlijkheid,
beantwoord 5 vragen en krijg feedback. Laad je cv op en de vragen gaan over jouw ervaring.
Achteraf krijg je een score op 100 per antwoord en een geschatte kans om aangenomen te worden.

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

## Account

Een account is niet verplicht. Als je ingelogd bent, bewaart de app je gesprekken en scores. Je kan je naam en
wachtwoord wijzigen, gesprekken wissen en je account verwijderen. Zonder extra instellingen staat alles in `data/app.db` op je eigen computer.
Zet de map `data` nooit op GitHub (staat al in `.gitignore`).

### Bewaren in Supabase

1. Maak een project op https://supabase.com en bewaar het databasewachtwoord.
2. Klik bovenaan op **Connect**, kies **Transaction pooler** en kopieer de connection string.
3. Zet hem in `.env` met je wachtwoord ingevuld: `DATABASE_URL=postgresql://postgres.xxx:wachtwoord@....pooler.supabase.com:6543/postgres`
4. Herstart de app. De tabellen maakt ze zelf aan.

Haal `DATABASE_URL` weer weg om terug te gaan naar het lokale bestand. Accounts verhuizen niet mee.
Een gratis project pauzeert als het ongeveer een week weinig gebruikt is. Zet het dan weer aan in Supabase.

## Online zetten met Vercel

1. Zet de code op GitHub en importeer de repository op https://vercel.com/new
2. Voeg bij Environment Variables je instellingen uit `.env` toe. `DATABASE_URL` (Supabase) en `SECRET_KEY` zijn daar verplicht.
   Een `SECRET_KEY` maak je met `python -c "import secrets; print(secrets.token_hex(32))"`.
3. Klik op Deploy. Na elke push naar `main` zet Vercel de nieuwe versie online.

Wie de link heeft, gebruikt jouw API-keys en limieten.

## Menselijke stem en gezicht

- **Stem:** met `PROVIDER=gemini` praat elke recruiter met een eigen AI-stem. Lukt dat niet, dan neemt de stem van de browser het over.
- **Gezicht:** maak een gratis key op https://lab.anam.ai en zet `ANAM_API_KEY=jouw_key` in `.env`. Zonder key zie je een getekend gezicht. De lippen bewegen alleen mee met de Gemini-stem.

## Goed om te weten

- Je stemopname, antwoorden en cv gaan naar de gekozen dienst (Groq of Google). De app bewaart je cv en opnames niet, en gesprekken alleen als je ingelogd bent.
- Met een Anam-key gaat ook de stem van de recruiter naar Anam. Je eigen camerabeeld verlaat je browser niet.
- Bij de gratis versie van Gemini mag Google je gegevens gebruiken om zijn producten te verbeteren.
- Zet `.env` nooit op GitHub (staat al in `.gitignore`).
- Een opname stopt vanzelf na 2 minuten.
- De scores en de kans zijn schattingen om te oefenen, niet om echte kandidaten te beoordelen.
- Nieuwe persoonlijkheid? Voeg een blok toe aan `PERSONAS` in `app.py`.
