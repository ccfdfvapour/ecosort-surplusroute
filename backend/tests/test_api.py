from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta

import pytest
from fastapi.testclient import TestClient

from backend.app.db import connect
from backend.app.main import create_app
from backend.app.models import utcnow
from conftest import pair, payload


def test_crud_lifecycle(client):
    assert client.get('/api/posts').json() == []
    response = client.post('/api/posts',json=payload())
    assert response.status_code == 201
    post_id = response.json()['id']
    assert response.json()['remaining_kg'] == 20
    response = client.put(f'/api/posts/{post_id}',json=payload(quantity_kg=30))
    assert response.status_code == 200 and response.json()['remaining_kg'] == 30
    assert client.delete(f'/api/posts/{post_id}').status_code == 204
    assert client.get('/api/posts').json() == []
    assert client.delete(f'/api/posts/{post_id}').status_code == 404
    assert client.put(f'/api/posts/{post_id}',json=payload()).status_code == 404


@pytest.mark.parametrize('fields', [dict(quantity_kg=0),dict(quantity_kg=-3),dict(lat=91),dict(lng=-181),dict(perishability=2),dict(kind='unknown'),dict(category='unknown'),dict(name='  '),dict(tags=['']),dict(requirements=['x'*41]),dict(expires_at='2020-01-01T00:00:00+00:00'),dict(expires_at='2099-01-01T00:00:00')])
def test_invalid_posts(client, fields):
    assert client.post('/api/posts',json=payload(**fields)).status_code == 422


def test_tags_normalized_and_parameterized_storage(client):
    post = client.post('/api/posts',json=payload(name="Kitchen'); DROP TABLE posts;--",tags=[' Vegan ','vegan'])).json()
    assert post['tags'] == ['vegan']
    assert len(client.get('/api/posts').json()) == 1


def test_seed_is_idempotent_and_does_not_replenish_on_restart(tmp_path):
    db = tmp_path/'persistent.db'
    for index in range(2):
        with TestClient(create_app(db)) as c:
            posts = c.get('/api/posts').json()
            if index == 0:
                assert len(posts) == 8
                for p in posts:
                    c.delete('/api/posts/'+str(p['id']))
            else:
                assert posts == []


def test_plan_not_credited_completion_atomic_and_idempotent(client):
    pair(client)
    plan = client.post('/api/routes/optimize',json={}).json()
    assert plan['rescued_kg'] == 20
    assert client.get('/api/impact').json()['diverted_kg'] == 0
    assert client.get('/api/routes/'+str(plan['id'])).json()['stops'] == plan['stops']
    result = client.post(f"/api/routes/{plan['id']}/complete")
    assert result.status_code == 200 and not result.json()['already_recorded']
    assert client.post(f"/api/routes/{plan['id']}/complete").json()['already_recorded']
    impact = client.get('/api/impact').json()
    assert impact['completed_routes'] == 1 and impact['meals'] == 40
    assert impact['diverted_kg'] == 20 and len(impact['entries']) == 1
    assert all(p['remaining_kg'] == 0 for p in client.get('/api/posts').json())


def test_overlapping_routes_cannot_double_spend(client):
    pair(client)
    plans = [client.post('/api/routes/optimize',json={}).json() for _ in range(2)]
    assert client.post(f"/api/routes/{plans[0]['id']}/complete").status_code == 200
    assert client.post(f"/api/routes/{plans[1]['id']}/complete").status_code == 409
    assert client.get('/api/impact').json()['completed_routes'] == 1


def test_concurrent_completion_is_idempotent(client):
    pair(client)
    plan = client.post('/api/routes/optimize',json={}).json()
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(lambda _: client.post(f"/api/routes/{plan['id']}/complete"), range(2)))
    assert [r.status_code for r in results] == [200,200]
    assert sorted(r.json()['already_recorded'] for r in results) == [False,True]
    assert client.get('/api/impact').json()['completed_routes'] == 1


@pytest.mark.parametrize('change', ['delete','location','item','tags','expiry'])
def test_stale_post_invalidates_route(client, change):
    donor, _ = pair(client)
    plan = client.post('/api/routes/optimize',json={}).json()
    if change == 'delete':
        client.delete('/api/posts/'+str(donor['id']))
    else:
        changes = {'location':dict(lat=38), 'item':dict(item='Different food'), 'tags':dict(tags=['ambient']), 'expiry':dict(expires_at=(utcnow()+timedelta(hours=1)).isoformat())}[change]
        assert client.put('/api/posts/'+str(donor['id']),json=payload(**changes)).status_code == 200
    assert client.post(f"/api/routes/{plan['id']}/complete").status_code == 409
    assert client.get('/api/impact').json()['completed_routes'] == 0


