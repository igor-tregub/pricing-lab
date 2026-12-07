/** The IconButton look, for a link that navigates (e.g. Edit): give it an aria-label too. */
export function iconButtonClass(tone: 'default' | 'danger' = 'default'): string {
  const hover = tone === 'danger' ? 'hover:bg-verdict-stop-bg hover:text-danger' : 'hover:bg-muted hover:text-ink'
  return `inline-flex h-8 w-8 items-center justify-center rounded-control text-ink-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary disabled:cursor-not-allowed disabled:text-ink-subtle ${hover}`
}
