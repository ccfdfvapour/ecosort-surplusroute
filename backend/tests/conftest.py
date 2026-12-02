import io
from datetime import timedelta

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from backend.app.main import create_app
from backend.app.models import utcnow


@pytest.fixture
def client(tmp_path):
    with TestClient(create_app(tmp_path/'test.sqlite3', seed=False)) as c:
        yield c


@pytest.fixture
def seeded(tmp_path):
    with TestClient(create_app(tmp_path/'seeded.sqlite3')) as c:
        yield c


@pytest.fixture
def image_bytes():
    buf = io.BytesIO()
    Image.new('RGB', (96, 96), (183, 142, 75)).save(buf, format='PNG')
    return buf.getvalue()


def payload(kind='donor', **overrides):
    return dict(kind=kind, name='Test Kitchen' if kind == 'donor' else 'Test Shelter',
                item='Vegetable lunches', category='food', quantity_kg=20,
                expires_at=(utcnow()+timedelta(hours=6)).isoformat(), perishability=.8,
                lat=37.776 if kind == 'donor' else 37.779, lng=-122.419,
                tags=['vegan', 'chilled'] if kind == 'donor' else ['chilled', 'ambient'],
                requirements=[], **{}) | overrides


def pair(client, **donor_overrides):
    d = client.post('/api/posts', json=payload(**donor_overrides)).json()
    r = client.post('/api/posts', json=payload('recipient')).json()
    return d, r
