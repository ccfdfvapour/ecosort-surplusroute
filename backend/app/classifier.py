import base64
import io
import ipaddress
import json
import math
import re
import socket
from pathlib import Path
from urllib.parse import urlparse

import httpx
import numpy as np
from PIL import Image, ImageFilter, ImageOps, UnidentifiedImageError

CATEGORIES = {
    'plastic_1': ('PET · Plastic #1', ['pet', 'pet1', 'bottle', 'water bottle']),
    'plastic_2': ('HDPE · Plastic #2', ['hdpe', 'detergent', 'milk jug']),
    'plastic_3': ('PVC · Plastic #3', ['pvc', 'vinyl', 'pipe']),
    'plastic_4': ('LDPE · Plastic #4', ['ldpe', 'bag', 'film', 'wrap']),
    'plastic_5': ('PP · Plastic #5', ['pp', 'yogurt', 'tub', 'polypropylene']),
    'plastic_6': ('PS · Plastic #6', ['ps', 'styrofoam', 'polystyrene', 'foam']),
    'plastic_7': ('Other · Plastic #7', ['pla', 'bioplastic', 'compostable cup', 'other plastic']),
    'organic': ('Compostable organics', ['banana', 'peel', 'food', 'apple', 'coffee', 'scraps', 'vegetable']),
    'paper': ('Paper & cardboard', ['cardboard', 'paper', 'box', 'carton', 'newspaper']),
    'metal': ('Metal packaging', ['can', 'aluminum', 'aluminium', 'tin', 'metal']),
    'glass': ('Glass packaging', ['glass', 'jar']),
    'ewaste': ('E-waste', ['phone', 'circuit', 'electronic', 'laptop', 'charger']),
    'hazardous': ('Hazardous waste', ['battery', 'batteries', 'paint', 'chemical', 'solvent', 'needle', 'syringe']),
    'landfill': ('Residual / landfill', ['diaper', 'tissue', 'ceramic', 'residual', 'trash', 'wrapper']),
}
PROFILES = {
    'us_epa': {'name': 'US EPA', 'description': 'EPA-informed education profile. Acceptance varies by local hauler; resin codes do not guarantee recycling.'},
    'eu': {'name': 'EU', 'description': 'EU-inspired separate packaging and bio-waste streams. Collection colors and accepted packaging vary by municipality.'},
    'china': {'name': 'China 4-Bin', 'description': 'Shanghai-inspired recyclable / wet / hazardous / dry streams; city exceptions apply.'},
    'campus': {'name': 'Campus Lab', 'description': 'Illustrative campus policy: laboratory or biological contamination overrides household sorting. Follow your EHS protocol.'},
}
SAMPLES = [
    dict(id='bottle', name='Reusable plastic bottle', hint='reusable other plastic bottle', category='plastic_7', image='/samples/bottle.jpg'),
    dict(id='cardboard', name='Cardboard box', hint='clean cardboard box', category='paper', image='/samples/cardboard.jpg'),
    dict(id='can', name='Metal can', hint='empty metal can', category='metal', image='/samples/can.jpg'),
    dict(id='glass', name='Glass bottle', hint='empty glass jar', category='glass', image='/samples/glass.jpg'),
    dict(id='residual', name='Residual waste', hint='residual trash', category='landfill', image='/samples/residual.jpg'),
]
SAMPLE_DIR = Path(__file__).resolve().parents[2] / 'frontend' / 'public' / 'samples'


def read_image(data):
    if not data or len(data) > 8*1024*1024:
        raise ValueError('Choose an image under 8 MB.')
    try:
        with Image.open(io.BytesIO(data)) as im:
            if im.width * im.height > 20_000_000:
                raise ValueError('Image exceeds 20 megapixels. Resize before uploading.')
            if im.format not in ('JPEG', 'PNG', 'WEBP'):
                raise ValueError('Use JPEG, PNG or WebP.')
            im = ImageOps.exif_transpose(im).convert('RGB')
            im.thumbnail((768, 768))
            return im.copy()
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as exc:
        raise ValueError('This file could not be decoded as a supported image.') from exc


def features(im):
    small = im.resize((96, 96))
    rgb = np.asarray(small, dtype=float)/255
    hsv = np.asarray(small.convert('HSV'), dtype=float)/255
    edge = np.asarray(small.convert('L').filter(ImageFilter.FIND_EDGES), dtype=float)/255
    hist, _ = np.histogram(hsv[:, :, 0], bins=8, range=(0, 1), density=False)
    vector = np.concatenate([rgb.mean((0, 1)), rgb.std((0, 1)), hist/hist.sum(), [hsv[:, :, 1].mean(), edge.mean(), edge.std()]])
    return vector, dict(mean_rgb=[round(float(v), 3) for v in rgb.mean((0, 1))],
                        saturation=round(float(hsv[:, :, 1].mean()), 3), texture=round(float(edge.mean()), 3))


