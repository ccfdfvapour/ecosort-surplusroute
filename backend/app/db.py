import json
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timedelta
from pathlib import Path

from .models import utcnow


@contextmanager
def connect(path):
    conn = sqlite3.connect(str(path), timeout=20)
    conn.row_factory = sqlite3.Row
    conn.execute('PRAGMA foreign_keys=ON')
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db(path, seed=True):
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    with connect(path) as db:
        db.executescript('''
        CREATE TABLE IF NOT EXISTS posts (
          id INTEGER PRIMARY KEY, kind TEXT NOT NULL, name TEXT NOT NULL,
          item TEXT NOT NULL, category TEXT NOT NULL, quantity_kg REAL NOT NULL,
          remaining_kg REAL NOT NULL, expires_at TEXT NOT NULL,
          perishability REAL NOT NULL, lat REAL NOT NULL, lng REAL NOT NULL,
          tags TEXT NOT NULL, requirements TEXT NOT NULL, created_at TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS routes (
          id INTEGER PRIMARY KEY, plan TEXT NOT NULL, status TEXT NOT NULL,
          created_at TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS ledger (
          id INTEGER PRIMARY KEY, route_id INTEGER UNIQUE REFERENCES routes(id),
          diverted_kg REAL NOT NULL, co2e_kg REAL NOT NULL, meals REAL NOT NULL,
          details TEXT NOT NULL, created_at TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS sort_checks (
          id INTEGER PRIMARY KEY, participant TEXT NOT NULL, sample_id TEXT NOT NULL,
          profile TEXT NOT NULL, correct INTEGER NOT NULL, created_at TEXT NOT NULL,
          UNIQUE(participant, sample_id, profile));
        CREATE TABLE IF NOT EXISTS metadata (key TEXT PRIMARY KEY, value TEXT);
        ''')
        if seed and not db.execute("SELECT 1 FROM metadata WHERE key='seeded'").fetchone():
            now = utcnow()
            rows = [
                ('donor', 'Juniper Kitchen', 'Seasonal grain bowls', 'food', 24, 2.2, .95, 37.781, -122.414, ['vegan', 'chilled'], []),
                ('donor', 'The Daily Loaf', 'Sourdough & pastries', 'food', 18, 5, .55, 37.769, -122.428, ['vegetarian', 'ambient'], []),
                ('donor', 'Market Street Grocer', 'Fresh seasonal produce', 'food', 32, 3.5, .85, 37.779, -122.435, ['vegan', 'ambient'], []),
                ('donor', 'Campus Commons', 'Prepared vegetable lunches', 'food', 16, 1.5, 1, 37.765, -122.417, ['vegan', 'chilled'], []),
                ('donor', 'Studio Supply', 'Clean cardboard sheets', 'material', 12, 24, .1, 37.787, -122.426, ['clean', 'ambient'], []),
                ('recipient', 'Tenderloin Community Fridge', 'Community food support', 'food', 40, 10, .5, 37.784, -122.412, ['chilled', 'ambient'], []),
                ('recipient', 'Mission Neighborhood Shelter', 'Evening meal service', 'food', 45, 10, .5, 37.76, -122.421, ['chilled', 'ambient'], ['vegetarian']),
                ('recipient', 'Community Makerspace', 'Reusable art materials', 'material', 25, 24, .1, 37.789, -122.432, ['ambient'], ['clean']),
            ]
            for kind, name, item, cat, kg, hours, per, lat, lng, tags, req in rows:
                insert_post(db, dict(kind=kind, name=name, item=item, category=cat,
                    quantity_kg=kg, expires_at=(now+timedelta(hours=hours)).isoformat(),
                    perishability=per, lat=lat, lng=lng, tags=tags, requirements=req))
            db.execute("INSERT INTO metadata VALUES ('seeded',?)", (now.isoformat(),))


def insert_post(db, data):
    values = dict(data)
    values['expires_at'] = datetime.fromisoformat(str(values['expires_at']).replace('Z', '+00:00')).isoformat()
    values['tags'] = json.dumps(values['tags'])
    values['requirements'] = json.dumps(values['requirements'])
    values['remaining_kg'] = values['quantity_kg']
    values['created_at'] = utcnow().isoformat()
    keys = ','.join(values)
    cur = db.execute(f"INSERT INTO posts ({keys}) VALUES ({','.join('?' for _ in values)})", tuple(values.values()))
    return cur.lastrowid


def post_dict(row):
    result = dict(row)
    result['tags'] = json.loads(result['tags'])
    result['requirements'] = json.loads(result['requirements'])
    return result

