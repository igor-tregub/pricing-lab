import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight } from 'lucide-react'
import type { ReactNode } from 'react'
import { count } from '../lib/format'
import { Button } from './ui'

export interface Column<T> {
  key: string
  header: string
  render: (row: T) => ReactNode
  /** Right-aligned, tabular figures. */
  numeric?: boolean
  /** Server sort key; omit to make the column unsortable. */
  sortKey?: string
  /** Tint the cell as changed (primary-tint). */
  changed?: (row: T) => boolean
}

export interface DataTableProps<T> {
  columns: Column<T>[]
  rows: T[]
  rowKey: (row: T) => string | number
  caption: string
  total?: number
  page?: number
  pageSize?: number
  onPage?: (page: number) => void
  /** Current sort: "col" or "-col". */
  sort?: string
  onSort?: (sort: string) => void
  loading?: boolean
  empty?: string
}

/** Design-system table: sticky header, 40 px rows, numbers right-aligned, scrolls in its own box. */
export function DataTable<T>({
  columns,
  rows,
  rowKey,
  caption,
  total,
  page = 1,
  pageSize = rows.length,
  onPage,
  sort,
  onSort,
  loading = false,
  empty = 'Nothing to show.',
}: DataTableProps<T>) {
  const sortCol = sort?.replace(/^-/, '')
  const desc = sort?.startsWith('-') ?? false
  const first = total === 0 ? 0 : (page - 1) * pageSize + 1
  const last = Math.min(page * pageSize, total ?? rows.length)
  const lastPage = total === undefined ? page : Math.max(1, Math.ceil(total / pageSize))

  function toggle(key: string) {
    if (!onSort) return
    onSort(sortCol === key && !desc ? `-${key}` : key)
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="max-h-[640px] overflow-auto rounded-card border border-line bg-surface">
        <table className={`w-full border-collapse text-body ${loading ? 'opacity-60' : ''}`}>
          <caption className="sr-only">{caption}</caption>
          <thead className="sticky top-0 z-10 bg-canvas">
            <tr>
              {columns.map((c) => {
                const active = c.sortKey !== undefined && c.sortKey === sortCol
                return (
                  <th
                    key={c.key}
                    scope="col"
                    aria-sort={active ? (desc ? 'descending' : 'ascending') : undefined}
                    className={`h-10 border-b border-line px-3 text-small font-semibold whitespace-nowrap text-ink-muted ${c.numeric ? 'text-right' : 'text-left'}`}
                  >
                    {c.sortKey && onSort ? (
                      <button
                        type="button"
                        onClick={() => toggle(c.sortKey!)}
                        className={`inline-flex items-center gap-1 hover:text-ink ${c.numeric ? 'flex-row-reverse' : ''}`}
                      >
                        {c.header}
                        {active && (desc ? <ArrowDown size={12} aria-hidden /> : <ArrowUp size={12} aria-hidden />)}
                      </button>
                    ) : (
                      c.header
                    )}
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="h-20 px-3 text-center text-ink-muted">
                  {loading ? 'Loading…' : empty}
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr key={rowKey(row)} className="border-b border-line last:border-0 hover:bg-canvas">
                  {columns.map((c) => (
                    <td
                      key={c.key}
                      className={`h-10 px-3 whitespace-nowrap ${c.numeric ? 'text-right' : ''} ${c.changed?.(row) ? 'bg-primary-tint' : ''}`}
                    >
                      {c.render(row)}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      {total !== undefined && onPage && (
        <div className="flex items-center justify-between text-control text-ink-muted">
          <span>
            {count(first)}–{count(last)} of {count(total)}
          </span>
          <div className="flex gap-2">
            <Button size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page">
              <ChevronLeft size={16} aria-hidden /> Previous
            </Button>
            <Button size="sm" disabled={page >= lastPage} onClick={() => onPage(page + 1)} aria-label="Next page">
              Next <ChevronRight size={16} aria-hidden />
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
