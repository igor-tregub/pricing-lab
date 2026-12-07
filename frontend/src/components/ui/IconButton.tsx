import type { LucideIcon } from 'lucide-react'
import type { ButtonHTMLAttributes } from 'react'
import { iconButtonClass } from './iconButtonClass'

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  icon: LucideIcon
  /** Required: an icon alone has no name. */
  'aria-label': string
  /** Danger turns red on hover, for delete. */
  tone?: 'default' | 'danger'
}

/** A 32 px square button holding one 16 px icon. */
export function IconButton({ icon: Icon, tone = 'default', type = 'button', className = '', ...props }: IconButtonProps) {
  return (
    <button
      type={type}
      title={props['aria-label']}
      className={`${iconButtonClass(tone)} ${className}`}
      {...props}
    >
      <Icon size={16} aria-hidden="true" />
    </button>
  )
}
