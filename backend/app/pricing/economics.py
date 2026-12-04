"""Unit economics of one transfer. All money in EUR; margins and costs in bps of the send amount.

Every function works on scalars or numpy arrays (elementwise).
"""

from typing import TypeVar

import numpy as np

Num = TypeVar("Num", float, np.ndarray)

BPS = 10_000


def gross_profit(amount: Num, fee_eur: Num, fx_margin_bps: Num, cost_fixed_eur: Num, cost_bps: Num) -> Num:
    """GP = fee + amount × fx_margin_bps/10 000 − (cost_fixed + amount × cost_bps/10 000)."""
    revenue = fee_eur + amount * fx_margin_bps / BPS
    cost = cost_fixed_eur + amount * cost_bps / BPS
    return revenue - cost


def total_cost_pct(amount: Num, fee_eur: Num, fx_margin_bps: Num) -> Num:
    """What the customer pays (fee + FX margin) as a fraction of the amount sent."""
    return fee_eur / amount + fx_margin_bps / BPS
