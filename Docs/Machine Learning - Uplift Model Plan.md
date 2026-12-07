# Machine learning for pricing: an uplift model plan

A conceptual plan for adding machine learning to the pricing prototype: what the model would learn, how to train it step by step, how to validate it, and when its results can be relied on. Pricing Lab is the worked example throughout. Nothing here is built yet.

The figures in [What a first probe showed](#what-a-first-probe-showed) come from a one-off probe on a copy of the 50,000-customer database (seed 42), one run per setting. Treat them as an indication of scale, not as validated results.

## The question the model answers

A pricing experiment answers: **"on average, how did customers react to the new price?"** Low Germany Experiment 3 found that a 7.5% price cut raised transfers by about 3.9%.

An average hides differences. Some customers barely notice a price change; others react strongly. The model answers the next question: **"which customers react more, and which less?"**

That is called an **uplift model**: it predicts, for each customer, how much their behaviour would change if their price changed. The prediction is the customer's **uplift**, or, in statistics, their *conditional average treatment effect*: the effect for customers like them.

What a pricing team does with the answer:

- **Better segments:** test a price rise only on customers predicted to react little, and leave the sensitive ones alone.
- **Better experiments:** check whether a price works differently for different groups, as a planned question rather than a fishing trip through the "By corridor" table.
- **Understanding:** see which attributes go with price sensitivity (income, amount, corridor), which helps product and marketing too.

What it is **not**: a model that sets each customer's personal price. That raises fairness and legal questions (see [Fairness](#fairness)) and is out of scope.

## Why it must learn from experiments

A model trained on ordinary history learns correlations. In Pricing Lab's history, prices differ by corridor, and corridors differ in competition and customer mix, so a model would mix up "this corridor's customers are different" with "this price causes that behaviour".

In a randomised experiment, chance decides who gets the new price. Within the experiment, customers with and without the new price are alike in everything else, so any difference the model finds between them is caused by the price. **The model trains on experiment data, not on history.** History is still useful, but only to describe each customer before the experiment.

## What Pricing Lab already has

**Per-customer attributes the model can use**, from `app/customers/features.py`, as of the day before the experiment starts:

| Attribute | Kind |
|---|---|
| Age, gender, nationality, monthly income | Demographics |
| Sending country, corridor | Where they send |
| Tenure (days since sign-up), new customer | Relationship |
| Transfers in the last 12 months, transfers per month, days since last transfer, active | Behaviour |
| Average amount, GP over the last 90 days | Value |

**From each experiment**, after it runs (`app/experiments/runner.py`):

- which arm each customer was in, and the price change they saw;
- what they did during the test: transfers, amounts, GP, churn;
- what they did over the same number of days before the test.

**The hidden truth, for checking only.** Each customer's `price_sensitivity` is generated in `app/seed/customers.py` from:

| Driver | Direction |
|---|---|
| Monthly income | Lower income → more sensitive |
| Typical transfer amount | Smaller amounts → more sensitive |
| Corridor competitiveness | More alternatives → more sensitive |
| How often they send | Less often → more sensitive |
| Random noise | Not linked to any attribute |

The first four can be seen through attributes. The probe found that the visible attributes explain about **70%** of the variation in (the logarithm of) sensitivity; the other 30% is noise no model can recover. So a perfect model could rank customers well, but never perfectly. That is realistic: real customers also have reasons for their behaviour that no database records.

The sensitivity must stay out of the model's inputs. It is used only at the end, to check the model, as the readout's ground truth already does.

## Training the model, step by step

### Step 1: Fix the question

Decide before looking at the data:

- **Outcome:** what the model predicts the change in. Start with **transfers per customer**: it reacts directly to price and is less noisy than GP. GP can follow, computed from predicted transfers with the accounting formula.
- **Effect scale:** relative change ("this customer's transfers fall 2% for each 1% price rise"), so customers who send rarely and often can be compared.
- **Use:** what decision the result will inform, for example "propose segment rules for the next experiment".

*In the prototype:* outcome = transfers during the test; effect = relative change for a given price change, the same measure as the readout's elasticity.

### Step 2: Build the training table

One row per customer in the experiment:

| Columns | Content |
|---|---|
| Attributes | As of the day before the test, never during it |
| Arm and price change | Control (0%) or the variant's change, for example −7.5% |
| Pre-test behaviour | Transfers and GP over the same number of days before the test |
| Outcome | Transfers during the test |

Two rules prevent the model from cheating:

- **No information from after the price change** goes into the attributes. "Days since last transfer" measured at the end of the test would partly reflect the price itself.
- **Every customer stays in the table**, including those who churned during the test. Dropping them would hide exactly the customers the price drove away.

*In the prototype:* the runner already produces this data while it builds the readout, but it is **not stored**: the database keeps only the readout. See [More data](#more-data-needed).

### Step 3: Set data aside for checking

The model must be judged on customers it did not learn from, or it will look better than it is. Use **cross-fitting**:

1. Split the customers into five equal groups at random, keeping the control-to-variant ratio in each.
2. Train on four groups and predict for the fifth.
3. Repeat five times, so every customer gets a prediction from a model that never saw them.

All checks in [Validation](#validating-the-model) use these out-of-sample predictions.

### Step 4: Train a simple model first

Start with a regression that is easy to read:

```
transfers ≈ baseline(attributes) × exp( price change × (a + b₁·income + b₂·amount + b₃·frequency + b₄·corridor …) )
```

- `baseline(attributes)` captures how much each kind of customer sends anyway.
- The bracket is the customer's sensitivity to price: `a` is the average, and each `b` says how an attribute shifts it. A negative `b₁` means higher-income customers react less.
- Fitting finds the `a` and `b` values that best explain who changed their behaviour in the experiment.

A Poisson regression is a good fit for counts like transfers. Its results read as plain sentences, for example "each doubling of income reduces sensitivity by about a fifth", which makes it a good first model and a baseline the flexible model must beat.

### Step 5: Try a flexible model

Machine-learning models such as gradient boosting can find patterns the simple model misses: thresholds ("only below €1,500 income"), combinations ("small amounts on competitive corridors"), curves. A common set-up is the **T-learner**:

1. Train one model to predict transfers for **control** customers from their attributes.
2. Train a second model for **variant** customers.
3. A customer's uplift is the difference between the two predictions.

Other uplift methods (X-learner, causal forests, double machine learning) handle unequal group sizes and noise better; they are refinements of the same idea.

**Keep the flexible model only if it beats the simple one** on the checks below. Flexible models need much more data, and the probe found that on Pricing Lab's experiments the simple model did better (see [What a first probe showed](#what-a-first-probe-showed)).

### Step 6: Turn predictions into something usable

Per-customer predictions are noisy. Summarise them before anyone acts on them:

- **Ten groups:** sort customers by predicted sensitivity, cut into tenths, and show each tenth's measured response.
- **Rules:** fit a shallow decision tree on the predictions to get readable segment rules, for example `monthly_income_eur < 1800 AND avg_amount_eur < 150`. These go straight into Pricing Lab's segment builder.
- **Drivers:** list which attributes move sensitivity most and in which direction.

*In the prototype:* an exploratory "Price sensitivity" card on the readout, next to "By corridor", with the tenths chart, the drivers and proposed segment rules with a "Save as segment" button.

## Validating the model

Validation happens in four layers. The first two work in any company; the third only in a simulator; the fourth is the one that matters most in practice.

### Layer 1: Does it beat guessing? (held-out data)

Using the out-of-sample predictions from Step 3:

- **Uplift by tenth:** within each tenth of predicted sensitivity, compare variant and control customers (randomisation makes this fair within every tenth). The measured effect should grow steadily from the least to the most sensitive tenth. A flat or jumbled pattern means the model found nothing.
- **Uplift curve (Qini curve):** the gain from targeting customers in the model's order versus a random order. The area between the two, the *Qini coefficient*, summarises how much the model's ranking is worth. Zero means no better than random.
- **Calibration:** in each tenth, compare the predicted average effect with the measured one. The ranking can be right while the sizes are off; both matter if predictions feed a GP calculation.

### Layer 2: Is it stable? (repeatability)

- **Across folds and seeds:** retrain with different random splits. The drivers and their directions should stay the same, and the proposed rules should be similar.
- **Sense check:** directions should make business sense. If the model says higher prices *increase* transfers for some group, it is fitting noise; constrain it or drop it.

### Layer 3: Does it find the truth? (prototype only)

Pricing Lab can do what no real company can: compare predictions with each customer's hidden sensitivity.

- **Rank correlation** between predicted and true sensitivity, over held-out customers. The ceiling is about 0.84, since 70% of the variation is visible.
- **True effect by tenth:** the simulator's exact effect (the same customer at the old price) in each predicted tenth.
- **Monte Carlo:** repeat over many experiment seeds, as `make validate` does for the readout, to see how often the model finds real structure and how often it invents it. Run it once with sensitivity made purely random (no link to attributes): there the model should report nothing.

### Layer 4: Does it predict a new experiment? (prospective test)

The decisive check, and the one real companies rely on:

1. Use the model from experiment 1 to split customers into **predicted low** and **predicted high** sensitivity.
2. Run experiment 2, a new price on new dates, pre-registering the question "does the high group react more than the low group?"
3. If experiment 2 confirms the difference, the model has predicted something it had not seen. If not, it was describing noise in experiment 1.

In Pricing Lab, steps 1 and 2 map onto existing features: save the model's rules as two segments, then run an experiment on each.

## When the model can be relied on

Use the model in stages; each stage needs the previous one to pass.

| Stage | What it may be used for | Required |
|---|---|---|
| **1. Exploratory** | Ideas for the next experiment, shown as "Exploratory" | Layer 1: uplift rises across tenths; Qini above random. Layer 2: same drivers across folds |
| **2. Planning** | Choosing segments and prices for pre-registered experiments | Stage 1, plus Layer 3 in the prototype: Monte Carlo shows the method finds the truth reliably at this data size and invents nothing on random data |
| **3. Decisions** | Rolling out different prices to different segments | Stage 2, plus Layer 4: at least one prospective experiment confirmed the predicted difference, pre-registered, with CI clear of zero; and a fairness review |

Suggested thresholds for Pricing Lab's Monte Carlo (to be fixed before running it, like the existing validation bands): rank correlation with true sensitivity at least 0.3 in 80% of runs; on random-sensitivity data, a Qini indistinguishable from zero in at least 95% of runs.

## What a first probe showed

On a copy of the database, using the same simulator, a +15 or +40 bps FX change on everyone (seed 9), five-fold cross-fitting, transfers as the outcome:

| Experiment | Simple regression (Step 4) | Gradient boosting (Step 5) |
|---|---|---|
| 8,000 customers, 28 days, +15 bps | 0.43 | 0.12 |
| 50,000 customers, 28 days, +15 bps | 0.41 | 0.19 |
| 50,000 customers, 84 days, +15 bps | 0.47 | 0.24 |
| 50,000 customers, 84 days, +40 bps | 0.53 | 0.46 |

*Rank correlation between predicted and true sensitivity, held-out customers; ceiling about 0.84.*

What it suggests:

- **Start simple.** The interaction regression found real structure even in an experiment the size of Low Germany's, where gradient boosting found almost none. Boosting improved with more customers, a longer test and a bigger price change, but stayed behind.
- **Longer tests and bigger price changes help most.** For the regression, going from 8,000 to 50,000 customers over 28 days made no difference within the noise of single runs, while 84 days and then a larger change raised the correlation from about 0.4 to 0.53. Boosting gained from every kind of extra data.
- **Signs of a usable model already at 50,000 customers:** in the 84-day +15 bps run, gradient boosting's predicted most-sensitive tenth cut transfers by about 33% in truth, the least-sensitive by about 12%.

These are single runs. Layer 3's Monte Carlo is needed before any of this counts as validated.

## More data needed

Pricing Lab can support Stage 1 with what it has. Stages 2 and 3 need more:

1. **Store each experiment's per-customer data.** Today the database keeps only the readout. Re-running an experiment from its spec reproduces the data only while the database and market parameters are unchanged. A table of per-customer rows (attributes at launch, arm, price change, pre-test and test outcomes) would let the model train on any past experiment.
2. **Pool experiments.** One experiment sees one price change on one segment. Training across several, each with its own price change, gives the model more variety. The training table gains an "experiment" column so the model can allow for different dates and seasons.
3. **Wider spreads of price.** Tests with several variants at different prices (for example −10%, +10%, +20%) teach the model how response changes with the size of the change, not just its direction.
4. **Larger and longer tests, or a standing holdout.** Many real companies keep a small random share of customers on slightly varied prices at all times, so the model always has fresh, randomised data. In Pricing Lab this would be a new kind of experiment: a small random price change for a random few percent of all customers.
5. **Longer-term outcomes.** The model learns from the test's days. Churn effects build up for months, so a 12-month view of who reacts would need either longer tests or the simulator's 12-month truth for checking.

No new customer attributes are needed: the visible attributes already carry about 70% of the signal.

## Fairness

Decision 6 lets segment rules use every attribute, including gender and nationality. For a model that proposes who gets which price, that is riskier:

- EU equal-treatment rules forbid treating customers differently by sex when supplying services, and pricing on nationality can amount to discrimination. Check the rules for each market with a legal source.
- A model can rebuild a protected trait from other attributes, for example nationality from corridor, so dropping the column isn't enough on its own.

Recommended for the prototype: leave gender and nationality out of the model's inputs by default and say so on the card; report whether the proposed segments differ sharply by gender or nationality; and keep Stage 3 (decisions) behind a human review.

## Summary

1. Train on randomised experiment data, never on history alone.
2. Fix the outcome and the use before looking at the data.
3. Judge only on customers the model didn't see.
4. Start with a simple, readable regression; keep a flexible model only if it beats it.
5. Validate in layers: beats guessing, stable, finds the truth (prototype), predicts a new experiment.
6. Use it in stages: exploratory, then planning, then decisions, each earned by the checks before it.
7. Store per-customer experiment data and pool experiments: that's the main data gap.
