import numpy as np
import pytest

from app.pricing.corridors import CORRIDORS
from app.pricing.economics import gross_profit, total_cost_pct


def test_gp_known_value():
    assert gross_profit(1000, 0.99, 45, 0.25, 15) == pytest.approx(0.99 + 4.5 - 0.25 - 1.5)


def test_gp_is_vectorised():
    gp = gross_profit(np.array([100.0, 1000.0]), 0.99, 45, 0.25, 15)
    assert gp == pytest.approx([0.99 + 0.45 - 0.25 - 0.15, 0.99 + 4.5 - 0.25 - 1.5])


def test_total_cost_pct():
    assert total_cost_pct(100, 1.0, 50) == pytest.approx(0.015)


def test_corridor_weights_sum_to_one():
    assert sum(c.volume_weight for c in CORRIDORS) == pytest.approx(1.0) and len(CORRIDORS) == 12


def test_corridor_ids_match_countries():
    for c in CORRIDORS:
        assert c.id == f"{c.send_country}-{c.receive_country}"
    assert len({c.id for c in CORRIDORS}) == 12
