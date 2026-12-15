/**
 * The Ottobay wordmark, drawn inline so the theme (a hand-set data-theme attribute) colours it with CSS and the browser
 * downloads no logo file. Same paths as public/brand/ottobay-logo.svg; the colours are --logo-ink and --logo-accent in index.css.
 */
export default function Logo({ width, className }: { width: number; className?: string }) {
  const line = { fill: 'none', strokeWidth: 14, strokeLinecap: 'round', strokeLinejoin: 'round' } as const
  return (
    <svg
      role="img"
      aria-label="Ottobay"
      viewBox="10 13 503 151"
      className={className}
      width={width}
      height={Math.round((width * 151) / 503)}
      xmlns="http://www.w3.org/2000/svg"
    >
      <g className="logo-ink" fill="none" strokeWidth={14}>
        <circle cx="46" cy="76" r="27" />
        <circle cx="235" cy="76" r="27" />
        <path d="M110 22 V76 Q110 103 132 103" {...line} />
        <path d="M158 22 V76 Q158 103 180 103" {...line} />
      </g>
      <g className="logo-hub">
        <circle cx="46" cy="76" r="8" />
        <circle cx="235" cy="76" r="8" />
      </g>
      <g className="logo-accent" {...line}>
        <path d="M99 49 H169" />
        <path d="M290 22 V103" />
        <circle cx="317" cy="76" r="27" />
        <circle cx="397" cy="76" r="27" />
        <path d="M424 49 V103" />
        <path d="M450 49 V76 A27 27 0 0 0 504 76" />
        <path d="M504 49 V128 Q504 155 477 155" />
      </g>
    </svg>
  )
}
