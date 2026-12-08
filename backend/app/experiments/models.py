"""Experiment specification: who is in it, what each variant charges, and the pre-registered decision rule.

Drafts may be incomplete. The model only enforces structure; `validate_experiment` reports what is missing
before launch.
"""

from typing import Any, Literal, Self

from pydantic import BaseModel, Field, model_validator

from app.pricing.corridors import CORRIDORS

CONTROL = "control"


CORRIDOR_IDS = {c.id for c in CORRIDORS}

# The old saved shape (one override with up to six optional fields) and the change each field becomes.
_OLD_FIELDS = (
    ("fee_eur", "fee", "set"),
    ("fee_delta_eur", "fee", "add"),
    ("fee_delta_pct", "fee", "pct"),
    ("fx_margin_bps", "fx", "set"),
    ("fx_delta_bps", "fx", "add"),
    ("fx_delta_pct", "fx", "pct"),
)


class PriceChange(BaseModel):
    """One rule of a variant's prices. Rules apply in list order: `set` replaces the price, `add` and `pct` build on
    the price so far (pct in percent units: 3 = +3%). An empty `corridor_ids` means every targeted corridor."""

    corridor_ids: list[str] = []
    field: Literal["fee", "fx"]
    method: Literal["set", "add", "pct"]
    value: float

    @model_validator(mode="after")
    def check(self) -> Self:
        unknown = [c for c in self.corridor_ids if c not in CORRIDOR_IDS]
        if unknown:
            raise ValueError(f"unknown corridor {', '.join(unknown)}")
        if len(set(self.corridor_ids)) != len(self.corridor_ids):
            raise ValueError("a corridor is listed twice")
        if self.field == "fx" and self.method != "pct" and not float(self.value).is_integer():
            raise ValueError("an FX margin is a whole number of bps")
        return self


def changes_from_overrides(overrides: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Read the old `overrides` shape: each override becomes its fee change, then its FX change, in the old order."""
    out = []
    for o in overrides:
        cid = o.get("corridor_id")
        for key, field, method in _OLD_FIELDS:
            if o.get(key) is not None:
                out.append({"corridor_ids": [cid] if cid else [], "field": field, "method": method, "value": o[key]})
    return out


class Variant(BaseModel):
    name: str = Field(min_length=1, max_length=40)
    share: float = Field(gt=0, lt=1)
    changes: list[PriceChange] = []

    @model_validator(mode="before")
    @classmethod
    def read_old_overrides(cls, data: Any) -> Any:
        if isinstance(data, dict) and "overrides" in data:
            if "changes" in data:
                raise ValueError("give changes or the old overrides, not both")
            data = {k: v for k, v in data.items() if k != "overrides"} | {"changes": changes_from_overrides(data["overrides"])}
        return data


class DecisionRule(BaseModel):
    mde_rel: float | None = Field(None, description="Minimum relative lift in GP per eligible customer worth acting on, e.g. 0.03")
    max_churn_increase_pp: float = Field(0.5, ge=0, description="Guardrail: churn may rise by at most this many points")
    max_send_rate_drop_rel: float = Field(0.05, ge=0, le=1, description="Guardrail: send rate may fall by at most this share")


class PreRegistration(BaseModel):
    hypothesis: str = ""
    primary_metric: Literal["gp_per_customer"] = "gp_per_customer"
    guardrails: list[Literal["send_rate", "churn"]] = []
    decision_rule: DecisionRule = DecisionRule()


class ExperimentSpec(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    segment_ids: list[int] = Field(min_length=1)
    eligible_share: float = Field(1.0, gt=0, le=1, description="Part of the segment union that is in the test")
    control_share: float = Field(gt=0, lt=1)
    variants: list[Variant] = Field(min_length=1, max_length=3)
    duration_days: int
    seed: int = 42
    prereg: PreRegistration = PreRegistration()

    @model_validator(mode="after")
    def variant_names(self) -> Self:
        names = [v.name.strip().lower() for v in self.variants]
        if len(set(names)) != len(names):
            raise ValueError("variant names must be distinct")
        if CONTROL in names:
            raise ValueError("'control' is reserved for the control arm")
        return self

    def arm_shares(self) -> dict[str, float]:
        return {CONTROL: self.control_share, **{v.name: v.share for v in self.variants}}
