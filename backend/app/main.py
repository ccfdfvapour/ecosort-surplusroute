import json
import os
from contextlib import asynccontextmanager
from datetime import datetime
from pathlib import Path

from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from .classifier import PROFILES, SAMPLES, classify, rule
from .db import connect, init_db, insert_post, post_dict
from .impact import calculate_impact, methodology
from .models import OptimizeRequest, Post, SortCheck, utcnow
from .optimizer import compatible, optimize, simulate


def create_app(db_path=None, seed=True):
    db_path = db_path or os.getenv('ECOSORT_DB', 'data/ecosort.sqlite3')

    @asynccontextmanager
    async def lifespan(app):
        init_db(db_path, seed)
        yield

    app = FastAPI(title='EcoSort & SurplusRoute', version='1.0.0', lifespan=lifespan)
    app.state.db_path = db_path
    app.add_middleware(CORSMiddleware, allow_origins=['http://localhost:5173', 'http://127.0.0.1:5173'], allow_methods=['GET', 'POST', 'PUT', 'DELETE'], allow_headers=['Content-Type'])

    @app.get('/api/health')
    def health():
        return {'status': 'ok', 'version': '1.0.0'}

    @app.get('/api/profiles')
    def profiles():
        return PROFILES

    @app.get('/api/samples')
    def samples():
        return [{k: v for k, v in s.items() if k != 'category'} for s in SAMPLES]

    @app.post('/api/classify')
    async def classifier(image: UploadFile = File(...), hint: str = Form('', max_length=500),
                         profile: str = Form('us_epa'), provider: str = Form('local'),
                         api_key: str = Form(''), endpoint: str = Form('https://api.openai.com/v1'),
                         model: str = Form('gpt-4o-mini')):
        data = await image.read(8*1024*1024+1)
        try:
            return await run_in_threadpool(classify, data, hint, profile, provider, api_key, endpoint, model)
        except ValueError as exc:
            raise HTTPException(422, str(exc)) from exc

    @app.get('/api/posts')
    def posts():
        with connect(db_path) as db:
            return [post_dict(r) for r in db.execute('SELECT * FROM posts ORDER BY id')]

    @app.post('/api/posts', status_code=201)
    def create_post(post: Post):
        with connect(db_path) as db:
            count = db.execute('SELECT COUNT(*) FROM posts').fetchone()[0]
            if count >= 150:
                raise HTTPException(409, 'Demo limit: remove an old post before adding another.')
            row_id = insert_post(db, post.model_dump(mode='json'))
            return post_dict(db.execute('SELECT * FROM posts WHERE id=?', (row_id,)).fetchone())

    @app.put('/api/posts/{post_id}')
    def update_post(post_id: int, post: Post):
        with connect(db_path) as db:
            db.execute('BEGIN IMMEDIATE')
            old = db.execute('SELECT * FROM posts WHERE id=?', (post_id,)).fetchone()
            if old is None:
                raise HTTPException(404, 'Post not found.')
            if old['remaining_kg'] < old['quantity_kg']:
                raise HTTPException(409, 'A partially fulfilled post cannot be edited; create a new post.')
            values = post.model_dump(mode='json')
            values['expires_at'] = post.expires_at.isoformat()
            values['tags'], values['requirements'] = json.dumps(values['tags']), json.dumps(values['requirements'])
            values['remaining_kg'] = values['quantity_kg']
            db.execute(f"UPDATE posts SET {','.join(k+'=?' for k in values)} WHERE id=?", (*values.values(), post_id))
            return post_dict(db.execute('SELECT * FROM posts WHERE id=?', (post_id,)).fetchone())

    @app.delete('/api/posts/{post_id}', status_code=204)
    def delete_post(post_id: int):
        with connect(db_path) as db:
            if db.execute('DELETE FROM posts WHERE id=?', (post_id,)).rowcount == 0:
                raise HTTPException(404, 'Post not found.')

    @app.post('/api/routes/optimize', status_code=201)
    def plan_route(config: OptimizeRequest):
        with connect(db_path) as db:
            rows = [post_dict(r) for r in db.execute('SELECT * FROM posts')]
            plan = optimize(rows, config)
            row_id = db.execute("INSERT INTO routes (plan,status,created_at) VALUES (?,'planned',?)", (json.dumps(plan), utcnow().isoformat())).lastrowid
            return dict(plan, id=row_id, status='planned')

    @app.get('/api/routes/{route_id}')
    def get_route(route_id: int):
        with connect(db_path) as db:
            row = db.execute('SELECT * FROM routes WHERE id=?', (route_id,)).fetchone()
            if row is None:
                raise HTTPException(404, 'Route not found.')
            return dict(json.loads(row['plan']), id=row['id'], status=row['status'])

    @app.post('/api/routes/{route_id}/complete')
    def complete_route(route_id: int):
        with connect(db_path) as db:
            db.execute('BEGIN IMMEDIATE')
            row = db.execute('SELECT * FROM routes WHERE id=?', (route_id,)).fetchone()
            if row is None:
                raise HTTPException(404, 'Route not found.')
            if row['status'] == 'completed':
                return {'status': 'completed', 'already_recorded': True}
            plan = json.loads(row['plan'])
            if not plan['matches']:
                raise HTTPException(409, 'An empty route cannot be completed.')
            # Recheck the entire itinerary against fresh availability; preview never reserves stock.
            config = OptimizeRequest(**plan['config'])
            now = utcnow()
            amounts = {}
            for m in plan['matches']:
                for post_id in (m['donor_id'], m['recipient_id']):
                    amounts[post_id] = amounts.get(post_id, 0) + m['kg']
            deadlines = {}
            for post_id, kg in amounts.items():
                post = db.execute('SELECT * FROM posts WHERE id=?', (post_id,)).fetchone()
                if post is None or post['remaining_kg']+1e-6 < kg:
                    raise HTTPException(409, 'Availability changed. Optimize a fresh route.')
                current = {k: v for k, v in post_dict(post).items() if k != 'remaining_kg'}
                if current != plan['post_snapshots'].get(str(post_id)):
                    raise HTTPException(409, 'Post details changed. Optimize a fresh route.')
                deadlines[post_id] = post['expires_at']
            for m in plan['matches']:
                donor = post_dict(db.execute('SELECT * FROM posts WHERE id=?', (m['donor_id'],)).fetchone())
                recipient = post_dict(db.execute('SELECT * FROM posts WHERE id=?', (m['recipient_id'],)).fetchone())
                if not compatible(donor, recipient) or donor['kind'] != 'donor' or recipient['kind'] != 'recipient':
                    raise HTTPException(409, 'Handling requirements changed. Optimize again.')
                # Detect edits to coordinates, item, quantities, and deadlines by checking snapshot stops.
                for post in (donor, recipient):
                    prior = next(s for s in plan['stops'] if s['post_id'] == post['id'])
                    if prior['lat'] != post['lat'] or prior['lng'] != post['lng'] or prior['name'] != post['name']:
                        raise HTTPException(409, 'Route locations changed. Optimize again.')
            stops = [{**s, 'deadline': min(deadlines[s['donor_id']], deadlines[s['recipient_id']], key=datetime.fromisoformat)} for s in plan['stops']]
            if simulate(stops, plan['start'], config, now) is None:
                raise HTTPException(409, 'Route is no longer feasible before expiry. Optimize again.')
            for post_id, kg in amounts.items():
                db.execute('UPDATE posts SET remaining_kg=MAX(0,ROUND(remaining_kg-?,3)) WHERE id=?', (kg, post_id))
            impact = calculate_impact(plan['food_kg']) if plan['food_kg'] > 0 else dict(co2e_kg=0, meals=0)
            impact['diverted_kg'] = plan['rescued_kg']
            impact['material_kg'] = round(plan['rescued_kg']-plan['food_kg'], 3)
            db.execute('INSERT INTO ledger (route_id,diverted_kg,co2e_kg,meals,details,created_at) VALUES (?,?,?,?,?,?)',
                       (route_id, impact['diverted_kg'], impact['co2e_kg'], impact['meals'], json.dumps(impact), now.isoformat()))
            db.execute("UPDATE routes SET status='completed' WHERE id=?", (route_id,))
            return {'status': 'completed', 'already_recorded': False, 'impact': impact}

    @app.get('/api/impact')
    def impact():
        with connect(db_path) as db:
            entries = [dict(r) for r in db.execute('SELECT * FROM ledger ORDER BY id DESC')]
            for entry in entries:
                entry['details'] = json.loads(entry['details'])
            board = [dict(r) for r in db.execute('SELECT participant,COUNT(*) AS attempts,SUM(correct) AS correct,ROUND(100.0*SUM(correct)/COUNT(*),1) AS accuracy FROM sort_checks GROUP BY participant ORDER BY accuracy DESC,attempts DESC,participant LIMIT 10')]
            return dict(diverted_kg=round(sum(e['diverted_kg'] for e in entries), 3), co2e_kg=round(sum(e['co2e_kg'] for e in entries), 3),
                        meals=round(sum(e['meals'] for e in entries), 1), completed_routes=len(entries), entries=entries, leaderboard=board,
                        methodology=methodology(), verification='User-attested demo deliveries; estimates, not independently audited outcomes.')

    @app.post('/api/sort-checks')
    def sort_check(check: SortCheck):
        sample = next((s for s in SAMPLES if s['id'] == check.sample_id), None)
        if sample is None or check.profile not in PROFILES or check.chosen_stream not in ('recycling', 'organics', 'special', 'residual'):
            raise HTTPException(422, 'Unknown sample, profile or sorting stream.')
        correct_stream = rule(sample['category'], check.profile, sample['hint'])['stream']
        correct = check.chosen_stream == correct_stream
        with connect(db_path) as db:
            cur = db.execute('INSERT OR IGNORE INTO sort_checks (participant,sample_id,profile,correct,created_at) VALUES (?,?,?,?,?)',
                       (check.participant.strip(), check.sample_id, check.profile, int(correct), utcnow().isoformat()))
            return dict(correct=correct, expected_stream=correct_stream, recorded=cur.rowcount > 0)

    root = Path(__file__).resolve().parents[2]
    public = root / 'frontend' / 'public'
    if (public/'samples').exists():
        app.mount('/samples', StaticFiles(directory=public/'samples'), name='samples')
    dist = Path(os.getenv('ECOSORT_FRONTEND', str(root/'frontend'/'dist')))
    if dist.exists():
        app.mount('/assets', StaticFiles(directory=dist/'assets'), name='assets')

        @app.get('/{path:path}', include_in_schema=False)
        def spa(path: str, request: Request):
            if path.startswith('api/'):
                raise HTTPException(404, 'API endpoint not found.')
            if path == 'favicon.svg':
                return FileResponse(dist/'favicon.svg', media_type='image/svg+xml')
            return FileResponse(dist/'index.html')

    return app


app = create_app()
