# Pricing experiments: best practice vs the prototype

An assessment of how the prototype's experiment loop compares with the way pricing experiments are run in a production money-transfer business. Written 2026-12-04 against `main` at `ab4a7a3`.

## How to read this

The document follows the five steps you named. For each step it covers:

1. **Best practice:** what a mature pricing team does at this step, and why.
2. **Techniques and features:** the methods and tooling typically used.
3. **How the prototype aligns:** a table rating each practice, with a pointer to the code.
4. **Gaps and uncovered use cases.**

Ratings:

| Rating | Meaning |
|---|---|
| **Covered** | The prototype does this in a way a production team would recognise. |
| **Partial** | Present, but simpler than production practice or with a notable hole. |
| **Missing** | Not built. |
| **N/A (sim)** | Doesn't apply because the experiment is simulated, not run on live traffic. |

Two steps that production teams treat as separate, and that the five steps don't include, are covered in [Missing steps](#missing-steps): finding the pricing opportunity before choosing a segment, and rolling out and monitoring after the decision.

The prototype is a showcase, so many gaps are deliberate scope cuts, not mistakes. The assessment still names them, because knowing where the prototype stops is part of showing you understand the domain.

---

## Summary

The prototype is strongest where most real pricing teams are weakest: **experiment design and statistical analysis**. Pre-registration, a power-based duration, stratified customer-level randomisation, a permanent holdout, CUPED, bootstrap confidence intervals, a pre-registered verdict rule, a frozen readout and a Monte Carlo check of the whole engine against ground truth are all at or above production standard.

It is weakest at the **two ends of the loop**:

- **Before:** nothing helps you decide *where* a price change is worth testing (margin headroom, competitor position, past price sensitivity), and nothing stops a segment from targeting customers on attributes you couldn't legally price on (gender, nationality).
- **After:** the verdict is the end of the road. There is no way to record a decision, apply the winning price, stage a rollout or check that the effect holds after launch.

Two issues in the analysis were worth fixing even within the current scope. **Both are now fixed** (build decisions D90–D92); the ratings below describe the prototype before the fix:

- **Guardrails can only stop a test when harm is proven.** A variant can get a "scale" verdict while its churn confidence interval still includes an increase well above the pre-registered limit. Production practice is the reverse: the variant must show the guardrail is *not* breached (a non-inferiority test).
- **No correction for testing several variants.** With three variants against one control, the chance that at least one gets a false "scale" is roughly three times the nominal 5%.

| Step | Overall | Main strengths | Main gaps |
|---|---|---|---|
| 1. Select a segment | Partial | Rule and cluster segments, live counts, overlap view, GP by segment and corridor | No opportunity sizing; protected attributes allowed in targeting; no exclusions or collision check |
| 2. Configure | Covered | Pre-registration, power-based duration, stratified split, holdout, price validation | One price structure only (fee + FX per corridor); no tiers, promos or payment-method prices; duration can miss the payday cycle |
| 3. Run | Covered for a simulation | Seeded, reproducible, snapshot, versioned market parameters, counterfactual | No live-run features (ramp-up, sample ratio check, monitoring, kill switch, interim looks) |
| 4. Assess results | Covered, two fixes needed | CUPED, bootstrap CIs, verdict, exploratory breakdowns, ground truth | Guardrails not non-inferiority; no multiple-comparison correction; annualised impact is a point estimate that ignores compounding churn; no price elasticity |
| 5. Decide | Partial | Pre-registered automatic verdict | No decision record, no "apply this price", no rollout plan, no holdback, no audit trail |

---

## The production process at a glance

A mature pricing team usually runs this loop. Steps 1–5 are the ones you named; 0 and 6 are the ones it lacks.