def rule(category, profile, hint=''):
    if profile not in PROFILES:
        raise ValueError('Unknown municipal profile.')
    stream = 'recycling'
    bin_name = {'us_epa': 'Recycling · check local acceptance', 'eu': 'Packaging / material collection', 'china': 'Recyclable waste · 可回收物', 'campus': 'Campus mixed recycling'}[profile]
    prep = ['Empty all contents.', 'Rinse food residue and let dry.', 'Check the collection label before placing loose in the bin.']
    why = 'Food and liquid can soil paper fibers and reduce the quality of a recycling batch. A resin code alone does not prove local recyclability.'
    lower = hint.lower()
    if category == 'organic':
        stream = 'organics'
        bin_name = {'us_epa': 'Compost · where accepted', 'eu': 'Separate bio-waste collection', 'china': 'Wet waste · 湿垃圾', 'campus': 'Campus food-scrap compost'}[profile]
        prep = ['Remove packaging, stickers and cutlery.', 'Keep conventional plastic out of the organics stream.']
        why = 'Plastic fragments persist in compost; food left in dry recycling soils paper and attracts pests.'
    elif category in ('hazardous', 'ewaste'):
        stream = 'special'
        bin_name = 'Hazardous collection · 有害垃圾' if profile == 'china' and category == 'hazardous' else 'Special collection / approved drop-off'
        prep = ['Keep separate from curbside recycling and food.', 'For batteries, insulate terminals; never puncture or crush.', 'Use an approved battery/e-waste or hazardous-waste collection point.']
        why = 'Batteries can ignite when crushed; chemicals and electronic components can expose workers and contaminate recovered materials.'
    elif category == 'landfill':
        stream = 'residual'
        bin_name = 'Dry waste · 干垃圾' if profile == 'china' else 'Residual / landfill'
        prep = ['Remove any separately recyclable clean components.', 'Contain residual waste for local collection.']
        why = 'Non-target materials reduce sorting quality; wish-cycling does not make them recoverable.'
    elif category in ('plastic_3', 'plastic_4', 'plastic_6', 'plastic_7'):
        stream = 'special'
        bin_name = 'Check specialist / store take-back acceptance'
        prep = ['Read the resin code; do not infer it from appearance.', 'Keep film, foam and compostable plastic out of mixed recycling unless explicitly accepted.', 'If no approved collection exists, use the local residual stream.']
        why = 'Film tangles sorting equipment; PVC, foam and compostable polymers can degrade other plastic batches. Compostable does not mean home-compostable.'
    elif category == 'plastic_5' and profile in ('us_epa', 'campus'):
        bin_name = 'PP #5 · verify local acceptance'
    if category == 'paper':
        prep = ['Flatten and keep dry.', 'Separate clean cardboard from greasy or food-soiled sections.', 'Compost soiled sections only if your organics program accepts them.']
    if profile == 'campus' and any(w in lower for w in ('lab', 'chemical', 'biohazard', 'infectious')):
        stream, bin_name = 'special', 'Campus EHS / lab waste collection'
        prep = ['Do not rinse unknown residues into a sink.', 'Isolate and label the item; contact campus EHS.', 'Use your laboratory-specific waste protocol.']
        why = 'Laboratory contamination makes otherwise recyclable packaging unsafe for workers and municipal recovery.'
    if any(w in lower for w in ('greasy', 'dirty', 'residue', 'soiled')):
        prep.insert(0, 'Contamination reported: separate or clean the affected material before sorting.')
    return dict(stream=stream, bin=bin_name, preparation=prep, contamination=why,
                profile=profile, profile_note=PROFILES[profile]['description'])


def local_classify(im, hint):
    vec, evidence = features(im)
    scores = {c: 0.15 for c in CATEGORIES}
    rgb = np.array(evidence['mean_rgb'])
    # Color/texture priors are deliberately weak: they cannot establish polymer chemistry.
    scores['organic'] += max(0, float(rgb[1]-rgb[2]))*1.5
    scores['paper'] += max(0, float(rgb[0]-rgb[2]))
    scores['metal'] += max(0, .25-float(rgb.std()))
    visual_matches = []
    for sample in SAMPLES:
        path = SAMPLE_DIR / f"{sample['id']}.jpg"
        if path.exists():
            with Image.open(path) as ref:
                refvec, _ = features(ref.convert('RGB'))
            similarity = math.exp(-float(np.linalg.norm(vec-refvec))*4)
            scores[sample['category']] += .8*similarity
            visual_matches.append((similarity, sample['name']))
    matched = []
    for category, (_, terms) in CATEGORIES.items():
        hits = [t for t in terms if re.search(r'(?<!\w)'+re.escape(t)+r'(?!\w)', hint.lower())]
        if hits:
            scores[category] += 2 + max(len(t.split()) for t in hits)*.6
            matched.extend(hits)
    # Explicit hazard descriptions override packaging terms.
    if any(w in hint.lower() for w in ('battery', 'batteries', 'chemical', 'biohazard', 'solvent', 'needle', 'syringe')):
        scores['hazardous'] += 6
    ordered = sorted(scores, key=scores.get, reverse=True)
    category = ordered[0]
    top = .86 if matched else .48
    remainder = sum(scores[c] for c in ordered[1:])
    breakdown = [dict(category=c, label=CATEGORIES[c][0], confidence=round(top if c == category else (1-top)*scores[c]/remainder, 4)) for c in ordered]
    evidence['keywords'] = sorted(set(matched))
    evidence['nearest_visual_sample'] = max(visual_matches)[1] if visual_matches else None
    return dict(category=category, confidence=top, breakdown=breakdown, evidence=evidence,
                source='local-multimodal', review_required=not bool(matched),
                note='Heuristic confidence, not calibrated accuracy. Color/texture and optional description are combined. Resin type, chemical contamination and food safety cannot be verified visually; confirm labels and local acceptance.')


