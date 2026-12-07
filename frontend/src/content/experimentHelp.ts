/**
 * Every explanatory text of the experiment readout and the Experiment guide (decision 36), in one place, so the
 * section helpers and the guide always say the same thing. Plain language: written for someone who has never run
 * an experiment.
 */

export type TermId =
  | 'control'
  | 'variant'
  | 'arm'
  | 'gp_per_customer'
  | 'confidence_interval'
  | 'clearly'
  | 'mde'
  | 'guardrail'
  | 'verdict'
  | 'pre_registration'
  | 'split_check'
  | 'balance_check'
  | 'cuped'
  | 'bootstrap'
  | 'several_variants'
  | 'churn'
  | 'send_rate'
  | 'elasticity'
  | 'exploratory'
  | 'projection'
  | 'churn_scenarios'
  | 'seasonality'
  | 'ground_truth'
  | 'underpowered'

export interface Term {
  term: string
  definition: string
}

/** The glossary, in the order the guide lists it: from the set-up of a test to reading it. */
export const GLOSSARY: Record<TermId, Term> = {
  arm: {
    term: 'Arm',
    definition:
      'One group of customers in a test: the control or a variant. Customers are put into arms at random, so the arms start out alike and any later difference comes from the price.',
  },
  control: {
    term: 'Control',
    definition: "The customers who kept today's prices during the test. Every variant is compared with them.",
  },
  variant: {
    term: 'Variant',
    definition: 'A group of customers who saw a new price during the test. A test has one to three variants, named A, B and C.',
  },
  pre_registration: {
    term: 'Pre-registration',
    definition:
      'Writing down the hypothesis, the main measure, the guardrails and the decision rule before the test runs, so the result is judged by the plan and not by whatever looks best afterwards.',
  },
  gp_per_customer: {
    term: 'GP per customer',
    definition:
      "Gross profit per customer: fees plus FX margin minus our costs, over the test, divided by all the arm's customers, including those who sent nothing. It is the main measure: the verdict is based on it.",
  },
  mde: {
    term: 'Minimum detectable effect (MDE)',
    definition:
      'The smallest change in GP per customer worth acting on, chosen before the test, for example 3%. The test is made long enough that a change this big would usually show up clearly.',
  },
  guardrail: {
    term: 'Guardrail',
    definition:
      "A measure the new price must not hurt beyond a limit set before the test: churn (customers leaving) or send rate (how often they send). A price that lifts profit but breaks a guardrail isn't rolled out.",
  },
  underpowered: {
    term: 'Underpowered',
    definition:
      'The test had too few customers or days to reliably detect a change as big as the MDE. An Unclear verdict is then likely even if the price works.',
  },
  verdict: {
    term: 'Verdict',
    definition:
      'The decision the pre-registered rule gives for each variant: Scale (roll the price out), Hold (it makes too little difference to matter), Stop (it hurts profit or breaks a guardrail) or Unclear (the test can’t tell yet).',
  },
  confidence_interval: {
    term: 'Confidence interval (CI)',
    definition:
      'The range in which the true change most likely lies, given the noise in the data. A 95% interval means that if the same test were run many times, about 95 in 100 such ranges would contain the true change. On the page, the dot is the best estimate and the bar is the range.',
  },
  clearly: {
    term: '“Clearly” up or down',
    definition:
      "The whole confidence interval is on one side of zero, so the change is very unlikely to be noise. If the interval crosses zero, the test can't tell whether the change is up or down.",
  },
  several_variants: {
    term: 'Wider intervals with several variants',
    definition:
      'Each variant is a separate chance of a false verdict. With two or three variants, every interval is made wider (97.5% or 98.3% instead of 95%), so the chance of any false verdict across the test stays at 5%.',
  },
  bootstrap: {
    term: 'Bootstrap',
    definition:
      'How the intervals are worked out: the customers of each arm are re-drawn at random thousands of times, and the spread of the results gives the range.',
  },
  cuped: {
    term: 'CUPED',
    definition:
      'A way to cut noise. Each customer’s GP in the test is adjusted for their GP before it, so the gap between heavy and light senders doesn’t drown the price effect. Intervals get narrower; what is measured stays the same.',
  },
  split_check: {
    term: 'Split check',
    definition:
      'Checks that each arm got the share of customers the plan said. A clear mismatch means the assignment or the data may be broken, and the result should not be trusted until the cause is found.',
  },
  balance_check: {
    term: 'Balance check',
    definition:
      "Compares the arms over the days before the test. As customers are assigned at random, the arms should look alike; a small difference in one measure can happen by chance and isn't a problem by itself.",
  },
  send_rate: {
    term: 'Send rate',
    definition: 'Transfers per customer per 30 days: how often customers send. A guardrail can limit how far it may fall.',
  },
  churn: {
    term: 'Churn',
    definition: 'Customers who stop sending for good. The churn rate is the share of an arm’s customers who left during the test.',
  },
  elasticity: {
    term: 'Elasticity of transfers',
    definition:
      'How strongly transfers react to price. An elasticity of −1.1 means a 1% higher price gives about 1.1% fewer transfers; below −1 customers react more than the price changed.',
  },
  projection: {
    term: '12-month projection',
    definition:
      'An estimate of the change in gross profit over the next 12 months if a variant’s price went to everyone in the tested segments, worked out from the test’s data only.',
  },
  churn_scenarios: {
    term: 'The two churn scenarios',
    definition:
      'A short test can’t show how long a change in churn lasts, so the projection is a range between two cases: the churn difference seen in the test lasts all year, or it fades within three months, once the customers who were going to leave have left.',
  },
  seasonality: {
    term: 'Seasonality',
    definition:
      'Regular ups and downs in sending: weekdays, paydays and December. Both arms go through the same season, so it cancels out in the comparison; the 12-month projection removes it so a busy test month isn’t carried over a whole year.',
  },
  exploratory: {
    term: 'Exploratory',
    definition:
      'Not part of the pre-registered plan. When results are cut many ways, some cuts look striking by chance alone, so these are ideas for the next test, not grounds for a decision.',
  },
  ground_truth: {
    term: 'Ground truth',
    definition:
      'This is a simulation, so it knows what each customer would have done at the old price, with the same luck. The difference is the true effect, which a real test never sees; it is here to check the estimate against.',
  },
}