| # | Step | Question it answers | Typical owner |
|---|---|---|---|
| 0 | Find and size the opportunity | Where is our price wrong, and by how much could fixing it be worth? | Pricing analyst |
| 1 | Select the segment | Whom do we test on, and can we actually price them differently? | Pricing analyst, legal |
| 2 | Configure the experiment | What exactly changes, what counts as success, and for how long? | Analyst, data scientist |
| 3 | Run the experiment | Is it running as designed, and is anything going badly wrong? | Engineering, analyst |
| 4 | Assess the results | What did the change do, and how sure are we? | Data scientist |
| 5 | Decide | Do we ship, iterate or stop, and who signs off? | Pricing lead, finance |
| 6 | Roll out and monitor | Does the effect hold at full scale and over time? | Pricing, engineering, finance |

Running through all of them: governance (legal and compliance review, approvals, audit trail) and learning (a searchable record of every past test and what it taught).

---

## Step 1. Selecting a customer segment

### Best practice

The segment is chosen for three reasons at once:

- **Opportunity.** There is evidence the current price is wrong for this group: margin is thin or generous compared with competitors, past price changes moved behaviour more or less than expected, or the group's value suggests more or less willingness to pay.
- **Addressability.** The business could actually charge this group a different price after the test. In remittances that usually means a price that depends on corridor, send country, amount band, payout method (bank, cash, wallet), funding method (card, bank transfer), speed, channel (app or web) or customer lifecycle (new or existing). A segment you couldn't price on in production gives a result you can't use.
- **Feasibility.** The group is large and active enough to detect a meaningful effect within a reasonable time, and isn't already in another experiment.

Some customers are routinely excluded: those in other live tests, VIP or account-managed customers, customers in a complaint or collections process, and staff accounts.

**Legal limits matter here.** Pricing that differs by protected characteristics is restricted. In the EU, for example, Directive 2004/113/EC restricts pricing goods and services differently by sex, and Article 20(2) of the Services Directive (2006/123/EC) restricts different conditions based on a customer's nationality or place of residence unless objectively justified. Treat these as pointers for a legal review, not as legal advice. Mature teams keep a list of attributes that may be used to describe a segment but never to target a price.

### Techniques and features typically used

