import { ChevronRight } from 'lucide-react'
import type { ComponentProps, ReactNode } from 'react'

export function SwimmingDirectionButton({
  title,
  children,
  ...button
}: {
  title: string
  children?: ReactNode
  onClick: ComponentProps<'button'>['onClick']
}) {
  return (
    <button
      type="button"
      onClick={button.onClick}
      className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left hover:bg-[var(--trial-tint-soft)] focus-visible:outline-offset-[-2px] active:bg-[var(--trial-tint-soft)]"
    >
      <span className="min-w-0">
        <span className="block break-words text-base font-semibold">{title}</span>
        {children}
      </span>
      <ChevronRight className="shrink-0 text-[var(--trial-tint)]" size={17} aria-hidden="true" />
    </button>
  )
}
