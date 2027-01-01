/** A small source mark: "Maha Metro, as of Apr 2026", linking to its reference page. */
import type { ReactNode } from 'react'
import type { RefDoc } from './lib/references'
import { sourceText } from './lib/references'

interface Props {
  doc: RefDoc | null
  id: string
  /** Extra text shown after the mark, e.g. the fact itself. */
  children?: ReactNode
  /** Show only the word "source" instead of the publisher line. */
  compact?: boolean
}

export function SourceMark({ doc, id, children, compact }: Props) {
  const ref = doc?.references.find((r) => r.id === id)
  if (!ref) return null
  return (
    <>
      <a className="src-mark" href={`references.html#${ref.id}`} title={`${ref.title} · ${ref.licence}`}>
        {compact ? 'source' : sourceText(ref)}
      </a>
      {children}
    </>
  )
}