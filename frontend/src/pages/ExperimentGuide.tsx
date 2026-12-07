import { useQuery } from '@tanstack/react-query'
import { useEffect } from 'react'
import { Link, useLocation } from 'react-router'
import { api } from '../api/client'
import type { Estimate, ExperimentSummary, Verdict } from '../api/types'
import { MetricCI } from '../components/MetricCI'
import { SectionHelp } from '../components/SectionHelp'
import { VerdictBadge } from '../components/VerdictBadge'
import { Card, ChapterLabel, PageHeader } from '../components/ui'
import { CHAPTERS, GLOSSARY, GUIDE_STEPS, SECTIONS, type TermId } from '../content/experimentHelp'
import { compactRange } from '../lib/format'

const VERDICTS: { verdict: Verdict; text: string }[] = [
  { verdict: 'scale', text: 'Roll the price out: profit is clearly up by at least the MDE and every guardrail held.' },
  { verdict: 'hold', text: 'Keep today’s price: the change is too small to matter either way.' },
  { verdict: 'stop', text: 'Don’t roll it out: profit is clearly down, or a guardrail was breached.' },
  { verdict: 'unclear', text: 'The test can’t tell yet: often it was too small or too short.' },
]

/** Example intervals for GP per customer, around a control of €10. */
const example = (diff: number, lo: number, hi: number): Estimate => ({
  diff, rel: diff / 10, ci_low: lo, ci_high: hi, rel_ci_low: lo / 10, rel_ci_high: hi / 10, level: 0.95,
})

const linkClass = 'font-semibold text-primary hover:underline'

/** The Experiment guide (decision 36): the steps, the concepts and how to read a readout, from the same texts as the helpers. */
export default function ExperimentGuide() {
  // The helpers link to `/guide#read-<section>`: scroll there once the page has rendered.
  const { hash } = useLocation()
  useEffect(() => {
    if (hash) document.getElementById(decodeURIComponent(hash.slice(1)))?.scrollIntoView?.({ block: 'start' })
  }, [hash])
  const list = useQuery({ queryKey: ['experiments'], queryFn: () => api.get<ExperimentSummary[]>('/api/experiments') })
  const latest = list.data?.filter((e) => e.status === 'completed').sort((a, b) => b.experiment_id - a.experiment_id)[0]

  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <PageHeader title="Experiment guide" />
      <p className="max-w-prose text-body text-ink-muted">
        A pricing experiment shows some customers a new price, keeps others on today’s price, and compares the two groups. This guide walks
        through the steps in this app, explains the ideas behind a result, and shows how to read each part of a readout.
      </p>

      <Card title="1. The steps">
        <ol className="flex flex-col gap-4">
          {GUIDE_STEPS.map((s, i) => (
            <li key={s.title} className="flex gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary-tint text-control font-semibold text-primary-hover">
                {i + 1}
              </span>
              <div className="flex flex-col gap-1">
                <h3 className="text-body font-semibold">{s.title}</h3>
                <p className="max-w-prose text-body text-ink-muted">{s.text}</p>
                <p className="flex flex-wrap gap-4 text-control">
                  {s.links.map((l) => (
                    <Link key={l.to + l.label} to={l.to} className={linkClass}>
                      {l.label} →
                    </Link>
                  ))}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </Card>

      <Card title="2. Main concepts">
        <dl className="grid gap-x-8 gap-y-4 md:grid-cols-2">
          {(Object.entries(GLOSSARY) as [TermId, (typeof GLOSSARY)[TermId]][]).map(([id, g]) => (
            <div key={id} id={`term-${id}`} className="scroll-mt-6">
              <dt className="text-body font-semibold">{g.term}</dt>
              <dd className="text-body text-ink-muted">{g.definition}</dd>
            </div>
          ))}
        </dl>
      </Card>

      <Card title="3. How to read results">
        <p className="max-w-prose text-body text-ink-muted">
          A readout tells its story in six chapters: the answer first, then whether to trust it, the evidence, what it means, and only then
          the exploratory cuts and the check against the truth. Each section of a readout has a “How to read this” button with the same
          explanations as below.
        </p>
        <p className="text-body">
          {latest ? (
            <Link to={`/experiments/${latest.experiment_id}`} className={linkClass}>
              Open the latest readout: {latest.name} →
            </Link>
          ) : list.isSuccess ? (
            <span className="text-ink-muted">
              No experiment has run yet.{' '}
              <Link to="/experiments/new" className={linkClass}>
                Set one up
              </Link>{' '}
              to see a readout.
            </span>
          ) : null}
        </p>

        <div className="flex flex-col gap-4 rounded-control border border-line bg-canvas p-4">
          <h3 className="text-body font-semibold">Examples</h3>
          <dl className="flex flex-col gap-2">
            {VERDICTS.map((v) => (
              <div key={v.verdict} className="flex flex-wrap items-center gap-3">
                <dt className="w-24">
                  <VerdictBadge verdict={v.verdict} />
                </dt>
                <dd className="text-body text-ink-muted">{v.text}</dd>
              </div>
            ))}
          </dl>
          <div>
            <p className="text-control text-ink-muted">Intervals of GP per customer, against a control of €10:</p>
            <MetricCI label="Clearly up" estimate={example(0.6, 0.3, 0.9)} unit="eur" higherIsBetter />
            <MetricCI label="Includes 0: direction unknown" estimate={example(0.1, -0.25, 0.45)} unit="eur" higherIsBetter />
            <MetricCI label="Clearly down" estimate={example(-0.5, -0.8, -0.2)} unit="eur" higherIsBetter />
          </div>
          <p className="text-body">
            A 12-month impact of <strong className="whitespace-nowrap">{compactRange(-48_000, 12_000)}</strong> means: depending on how long
            the change in churn lasts, a year of the new price would cost up to €48k or gain up to €12k across the segments.
          </p>
        </div>

        {CHAPTERS.map((c, n) => (
          <div key={c.title} className="flex flex-col gap-4">
            <ChapterLabel number={n + 1} title={c.title} />
            {c.sections.map((id) => (
              <div key={id} id={`read-${id}`} className="flex scroll-mt-6 flex-col gap-2 border-l-2 border-line pl-4">
                <h3 className="text-h2 font-semibold">{SECTIONS[id].title}</h3>
                <p className="text-body text-ink-muted">{SECTIONS[id].description}</p>
                <div className="flex flex-col gap-3 text-body">
                  <SectionHelp id={id} inGuide />
                </div>
              </div>
            ))}
          </div>
        ))}
      </Card>
    </div>
  )
}
