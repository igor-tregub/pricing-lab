"""Experiment specification: who is in it, what each variant charges, and the pre-registered decision rule.

Drafts may be incomplete. The model only enforces structure; `validate_experiment` reports what is missing
before launch.
"""

from typing import Literal, Self

from pydantic import BaseModel, Field, model_validator

CONTROL = "control"


class PriceOverride(BaseModel):
    """A change to the default price. corridor_id=None means every targeted corridor (bulk).

    Per field, give one form only: an absolute value, a delta, or a percentage change (percent units: 3 = +3%).
    """

    corridor_id: str | None = None
    fee_eur: float | None = None
    fx_margin_bps: int | None = None
    fee_delta_eur: float | None = None
    fx_delta_bps: int | None = None
    fee_delta_pct: float | None = None
    fx_delta_pct: float | None = None

    @model_validator(mode="after")
    def one_form_per_field(self) -> Self:
        for forms in (("fee_eur", "fee_delta_eur", "fee_delta_pct"), ("fx_margin_bps", "fx_delta_bps", "fx_delta_pct")):
            given = [f for f in forms if getattr(self, f) is not None]
            if len(given) > 1:
                raise ValueError(f"give one of {', '.join(forms)}, not {' and '.join(given)}")
        return self


class Variant(BaseModel):
    name: str = Field(min_length=1, max_length=40)
    share: float = Field(gt=0, lt=1)
    overrides: list[PriceOverride] = []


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