export type SectionId =
  | 'result'
  | 'planned'
  | 'trust'
  | 'evidence'
  | 'daily'
  | 'annual'
  | 'price_response'
  | 'by_corridor'
  | 'by_segment'
  | 'before_after'
  | 'ground_truth'

export interface SectionText {
  title: string
  /** One or two plain sentences, always shown under the section's title. */
  description: string
  help: {
    /** What this shows. */
    shows: string
    /** Key ideas: glossary terms explained in the helper. */
    ideas: TermId[]
    /** How to read it: what to look at first, and what would change your mind. */
    read: string[]
  }
}

export const SECTIONS: Record<SectionId, SectionText> = {
  result: {
    title: 'Result',
    description: 'The answer for each variant: the verdict from the pre-registered rule, the reason for it, and the two numbers that matter most.',
    help: {
      shows: 'Each variant compared with the control, judged by the rule written down before the test ran.',
      ideas: ['verdict', 'control', 'gp_per_customer', 'clearly', 'mde', 'guardrail', 'projection'],
      read: [
        'Start with the verdict badge and the sentence after it: the sentence names the part of the rule that decided the verdict.',
        'GP per customer is the change measured during the test. The 12-month impact is the projected change in profit over a year for everyone in the segments.',
        'If a badge says Untrusted, the split check failed: find the cause before acting on anything.',
        'An Underpowered warning means an Unclear verdict says little: the test was too small to see a change the size of the MDE.',
      ],
    },
  },
  planned: {
    title: 'What was planned',
    description: 'The question the test was set up to answer: who was in it, the prices tried and the decision rule, all fixed before it ran.',
    help: {
      shows: 'The pre-registration: the hypothesis, the segments, how customers were split, each variant’s prices and the rule for the verdict.',
      ideas: ['pre_registration', 'arm', 'mde', 'guardrail'],
      read: [
        'Check that the result answers the question asked here: the verdict is only about GP per customer and the guardrails listed.',
        'The arms line shows how many customers each group had; more customers give narrower intervals.',
      ],
    },
  },
  trust: {
    title: 'Trust checks',
    description: 'Two checks that the test ran as planned, to look at before believing any result.',
    help: {
      shows: 'Whether the customers were split as planned, and whether the arms looked alike before the test started.',
      ideas: ['split_check', 'balance_check'],
      read: [
        'A tick on the split check means each arm got its planned share. If it fails, a warning appears at the top and every verdict is marked Untrusted.',
        'Pre-test differences are information only: with several measures, one can differ by chance. CUPED adjusts GP for each customer’s past anyway.',
        'The split check fails below p = 0.001: a mismatch that large almost never happens by chance.',
      ],
    },
  },
  evidence: {
    title: 'Variant vs control',
    description: 'How each measure moved for this variant’s customers compared with the control during the test. Each bar shows the range where the true change most likely lies.',
    help: {
      shows: 'Five measures, each as the variant minus the control: GP per customer (the one the verdict uses), transfers, churn, volume and revenue per customer.',
      ideas: ['confidence_interval', 'clearly', 'gp_per_customer', 'send_rate', 'churn', 'cuped', 'bootstrap', 'several_variants'],
      read: [
        'The dot is the best estimate of the change and the bar is its interval; the vertical line marks no change.',
        'Green means the change is good for the business and red that it is bad; a grey bar crosses the line, so the direction is uncertain.',
        'GP per customer decides the verdict; the other rows explain why it moved, for example fewer transfers after a price rise.',
        'Behind the numbers: bootstrap intervals; GP adjusted with CUPED; transfers, volume and revenue capped at the 99.5th percentile so a few very large transfers don’t dominate.',
      ],
    },
  },
  daily: {
    title: 'Daily, per customer in each arm',
    description: 'Transfers and gross profit per customer, day by day, for every arm side by side.',
    help: {
      shows: 'One line per arm over the test’s days; the control is dashed.',
      ideas: ['control', 'seasonality'],
      read: [
        'Look for a steady gap between the lines, not single days: daily numbers are noisy.',
        'All lines rise and fall together with weekends and paydays; only the gap between them is the price effect.',
      ],
    },
  },
  annual: {
    title: '12-month impact',
    description: 'What each variant’s price would do to gross profit over a year if it went to everyone in the segments, under two assumptions about churn.',
    help: {
      shows: 'Per variant, the projected change in total gross profit over 12 months in two scenarios, side by side: the change in churn lasts all year, or it fades within three months. Each has its own interval.',
      ideas: ['projection', 'churn_scenarios', 'seasonality', 'confidence_interval'],
      read: [
        'Read the two scenarios as the edges of what to expect: the truth is usually between them, but can lie outside.',
        'If both are positive, the price pays off over a year either way; if they point in opposite directions, the outcome depends on how long the change in churn lasts.',
        'Check each scenario’s interval: if it spans zero, that scenario can’t tell a gain from a loss.',
        'A short test can’t see every customer who leaves later, so a price rise can look better in the test than over a year.',
        'The verdict doesn’t use these numbers: it follows the pre-registered rule, which judges GP per customer during the test.',
      ],
    },
  },
  price_response: {
    title: 'Price response',
    description: 'How transfers and profit changed with the size of each variant’s price change, over the test’s days.',
    help: {
      shows: 'Each variant’s average price change, the elasticity of transfers and, with two or more variants, a profit curve across the prices tried.',
      ideas: ['elasticity', 'exploratory'],
      read: [
        'Elasticity below −1 means customers react strongly: transfers fall faster than the price rises.',
        'The curve shows where profit peaks, but only inside the range of prices tested.',
        'It covers the test’s days only: the 12-month impact includes customers lost later and can point the other way.',
      ],
    },
  },
  by_corridor: {
    title: 'By corridor',
    description: 'The change in GP per customer split by corridor. Exploratory: for ideas, not decisions.',
    help: {
      shows: 'Each variant’s GP change within each corridor, with its interval and the customers behind it.',
      ideas: ['exploratory', 'confidence_interval'],
      read: [
        'Rows marked “includes 0” can’t tell the direction of the change.',
        'One corridor that stands out is a reason for a new test there, not for rolling the price out there alone.',
      ],
    },
  },
  by_segment: {
    title: 'By segment',
    description: 'The change in GP per customer split by the segments in the test. Exploratory: for ideas, not decisions.',
    help: {
      shows: 'Each variant’s GP change within each segment, when the test covered more than one.',
      ideas: ['exploratory', 'confidence_interval'],
      read: [
        'Rows marked “includes 0” can’t tell the direction of the change.',
        'Small segments have wide intervals: a big number there is often noise.',
      ],
    },
  },
  before_after: {
    title: 'Before and after',
    description: 'Each arm before the test and during it. Secondary: seasons and churn move both periods, so this is not the result.',
    help: {
      shows: 'GP and transfers per customer in the days before the test and during it, for every arm.',
      ideas: ['control', 'seasonality'],
      read: [
        'Compare arms, not periods: if every arm went up, that was the season, not the price.',
        'The controlled comparison above is the result; this is a sanity check.',
      ],
    },
  },
  ground_truth: {
    title: 'Ground truth',
    description: 'What really happened in the simulation, to check the estimate against. Read the result first, then reveal it.',
    help: {
      shows: 'Per variant, the estimated GP effect and its interval next to the true effect, and the same for the 12-month projection.',
      ideas: ['ground_truth', 'confidence_interval'],
      read: [
        '“CI contains the truth” should say Yes in about 95 tests out of 100; an occasional No is expected.',
        'The 12-month columns compare the projected and the true effect per customer over a year.',
      ],
    },
  },
}

