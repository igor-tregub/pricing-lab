/**
 * Raw design-token values for code that cannot use Tailwind classes (Recharts, the SVG overlap charts).
 * The same colours are the Tailwind theme in src/index.css; keep both in step.
 */
import { Check, CircleHelp, Pause, X, type LucideIcon } from 'lucide-react'

export const COLORS = {
  ink: '#0F172A',
  inkMuted: '#334155',
  inkSubtle: '#64748B',
  line: '#E2E8F0',
  canvas: '#F8FAFC',
  surface: '#FFFFFF',
  primary: '#1D4ED8',
  primaryHover: '#1E40AF',
  primaryTint: '#EFF6FF',
} as const

/** Experiment arms in charts. Control is drawn dashed; CI bands use 15% opacity. */
export const ARM_COLORS = {
  control: '#64748B',
  A: '#1D4ED8',
  B: '#EA580C',
  C: '#0F766E',
} as const
export const ARM_BAND_OPACITY = 0.15

/** Segment totals in Venn/UpSet and clusters, in order (up to 8 clusters). Fills use 14% opacity. */
export const SEGMENT_COLORS = ['#1D4ED8', '#EA580C', '#0F766E', '#7C3AED', '#B45309', '#BE185D', '#0E7490', '#4D7C0F'] as const
export const SEGMENT_FILL_OPACITY = 0.14

export type Verdict = 'scale' | 'hold' | 'stop' | 'unclear'

/** A verdict is always shown as icon + word + colour, never colour alone. */
export const VERDICT_STYLES: Record<Verdict, { fg: string; bg: string; label: string; icon: LucideIcon }> = {
  scale: { fg: '#166534', bg: '#DCFCE7', label: 'Scale', icon: Check },
  hold: { fg: '#334155', bg: '#F1F5F9', label: 'Hold', icon: Pause },
  stop: { fg: '#991B1B', bg: '#FEE2E2', label: 'Stop', icon: X },
  unclear: { fg: '#92400E', bg: '#FEF3C7', label: 'Unclear', icon: CircleHelp },
}
