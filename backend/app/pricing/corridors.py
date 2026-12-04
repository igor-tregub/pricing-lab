"""The 12 fixed send corridors with their default price, cost and market shape."""

from dataclasses import dataclass


@dataclass(frozen=True)
class Corridor:
    id: str  # "<send>-<receive>", e.g. "UK-PL"
    send_country: str
    receive_country: str
    fee_eur: float  # default fixed fee per transfer
    fx_margin_bps: int  # default FX margin, bps of the send amount
    cost_fixed_eur: float  # our fixed cost per transfer
    cost_bps: int  # our variable cost, bps of the send amount
    volume_weight: float  # share of customers on this corridor; all sum to 1
    competitiveness: float  # 0–1, higher = more alternatives, so more price-sensitive customers


def _c(id_: str, fee: float, fx: int, c_fix: float, c_bps: int, weight: float, comp: float) -> Corridor:
    send, receive = id_.split("-")
    return Corridor(id_, send, receive, fee, fx, c_fix, c_bps, weight, comp)


CORRIDORS: tuple[Corridor, ...] = (
    _c("UK-PL", 0.99, 45, 0.25, 15, 0.16, 0.9),
    _c("UK-RO", 0.99, 60, 0.30, 20, 0.10, 0.7),
    _c("UK-UA", 1.49, 120, 0.60, 45, 0.08, 0.5),
    _c("UK-IN", 1.99, 70, 0.50, 25, 0.12, 0.8),
    _c("UK-NG", 2.99, 180, 1.20, 80, 0.06, 0.3),
    _c("UK-TR", 1.99, 110, 0.60, 40, 0.05, 0.4),
    _c("DE-PL", 0.99, 40, 0.25, 15, 0.12, 0.9),
    _c("DE-RO", 0.99, 55, 0.30, 20, 0.08, 0.7),
    _c("DE-TR", 1.49, 100, 0.50, 35, 0.08, 0.5),
    _c("DE-UA", 1.49, 110, 0.60, 45, 0.05, 0.5),
    _c("PL-UA", 0.99, 90, 0.40, 30, 0.07, 0.6),
    _c("PL-TR", 1.99, 120, 0.60, 45, 0.03, 0.4),
)

CORRIDORS_BY_ID: dict[str, Corridor] = {c.id: c for c in CORRIDORS}
