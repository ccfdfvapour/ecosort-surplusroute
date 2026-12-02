from collections import defaultdict
from datetime import datetime, timedelta

import pytest

from backend.app.models import OptimizeRequest, utcnow
from backend.app.optimizer import compatible, distance, optimize
from conftest import payload


def row(post_id, kind='donor', **overrides):
    return dict(id=post_id, remaining_kg=overrides.get('quantity_kg', 20), **payload(kind, **overrides))


def test_haversine_distance():
    a = {'lat': 0, 'lng': 0}
    assert distance(a, a) == 0
    assert distance(a, {'lat': 0, 'lng': 1}) == pytest.approx(138.99, abs=.1)


def test_compatibility_food_diet_cold_chain():
    d, r = row(1), row(2, 'recipient', requirements=['vegetarian'])
    assert compatible(d, r)
    assert not compatible(d, {**r, 'tags': ['ambient']})
    assert not compatible(d, {**r, 'requirements': ['gluten-free']})
    assert not compatible(d, {**r, 'category': 'material'})
    assert not compatible({**d, 'tags':['vegetarian']}, {**r, 'requirements':['vegan']})


def test_route_precedence_capacity_demand_and_deadlines():
    now = utcnow()
    posts = [row(1, quantity_kg=35), row(2, quantity_kg=25, lat=37.773), row(3, 'recipient', quantity_kg=40), row(4, 'recipient', quantity_kg=20, lat=37.771)]
    config = OptimizeRequest(capacity_kg=30)
    plan = optimize(posts, config, now)
    assert len(plan['matches']) >= 2
    assert 0 < plan['rescued_kg'] <= 60
    assert plan['peak_load_kg'] <= 30
    picked, allocated = set(), defaultdict(float)
    for stop in plan['stops']:
        if stop['type'] == 'pickup':
            picked.add(stop['donor_id'])
        else:
            assert stop['donor_id'] in picked
            allocated[stop['recipient_id']] += stop['kg']
        assert 0 <= stop['load_kg'] <= config.capacity_kg
        assert now+timedelta(minutes=stop['eta_minutes']) < datetime.fromisoformat(stop['deadline'])
    for r in posts:
        assert allocated[r['id']] <= r['quantity_kg']
    assert plan['stops'][-1]['load_kg'] == pytest.approx(0)
    assert plan['estimated_minutes'] <= config.max_minutes


@pytest.mark.parametrize('posts', [[], [row(1)], [row(2,'recipient')]])
def test_empty_or_one_sided_network(posts):
    assert not optimize(posts, OptimizeRequest())['stops']


def test_expired_donor_and_impossible_route():
    now = utcnow()
    expired = row(1, expires_at=(now-timedelta(minutes=1)).isoformat())
    assert not optimize([expired,row(2,'recipient')], OptimizeRequest(), now)['matches']
    almost_expired = row(1, expires_at=(now+timedelta(minutes=1)).isoformat())
    assert not optimize([almost_expired,row(2,'recipient')], OptimizeRequest(), now)['matches']
    far = row(1, lat=0, lng=0)
    assert not optimize([far,row(2,'recipient')], OptimizeRequest(), now)['matches']


def test_recipient_window_and_route_window():
    now = utcnow()
    r = row(2,'recipient', expires_at=(now+timedelta(minutes=5)).isoformat())
    assert not optimize([row(1),r], OptimizeRequest(), now)['matches']
    assert not optimize([row(1),row(2,'recipient')], OptimizeRequest(max_minutes=2), now)['matches']


def test_urgency_wins_limited_time_budget():
    now = utcnow()
    posts = [row(1, perishability=1, expires_at=(now+timedelta(hours=1)).isoformat()), row(2, perishability=.1, expires_at=(now+timedelta(hours=9)).isoformat()), row(3,'recipient',quantity_kg=40)]
    plan = optimize(posts, OptimizeRequest(max_minutes=13), now)
    assert len(plan['matches']) == 1
    assert plan['matches'][0]['donor_id'] == 1
    assert plan['unassigned'][0]['id'] == 2


def test_partial_allocation_and_material_no_meals():
    plan = optimize([row(1,category='material',quantity_kg=40),row(2,'recipient',category='material',quantity_kg=10)], OptimizeRequest(capacity_kg=5))
    assert plan['rescued_kg'] == 5
    assert plan['food_kg'] == 0 and plan['estimated_meals'] == 0


def test_rounding_never_oversubscribes_small_recipient():
    posts = [row(i,quantity_kg=1) for i in range(1,8)] + [row(9,'recipient',quantity_kg=1)]
    plan = optimize(posts, OptimizeRequest())
    assert sum(m['kg'] for m in plan['matches']) <= 1


def test_repeated_plans_are_deterministic():
    now = utcnow()
    posts = [row(1),row(2),row(3,'recipient',quantity_kg=40)]
    assert optimize(posts,OptimizeRequest(),now) == optimize(posts,OptimizeRequest(),now)
