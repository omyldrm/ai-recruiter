"""Accounts en bewaarde gesprekken.

Met DATABASE_URL in .env gaat alles naar Supabase (PostgreSQL).
Zonder DATABASE_URL gebruikt de app een lokaal bestand: data/app.db (SQLite).
"""
import json
import os
import secrets
import sqlite3
from contextlib import contextmanager
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

import psycopg
from dotenv import load_dotenv
from psycopg.rows import dict_row

load_dotenv()

FOLDER = Path(os.getenv("DATA_DIR") or Path(__file__).parent / "data")
URL = os.getenv("DATABASE_URL", "").strip()
if URL.startswith("plak_hier"):
    URL = ""

# Alleen de nummering van de rijen schrijf je in beide databases anders.
# Een oud id mag nooit terugkomen, anders werkt een oude login-cookie voor iemand anders.
ID = "BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY" if URL else "INTEGER PRIMARY KEY AUTOINCREMENT"
TABLES = f"""
CREATE TABLE IF NOT EXISTS users (
    id {ID},
    username TEXT NOT NULL,
    name TEXT NOT NULL,
    password TEXT NOT NULL              -- alleen de hash, nooit het wachtwoord zelf
);
CREATE UNIQUE INDEX IF NOT EXISTS users_username ON users (lower(username));
CREATE TABLE IF NOT EXISTS interviews (
    id {ID},
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created TEXT NOT NULL,
    persona TEXT NOT NULL,
    job TEXT NOT NULL,
    history TEXT NOT NULL,              -- het gesprek, als JSON
    result TEXT NOT NULL                -- scores en feedback, als JSON
);
CREATE INDEX IF NOT EXISTS interviews_user ON interviews (user_id);
"""
# Supabase zet tabellen ook op een openbare web-API. Met row level security en zonder
# regels krijgt niemand daar iets te zien. Onze server is eigenaar en mag wel alles.
LOCK_TABLES = """
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE interviews ENABLE ROW LEVEL SECURITY;
"""


# Op Vercel kan de app geen bestanden bewaren.
if os.getenv("VERCEL") and not (URL and os.getenv("SECRET_KEY")):
    raise SystemExit("Zet DATABASE_URL en SECRET_KEY bij de Environment Variables van je Vercel-project.")


class DatabaseError(Exception):
    """De database is niet bereikbaar."""


@contextmanager
def connect():
    """Open de database, bewaar de wijzigingen en sluit weer af."""
    db = None
    try:
        if URL:
            # Versleuteld verbinden. De pooler van Supabase kan geen prepared statements aan.
            ssl = {} if "sslmode=" in URL else {"sslmode": "require"}
            db = psycopg.connect(URL, connect_timeout=5, prepare_threshold=None, row_factory=dict_row, **ssl)
        else:
            FOLDER.mkdir(exist_ok=True)
            db = sqlite3.connect(FOLDER / "app.db")
            db.row_factory = sqlite3.Row
            db.execute("PRAGMA foreign_keys = ON")  # nodig om gesprekken mee te wissen met het account
        with db:
            yield db
    except (psycopg.OperationalError, sqlite3.OperationalError) as error:
        print("Databasefout:", error)
        raise DatabaseError("Geen verbinding met de database. Probeer het later opnieuw.") from error
    finally:
        if db:
            db.close()


def run(sql, *values):
    """Voer één opdracht uit en geef de rijen terug.

    De database vult de waarden zelf veilig in. Zo is SQL-injectie niet mogelijk.
    """
    if not URL:
        sql = sql.replace("%s", "?")  # SQLite schrijft een vraagteken
    with connect() as db:
        cursor = db.execute(sql, values)
        return [dict(row) for row in cursor.fetchall()] if cursor.description else []


def create_tables():
    with connect() as db:
        if URL:
            db.execute(TABLES + LOCK_TABLES)
        else:
            db.executescript(TABLES)


try:
    create_tables()
except (DatabaseError, psycopg.Error) as problem:
    raise SystemExit("Kan de database niet openen. Controleer DATABASE_URL in .env (wachtwoord ingevuld? "
                     f"project niet gepauzeerd?).\n{problem.__cause__ or problem}")


def secret_key():
    """Sleutel waarmee Flask de login-cookie ondertekent. Wordt één keer aangemaakt."""
    FOLDER.mkdir(exist_ok=True)
    file = FOLDER / "secret_key"
    if not file.exists():
        file.write_text(secrets.token_hex(32))
    return file.read_text()


# ---------- Gebruikers ----------
def add_user(username, name, password_hash):
    """Geeft het id terug, of None als de gebruikersnaam al bestaat."""
    try:
        return run("INSERT INTO users (username, name, password) VALUES (%s, %s, %s) RETURNING id",
                   username, name, password_hash)[0]["id"]
    except (sqlite3.IntegrityError, psycopg.IntegrityError):
        return None


def get_user(user_id):
    return next(iter(run("SELECT * FROM users WHERE id = %s", user_id)), None)


def find_user(username):
    return next(iter(run("SELECT * FROM users WHERE lower(username) = lower(%s)", username)), None)


def set_name(user_id, name):
    run("UPDATE users SET name = %s WHERE id = %s", name, user_id)


def set_password(user_id, password_hash):
    run("UPDATE users SET password = %s WHERE id = %s", password_hash, user_id)


def delete_user(user_id):
    run("DELETE FROM users WHERE id = %s", user_id)


# ---------- Gesprekken ----------
def add_interview(user_id, persona, job, history, result):
    run("INSERT INTO interviews (user_id, created, persona, job, history, result) VALUES (%s, %s, %s, %s, %s, %s)",
        user_id, datetime.now(ZoneInfo("Europe/Brussels")).strftime("%d/%m/%Y %H:%M"), persona, job, json.dumps(history), json.dumps(result))


def get_interviews(user_id):
    """Alle gesprekken van deze gebruiker, het nieuwste eerst."""
    rows = run("SELECT * FROM interviews WHERE user_id = %s ORDER BY id DESC", user_id)
    return [{**row, "history": json.loads(row["history"]), "result": json.loads(row["result"])} for row in rows]


def delete_interview(user_id, interview_id):
    # Ook op user_id zoeken: zo kan niemand een gesprek van iemand anders wissen.
    run("DELETE FROM interviews WHERE id = %s AND user_id = %s", interview_id, user_id)
