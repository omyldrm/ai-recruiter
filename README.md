# AI-recruiter

*[Read this in English](README.en.md)*

Oefen een sollicitatiegesprek in een videogesprek met een AI-recruiter. Je antwoordt hardop op 5 vragen en krijgt een score op elk antwoord. De app zelf is in het Nederlands.

## Wat kan het?

- **Zes recruiters**, van de geduldige Sofie tot de strenge Mevrouw De Smet, elk met een eigen stem en gezicht.
- **Vragen over je cv.** Laad een pdf of txt op en de recruiter vraagt door over jouw ervaring.
- **Feedback:** een score op 100 per antwoord, een concrete tip en een geschatte kans om aangenomen te worden.
- **Account (niet verplicht):** bekijk je vorige gesprekken en scores.

## Hoe werkt het?

1. De app luistert zodra de recruiter klaar is en stopt als je 2,5 seconden zwijgt. De spatiebalk of typen kan ook.
2. Een spraakmodel zet de opname om in tekst.
3. Een taalmodel bedenkt de volgende vraag.
4. De recruiter spreekt die vraag uit. Na 5 antwoorden maakt het taalmodel de feedback.

| Onderdeel | Techniek |
|---|---|
| Server | Python met Flask |
| Pagina's | HTML, CSS en JavaScript, zonder framework |
| AI | Google Gemini of Groq |
| Menselijk gezicht | Anam (optioneel) |
| Database | SQLite, of Supabase (PostgreSQL) |

Als een dienst uitvalt, gaat het gesprek zo veel mogelijk door: een reservemodel als Gemini het te druk heeft of je limiet op is, de stem van de browser in plaats van de AI-stem, en een getekend gezicht in plaats van de avatar.

## Starten op Windows

Je hebt Python nodig en een gratis API-key van [Gemini](https://aistudio.google.com/apikey) of [Groq](https://console.groq.com/keys).

1. Installeer alles, in de map van het project:

   ```
   py -m venv .venv
   .venv/Scripts/python -m pip install -r requirements.txt
   cp .env.example .env
   ```

2. Open `.env`, kies je dienst en plak je key:

   ```
   PROVIDER=gemini
   GEMINI_API_KEY=jouw_key
   ```

3. Start de app:

   ```
   .venv/Scripts/python app.py
   ```

4. Open http://localhost:5000 in Edge of Chrome en sta de microfoon toe. De camera mag je weigeren.

Stoppen doe je met `Ctrl+C`. Herstart de app na elke wijziging in `.env`.

## Instellingen in `.env`

| Naam | Waarvoor | Nodig? |
|---|---|---|
| `PROVIDER` | `gemini` of `groq` (standaard) | Nee |
| `GEMINI_API_KEY` | Key voor Gemini | Bij `PROVIDER=gemini` |
| `GROQ_API_KEY` | Key voor Groq | Bij `PROVIDER=groq` |
| `ANAM_API_KEY` | Menselijk gezicht, key van https://lab.anam.ai | Nee |
| `DATABASE_URL` | Accounts bewaren in Supabase | Alleen op Vercel |
| `SECRET_KEY` | Beveiligt de login-cookie | Alleen op Vercel |

De AI-stemmen werken alleen met Gemini. Met Groq hoor je de stem van de browser. De lippen van de avatar bewegen alleen mee met de Gemini-stem.

## Accounts in Supabase bewaren

Zonder `DATABASE_URL` staan accounts in `data/app.db` op je eigen computer. Voor Supabase:

1. Maak een project op https://supabase.com en bewaar het databasewachtwoord.
2. Klik op **Connect**, kies **Transaction pooler** en kopieer de connection string.
3. Zet die in `.env` als `DATABASE_URL`, met je wachtwoord ingevuld.
4. Herstart de app. Ze maakt de tabellen zelf aan.

Bestaande lokale accounts verhuizen niet mee. Een gratis project pauzeert na ongeveer een week met weinig gebruik. Je zet het weer aan in Supabase.

## Online zetten met Vercel

1. Importeer de GitHub-repository op https://vercel.com/new
2. Voeg je instellingen toe bij **Environment Variables**, ook `DATABASE_URL` en `SECRET_KEY`. Een `SECRET_KEY` maak je zo:

   ```
   .venv/Scripts/python -c "import secrets; print(secrets.token_hex(32))"
   ```

3. Klik op **Deploy**.

Let op: iedereen met de link gebruikt jouw API-keys en limieten.

## Privacy

- Je opnames, antwoorden en cv gaan naar Gemini of Groq. Bij de gratis versie van Gemini mag Google ze gebruiken om zijn producten te verbeteren.
- De app bewaart je cv en opnames niet. Gesprekken bewaart ze alleen als je ingelogd bent, en die kan je wissen.
- Je camerabeeld verlaat je browser niet.
- Met een Anam-key gaat de stem van de recruiter naar Anam.
- Zet `.env` en `data/` nooit op GitHub. Ze staan al in `.gitignore`.

## Beperkingen

- De scores en de kans zijn schattingen van een AI. Ze zijn bedoeld om te oefenen, niet om echte kandidaten te beoordelen.
- Een antwoord mag hoogstens 2 minuten duren.
- Een gescand cv werkt niet, want daar zit geen tekst in.
- Een vergeten wachtwoord kan je niet herstellen.

## Zelf aanpassen

| Bestand | Inhoud |
|---|---|
| `app.py` | Server, recruiters en prompts |
| `database.py` | Accounts en bewaarde gesprekken |
| `templates/` | De pagina's |
| `public/static/script.js` | Verloop van het gesprek en resultaat |
| `public/static/mic.js` | Microfoon en automatisch luisteren |
| `public/static/call.js` | Stem, avatar en camera |

Een recruiter toevoegen? Zet een blok bij in `PERSONAS` in `app.py`. De rest volgt vanzelf.

Gemaakt door Omer, student toegepaste informatica.
