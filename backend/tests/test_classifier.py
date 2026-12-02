import io
from pathlib import Path

import httpx
import pytest
from PIL import Image

from backend.app import classifier as cl


@pytest.mark.parametrize('profile', cl.PROFILES)
@pytest.mark.parametrize('hint,expected', [
    ('PET water bottle', 'plastic_1'), ('HDPE milk jug', 'plastic_2'),
    ('PVC pipe', 'plastic_3'), ('LDPE plastic bag', 'plastic_4'),
    ('PP yogurt tub', 'plastic_5'), ('polystyrene foam', 'plastic_6'),
    ('PLA compostable cup', 'plastic_7'), ('banana peel', 'organic'),
    ('cardboard box', 'paper'), ('metal tin can', 'metal'),
    ('glass jar', 'glass'), ('electronic phone', 'ewaste'),
    ('lithium battery', 'hazardous'), ('residual diaper', 'landfill'),
])
def test_classifier_categories_and_profiles(client, image_bytes, profile, hint, expected):
    response = client.post('/api/classify', files={'image': ('item.png', image_bytes, 'image/png')}, data={'hint': hint, 'profile': profile})
    assert response.status_code == 200
    result = response.json()
    assert result['category'] == expected
    assert result['source'] == 'local-multimodal'
    assert result['preparation'] and result['contamination'] and result['profile_note']
    assert sum(c['confidence'] for c in result['breakdown']) == pytest.approx(1, abs=.001)


@pytest.mark.parametrize('sample', cl.SAMPLES, ids=lambda s: s['id'])
def test_bundled_real_samples(client, sample):
    path = cl.SAMPLE_DIR / (sample['id']+'.jpg')
    assert path.exists()
    result = cl.classify(path.read_bytes(), sample['hint'])
    assert result['category'] == sample['category']
    assert result['evidence']['nearest_visual_sample'] == sample['name']


def test_image_only_features_really_change(image_bytes):
    blue = io.BytesIO()
    Image.new('RGB', (80, 80), 'blue').save(blue, format='PNG')
    a = cl.classify(image_bytes)
    b = cl.classify(blue.getvalue())
    assert a['review_required'] and b['review_required']
    assert a['evidence']['mean_rgb'] != b['evidence']['mean_rgb']
    assert a['breakdown'] != b['breakdown']
    assert not a['evidence']['keywords']


@pytest.mark.parametrize('data', [b'', b'not an image', b'x'*(8*1024*1024+1)], ids=['empty','invalid','over-8mb'])
def test_bad_images_rejected(client, data):
    assert client.post('/api/classify', files={'image': ('x.png', data)}).status_code == 422


def test_unsupported_format(client):
    buf = io.BytesIO()
    Image.new('RGB', (8, 8)).save(buf, format='GIF')
    assert client.post('/api/classify', files={'image': ('x.gif', buf.getvalue())}).status_code == 422


def test_oversized_dimensions_rejected(client):
    buf = io.BytesIO()
    Image.new('RGB', (5000, 4100)).save(buf, format='PNG')
    res = client.post('/api/classify', files={'image': ('x.png', buf.getvalue())})
    assert res.status_code == 422 and 'megapixels' in res.json()['detail']


def test_invalid_profile_provider_and_long_hint(client, image_bytes):
    for form in [{'profile': 'mars'}, {'provider': 'bogus'}, {'hint': 'x'*501}]:
        assert client.post('/api/classify', files={'image': ('x.png', image_bytes)}, data=form).status_code == 422


def test_campus_contamination_override(image_bytes):
    result = cl.classify(image_bytes, 'chemical lab glass jar', 'campus')
    assert result['stream'] == 'special'
    assert 'EHS' in result['bin']
    assert 'Do not rinse' in ' '.join(result['preparation'])


def test_dirty_item_explained(image_bytes):
    result = cl.classify(image_bytes, 'greasy cardboard box')
    assert 'Contamination reported' in result['preparation'][0]


def test_live_failure_and_missing_key_fall_back(image_bytes, monkeypatch):
    def fail(*args):
        raise RuntimeError('secret-key-never-echo')
    monkeypatch.setattr(cl, 'vision_classify', fail)
    result = cl.classify(image_bytes, provider='openai', key='secret-key-never-echo')
    assert result['source'] == 'local-multimodal'
    assert 'fallback_reason' in result
    assert 'secret-key-never-echo' not in str(result)
    assert 'No API key' in cl.classify(image_bytes, provider='gemini')['fallback_reason']


@pytest.mark.parametrize('provider', ['openai', 'gemini'])
def test_real_provider_payload_and_response(image_bytes, provider, monkeypatch):
    requests = []
    def handler(request):
        requests.append(request)
        body = '{"category":"organic","confidence":0.91}'
        response = {'candidates': [{'content': {'parts': [{'text': body}]}}]} if provider == 'gemini' else {'choices': [{'message': {'content': '```json\n'+body+'\n```'}}]}
        return httpx.Response(200, json=response)
    original = httpx.Client
    monkeypatch.setattr(cl.httpx, 'Client', lambda **kw: original(transport=httpx.MockTransport(handler), **kw))
    monkeypatch.setattr(cl, 'validate_endpoint', lambda x: x)
    result = cl.classify(image_bytes, hint='food', provider=provider, key='test-secret', model='test-vision')
    assert result['source'] == provider+'-vision'
    assert result['category'] == 'organic' and result['confidence'] == .91
    assert 'data:image/jpeg;base64' in requests[0].content.decode() if provider == 'openai' else 'inline_data' in requests[0].content.decode()
    assert 'test-secret' not in str(requests[0].url)


@pytest.mark.parametrize('bad', [{'category':'fake','confidence':1}, {'category':'organic','confidence':2}, {'category':'organic','confidence':'NaN'}])
def test_invalid_live_result_falls_back(image_bytes, monkeypatch, bad):
    original = httpx.Client
    monkeypatch.setattr(cl.httpx, 'Client', lambda **kw: original(transport=httpx.MockTransport(lambda r: httpx.Response(200, json={'choices':[{'message':{'content':__import__('json').dumps(bad)}}]})), **kw))
    monkeypatch.setattr(cl, 'validate_endpoint', lambda x: x)
    assert cl.classify(image_bytes, provider='openai', key='test')['source'] == 'local-multimodal'


@pytest.mark.parametrize('url', ['http://example.com', 'https://user:pass@example.com', 'https://example.com?secret=x', 'https://127.0.0.1/v1', 'https://[::1]/v1'])
def test_provider_url_guard(url):
    with pytest.raises(ValueError):
        cl.validate_endpoint(url)


def test_metadata_endpoints(client):
    assert len(client.get('/api/profiles').json()) == 4
    assert len(client.get('/api/samples').json()) == 5
    assert 'category' not in client.get('/api/samples').json()[0]
    assert client.get('/api/health').json()['status'] == 'ok'
