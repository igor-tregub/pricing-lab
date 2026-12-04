"""Validation of a price table: bounds, known corridors, no duplicates, no loss-making cells."""

from typing import Literal

from pydantic import BaseModel

from app.pricing.corridors import CORRIDORS_BY_ID
from app.pricing.economics import gross_profit

REFERENCE_AMOUNTS = (50, 200, 1000, 5000)  # EUR; a price must not lose money at any of these
FEE_MAX_EUR = 20.0
FX_MAX_BPS = 500


class PriceCell(BaseModel):
    corridor_id: str
    fee_eur: float
    fx_margin_bps: int


class ValidationIssue(BaseModel):
    corridor_id: str  # "" for issues that aren't about one corridor
    field: str  # "corridor_id", "fee_eur", "fx_margin_bps", "margin" (fee and FX together), or a spec field
    message: str
    severity: Literal["error", "warning"] = "error"  # warnings don't block saving or launching


def validate_prices(cells: list[PriceCell]) -> list[ValidationIssue]:
    """Return every problem found; an empty list means the table can be saved."""
    issues: list[ValidationIssue] = []
    seen: set[str] = set()

    for cell in cells:
        cid = cell.corridor_id

        if cid in seen:
            issues.append(ValidationIssue(corridor_id=cid, field="corridor_id", message=f"duplicate corridor {cid}"))
            continue
        seen.add(cid)

        corridor = CORRIDORS_BY_ID.get(cid)
        if corridor is None:
            issues.append(ValidationIssue(corridor_id=cid, field="corridor_id", message=f"unknown corridor {cid}"))
            continue

        in_bounds = True
        if not 0 <= cell.fee_eur <= FEE_MAX_EUR:
            in_bounds = False
            issues.append(
                ValidationIssue(corridor_id=cid, field="fee_eur", message=f"fee must be between €0 and €{FEE_MAX_EUR:.0f}")
            )
        if not 0 <= cell.fx_margin_bps <= FX_MAX_BPS:
            in_bounds = False
            issues.append(
                ValidationIssue(
                    corridor_id=cid, field="fx_margin_bps", message=f"FX margin must be between 0 and {FX_MAX_BPS} bps"
                )
            )
        if not in_bounds:
            continue  # fix the bounds first; a margin message on top would be noise

        # GP is linear in the amount, so a loss shows at the smallest or the largest reference amount;
        # name the smallest amount that loses money.
        for amount in REFERENCE_AMOUNTS:
            gp = gross_profit(amount, cell.fee_eur, cell.fx_margin_bps, corridor.cost_fixed_eur, corridor.cost_bps)
            if gp < 0:
                issues.append(
                    ValidationIssue(corridor_id=cid, field="margin", message=f"negative margin at €{amount:,}")
                )
                break

    return issues