export interface Chapter {
  title: string
  sections: SectionId[]
}

/** The readout's story, in order (decision 36). */
export const CHAPTERS: Chapter[] = [
  { title: 'The answer', sections: ['result'] },
  { title: 'What we tested', sections: ['planned', 'trust'] },
  { title: 'The evidence', sections: ['evidence', 'daily'] },
  { title: 'What it means', sections: ['annual', 'price_response'] },
  { title: 'Digging deeper (exploratory)', sections: ['by_corridor', 'by_segment', 'before_after'] },
  { title: 'Check against reality', sections: ['ground_truth'] },
]

export interface GuideStep {
  title: string
  text: string
  links: { to: string; label: string }[]
}

/** The steps of an experiment in this app, each linked to its screen. */
export const GUIDE_STEPS: GuideStep[] = [
  {
    title: 'Pick who to test',
    text: 'A test runs on the customers in one or more segments. Build a segment from rules (for example, everyone sending from the UK), or let clustering find groups of similar customers and turn one into rules.',
    links: [
      { to: '/segments', label: 'Segments' },
      { to: '/clustering', label: 'Clustering' },
    ],
  },
  {
    title: 'Set up and pre-register',
    text: 'Name the test, choose the segments, split the customers into a control and one to three variants, and set each variant’s prices. Then write down the hypothesis, the guardrails and the MDE: the page suggests how many days the test needs to detect it.',
    links: [{ to: '/experiments/new', label: 'New experiment' }],
  },
  {
    title: 'Run',
    text: 'Pressing Run freezes who is in the test and simulates it day by day: every customer decides whether to send, and how much, at their arm’s price.',
    links: [{ to: '/experiments', label: 'Experiments' }],
  },
  {
    title: 'Read the result',
    text: 'Open the readout and read it chapter by chapter, as described below: the answer first, then whether to trust it, the evidence, what it means, and only then the exploratory cuts and the ground truth.',
    links: [{ to: '/experiments', label: 'Experiments' }],
  },
]

/** Where a section is explained in the guide. */
export const guideAnchor = (id: SectionId) => `/guide#read-${id}`
