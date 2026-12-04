from app.pricing.corridors import CORRIDORS
from app.pricing.validation import PriceCell, validate_prices


def test_defaults_are_valid():
    assert validate_prices([PriceCell(corridor_id=c.id, fee_eur=c.fee_eur, fx_margin_bps=c.fx_margin_bps) for c in CORRIDORS]) == []


def test_negative_margin_named():  # Review Focus 4
    issues = validate_prices([PriceCell(corridor_id="UK-NG", fee_eur=0, fx_margin_bps=10)])
    assert any(i.corridor_id == "UK-NG" and "€50" in i.message for i in issues)


def test_negative_margin_only_at_large_amounts_names_that_amount():
    # Fee covers the fixed cost, but an FX margin below cost bps loses money as the amount grows.
    issues = validate_prices([PriceCell(corridor_id="UK-PL", fee_eur=1.50, fx_margin_bps=0)])
    assert [i.message for i in issues] == ["negative margin at €1,000"]


def test_bounds_and_unknown_and_duplicate():
    assert {i.field for i in validate_prices([PriceCell(corridor_id="UK-PL", fee_eur=-1, fx_margin_bps=45)])} == {"fee_eur"}
    assert validate_prices([PriceCell(corridor_id="XX-YY", fee_eur=1, fx_margin_bps=50)])[0].field == "corridor_id"
    cell = PriceCell(corridor_id="UK-PL", fee_eur=1, fx_margin_bps=50)
    assert validate_prices([cell, cell])[0].message.startswith("duplicate")


def test_upper_bounds():
    issues = validate_prices([PriceCell(corridor_id="UK-PL", fee_eur=20.01, fx_margin_bps=501)])
    assert {i.field for i in issues} == {"fee_eur", "fx_margin_bps"}
