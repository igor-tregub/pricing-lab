import { describe, expect, it } from 'vitest'
import { CHAPTERS, GLOSSARY, GUIDE_STEPS, SECTIONS, type SectionId } from './experimentHelp'

const sentences = (t: string) => t.split(/(?<=[.!?])\s+/).filter(Boolean).length

describe('experiment help content', () => {
  const ids = Object.keys(SECTIONS) as SectionId[]

  it('covers every readout section', () => {
    expect(ids.sort()).toEqual(
      ['annual', 'before_after', 'by_corridor', 'by_segment', 'daily', 'evidence', 'ground_truth', 'planned', 'price_response', 'result', 'trust'].sort(),
    )
  })

  it.each(Object.entries(SECTIONS))('%s has a title, a short description and help', (_, s) => {
    expect(s.title.length).toBeGreaterThan(0)
    expect(sentences(s.description)).toBeGreaterThanOrEqual(1)
    expect(sentences(s.description)).toBeLessThanOrEqual(2)
    expect(s.help.shows.length).toBeGreaterThan(0)
    expect(s.help.ideas.length).toBeGreaterThan(0)
    expect(s.help.read.length).toBeGreaterThan(0)
  })

  it('takes every key idea from the glossary', () => {
    for (const s of Object.values(SECTIONS)) for (const t of s.help.ideas) expect(GLOSSARY[t], t).toBeDefined()
  })

  it('puts every section in exactly one chapter', () => {
    const placed = CHAPTERS.flatMap((c) => c.sections)
    expect(placed.sort()).toEqual([...ids].sort())
    expect(CHAPTERS.map((c) => c.title)).toEqual([
      'The answer', 'What we tested', 'The evidence', 'What it means', 'Digging deeper (exploratory)', 'Check against reality',
    ])
  })

  it('defines every glossary term in plain words', () => {
    expect(Object.keys(GLOSSARY).length).toBeGreaterThanOrEqual(21)
    for (const g of Object.values(GLOSSARY)) {
      expect(g.term.length).toBeGreaterThan(0)
      expect(g.definition.length).toBeGreaterThan(20)
    }
  })

  it('has four steps, each linked to a screen', () => {
    expect(GUIDE_STEPS).toHaveLength(4)
    for (const s of GUIDE_STEPS) expect(s.links.length).toBeGreaterThan(0)
  })
})
