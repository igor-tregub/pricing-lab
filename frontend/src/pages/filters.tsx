import { CORRIDOR_IDS } from '../api/types'
import { Select } from '../components/ui'
import { corridor } from '../lib/format'

/** Corridor filter shared by list pages. Empty value = all corridors. */
export function CorridorSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <Select
      label="Corridor"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      options={[{ value: '', label: 'All corridors' }, ...CORRIDOR_IDS.map((id) => ({ value: id, label: corridor(id) }))]}
    />
  )
}
