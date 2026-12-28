# AI Recruiter

*[Lees dit in het Nederlands](README.md)*

Practise a job interview on a video call with an AI recruiter. You answer 5 questions out loud and get a score for every answer. The app itself is in Dutch.

## What can it do?

- **Six recruiters**, from the patient Sofie to the strict Mevrouw De Smet, each with their own voice and face.
- **Questions about your CV.** Upload a PDF or TXT and the recruiter asks about your own experience.
- **Feedback:** a score out of 100 per answer, a concrete tip and an estimated chance of being hired.
- **Account (optional):** look back at your past interviews and scores.

## How does it work?

1. The app starts listening when the recruiter is done and stops after 2.5 seconds of silence. You can also use the space bar or type.
2. A speech model turns the recording into text.
3. A language model comes up with the next question.
4. The recruiter says that question out loud. After 5 answers, the language model writes the feedback.

| Part | Technology |
|---|---|
| Server | Python with Flask |
| Pages | HTML, CSS and JavaScript, no framework |
| AI | Google Gemini or Groq |
| Human face | Anam (optional) |
| Database | SQLite, or Supabase (PostgreSQL) |

If a service fails, the interview continues where it can: a backup model when Gemini is busy or you reach your limit, the browser's voice instead of the AI voice, and a drawn face instead of the avatar.

## Getting started on Windows

You need Python and a free API key from [Gemini](https://aistudio.google.com/apikey) or [Groq](https://console.groq.com/keys).

1. Install everything, from the project folder:

   ```
   py -m venv .venv
   .venv/Scripts/python -m pip install -r requirements.txt
   cp .env.example .env
   ```

2. Open `.env`, choose your service and paste your key:

   ```
   PROVIDER=gemini
   GEMINI_API_KEY=your_key
   ```

3. Start the app:

   ```
   .venv/Scripts/python app.py
   ```

4. Open http://localhost:5000 in Edge or Chrome and allow the microphone. You can refuse the camera.

Press `Ctrl+C` to stop. Restart the app after every change to `.env`.

## Settings in `.env`

| Name | Purpose | Required? |
|---|---|---|
| `PROVIDER` | `gemini` or `groq` (default) | No |
| `GEMINI_API_KEY` | Key for Gemini | With `PROVIDER=gemini` |
| `GROQ_API_KEY` | Key for Groq | With `PROVIDER=groq` |
| `ANAM_API_KEY` | Human face, key from https://lab.anam.ai | No |
| `DATABASE_URL` | Store accounts in Supabase | Only on Vercel |
| `SECRET_KEY` | Protects the login cookie | Only on Vercel |

The AI voices only work with Gemini. With Groq you hear the browser's voice. The avatar's lips only move along with the Gemini voice.

## Storing accounts in Supabase

Without `DATABASE_URL`, accounts are stored in `data/app.db` on your own computer. To use Supabase:

1. Create a project at https://supabase.com and save the database password.
2. Click **Connect**, choose **Transaction pooler** and copy the connection string.
3. Add it to `.env` as `DATABASE_URL`, with your password filled in.
4. Restart the app. It creates the tables itself.

Existing local accounts are not moved. A free project pauses after about a week of low activity. You can switch it back on in Supabase.

## Deploying to Vercel

1. Import the GitHub repository at https://vercel.com/new
2. Add your settings under **Environment Variables**, including `DATABASE_URL` and `SECRET_KEY`. Create a `SECRET_KEY` like this:

   ```
   .venv/Scripts/python -c "import secrets; print(secrets.token_hex(32))"
   ```

3. Click **Deploy**.

Note: anyone with the link uses your API keys and limits.

## Privacy

- Your recordings, answers and CV are sent to Gemini or Groq. On Gemini's free tier, Google may use them to improve its products.
- The app does not store your CV or recordings. It only stores interviews when you are logged in, and you can delete them.
- Your camera image never leaves your browser.
- With an Anam key, the recruiter's voice is sent to Anam.
- Never put `.env` or `data/` on GitHub. Both are already in `.gitignore`.

## Limitations

- The scores and the hiring chance are AI estimates. They are meant for practice, not for judging real candidates.
- An answer can last 2 minutes at most.
- Scanned CVs don't work, because they contain no text.
- A forgotten password can't be recovered.

## Making changes

| File | Contents |
|---|---|
| `app.py` | Server, recruiters and prompts |
| `database.py` | Accounts and saved interviews |
| `templates/` | The pages |
| `public/static/script.js` | Interview flow and results |
| `public/static/mic.js` | Microphone and automatic listening |
| `public/static/call.js` | Voice, avatar and camera |

Want to add a recruiter? Add a block to `PERSONAS` in `app.py`. The rest follows automatically.

Made by Omer, an applied computer science student.
