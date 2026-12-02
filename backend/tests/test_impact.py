import pytest

from backend.app.impact import SHORT_TON_KG, calculate_impact, methodology


def test_warm_short_ton_conversion():
    impact = calculate_impact(SHORT_TON_KG)
    assert impact['co2e_kg'] == 500
    assert impact['baseline_mtco2e_short_ton'] == .5
    assert impact['alternative_mtco2e_short_ton'] == 0


def test_compost_difference_not_factor_alone():
    impact = calculate_impact(SHORT_TON_KG,'food_compost')
    assert impact['co2e_kg'] == 650 and impact['meals'] == 0


def test_mass_scaling_and_meal_assumption():
    impact = calculate_impact(10)
    assert impact['co2e_kg'] == pytest.approx(5.5116, abs=.0001)
    assert impact['meals'] == 20 and impact['diverted_kg'] == 10
    assert 'Route emissions excluded' in methodology()['limitations']


@pytest.mark.parametrize('mass', [0,-1,float('nan'),float('inf')])
def test_invalid_mass(mass):
    with pytest.raises(ValueError):
        calculate_impact(mass)


def test_unknown_factor_never_fabricated():
    with pytest.raises(ValueError):
        calculate_impact(5,'unknown_material')
