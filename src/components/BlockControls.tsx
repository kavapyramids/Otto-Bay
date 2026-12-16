import { BrickWall, Building, Fence, Plus, Trash2 } from 'lucide-react'
import { useId, useState, type ReactNode, type Ref } from 'react'
import { BLOCK_KINDS, KIND_WORDS, MAX_BLOCK_NAME, MIN_BLOCK } from '../domain/blocks.ts'
import type { BlockKind, YardBlock } from '../domain/types.ts'
import { removeBlock, setBlock } from '../domain/yardEdit.ts'
import { blocksProblem, type YardLayout } from '../domain/yards.ts'
import { BTN, BTN_DANGER, BTN_MAIN } from './buttons.ts'
import type { Apply } from './SectionControls.tsx'

const ICONS: Record<BlockKind, ReactNode> = {
  // Lucide has no road seen from above; drawn to match its icons.
  road: (
    <svg viewBox="0 0 24 24" className="size-5 shrink-0" aria-hidden fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 21 8 3M20 21 16 3M12 4v3M12 10v4M12 17v3" />
    </svg>
  ),
  footpath: <BrickWall className="size-5 shrink-0" aria-hidden />,
  building: <Building className="size-5 shrink-0" aria-hidden />,
  fence: <Fence className="size-5 shrink-0" aria-hidden />,
}

interface PaletteProps {
  /** The laptop's column on the left, or the phone's row of five under the map. */
  wide: boolean
  onBlock: (kind: BlockKind) => void
  onSection: () => void
  sectionRef: Ref<HTMLButtonElement>
}

/** What can be added to the yard, always on screen: each press adds one. */
export function AddPalette({ wide, onBlock, onSection, sectionRef }: PaletteProps) {
  const look = wide ? 'flex min-h-12! w-full items-center gap-2 text-left' : 'grid min-h-15! min-w-0 content-center justify-items-center gap-0.5 px-0.5! text-[13px]'
  return (
    <div
      role="group"
      aria-label="Add"
      className={wide ? 'grid w-50 shrink-0 content-start gap-2 overflow-y-auto border-r border-line bg-surface p-4' : 'grid shrink-0 grid-cols-5 gap-1.5 border-t border-line bg-surface px-3 py-2'}
    >
      {wide && (
        <p className="label" aria-hidden>
          Add
        </p>
      )}
      {BLOCK_KINDS.map((kind) => (
        <button key={kind} type="button" aria-label={`Add ${KIND_WORDS[kind].toLowerCase()}`} className={`${BTN} ${look}`} onClick={() => onBlock(kind)}>
          {ICONS[kind]}
          {KIND_WORDS[kind]}
        </button>
      ))}
      {wide && <hr className="my-1 border-line" />}
      <button ref={sectionRef} type="button" aria-label="Add section" className={`${BTN_MAIN} ${look}`} onClick={onSection}>
        <Plus className="size-5 shrink-0" aria-hidden />
        {wide ? 'Add section' : 'Section'}
      </button>
    </div>
  )
}

interface SizeBoxProps {
  label: string
  value: number
  hintId: string
  allowed: (n: number) => boolean
  onSet: (n: number) => void
}

/** A size in map units. What is typed stays in the box while it is not a size yet; leaving the box puts the real one back. */
function SizeBox({ label, value, hintId, allowed, onSet }: SizeBoxProps) {
  const [typed, setTyped] = useState<string | null>(null)
  const ok = (text: string) => /^\d+$/.test(text) && allowed(Number(text))
  return (
    <label className="grid gap-1">
      <span className="label">{label}</span>
      <input
        type="number"
        inputMode="numeric"
        min={MIN_BLOCK}
        step={1}
        value={typed ?? value}
        aria-describedby={hintId}
        aria-invalid={(typed !== null && !ok(typed)) || undefined}
        className="w-full"
        onChange={(e) => {
          setTyped(e.target.value)
          if (ok(e.target.value)) onSet(Number(e.target.value))
        }}
        onBlur={() => setTyped(null)}
      />
    </label>
  )
}

/** One block's controls: the same in the phone's bottom sheet and the laptop's side panel. */
export default function BlockControls({ block: b, draft, apply }: { block: YardBlock; draft: YardLayout; apply: Apply }) {
  const hintId = useId()
  const name = b.name ?? ''
  const size = (side: 'w' | 'h', label: string) => (
    <SizeBox
      label={label}
      value={b[side]}
      hintId={hintId}
      allowed={(n) => blocksProblem([{ ...b, name: undefined, [side]: n }]) === null}
      onSet={(n) => apply(setBlock(draft, { ...b, [side]: n }), { coalesce: `${side}:${b.id}` })}
    />
  )
  return (
    <div className="grid gap-4">
      <div className="grid gap-1">
        <label className="grid gap-1">
          <span className="label">Name</span>
          <input
            value={name}
            maxLength={MAX_BLOCK_NAME}
            placeholder="No name"
            autoComplete="off"
            onChange={(e) => apply(setBlock(draft, { ...b, name: e.target.value || undefined }), { coalesce: `block-name:${b.id}` })}
          />
        </label>
        <span className="justify-self-end text-[13px] text-ink-muted" aria-hidden>
          {name.length}/{MAX_BLOCK_NAME}
        </span>
      </div>
      <div className="grid gap-1">
        <div className="grid grid-cols-2 gap-2.5">
          {size('w', 'Width')}
          {size('h', 'Height')}
        </div>
        <p id={hintId} className="text-sm text-ink-muted">
          Whole numbers, {MIN_BLOCK} or more. A bay is 26 by 44.
        </p>
      </div>
      {/* Undo brings the block back, so it does not ask first. */}
      <button type="button" className={`${BTN_DANGER} flex w-full items-center justify-center gap-2`} onClick={() => apply(removeBlock(draft, b.id))}>
        <Trash2 className="size-5" aria-hidden />
        Remove block
      </button>
    </div>
  )
}