def test_expired_route_cannot_be_recorded(client):
    donor, _ = pair(client)
    plan = client.post('/api/routes/optimize',json={}).json()
    with connect(client.app.state.db_path) as db:
        db.execute('UPDATE posts SET expires_at=? WHERE id=?',((utcnow()-timedelta(minutes=1)).isoformat(),donor['id']))
    assert client.post(f"/api/routes/{plan['id']}/complete").status_code == 409


def test_material_only_receipt_has_no_carbon_or_meals(client):
    client.post('/api/posts',json=payload(category='material',tags=['clean']))
    client.post('/api/posts',json=payload('recipient',category='material'))
    plan = client.post('/api/routes/optimize',json={}).json()
    assert client.post(f"/api/routes/{plan['id']}/complete").status_code == 200
    impact = client.get('/api/impact').json()
    assert impact['diverted_kg'] == 20 and impact['co2e_kg'] == impact['meals'] == 0


def test_partial_fulfilment_preserves_remainder_and_blocks_edit(client):
    pair(client,quantity_kg=50)
    plan = client.post('/api/routes/optimize',json={'capacity_kg':10}).json()
    assert client.post(f"/api/routes/{plan['id']}/complete").status_code == 200
    posts = client.get('/api/posts').json()
    assert posts[0]['remaining_kg'] == 40 and posts[1]['remaining_kg'] == 10
    assert client.put('/api/posts/'+str(posts[0]['id']),json=payload(quantity_kg=50)).status_code == 409


def test_empty_route_missing_route_and_bad_config(client):
    plan = client.post('/api/routes/optimize',json={}).json()
    assert client.post(f"/api/routes/{plan['id']}/complete").status_code == 409
    assert client.get('/api/routes/9999').status_code == 404
    assert client.post('/api/routes/9999/complete').status_code == 404
    assert client.post('/api/routes/optimize',json={'capacity_kg':0}).status_code == 422


def test_reference_challenge_not_self_reported_accuracy(client):
    body = dict(participant='Sam',sample_id='cardboard',profile='us_epa',chosen_stream='residual')
    assert not client.post('/api/sort-checks',json=body).json()['correct']
    body['chosen_stream'] = 'recycling'
    assert not client.post('/api/sort-checks',json=body).json()['recorded']
    person = client.get('/api/impact').json()['leaderboard'][0]
    assert person == dict(participant='Sam',attempts=1,correct=0,accuracy=0)
    body['sample_id'] = 'can'
    assert client.post('/api/sort-checks',json=body).json()['correct']
    assert client.get('/api/impact').json()['leaderboard'][0]['accuracy'] == 50


@pytest.mark.parametrize('override', [dict(sample_id='fake'),dict(profile='fake'),dict(chosen_stream='fake'),dict(participant='  ')])
def test_challenge_validation(client, override):
    body = dict(participant='Sam',sample_id='can',profile='us_epa',chosen_stream='recycling') | override
    assert client.post('/api/sort-checks',json=body).status_code == 422


def test_seeded_complete_system(seeded):
    plan = seeded.post('/api/routes/optimize',json={}).json()
    assert len(plan['stops']) == 10
    assert seeded.post(f"/api/routes/{plan['id']}/complete").status_code == 200
    impact = seeded.get('/api/impact').json()
    assert impact['diverted_kg'] > 50 and impact['co2e_kg'] > 0
    assert impact['entries'][0]['details']['material_kg'] == 12


def test_storage_survives_new_app(tmp_path):
    path = tmp_path/'db.sqlite3'
    with TestClient(create_app(path,seed=False)) as c:
        c.post('/api/posts',json=payload())
    with TestClient(create_app(path,seed=False)) as c:
        assert len(c.get('/api/posts').json()) == 1


def test_built_frontend_and_unknown_api(client):
    from pathlib import Path
    if not (Path(__file__).resolve().parents[2]/'frontend'/'dist').exists():
        pytest.skip('Build frontend first to exercise production static serving.')
    assert client.get('/').status_code == 200
    assert 'text/html' in client.get('/').headers['content-type']
    assert client.get('/learn/sorting').status_code == 200
    assert 'image/svg+xml' in client.get('/favicon.svg').headers['content-type']
    assert client.get('/samples/cardboard.jpg').headers['content-type'] == 'image/jpeg'
    assert client.get('/api/not-a-route').status_code == 404


def test_browser_timezone_z_and_offset_preserved(client):
    future = utcnow()+timedelta(hours=5)
    response = client.post('/api/posts',json=payload(expires_at=future.isoformat().replace('+00:00','Z')))
    assert response.status_code == 201
    client.post('/api/posts',json=payload('recipient'))
    assert client.post('/api/routes/optimize',json={}).status_code == 201