- Segment builder with rules on customer and behavioural attributes, and live size counts.
- Value-based segmentation (RFM: recency, frequency, monetary value) and clustering.
- Opportunity sizing per segment: current GP, volume, margin per transfer, and the GP impact of a ±x bps change under an assumed elasticity.
- Competitive benchmarking per corridor (scraped competitor quotes or public data such as the World Bank's Remittance Prices Worldwide).
- Historical price-sensitivity estimates from past price changes or past experiments.
- Feasibility preview: how long a test on this segment would take to detect a given effect.
- Collision view: which customers are already in running experiments.
- Exclusion lists and a guard against targeting on protected attributes.

### How the prototype aligns

| Practice | Rating | In the prototype |
|---|---|---|
| Rule-based segment builder with live counts | **Covered** | Flat AND of attribute, operator, value over customer and behaviour features, with a live member count ([rules.py](../backend/app/segments/rules.py), [SegmentEdit.tsx](../frontend/src/pages/SegmentEdit.tsx)). |
| Behavioural (RFM-style) attributes | **Covered** | Frequency, recency, average amount, 90-day GP, tenure, new and active flags ([features.py](../backend/app/customers/features.py)). |
| Clustering | **Covered** | k-prototypes with an elbow chart, a 2D map and profile cards; a cluster is saved as rules proposed by a shallow decision tree, so it stays explainable ([kproto.py](../backend/app/clustering/kproto.py), [describe.py](../backend/app/clustering/describe.py)). |
| Segment value overview | **Partial** | The dashboard shows customers, active share, transfers and GP for the whole base and by corridor; the segment list shows members and share of base ([SegmentsDashboard.tsx](../frontend/src/pages/SegmentsDashboard.tsx)). It doesn't show GP or margin per segment. |
| Overlap between segments | **Covered** | Venn for 2–3 segments, UpSet chart for more. Overlapping segments in one experiment are de-duplicated (decision 12). |
| Hidden sensitivity kept out of targeting | **Covered** | The latent `price_sensitivity` never reaches rules or clustering, which mirrors reality: you never observe it directly. |
| Opportunity sizing (headroom, elasticity, competitors) | **Missing** | No margin headroom, no competitor prices, no estimate of what a change could be worth. |
| Feasibility at segment level | **Partial** | The power calculator exists, but only inside the experiment form, not when choosing a segment. |
| Addressability of the segment | **Partial** | Corridor and send country are the main price levers and are available. Nothing marks which attributes could carry a different price in production. |
| Protected attributes guard | **Missing** | Gender and nationality are usable in experiment targeting (decision 6), with no warning. |
| Exclusions | **Partial** | `ne` lets you exclude a value, but there is no OR within a segment, no "not in segment X" and no exclusion list. |
| Collision with other experiments | **N/A (sim)** | Each experiment is an independent what-if branch (decision 9), so customers can't collide. In production this would be a real check. |

### Gaps and uncovered use cases

- **"Where should I test next?"** There is no view that ranks corridors or segments by opportunity, for example GP at risk, margin compared with a competitor benchmark, or the GP effect of ±10 bps under an assumed sensitivity.
- **Targeting a protected group.** A user can build "Nationality = X" and run a price increase on it. A production tool would block or flag this. Keeping these attributes for describing segments (decision 6) is fine; using them to target a price is the problem.
- **Excluding customers.** "Everyone in UK→IN except customers in another test" or "except VIPs" can't be expressed.

---

## Step 2. Configuring the experiment

### Best practice

The configuration is written down and locked before launch (pre-registration), so the result can't be reinterpreted afterwards. It covers:

- **Hypothesis**, in a form that can be wrong: "Raising the FX margin by 15 bps on UK→PL will raise GP per eligible customer by at least 3% without raising 60-day churn by more than 0.5 points."
- **Primary metric** (often called the overall evaluation criterion): one metric that decides the test. For pricing it is a profit measure per *eligible* customer, not per transfer, so that customers who stop sending still count.
- **Guardrail metrics** that must not get worse beyond a set limit: send rate, churn, complaints, conversion from quote to send.
- **Minimum detectable effect (MDE), significance level and power**, and from these the sample size and duration.
- **Randomisation unit**: the customer, so a customer sees one consistent price on every quote. Price inconsistency across sessions damages trust and can be a disclosure problem.
- **Allocation**: control and variants, often with a small variant share for risky increases; stratified randomisation to balance key groups.
- **Price points**: often two or three levels (for example −10, +10, +20 bps) rather than one, so the team learns the shape of the demand curve, not only whether one price beats another.
- **Duration** in whole weeks, covering at least one full business cycle. In remittances that includes the monthly payday cycle, because sending peaks around pay day.
- **Price validation**: no loss-making price, no price outside policy limits, correct display of fee and FX margin before payment.
- **Sign-off** from pricing, finance and, for increases or new price structures, legal or compliance.
- **A/A test** or a check of the randomisation before the first real test on new infrastructure.

### Techniques and features typically used

- Experiment brief or pre-registration form, locked at launch.
- Power and sample-size calculator, ideally accounting for variance reduction (CUPED) so durations aren't longer than needed.
- Stratified or blocked randomisation; deterministic hashing of customer IDs so assignment is sticky.
- Price-variant editor with deltas against the current price and margin checks.
- Configurable price structures: fixed fee, percentage fee, FX margin, amount-tiered fees, payout and funding method surcharges, promotions (first transfer free, discount codes).
- Approval workflow.

### How the prototype aligns

| Practice | Rating | In the prototype |
|---|---|---|
| Pre-registration (hypothesis, primary metric, guardrails, MDE, decision rule) | **Covered** | Required before launch; the run is blocked until it is filled in ([models.py](../backend/app/experiments/models.py), [validation.py](../backend/app/experiments/validation.py)). |
| Locked after launch | **Covered** | A run experiment can't be edited (`409`), and its readout is stored, never recomputed ([store.py:57](../backend/app/experiments/store.py:57), [api.py:111](../backend/app/experiments/api.py:111)). |
| Primary metric per eligible customer | **Covered** | GP per eligible customer, with zero for customers who didn't send. |
| Guardrails with limits | **Covered** | Send rate and churn, each with a pre-registered limit. Quote-to-send conversion and complaints aren't modelled. |
| Power-based duration | **Partial** | Suggests the shortest whole-week duration that detects the MDE, from historical GP variance, and warns when underpowered ([power.py:44](../backend/app/experiments/power.py:44)). Significance (5%) and power (80%) are fixed, and the calculation ignores CUPED, so suggested durations are longer than needed (CUPED narrowed CIs by about 23% in [engine validation](engine-validation.md)). |
| Customer-level, stratified randomisation | **Covered** | Stratified by corridor and new vs repeat; seeded, so reproducible ([assignment.py](../backend/app/experiments/assignment.py)). |
| Allocation and holdout | **Covered** | Control plus 1–3 variants with any split; "full segment" still keeps a control (decision 11); an eligible share tests on part of the segment. |
| Minimum sample per arm | **Covered** | At least 100 customers per arm ([validation.py:11](../backend/app/experiments/validation.py:11)). |
| Price validation | **Covered** | Bounds, no negative margin at €50–€5,000, warnings for overrides that do nothing ([pricing/validation.py](../backend/app/pricing/validation.py)). |
| Several price points | **Partial** | Up to three variants, so a −10/+10/+20 design is possible, but the readout treats each separately and doesn't fit a demand curve (see step 4). |
| Duration covers the payday cycle | **Partial** | Whole weeks from 7 to 84 days are enforced, but the market model has a payday effect (day 25 to day 1), so a 7- or 14-day test can miss it. Nothing warns about this. |
| Price structures | **Partial** | Only fixed fee and FX margin per corridor. No amount tiers, payout or funding method prices, or promotions. |
| Sign-off | **Missing** | No approval step. |
| A/A test | **Partial** | Not available as a user feature, but the engine is checked with 200 A/A runs in `make validate` (3.5% false positives). |

### Gaps and uncovered use cases

- **Testing a price structure, not only a price level.** Common remittance tests are "first transfer free", "lower fee above €500", "card funding costs €1.50 more than bank transfer" and "cash pickup costs more than bank deposit". None can be configured, because price is one fee and one FX margin per corridor.
- **Testing a price cut on new customers only** is possible (rule `is_new = true`), which is the most common real-world acquisition test. But acquisition itself isn't modelled: new customers don't sign up in response to price, so the main benefit of a cut can't show.
- **Choosing significance and power.** Some tests, such as a risky increase, call for stricter settings.
- **A duration warning** for tests shorter than one monthly cycle.

---

## Step 3. Running the experiment

### Best practice

Live price tests are run cautiously because a mistake costs real money and customer trust:

- **Ramp-up.** Start the variant at 1–5% of traffic for a day or two to catch bugs, then move to the planned split.
- **Sample ratio mismatch (SRM) check.** Compare the observed split with the planned one (a chi-squared test). A mismatch means the assignment or the logging is broken and the result can't be trusted.
- **Exposure logging.** Record who actually saw a variant price (got a quote), not only who was assigned, so the analysis can focus on affected customers.
- **Monitoring and alerts.** A daily dashboard of guardrails, with automatic alerts and a kill switch if, say, conversion drops sharply.
- **No peeking without correction.** Checking significance every day and stopping at the first good result inflates false positives. Teams either wait for the planned end or use sequential methods (for example always-valid confidence intervals or alpha spending) that allow early stopping.
- **No changes mid-flight.** Changing the price, split or eligibility during a test invalidates it; a new test is started instead.
- **Isolation.** Overlapping tests on the same customers are kept apart (mutual exclusion) or checked for interaction.
- **Freeze external factors** where possible, and record anything that happened (a competitor's price cut, a public holiday, an outage).

### Techniques and features typically used

- Feature-flag or experimentation platform with traffic ramp and kill switch.
- SRM test on every readout.
- Real-time or daily monitoring dashboards and alerting.
- Sequential testing methods for safe interim looks.
- Mutual-exclusion layers for concurrent tests.
- Event log of external factors during the test.

### How the prototype aligns

The prototype simulates the whole test in one step: customers' daily behaviour is generated for the planned duration and the readout is built at the end. Most live-run safeguards therefore don't apply. What matters for a simulation is that the run is reproducible and isolated, and it is.

| Practice | Rating | In the prototype |
|---|---|---|
| Reproducible run | **Covered** | Same seed, same data and readout, byte for byte. |
| Isolation from other tests and from base data | **Covered** | Each run is an independent branch from "today" that never changes base data (decision 9). |
| Membership frozen at launch | **Covered** | Segment members are snapshotted (decision 15). |
| Model settings recorded | **Covered** | Each experiment stores the market-parameter version it ran with ([params.py](../backend/app/market/params.py)). |
| Counterfactual for ground truth | **Covered, beyond production** | Every run is simulated twice with the same random numbers, at the new and old price, so the true effect is known ([runner.py](../backend/app/experiments/runner.py)). This is impossible in production and makes the prototype a good teaching tool. |
| No mid-flight changes | **Covered** | The spec is locked once run. |
| Ramp-up, kill switch | **N/A (sim)** | |
| SRM check | **Missing** | Assignment is deterministic, so a mismatch can't happen today, but the readout doesn't show the check. Production readouts always do. |
| Exposure (triggered) analysis | **N/A (sim)** | There is no quote step: every assigned customer who sends pays the variant price. |
| Monitoring and interim looks | **Missing** | The daily data exists, but there is no view of how the result would have looked part-way through. |
| External events log | **N/A (sim)** | |

### Gaps and uncovered use cases

- **"What if I had stopped early?"** The daily simulated data is already there, so the readout could show the cumulative estimate and CI by day, next to a sequential (always-valid) interval. That would show the peeking problem, a classic real-world mistake, with data.
- **Quote-to-send funnel.** In production, a price change shows first as fewer quotes turning into transfers, days before it shows in churn. The simulation has no quote stage, so this early signal isn't available.
- **Amount response.** Transfer amounts don't change with price (decision 8). In reality, a higher fixed fee pushes customers to send less often but in larger amounts. This matters for fee tests more than FX tests.

---

## Step 4. Assessing results

### Best practice

- **Trust checks first:** SRM, data completeness, A/A-style sanity checks on pre-period metrics.
- **Primary metric with a confidence interval**, estimated with variance reduction (CUPED or regression on pre-period behaviour) and robust to heavy-tailed amounts.
- **Guardrails as non-inferiority tests.** The question isn't "did churn rise significantly?" but "can we rule out a rise bigger than the limit?". A variant passes only if the upper end of the guardrail's CI is inside the limit.
- **Multiple-comparison control** when there are several variants or metrics (for example Holm or Bonferroni on the primary decision, or a false-discovery-rate method for many secondary metrics).
- **Decomposition**: is the GP change from higher margin per transfer, fewer transfers, smaller amounts or lost customers?
- **Price elasticity**: with two or more price points, estimate how volume responds to price and where profit peaks.
- **Long-term view**: a short test underestimates the cost of a price rise, because lost customers stay lost and their future GP is never earned. Teams project lifetime value (LTV) with churn compounding, or keep a long-term holdback.
- **Novelty and learning effects**: look at the effect over time to see whether it fades or grows.
- **Heterogeneity**: pre-registered subgroups are confirmatory; others are labelled exploratory.
- **Business impact with uncertainty**: annualised GP impact with a range, not only a point.
- **Comparison with before/after** only as a secondary read.

### Techniques and features typically used

- CUPED or regression adjustment; winsorising or capping of heavy-tailed metrics; bootstrap or delta-method confidence intervals.
- Non-inferiority margins for guardrails.
- Holm, Bonferroni or Benjamini-Hochberg corrections.
- Elasticity estimation (log-log regression of volume on price across arms).
- LTV and churn-curve projection (survival analysis).
- Daily effect charts; subgroup tables with clear exploratory labels.
- Automatic readout with a verdict based on the pre-registered rule.

### How the prototype aligns

| Practice | Rating | In the prototype |
|---|---|---|
| CUPED on the primary metric | **Covered** | Pre-period GP as covariate, pooled across arms ([analysis.py:66](../backend/app/experiments/analysis.py:66)). |
| Robust to heavy tails | **Covered** | Secondary metrics are winsorised at the 99.5th percentile; GP is deliberately not, because clipping biased the price effect toward zero (build decision D69). This is a careful, validated choice. |
| Confidence intervals | **Covered** | 95% percentile bootstrap, each arm resampled separately ([analysis.py:93](../backend/app/experiments/analysis.py:93)). |
| Validated engine | **Covered, beyond production** | 500 seeded runs check false positives, CI coverage, bias and power against the truth ([engine-validation.md](engine-validation.md)). |
| Pre-registered verdict | **Covered** | Stop, scale, hold or unclear, from the pre-registered rule. "Hold" is a proper equivalence check: the whole CI must sit within ±MDE ([analysis.py:110](../backend/app/experiments/analysis.py:110)). |
| Guardrails as non-inferiority | **Partial** | A guardrail stops a test only if the harm is *significant* (CI excludes zero) *and* the point estimate passes the limit. A variant gets "scale" if GP is up, even if the churn CI reaches well past the limit. |
| Multiple-comparison control | **Missing** | Each of up to three variants is tested at 5% against control. |
| Secondary metrics | **Covered** | Send rate, churn, volume and revenue per customer, each with a CI. |
| Before/after | **Covered** | Shown, and labelled "Secondary: not a controlled comparison". |
| Subgroups | **Covered** | By corridor, and by segment when there are several, each labelled exploratory. |
| Effect over time | **Partial** | Daily charts per arm, but no cumulative effect line to spot fading or growing effects. |
| Annualised impact | **Partial** | `diff / days × 365 × eligible customers` ([readout.py:166](../backend/app/experiments/readout.py:166)). A point estimate with no range; it scales to the tested share rather than to the whole segment you would roll out to; and it assumes the per-day effect stays constant, while churned customers' lost GP actually builds up over time. |
| Decomposition of the GP change | **Partial** | Volume, revenue and send rate are shown side by side, but not as an explicit "margin effect vs volume effect" split. |
| Price elasticity | **Missing** | Not estimated, even when there are several price points. |
| Long-term or LTV view | **Missing** | The effect is measured within the test window only (up to 84 days). |
| Churn definition | **Partial** | Churn is the simulator's own churn event. In production churn can't be observed directly: it is inferred from inactivity (for example 60 or 90 days with no transfer), which takes months to measure. |
| Ground truth | **Covered, beyond production** | True effect per customer and whether the CI covered it, behind a toggle. |

### Gaps and uncovered use cases

- **"Can I be sure churn won't rise by more than 0.5 points?"** Today the answer can be "scale" without that assurance. Fix: in the verdict, require the CI's harmful end to be within the limit (non-inferiority), and show "guardrail inconclusive" otherwise.
- **"Which of my three price points is best?"** The readout compares each to control, without a multiplicity adjustment, and doesn't show a demand curve or the price where GP peaks.
- **"What is this worth over a year, with a range?"** The annualised figure should carry a CI and account for churn building up.
- **Sensitivity to the model.** Unique to a simulator: re-running the same experiment under different market parameters (for example a higher churn weight) would show how much the conclusion depends on assumptions. Production teams do the equivalent with scenario analysis on the LTV model.

---

## Step 5. Making a final decision on pricing

### Best practice

- **Apply the pre-registered rule** first, then consider what it doesn't capture: strategic position, competitor reaction, brand, regulatory exposure, long-term effects.
- **Write a decision record**: what was decided, by whom, on what evidence, and what was expected (a forecast to check later).
- **Sign-off** from the pricing lead and finance; legal or compliance for increases or new structures.
- **Change the price in a controlled way**: the new price table is versioned, has an effective date, and every change is audited.
- **Plan the rollout**: staged by corridor or traffic share, often keeping a small long-term holdback (for example 5% stays on the old price for months) to measure the long-term effect.
- **Communicate**: customer disclosure where required, support team briefing.
- **Iterate**: a "hold" or "unclear" result usually leads to a follow-up test (bigger change, different segment, longer duration), not to doing nothing.

### Techniques and features typically used

- Decision memo template linked to the experiment.
- Approval workflow.
- Price-table versioning, effective dates and audit log.
- "Promote variant" action that copies the winning variant's prices into the live table.
- Long-term holdback groups.
- Experiment repository where past decisions and their outcomes can be searched.

### How the prototype aligns

| Practice | Rating | In the prototype |
|---|---|---|
| Pre-registered rule applied automatically | **Covered** | Verdict badge per variant on the readout and in the experiments list. |
| Decision record | **Missing** | No place to write what was decided and why. |
| Sign-off | **Missing** | |
| Apply the winning price | **Missing** | The Pricing page can edit the default table by hand ([pricing/api.py](../backend/app/pricing/api.py)), but nothing links a decision to that change. |
| Price versioning and audit | **Missing** | No history of price changes (decision 20). |
| Rollout plan and holdback | **Missing** | |
| Follow-up test | **Partial** | You can create a new experiment, but not "clone this one with a bigger change". |
| Experiment repository | **Partial** | The experiments list shows every test with its verdicts, but there is no search, no tags and no decision outcome. |

### Gaps and uncovered use cases

- **"We decided to ship variant B on UK→PL."** There is no way to record it or apply it. A "Decide" panel on the readout (decision, rationale, owner, expected annual impact) and a "Promote prices" action that copies the variant's prices into the default table with an effective date would close the loop the PRD calls "the full pricing loop end to end".
- **"What did we decide last quarter, and did it work?"** Needs the decision record plus step 6.

---

## Missing steps

### Step 0. Find and size the opportunity (before step 1)

Production pricing work starts with analysis, not with a segment. Typical inputs:

- **Price and margin map** per corridor: fee, FX margin, total cost to the customer as a percentage of the amount, cost to serve, GP per transfer.
- **Competitive position**: where each corridor's total cost sits against two or three competitors.
- **Price-sensitivity evidence** from past price changes and past experiments.
- **Opportunity sizing**: the GP effect of moving each corridor's price by a few bps, under a range of sensitivities.

The prototype has the price and margin map in part (the Pricing page shows GP per transfer at reference amounts). It has no competitor data and no sizing. Adding synthetic competitor prices per corridor, generated with the seed, would let the prototype show this step end to end.

### Step 6. Roll out and monitor (after step 5)

After a price ships:

- Roll it out in stages, watching guardrails at each stage.
- Keep a holdback to measure the long-term effect.
- Compare actual results against the forecast from the decision record.
- Feed what was learned (realised sensitivity per segment) back into step 0.

The prototype stops at the readout. Because the simulator can run forward from any date, it could simulate a rollout too: apply the new price to the whole segment, keep a holdback, and compare the realised GP with the experiment's forecast.

### Cross-cutting: governance and learning

- **Legal and fairness review**, especially for targeting (see step 1).
- **Approvals and an audit trail** for experiments and price changes.
- **A learning repository**, so the organisation's knowledge of price sensitivity grows with every test.

---

## Recommended additions, by priority

Effort: **S** is about a task's worth of work in this repo, **M** two or three tasks, **L** more.

| # | Change | Step | Why it matters | Effort |
|---|---|---|---|---|
| 1 | **Done (D90).** Guardrails as non-inferiority: "scale" needs the harmful CI end within the limit; otherwise "unclear" | 4 | A variant could be scaled without evidence its churn is acceptable | S |
| 2 | **Done (D91).** Multiple-comparison correction across variants (Bonferroni, in the readout and the power calculator) | 4 | Keeps the false "scale" rate at 5% with 2–3 variants | S |
| 3 | Block or warn when an experiment targets on gender or nationality | 1 | Matches real legal limits; shows domain awareness | S |
| 4 | Warn when duration is shorter than one monthly cycle (28 days) | 2 | The market model has a payday effect that short tests can miss | S |
| 5 | Sample ratio check on the readout | 3, 4 | A standard trust check in every production readout | S |
| 6 | CUPED-aware power calculation | 2 | Suggested durations are longer than necessary | S |
| 7 | Decision panel and "Promote prices" with a versioned price table | 5 | Closes the loop from readout to live price | M |
| 8 | Annualised impact with a CI, scaled to the rollout population, with churn building up over time | 4, 5 | The headline number is what leaders act on | M |
| 9 | Interim-look view: cumulative estimate by day, with a sequential CI | 3 | Shows the peeking problem with data | M |
| 10 | Price elasticity and GP curve across variants | 4 | Turns several price points into "the best price is about X" | M |
| 11 | Synthetic competitor prices and an opportunity view per corridor | 0, 1 | Adds the missing "why test here?" step | M |
| 12 | Price structures: amount tiers, first-transfer-free, payout or funding method | 2 | Covers the most common real remittance tests | L |
| 13 | Simulated rollout with holdback, compared with the forecast | 6 | Adds the missing "did it hold?" step | L |

Items 1–6 fit in one or two tasks and fix the places where the prototype would draw the wrong conclusion or miss a standard check. Items 7–13 extend the loop at both ends.

---

## What the prototype does better than most production setups

These are worth pointing out in the showcase:

- **Ground truth.** Every readout can be checked against the true effect, and the whole engine is validated with hundreds of runs. Production teams can never do this; they rely on A/A tests and trust.
- **A deliberate, documented analysis choice.** Not winsorising GP (D69) came from measuring bias against the truth, which is the kind of reasoning a senior data scientist would expect to see.
- **Strict pre-registration and a frozen readout.** Many production teams allow hypotheses and metrics to be changed after the fact.
- **An honest "hold" verdict** based on an equivalence check, not "not significant, so no effect".
- **Before/after shown but labelled as a weaker read**, and subgroups labelled exploratory.

## Sources and further reading

- Kohavi, Tang and Xu, *Trustworthy Online Controlled Experiments* (2020): overall evaluation criteria, guardrails, SRM, peeking, ramp-up.
- Deng, Xu, Kohavi and Walker, "Improving the Sensitivity of Online Controlled Experiments by Utilizing Pre-Experiment Data" (2013): CUPED.
- Johari, Pekelis and Walsh, "Always Valid Inference" (2017): sequential testing that allows interim looks.
- World Bank, Remittance Prices Worldwide: public benchmark of remittance costs by corridor.
- Council Directive 2004/113/EC (equal treatment of men and women in access to goods and services) and Directive 2006/123/EC, Article 20 (non-discrimination by nationality or residence): starting points for a legal review of price targeting.
