import { Link } from 'react-router'
import { GLOSSARY, guideAnchor, SECTIONS, type SectionId } from '../content/experimentHelp'

/** A section's helper (decision 36): what it shows, the key ideas from the glossary, and how to read it. */
/**
 * On the readout each helper defines its terms in full; in the guide (`inGuide`), where part 2 already defines every
 * term, the key ideas link there instead, and there is no link back to the guide.
 */
export function SectionHelp({ id, inGuide = false }: { id: SectionId; inGuide?: boolean }) {
  const { help } = SECTIONS[id]
  return (
    <>
      <div className="flex flex-col gap-1">
        <h3 className="text-body font-semibold">What this shows</h3>
        <p>{help.shows}</p>
      </div>
      <div className="flex flex-col gap-1">
        <h3 className="text-body font-semibold">Key ideas</h3>
        {inGuide ? (
          <p className="flex flex-wrap gap-x-3 gap-y-1">
            {help.ideas.map((t) => (
              <a key={t} href={`#term-${t}`} className="text-primary hover:underline">
                {GLOSSARY[t].term}
              </a>
            ))}
          </p>
        ) : (
          <dl className="flex flex-col gap-2">
            {help.ideas.map((t) => (
              <div key={t}>
                <dt className="font-semibold">{GLOSSARY[t].term}</dt>
                <dd className="text-ink-muted">{GLOSSARY[t].definition}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
      <div className="flex flex-col gap-1">
        <h3 className="text-body font-semibold">How to read it</h3>
        <ul className="list-disc pl-5">
          {help.read.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      </div>
      {!inGuide && (
        <Link to={guideAnchor(id)} className="self-start text-control font-semibold text-primary hover:underline">
          More in the experiment guide
        </Link>
      )}
    </>
  )
}
