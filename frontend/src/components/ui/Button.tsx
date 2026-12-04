import type { ButtonHTMLAttributes } from 'react'

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger'
export type ButtonSize = 'md' | 'sm'

const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'border-primary bg-primary text-white hover:border-primary-hover hover:bg-primary-hover',
  secondary: 'border-line-strong bg-surface text-ink hover:bg-canvas',
  ghost: 'border-transparent bg-transparent text-primary hover:bg-primary-tint',
  danger: 'border-danger bg-danger text-white hover:border-danger-hover hover:bg-danger-hover',
}

const SIZES: Record<ButtonSize, string> = {
  md: 'h-10 px-4 text-body',
  sm: 'h-8 px-3 text-control', // inside tables
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** One primary per screen. Danger actions must confirm before acting. */
  variant?: ButtonVariant
  size?: ButtonSize
}

export function Button({ variant = 'secondary', size = 'md', type = 'button', className = '', ...props }: ButtonProps) {
  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center gap-2 rounded-control border font-semibold whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:border-line disabled:bg-muted disabled:text-ink-subtle ${VARIANTS[variant]} ${SIZES[size]} ${className}`}
      {...props}
    />
  )
}
