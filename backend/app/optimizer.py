"""Maximum-weight bipartite assignment followed by deadline-feasible insertion.

Hungarian assignment maximizes sum(urgency * compatible mass / distance).
Each donor is allocated once; recipient demand is split into conservative slots.
Route insertion tests all pickup/delivery positions, precedence, expiry, vehicle
load and recipient availability. Haversine ×1.25 is an estimate, not road routing.
"""
from datetime import datetime, timedelta
from math import asin, cos, floor, radians, sin, sqrt

import numpy as np
from scipy.optimize import linear_sum_assignment

from .models import utcnow


def distance(a, b):
    lat1, lat2 = radians(a['lat']), radians(b['lat'])
    dlat, dlng = lat2-lat1, radians(b['lng']-a['lng'])
    return 6371 * 2 * asin(min(1, sqrt(sin(dlat/2)**2 + cos(lat1)*cos(lat2)*sin(dlng/2)**2))) * 1.25


def compatible(donor, recipient):
    tags = set(donor['tags'])
    # Vegetarian also accepts vegan; vegan does not accept vegetarian-only.
    if 'vegan' in tags:
        tags.add('vegetarian')
    return (donor['category'] == recipient['category']
            and set(recipient['requirements']).issubset(tags)
            and (not ('chilled' in tags) or 'chilled' in recipient['tags']))


def simulate(stops, start, config, now):
    time, km, load, peak = 0.0, 0.0, 0.0, 0.0
    previous, timed = start, []
    for stop in stops:
        leg = distance(previous, stop)
        km += leg
        time += leg / config.speed_kmh * 60
        time += 4  # service time at every pickup and delivery
        if now + timedelta(minutes=time) >= datetime.fromisoformat(stop['deadline']):
            return None
        load += stop['kg'] * (1 if stop['type'] == 'pickup' else -1)
        peak = max(peak, load)
        if load < -1e-6 or load > config.capacity_kg + 1e-6 or time > config.max_minutes:
            return None
        timed.append({**stop, 'eta_minutes': round(time, 1), 'load_kg': round(load, 2)})
        previous = stop
    return timed, km, time, peak


def optimize(posts, config, now=None):
    now = now or utcnow()
    active = [p for p in posts if p['remaining_kg'] > 1e-6 and datetime.fromisoformat(p['expires_at']) > now]
    donors = [p for p in active if p['kind'] == 'donor']
    recipients = [p for p in active if p['kind'] == 'recipient']
    # Each recipient has one slot per eligible donor, apportioned by donor mass.
    # This allows many-to-one rescue without ever oversubscribing demand.
    slots = []
    for recipient in recipients:
        eligible = [d for d in donors if compatible(d, recipient)]
        total = sum(d['remaining_kg'] for d in eligible)
        for d in eligible:
            share = recipient['remaining_kg'] * d['remaining_kg'] / total
            slots.append((recipient, d['id'], share))
    weights = np.zeros((len(donors), len(slots) + len(donors)))
    for i, d in enumerate(donors):
        hours = (datetime.fromisoformat(d['expires_at'])-now).total_seconds()/3600
        for j, (r, _, share) in enumerate(slots):
            if compatible(d, r):
                mass = min(d['remaining_kg'], share, config.capacity_kg)
                weights[i, j] = (1 + 4*d['perishability']) / max(.25, hours) * mass / max(.3, distance(d, r))
    pairs = []
    if donors:
        rows, cols = linear_sum_assignment(-weights)
        for i, j in zip(rows, cols):
            if j < len(slots) and weights[i, j] > 0:
                d, (r, _, share) = donors[i], slots[j]
                pairs.append((float(weights[i, j]), d, r, floor(min(d['remaining_kg'], share, config.capacity_kg)*1000)/1000))
    pairs.sort(key=lambda p: -p[0])
    start = {'lat': config.start_lat, 'lng': config.start_lng}
    stops, matches = [], []
    for score, d, r, kg in pairs:
        if kg < .001:
            continue
        deadline = min(d['expires_at'], r['expires_at'], key=datetime.fromisoformat)
        common = dict(donor_id=d['id'], recipient_id=r['id'], kg=kg, category=d['category'], deadline=deadline)
        pickup = dict(common, type='pickup', post_id=d['id'], name=d['name'], item=d['item'], lat=d['lat'], lng=d['lng'])
        delivery = dict(common, type='delivery', post_id=r['id'], name=r['name'], item=d['item'], lat=r['lat'], lng=r['lng'])
        best = None
        for i in range(len(stops)+1):
            with_pickup = stops[:i] + [pickup] + stops[i:]
            for j in range(i+1, len(with_pickup)+1):
                candidate = with_pickup[:j] + [delivery] + with_pickup[j:]
                sim = simulate(candidate, start, config, now)
                if sim and (best is None or sim[2] < best[0]):
                    best = (sim[2], candidate)
        if best:
            stops = best[1]
            matches.append(dict(donor_id=d['id'], recipient_id=r['id'], donor=d['name'], recipient=r['name'], kg=kg, category=d['category'], score=round(score, 3)))
    sim = simulate(stops, start, config, now)
    timed, km, minutes, peak = sim or ([], 0, 0, 0)
    selected = {m['donor_id'] for m in matches}
    food_kg = sum(m['kg'] for m in matches if m['category'] == 'food')
    snapshots = {str(p['id']): {k: v for k, v in p.items() if k != 'remaining_kg'} for p in active if p['id'] in {s['post_id'] for s in stops}}
    return dict(stops=timed, matches=matches, start=start, config=config.model_dump(), post_snapshots=snapshots,
                estimated_km=round(km, 2), estimated_minutes=round(minutes, 1), peak_load_kg=round(peak, 2),
                rescued_kg=round(sum(m['kg'] for m in matches), 3), food_kg=round(food_kg, 3),
                estimated_meals=round(food_kg/.5, 1), generated_at=now.isoformat(),
                unassigned=[dict(id=d['id'], name=d['name'], reason='No compatible capacity or deadline-feasible route. Try a new route or larger time window.') for d in donors if d['id'] not in selected],
                method='Maximum-weight bipartite assignment + feasible pickup/delivery insertion. Partial allocations; no global optimality guarantee. Haversine × 1.25; 4 min/stop; no traffic or return leg.')
