/**
 * A ring that fills to `percent` (0 to 100) in teal on a `line` track, the figure in the middle (`label`, or the percent).
 * Null draws an empty ring. Decorative: the words beside it carry the numbers.
 */
export default function Ring({ percent, size, sub, label, big = false }: { percent: number | null; size: number; sub: string; label?: string; big?: boolean }) {
  const stroke = 9
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const filled = ((percent ?? 0) / 100) * c
  return (
    <div className="relative flex-none" style={{ width: size, height: size }} aria-hidden>
      <svg width={size} height={size} className="block">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--color-line)" strokeWidth={stroke} />
        {filled > 0 && (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke="var(--color-brand)"
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={`${filled.toFixed(1)} ${c.toFixed(1)}`}
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
          />
        )}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
        <b className={`font-display font-bold whitespace-nowrap ${big ? 'text-[27px]' : 'text-[21px]'}`}>{label ?? (percent === null ? 'None' : `${percent}%`)}</b>
        <span className="mt-0.5 text-[11px] text-ink-muted">{sub}</span>
      </div>
    </div>
  )
}
