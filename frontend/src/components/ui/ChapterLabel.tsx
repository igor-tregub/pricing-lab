/** A small numbered label above a group of cards: the chapters of a page's story, e.g. "1 · The answer". */
export function ChapterLabel({ number, title, id }: { number: number; title: string; id?: string }) {
  return (
    <p id={id} className="label -mb-2 pt-2 text-primary-hover">
      {number} · {title}
    </p>
  )
}
