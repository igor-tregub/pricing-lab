# How money moves in a remittance business, and where it earns and spends

Background for the pricing prototype: what happens to a consumer's money between sending and receiving, what each step costs a digital remittance company, how the company earns, what moves those numbers, and the main risks. It covers consumer transfers sent from the UK and the EU, using the prototype's corridors as examples (UK→PL, DE→UA, UK→IN, UK→NG). Business payments, multi-currency accounts and cards are out of scope.

Figures marked *estimate* are typical industry ranges, not any one company's numbers. Regulatory figures are cited in [Sources](#sources).

## Overview

A customer in Berlin sends €400 to a family member in Warsaw. They see one transaction: pay in euros, the recipient gets złoty minutes later. Behind it, two flows run at different speeds:

- **Each transfer:** the remittance company collects the customer's euros into its account at a German bank and pays the recipient in złoty in Poland *from money it already holds there*. No money crosses the border at the moment of the transfer, which is how payouts can be near-instant.
- **In bulk:** once a day or a few times a week, the company converts the euros it has collected with an FX provider (usually a bank) and wires the złoty to Poland to top up the float.

**Float** (also called *pre-funding*) is the money the company keeps in advance in the receiving country, in that country's currency, so it can pay recipients without waiting for each transfer's money to arrive. It is sized to cover the payouts expected before the next top-up, plus a buffer for peaks such as paydays. Too small, and payouts stop; too large, and more capital is tied up, earning nothing and exposed to exchange-rate moves. (Elsewhere "float" can also mean customers' money in transit between payment and payout; this document uses it only in the first sense.)

The company earns from what the customer pays above the mid-market value of the money: a **fee** and an **FX margin** (a customer rate worse than the mid-market rate). It pays others to collect the money, check it, convert it, hold it abroad and pay it out.

## The money flow, step by step

The example uses the prototype's DE→PL price (a €0.99 fee and a 40 bps FX margin) and an illustrative mid-market rate of 4.250 PLN per euro. The company's costs are illustrative too, chosen to add up to the prototype's DE→PL costs (€0.25 per transfer plus 15 bps).

```mermaid
sequenceDiagram
    autonumber
    actor S as Sender in Germany
    participant SB as Sender's bank
    participant CB as Company's bank in Germany,<br/>safeguarded account in €
    participant C as Remittance company
    participant F as FX provider (a bank)
    participant PB as Company's bank in Poland,<br/>float account in PLN
    participant RB as Recipient's bank
    actor R as Recipient in Poland

    rect rgba(80, 140, 230, 0.12)
    Note over S,R: Each transfer, in seconds or minutes
    S->>C: Asks to send €400 to Poland
    C-->>S: Quote: fee €0.99 and rate 4.233 PLN per €<br/>(mid-market is 4.250, the gap is the FX margin)
    S->>SB: Authorises a €400.99 payment<br/>by bank transfer or open banking
    SB->>CB: Sends €400.99 over SEPA<br/>Company pays its bank €0.05 to receive it
    CB-->>C: Confirms the money has arrived
    C->>C: Sanctions and fraud checks<br/>Company pays screening tools €0.05
    C->>PB: Instructs a payout of 1,693.20 PLN from its float
    PB->>RB: Sends 1,693.20 PLN over Express Elixir,<br/>Poland's instant payment system<br/>Company pays its Polish bank €0.15
    RB->>R: Credits the recipient's account<br/>(normally free for the recipient)
    end

    rect rgba(140, 140, 140, 0.12)
    Note over CB,PB: In bulk, once a day or a few times a week
    C->>F: Sells the day's euros for złoty at close to mid-market
    CB->>F: Sends the euros<br/>Company pays a 0.10% spread (€0.40 on this transfer)
    F->>PB: Delivers the złoty to top up the float<br/>Company pays for money waiting in the float (€0.10)<br/>and wire fees shared across all transfers
    end
```

**Who pays whom, for this one transfer**

| Item | Amount | Paid by | Paid to |
|---|---|---|---|
| What the sender pays | €400.99 | Sender, from their bank | Remittance company, into its safeguarded account at a German bank |
| What the recipient gets | 1,693.20 PLN, worth €398.40 at mid-market | Remittance company, from its float at a Polish bank | Recipient, into their own bank account |
| **Sender's total cost** | **€2.59** (fee €0.99 + FX margin €1.60) | Sender | Remittance company: this is its revenue |
| Receiving the payment | €0.05 | Remittance company | Its bank in Germany |
| Sanctions and fraud checks | €0.05 | Remittance company | Screening providers |
| Payout | €0.15 | Remittance company | Its bank in Poland (or a payout partner) |
| FX spread | €0.40 (0.10%) | Remittance company | FX provider |
| Cost of the float, wire fees and fraud allowance | €0.20 (0.05%) | Remittance company | Lenders or its own capital; banks; fraud losses |
| **Company's gross profit** | **€1.74** (€2.59 − €0.85) | | |

The €1.74 is what the prototype's formula gives for €400 on DE→PL: €0.99 + €400 × 40 bps − (€0.25 + €400 × 15 bps). The fixed costs (€0.25: receiving, checks, payout) and the percentage costs (15 bps: FX spread, float and other) are the prototype's `cost_fixed_eur` and `cost_bps`.

**Who holds the money at each point**

- **The company never holds cash itself.** Customers' money sits in the company's accounts at banks. Because the company is a regulated payment or e-money institution, the account that receives customers' money is a *safeguarded* account, kept separate from the company's own money so that customers are protected if the company fails.
- **It has accounts on both sides.** A collection account in each country it collects from (here, euros in Germany), and a float account in each country it pays out to (here, złoty in Poland). Payouts come from the float, which is why they are fast.
- **The recipient is paid by their own bank.** The company's Polish bank sends the złoty over Poland's domestic payment system, and the recipient's bank credits their account. For cash pickup, an agent hands over the cash instead; for a mobile wallet, the wallet provider credits the wallet.
- **Where the company has no local account**, a payout partner (a local bank or payment company) holds the float and makes the payouts for a fee per payout.
- **The bulk wire may pass through correspondent banks**: banks that hold accounts with each other and pass cross-border payments along. The company doesn't choose them; their fees are part of the wire fees.

The sender's own bank may charge the sender for the outgoing payment; that is the sender's cost, not the company's, and is usually zero for a euro payment within the EU. Card funding would add a percentage card fee paid by the company to its card acquirer (see the next section).

## Costs at each step

| Step | What happens | Main costs | Typical size *(estimate unless cited)* |
|---|---|---|---|
| 1. Pay-in | The customer funds the transfer | Card acceptance (interchange, scheme and acquirer fees) or bank and open-banking fees | Consumer card interchange is capped at 0.2% (debit) and 0.3% (credit) within the EU, and within the UK; all-in card cost is higher once scheme and acquirer fees are added, roughly 0.3–1.5%. UK cards used at EEA merchants online are no longer capped and carry 1.15–1.5% interchange. Bank transfer and open banking: a few cents per payment. |
| 2. Checks | Identity checks at sign-up; sanctions and fraud screening on every transfer | Identity verification vendors, screening tools, compliance staff | Identity check: roughly €0.5–2 per customer, once. Screening: cents per transfer, plus staff time on alerts. |
| 3. FX | Currency is bought from a bank or liquidity provider | The wholesale spread over the mid-market rate | A few bps to about 10 bps for liquid pairs (GBP/EUR, EUR/PLN); tens to hundreds of bps for less liquid ones (NGN, UAH). |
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
