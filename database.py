"""Accounts en bewaarde gesprekken, in één SQLite-bestand (data/app.db)."""
import json
import os
import secrets
import sqlite3
from contextlib import contextmanager
from datetime import datetime
from pathlib import Path

FOLDER = Path(os.getenv("DATA_DIR") or Path(__file__).parent / "data")
FOLDER.mkdir(exist_ok=True)

TABLES = """
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT, -- nooit een oud id hergebruiken, anders werkt een oude cookie weer
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    name TEXT NOT NULL,
    password TEXT NOT NULL              -- alleen de hash, nooit het wachtwoord zelf
);
CREATE TABLE IF NOT EXISTS interviews (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created TEXT NOT NULL,
    persona TEXT NOT NULL,
    job TEXT NOT NULL,
    history TEXT NOT NULL,              -- het gesprek, als JSON
    result TEXT NOT NULL                -- scores en feedback, als JSON
);
"""


@contextmanager
def connect():
    """Open de database, bewaar de wijzigingen en sluit weer af."""
    db = sqlite3.connect(FOLDER / "app.db")
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys = ON")  # nodig om gesprekken mee te wissen met het account
    try:
        with db:
            yield db
    finally:
        db.close()


with connect() as setup:
    setup.executescript(TABLES)


def secret_key():
    """Sleutel waarmee Flask de login-cookie ondertekent. Wordt één keer aangemaakt."""
    file = FOLDER / "secret_key"
    if not file.exists():
        file.write_text(secrets.token_hex(32))
    return file.read_text()


# De vraagtekens in de SQL vult SQLite zelf veilig in. Zo is SQL-injectie niet mogelijk.
def add_user(username, name, password_hash):
    """Geeft het id terug, of None als de gebruikersnaam al bestaat."""
    try:
        with connect() as db:
            return db.execute("INSERT INTO users (username, name, password) VALUES (?, ?, ?)",
                              (username, name, password_hash)).lastrowid
    except sqlite3.IntegrityError:
        return None


def get_user(user_id):
    with connect() as db:
        return db.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()


def find_user(username):
    with connect() as db:
        return db.execute("SELECT * FROM users WHERE username = ?", (username,)).fetchone()


def set_name(user_id, name):
    with connect() as db:
        db.execute("UPDATE users SET name = ? WHERE id = ?", (name, user_id))


def set_password(user_id, password_hash):
    with connect() as db:
        db.execute("UPDATE users SET password = ? WHERE id = ?", (password_hash, user_id))


def delete_user(user_id):
    with connect() as db:
        db.execute("DELETE FROM users WHERE id = ?", (user_id,))


def add_interview(user_id, persona, job, history, result):
    with connect() as db:
        db.execute("INSERT INTO interviews (user_id, created, persona, job, history, result) "
                   "VALUES (?, ?, ?, ?, ?, ?)",
                   (user_id, datetime.now().strftime("%d/%m/%Y %H:%M"), persona, job,
                    json.dumps(history), json.dumps(result)))


def get_interviews(user_id):
    """Alle gesprekken van deze gebruiker, het nieuwste eerst."""
    with connect() as db:
        rows = db.execute("SELECT * FROM interviews WHERE user_id = ? ORDER BY id DESC", (user_id,)).fetchall()
    return [{**row, "history": json.loads(row["history"]), "result": json.loads(row["result"])}
            for row in map(dict, rows)]


def delete_interview(user_id, interview_id):
    # Ook op user_id zoeken: zo kan niemand een gesprek van iemand anders wissen.
    with connect() as db:
        db.execute("DELETE FROM interviews WHERE id = ? AND user_id = ?", (interview_id, user_id))
