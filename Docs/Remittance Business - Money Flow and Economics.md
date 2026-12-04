# How money moves in a remittance business, and where it earns and spends

Background for the pricing prototype: what happens to a consumer's money between sending and receiving, what each step costs a digital remittance company, how the company earns, what moves those numbers, and the main risks. It covers consumer transfers sent from the UK and the EU, using the prototype's corridors as examples (UK→PL, DE→UA, UK→IN, UK→NG). Business payments, multi-currency accounts and cards are out of scope.

Figures marked *estimate* are typical industry ranges, not any one company's numbers. Regulatory figures are cited in [Sources](#sources).

## Overview

A customer in London sends £350 to a family member in Warsaw. They see one transaction: pay in pounds, the recipient gets złoty minutes later. Behind it, two flows run at different speeds:

- **Each transfer:** the company collects the customer's pounds in the UK and pays the recipient in złoty in Poland *from money it already holds there*. No money crosses the border at the moment of the transfer, which is how payouts can be near-instant.
- **In bulk:** once a day or a few times a week, the company nets all its flows, converts currency with a bank or liquidity provider, and wires money abroad to top up the balances it pays out from (its *pre-funded float*).

The company earns from what the customer pays above the mid-market cost of the money: a **fee** and an **FX margin** (a customer rate worse than the mid-market rate). It spends on collecting money, converting it, moving it, paying it out, checking it, and covering losses.

## The money flow

```mermaid
flowchart LR
    subgraph each["Each transfer: what the customer sees"]
        S["Sender<br/>pays amount + fee"] -->|"card, bank transfer<br/>or open banking"| C["Collection account<br/>send country<br/>COST: pay-in fees"]
        C --> Q["Quote and checks<br/>EARNS: fee + FX margin<br/>COST: screening"]
        Q --> P["Payout from local float<br/>receive country<br/>COST: payout fee"]
        P -->|"bank, wallet<br/>or cash pickup"| R["Recipient<br/>gets amount × customer rate"]
    end
    subgraph bulk["In bulk: how the money really moves"]
        SA["Safeguarded accounts<br/>send currency"] -->|"netted daily<br/>or weekly"| FX["FX trade with a bank<br/>or liquidity provider<br/>COST: wholesale spread"]
        FX -->|"cross-border wire<br/>COST: wire fees"| F["Pre-funded float<br/>receive currency<br/>COST: capital tied up"]
    end
    C -.->|"customer funds held"| SA
    F -.->|"funds payouts"| P
```

## Costs at each step

| Step | What happens | Main costs | Typical size *(estimate unless cited)* |
|---|---|---|---|
| 1. Pay-in | The customer funds the transfer | Card acceptance (interchange, scheme and acquirer fees) or bank and open-banking fees | Consumer card interchange is capped at 0.2% (debit) and 0.3% (credit) within the EU, and within the UK; all-in card cost is higher once scheme and acquirer fees are added, roughly 0.3–1.5%. UK cards used at EEA merchants online are no longer capped and carry 1.15–1.5% interchange. Bank transfer and open banking: a few cents per payment. |
| 2. Checks | Identity checks at sign-up; sanctions and fraud screening on every transfer | Identity verification vendors, screening tools, compliance staff | Identity check: roughly €0.5–2 per customer, once. Screening: cents per transfer, plus staff time on alerts. |
| 3. FX | Currency is bought from a bank or liquidity provider | The wholesale spread over the mid-market rate | A few bps for liquid pairs (GBP/EUR, EUR/PLN); tens to hundreds of bps for less liquid ones (NGN, UAH). |
| 4. Moving money | Bulk wires top up floats abroad | Wire fees; the cost of capital tied up in floats | Wire fees are fixed per wire and spread over thousands of transfers. Float cost is roughly the interest rate × the days money sits in the float. |
| 5. Payout | A local partner or the company's own access to local payment systems pays the recipient | Per-payout fee; cash agents' commission | Bank or wallet payout over local rails: cents to about €1. Cash pickup: higher, often a share of the amount. |
| 6. Losses and service | Fraud, chargebacks, failed payouts, customer support | Fraud write-offs, chargeback fees, refunds, support staff | A small share of volume on average, concentrated in new customers and card funding. |

