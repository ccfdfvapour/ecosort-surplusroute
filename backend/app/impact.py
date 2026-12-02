"""Versioned, conservative scenario ledger. All outputs are estimates, not offsets.

EPA WARM v16 (Dec 2023), Organic Materials, Exhibit 1-10:
food landfill +0.50; compost -0.15 MTCO2e / US short ton.
For delivery to people, use a *disposal-only proxy*: landfill 0.50 vs 0.00.
Do NOT credit WARM source reduction (-3.66) to a donation; production is sunk.
https://www.epa.gov/system/files/documents/2023-12/warm_organic_materials_v16_dec.pdf
"""

from math import isfinite

SHORT_TON_KG = 907.18474
SOURCE = 'https://www.epa.gov/system/files/documents/2023-12/warm_organic_materials_v16_dec.pdf'
FACTORS = {'food_donation': (0.50, 0.00), 'food_compost': (0.50, -0.15)}


def calculate_impact(kg: float, pathway: str = 'food_donation') -> dict:
    if not isfinite(kg) or kg <= 0 or pathway not in FACTORS:
        raise ValueError('Positive mass and a supported pathway are required.')
    baseline, alternative = FACTORS[pathway]
    return {
        'diverted_kg': round(kg, 3),
        'co2e_kg': round(kg / SHORT_TON_KG * (baseline - alternative) * 1000, 4),
        'meals': round(kg / 0.5, 1) if pathway == 'food_donation' else 0,
        'baseline_mtco2e_short_ton': baseline,
        'alternative_mtco2e_short_ton': alternative,
        'factor_version': 'EPA WARM v16, food waste, Exhibit 1-10; disposal-only donation proxy',
        'pathway': pathway,
    }


def methodology():
    return {
        'source': SOURCE, 'version': 'EPA WARM v16 · December 2023 · Exhibit 1-10',
        'formula': 'kg / 907.18474 × (baseline − alternative) × 1000 = kg CO₂e',
        'factors': FACTORS, 'meal_mass_kg': 0.5,
        'limitations': 'Confirmed demo deliveries only. Donation uses a disposal-only proxy, not an EPA donation factor. No upstream production credit. Route emissions excluded. Materials count toward diverted mass only; no unsupported carbon or meal credit. WARM is US national-average scenario modeling, not measured carbon savings or certified offsets.',
    }