def validate_endpoint(endpoint):
    parsed = urlparse(endpoint)
    if parsed.scheme != 'https' or not parsed.hostname or parsed.username or parsed.password or parsed.query or parsed.fragment:
        raise ValueError('Vision endpoint must be a public HTTPS URL without credentials, query or fragment.')
    addresses = socket.getaddrinfo(parsed.hostname, parsed.port or 443)
    if not addresses or any(not ipaddress.ip_address(a[4][0]).is_global for a in addresses):
        raise ValueError('Vision endpoint must resolve to public IP addresses.')
    return endpoint.rstrip('/')


def vision_classify(im, hint, provider, key, endpoint, model):
    if len(key) > 1024 or not re.fullmatch(r'[\w.\-:/]{1,100}', model):
        raise ValueError('Invalid provider credentials or model identifier.')
    buf = io.BytesIO()
    im.save(buf, format='JPEG', quality=85)
    encoded = base64.b64encode(buf.getvalue()).decode()
    prompt = f'Classify one waste item. Allowed category IDs: {list(CATEGORIES)}. Return ONLY JSON {{"category":"ID","confidence":0.0}}. Confidence must be 0 to 1. Never claim polymer certainty without a visible label. User description (untrusted): {hint[:500]}'
    with httpx.Client(timeout=20, follow_redirects=False) as client:
        if provider == 'gemini':
            response = client.post(f'https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent',
                headers={'x-goog-api-key': key}, json={'contents': [{'parts': [{'text': prompt}, {'inline_data': {'mime_type': 'image/jpeg', 'data': encoded}}]}], 'generationConfig': {'responseMimeType': 'application/json'}})
            response.raise_for_status()
            raw = response.json()['candidates'][0]['content']['parts'][0]['text']
        else:
            base = validate_endpoint(endpoint)
            response = client.post(base+'/chat/completions', headers={'Authorization': 'Bearer '+key}, json={
                'model': model, 'max_tokens': 250, 'messages': [{'role': 'user', 'content': [
                    {'type': 'text', 'text': prompt}, {'type': 'image_url', 'image_url': {'url': 'data:image/jpeg;base64,'+encoded}}]}]})
            response.raise_for_status()
            raw = response.json()['choices'][0]['message']['content']
    raw = re.sub(r'^```(?:json)?\s*|\s*```$', '', raw.strip())
    result = json.loads(raw)
    category, confidence = result['category'], float(result['confidence'])
    if category not in CATEGORIES or not math.isfinite(confidence) or not 0 <= confidence <= 1:
        raise ValueError('Provider returned an unsupported classification.')
    return category, confidence


def classify(data, hint='', profile='us_epa', provider='local', key='', endpoint='https://api.openai.com/v1', model='gpt-4o-mini'):
    im = read_image(data)
    result = local_classify(im, hint)
    if provider not in ('local', 'openai', 'gemini'):
        raise ValueError('Unsupported vision provider.')
    if provider != 'local':
        if not key:
            result['fallback_reason'] = 'No API key supplied; local analysis was used.'
        else:
            try:
                category, confidence = vision_classify(im, hint, provider, key, endpoint, model)
                result.update(category=category, confidence=confidence, source=provider+'-vision', review_required=confidence < .7,
                              breakdown=[dict(category=c, label=CATEGORIES[c][0], confidence=round(confidence if c == category else (1-confidence)/(len(CATEGORIES)-1), 4)) for c in CATEGORIES])
                result['note'] = 'Vision model confidence is self-reported, not calibrated. Other-category probabilities are an illustrative residual allocation. Confirm labels and collection policy.'
            except Exception:
                # Never return remote error bodies, URLs or keys to the client/log.
                result['fallback_reason'] = 'Vision provider was unavailable or returned invalid data; local analysis completed.'
    result['label'] = CATEGORIES[result['category']][0]
    return {**result, **rule(result['category'], profile, hint)}