Fixed costs sit on top: licences and audits, technology, and marketing. Marketing to win new customers is often the largest single cost in digital remittances, which is why keeping customers matters so much.

## How the company earns

| Source | How it works | Notes |
|---|---|---|
| Transfer fee | A fixed fee, a percentage of the amount, or tiers by amount | Visible to the customer; "zero fee" offers move all the earnings into the FX margin. |
| FX margin | The customer's rate is worse than the mid-market rate, for example 0.5–3% *(estimate)* | Often the larger part of earnings. In the EU, currency conversion charges on many transfers must be shown as a percentage mark-up over the ECB reference rate. |
| Surcharges | Extra for instant delivery, cash pickup or card funding | Price follows a real cost difference. |
| Interest on balances | Interest on money held before payout, where the rules allow it | Small for a pure transfer business, because money is held only briefly. |

The customer's total cost is fee plus FX margin. The World Bank's global average cost of sending $200 was 6.49% in Q1 2025; digital providers on competitive European corridors usually charge well below that.

**Gross profit per transfer** = fee + FX margin earned − pay-in cost − FX spread − payout cost − screening and other per-transfer costs.

## What moves costs and earnings

| Driver | Effect on costs | Effect on earnings |
|---|---|---|
| **Payout method** | Bank and wallet payouts are cheap; cash pickup costs more because of agent commission. | Cash and instant payouts can carry a higher price; customers who choose them often value convenience over price. |
| **Funding method** | Card costs a percentage of the amount plus chargeback and fraud risk; bank transfer and open banking cost a few cents. | Card funding is often surcharged; cheaper methods allow a lower headline price. |
| **Corridor competition** | – | On busy corridors (for example UK→PL) margins are thin; on less served ones they can be wider. |
| **Currency liquidity and volatility** | Less liquid currencies have wider wholesale spreads and need bigger buffers against rate moves. | A wider FX margin is needed and accepted on such corridors. |
| **Local payment rails** | Fast, cheap local systems (for example UPI in India, Faster Payments in the UK) make payouts cheap and instant. | Instant delivery becomes the norm, not a premium. |
| **Transfer amount** | Fixed costs dominate small transfers; percentage costs dominate large ones. | A fixed fee earns relatively more on small transfers, an FX margin more on large ones; tiered pricing balances the two. |
| **Delivery speed** | Instant payout needs more money pre-funded abroad. | Instant delivery can be priced higher where it isn't standard. |
| **New vs repeat customers** | New customers carry the acquisition, identity-check and fraud costs. | Repeat customers are where the profit is made; first-transfer offers trade margin now for repeat business later. |
| **Channel** | App and web are cheap to serve; agents and stores cost more. | Customers from price-comparison sites are more price-sensitive. |

## Main risks and how they are handled

| Risk | What can go wrong | How companies handle it |
|---|---|---|
| **FX** | The rate moves between quoting the customer and buying the currency. | Short quote validity, a buffer in the margin on volatile currencies, frequent netting and hedging, and limits on open positions. |
| **Liquidity** | A float runs dry, payouts stop, and delivery promises are broken. | Forecasting payouts by corridor and day of week, minimum float levels, several banking partners per currency, and alerts on low balances. |
| **Fraud** | Stolen cards and chargebacks; account takeover; scams in which a victim is tricked into sending money (authorised push payment, or APP, fraud). | Strong customer authentication (3-D Secure), device and behaviour checks, limits and holds on new customers' first transfers, confirming the recipient's name before payment, and scam warnings. In the UK, firms must reimburse APP scam victims up to £85,000 per claim since October 2024, so fraud prevention is also a direct cost control. |
| **AML and sanctions** | The service is used to launder money or pay sanctioned people. | Identity checks at sign-up, ongoing transaction monitoring, screening against UK, EU, UN and US sanctions lists, sending sender and recipient details with each transfer (the "travel rule"), and reporting suspicious activity to the authorities. |
| **Partner failure** | A payout partner or bank fails, freezes funds or goes offline. | Several payout partners per corridor, due diligence and limits on money held with each, and automatic rerouting. |
| **Safeguarding** | The company fails, and customers' money is lost with it. | Customer funds are kept separate from the company's own money (in safeguarding accounts or covered by insurance or a guarantee) and reconciled daily. In the UK, stricter safeguarding rules, with monthly reporting and annual audits, apply from 7 May 2026. |

