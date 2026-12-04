/** Client-side copy of backend/app/pricing/economics.py, for live previews while editing prices. */

export function grossProfit(amount: number, feeEur: number, fxBps: number, costFixedEur: number, costBps: number) {
  return feeEur + (amount * fxBps) / 10_000 - (costFixedEur + (amount * costBps) / 10_000)
}