## How this maps to the prototype

The prototype's gross profit per transfer is:

`GP = fee_eur + amount × fx_margin_bps / 10,000 − (cost_fixed_eur + amount × cost_bps / 10,000)`

| Real item | In the prototype |
|---|---|
| Transfer fee | `fee_eur`, per corridor |
| FX margin | `fx_margin_bps`, per corridor |
| Payout fee, per-transfer screening, wire fees spread per transfer | `cost_fixed_eur`, per corridor |
| Wholesale FX spread, percentage pay-in costs, float cost | `cost_bps`, per corridor |

What the formula leaves out:

- **Payout and funding method.** Costs and prices vary only by corridor, so cash pickup, card funding and their surcharges can't be modelled or tested.
- **Fraud and chargebacks.** No losses, and no higher risk for new customers or card funding.
- **Rate moves and float cost over time.** Costs are fixed basis points; there is no currency, no rate between quote and settlement, and no interest cost that depends on how long money sits in a float.
- **One-off costs per customer.** Acquisition and identity checks aren't charged to new customers, so a price cut can show its retention effect but not its acquisition benefit or its cost.

These are the same gaps that limit which experiments the prototype can run; see the [best-practice assessment](Pricing%20Experiments%20-%20Best%20Practice%20Assessment.md#step-1-selecting-a-customer-segment) and its recommendation 12.

## Sources

- World Bank, [Remittance Prices Worldwide, Q1 2025 report](https://remittanceprices.worldbank.org/sites/default/files/rpw_main_report_and_annex_q125_1_0.pdf): global average cost of sending $200.
- [Regulation (EU) 2015/751 on interchange fees](https://eur-lex.europa.eu/EN/legal-content/summary/fees-for-card-based-payments.html): 0.2% debit and 0.3% credit caps for consumer cards.
- Payment Systems Regulator, [the Interchange Fee Regulation and Brexit](https://www.psr.org.uk/our-work/card-payments/the-ifr-and-brexit/) and [cross-border interchange final report (December 2024)](https://psr.org.uk/media/vhhmyf4x/mr22-27-xbif-final-report-dec-2024.pdf): UK caps and the 1.15% and 1.5% UK–EEA card-not-present interchange.
- Payment Systems Regulator, [PS24/7: APP scams maximum level of reimbursement](https://psr.org.uk/media/e30pwlly/ps24-7-app-scams-maximum-level-of-reimbursement-policy-statement-oct-2024.pdf): £85,000 limit from 7 October 2024.
- Financial Conduct Authority, [PS25/12: changes to the safeguarding regime for payments and e-money firms](https://www.fca.org.uk/publications/policy-statements/ps25-12-changes-safeguarding-regime-payments-and-e-money-firms): rules in force from 7 May 2026.
- [Regulation (EU) 2019/518](https://eur-lex.europa.eu/eli/reg/2019/518/oj): disclosure of currency conversion charges as a mark-up over the ECB reference rate.
- [Regulation (EU) 2023/1113 on information accompanying transfers of funds](https://eur-lex.europa.eu/eli/reg/2023/1113/oj): the EU's travel rule.
