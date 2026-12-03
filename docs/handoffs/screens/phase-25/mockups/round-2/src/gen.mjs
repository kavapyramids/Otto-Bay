// Generates the static Phase 25 round-two mock-up HTML (this folder). Run: node gen.mjs
// Static mock-ups only: nothing here is app code. Icons come from the app's lucide-react.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '../../../../../../..')
const REL = '../../../../../../../public'

/* ---------- icons (lucide, same set as the app) ---------- */
const cache = {}
function inner(name) {
  if (!cache[name]) {
    let t = fs.readFileSync(`${ROOT}/node_modules/lucide-react/dist/esm/icons/${name}.mjs`, 'utf8')
    const al = t.match(/from "?'?\.\/([^'"]+)\.mjs/)
    if (al && !t.includes('__iconData')) t = fs.readFileSync(`${ROOT}/node_modules/lucide-react/dist/esm/icons/${al[1]}.mjs`, 'utf8')
    // eval is safe here: it only parses the trusted lucide-react icon data in node_modules
    const m = t.match(/const __iconData = (\{[\s\S]*?\n\});/)
    cache[name] = eval('(' + m[1] + ')').node
  }
  return cache[name]
    .map(([tag, a]) => `<${tag} ${Object.entries(a).filter(([k]) => k !== 'key').map(([k, v]) => `${k}="${v}"`).join(' ')}/>`)
    .join('')
}
const ico = (n, size = 20, sw = 2) => `<svg class="ico" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner(n)}</svg>`
const icoG = (n, x, y, size, color, sw) => `<g transform="translate(${x} ${y}) scale(${size / 24})" fill="none" stroke="${color}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">${inner(n)}</g>`

/* ---------- page tokens (brand guide) ---------- */
const THEMES = {
  light: { surface: '#FFFFFF', alt: '#F3F6F7', line: '#D7E0E3', ink: '#0E1B24', muted: '#4A5A63', brand: '#0A7C86', alert: '#C62828', soon: '#8A5F00', free: '#29741B', logo: 'ottobay-logo.svg' },
  dark: { surface: '#111D24', alt: '#0B141A', line: '#24343D', ink: '#EAF2F4', muted: '#9DB0B8', brand: '#3CC8C4', alert: '#FF7A7A', soon: '#F5C542', free: '#8BD46E', logo: 'ottobay-logo-reversed.svg' },
}
/* ---------- the two lots. Light mode shows the dark lot (as built in round one); dark mode shows the light lot ---------- */
const LOTS = {
  dark: { slab: '#0E1B24', line: '#6F838C', label: '#9DB0B8', name: '#FFFFFF', select: '#3CC8C4', halo: '#0E1B24', kerb: '#2F4450', pin: '#3CC8C4', pinOut: '#0E1B24', pinDot: '#04262A', onSel: '#04262A', chip: '#16262F' },
  light: { slab: '#DCE3E6', line: '#4E606A', label: '#2F4049', name: '#0E1B24', select: '#0A7C86', halo: '#FFFFFF', kerb: '#B3C0C6', pin: '#0A7C86', pinOut: '#FFFFFF', pinDot: '#FFFFFF', onSel: '#FFFFFF', chip: '#F3F6F7' },
}
const lotFor = (theme) => (theme === 'light' ? LOTS.dark : LOTS.light)

const PAINT = {
  White: { fill: '#ffffff', light: true }, Silver: { fill: '#c4c4c0', light: true }, Grey: { fill: '#737370', light: false },
  Black: { fill: '#1d1d1b', light: false }, Red: { fill: '#c8081a', light: false }, Blue: { fill: '#1f4e9c', light: false },
}
const STATUS = {
  needs_groom: { icon: 'droplets', word: 'Needs groom', c: (T) => T.alert },
  being_groomed: { icon: 'sparkles', word: 'Being groomed', c: (T) => T.soon },
  ready: { icon: 'circle-check', word: 'Ready', c: (T) => T.free },
  sold: { icon: 'tag', word: 'Sold, awaiting pickup', c: (T) => T.ink },
  on_hold: { icon: 'circle-pause', word: 'On hold', c: (T) => T.muted },
}

/* ---------- sample yard (Moorhouse), the plan's new spacing ---------- */
const CARS = {
  'L-1': { rego: 'GBA101', colour: 'White', status: 'ready' },
  'L-3': { rego: 'GBA414', colour: 'White', status: 'ready' },
  'M1-1': { rego: 'GBB404', colour: 'Blue', status: 'needs_groom' },
  'M1-2': { rego: 'GBA202', colour: 'Red', status: 'being_groomed', yours: true },
  'R1-3': { rego: 'GBB505', colour: 'Silver', status: 'ready' },
  'R2-2': { rego: 'GBB616', colour: 'Silver', status: 'needs_groom' },
  'R2-4': { rego: 'GBA303', colour: 'Black', status: 'sold' },
}
const P = 28, ROWP = 70, BL = 44, BS = 26, GAP = 32, TOP = 36, PADX = 12
function layout(mBays = 4) {
  const secs = [
    { id: 'L', name: 'Left fence', kind: 'side', rows: 1, bays: 4, dy: 0, back: 'left', desc: '1 row, 4 bays' },
    { id: 'M', name: 'Middle rows', kind: 'gate', rows: 2, bays: mBays, dy: 30, desc: `2 rows, ${mBays} bays each` },
    { id: 'R', name: 'Right rows', kind: 'side', rows: 2, bays: 5, dy: 0, back: 'right', desc: '2 rows, 5 bays each' },
  ]
  let x = 0
  for (const s of secs) {
    s.x = x; s.y = TOP + s.dy
    s.w = s.kind === 'gate' ? s.bays * P - 2 : (s.rows - 1) * ROWP + BL
    s.h = s.kind === 'gate' ? (s.rows - 1) * ROWP + BL : s.bays * P - 2
    x += s.w + GAP
  }
  const bays = []
  for (const s of secs) for (let r = 0; r < s.rows; r++) for (let b = 0; b < s.bays; b++) {
    const code = s.id === 'L' ? `L-${b + 1}` : `${s.id}${r + 1}-${b + 1}`
    bays.push(s.kind === 'gate'
      ? { code, s, r, b, n: b + 1, x: s.x + b * P, y: s.y + r * ROWP, w: BS, h: BL, vertical: true }
      : { code, s, r, b, n: b + 1, x: s.x + r * ROWP, y: s.y + b * P, w: BL, h: BS, vertical: false })
  }
  const width = x - GAP
  const height = Math.max(...secs.map((s) => s.y + s.h)) + 14
  return { secs, bays, width, height }
}
const labelY = (s) => (s.kind === 'gate' ? s.y - 9 : s.y - 17) // section name baseline

/* ---------- the slab: dark asphalt or pale concrete ---------- */
function slab(lot, W, H, pre, round) {
  const r = round ? 12 : 0
  const fr = (extra = '') => `filterUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"${extra}`
  const wear = `<filter id="${pre}wear" ${fr()}>
 <feTurbulence type="fractalNoise" baseFrequency="0.62 0.5" numOctaves="3" seed="11" result="n"/>
 <feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  4 0 0 0 -0.6" result="m"/>
 <feComposite in="SourceGraphic" in2="m" operator="in"/></filter>`
  const clip = `<clipPath id="${pre}clip"><rect x="0" y="0" width="${W}" height="${H}" rx="${r}"/></clipPath>`
  const oil = (c, o1, o2) => `<radialGradient id="${pre}oil"><stop offset="0" stop-color="${c}" stop-opacity="${o1}"/><stop offset=".6" stop-color="${c}" stop-opacity="${o2}"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`
  const kerbBox = round ? `<rect x="1.5" y="1.5" width="${W - 3}" height="${H - 3}" rx="11" fill="none" stroke="#D7E0E3" stroke-width="1.2"/><rect x="6" y="6" width="${W - 12}" height="${H - 12}" rx="8" fill="none" stroke="${lot.kerb}" stroke-width=".9"/>` : ''
  if (lot === LOTS.dark) {
    return `<defs>${wear}
<filter id="${pre}grain" ${fr()}><feTurbulence type="fractalNoise" baseFrequency="1.15" numOctaves="2" seed="4"/><feColorMatrix type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  2.2 0 0 0 -1.12"/></filter>
<filter id="${pre}grainD" ${fr()}><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="9"/><feColorMatrix type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  2.4 0 0 0 -1.15"/></filter>
<filter id="${pre}patch" ${fr()}><feTurbulence type="fractalNoise" baseFrequency="0.018 0.03" numOctaves="3" seed="2"/><feColorMatrix type="matrix" values="0 0 0 0 0.62  0 0 0 0 0.72  0 0 0 0 0.78  1.4 0 0 0 -0.55"/></filter>
${oil('#000', 0.4, 0.16)}${clip}</defs>
<g clip-path="url(#${pre}clip)"><rect width="${W}" height="${H}" fill="${lot.slab}"/>
 <rect width="${W}" height="${H}" filter="url(#${pre}patch)" opacity=".09"/>
 <ellipse cx="${W * 0.3}" cy="${H * 0.4}" rx="30" ry="14" fill="url(#${pre}oil)"/><ellipse cx="${W * 0.8}" cy="${H * 0.8}" rx="22" ry="11" fill="url(#${pre}oil)"/>
 <rect width="${W}" height="${H}" filter="url(#${pre}grainD)" opacity=".55"/><rect width="${W}" height="${H}" filter="url(#${pre}grain)" opacity=".16"/>
 <g fill="none" stroke="#000" stroke-opacity=".38" stroke-width=".5" stroke-linejoin="round"><path d="M6 ${H - 20} l9 -6 l7 3 l11 -9 l5 2"/><path d="M${W * 0.62} 8 l-4 9 l5 6 l-3 9"/><path d="M${W - 12} ${H - 8} l-6 -10 l4 -7"/></g></g>${kerbBox}`
  }
  // pale concrete: soft blotches, fine grain, saw-cut joints, oil stains, hairline cracks
  return `<defs>${wear}
<filter id="${pre}grain" ${fr()}><feTurbulence type="fractalNoise" baseFrequency="0.95" numOctaves="2" seed="6"/><feColorMatrix type="matrix" values="0 0 0 0 0.12  0 0 0 0 0.16  0 0 0 0 0.19  2.1 0 0 0 -0.95"/></filter>
<filter id="${pre}patch" ${fr()}><feTurbulence type="fractalNoise" baseFrequency="0.02 0.035" numOctaves="3" seed="5"/><feColorMatrix type="matrix" values="0 0 0 0 0.45  0 0 0 0 0.52  0 0 0 0 0.57  1.5 0 0 0 -0.6"/></filter>
${oil('#1E252A', 0.3, 0.12)}${clip}</defs>
<g clip-path="url(#${pre}clip)"><rect width="${W}" height="${H}" fill="${lot.slab}"/>
 <rect width="${W}" height="${H}" filter="url(#${pre}patch)" opacity=".22"/>
 <g fill="none" stroke="#AAB9C0" stroke-width=".7" stroke-opacity=".4"><path d="M${W * 0.2} 0V${H}"/><path d="M${W * 0.5} 0V${H}"/><path d="M${W * 0.8} 0V${H}"/><path d="M0 ${H * 0.34}H${W}"/><path d="M0 ${H * 0.72}H${W}"/></g>
 <ellipse cx="${W * 0.3}" cy="${H * 0.42}" rx="26" ry="12" fill="url(#${pre}oil)"/><ellipse cx="${W * 0.8}" cy="${H * 0.82}" rx="20" ry="10" fill="url(#${pre}oil)"/>
 <rect width="${W}" height="${H}" filter="url(#${pre}grain)" opacity=".16"/>
 <g fill="none" stroke="#5B6B73" stroke-opacity=".5" stroke-width=".5" stroke-linejoin="round"><path d="M8 ${H - 22} l9 -6 l7 3 l11 -9 l5 2"/><path d="M${W * 0.62} 8 l-4 9 l5 6 l-3 9"/><path d="M${W - 12} ${H - 8} l-6 -10 l4 -7"/></g></g>${kerbBox}`
}

/* ---------- bay markings ---------- */
function markings(L, lot) {
  const d = []
  for (const s of L.secs) {
    if (s.kind === 'gate') {
      for (let r = 0; r < s.rows; r++) {
        const y0 = s.y + r * ROWP
        for (let i = 0; i <= s.bays; i++) d.push(`M${s.x + i * P - 1} ${y0 + BL}V${y0}`)
        d.push(`M${s.x - 1} ${y0}H${s.x + s.bays * P - 1}`)
      }
    } else {
      for (let r = 0; r < s.rows; r++) {
        const x0 = s.x + r * ROWP
        for (let i = 0; i <= s.bays; i++) d.push(`M${x0} ${s.y + i * P - 1}H${x0 + BL}`)
        const bx = s.back === 'left' ? x0 : x0 + BL
        d.push(`M${bx} ${s.y - 1}V${s.y + s.bays * P - 1}`)
      }
    }
  }
  const M = L.secs[1], R = L.secs[2]
  const h = (x, y) => `M${x - 7} ${y}H${x + 6}M${x + 2} ${y - 3.2}L${x + 6} ${y}L${x + 2} ${y + 3.2}`
  const v = (x, y) => `M${x} ${y - 7}V${y + 6}M${x - 3.2} ${y + 2}L${x} ${y + 6}L${x + 3.2} ${y + 2}`
  const ay = M.y + BL + 13
  const arrows = [h(M.x + 26, ay), h(M.x + M.w - 28, ay), v(R.x + BL + 13, R.y + 34), v(R.x + BL + 13, R.y + 100)].join('')
  return `<path d="${d.join('')}" fill="none" stroke="${lot.line}" stroke-width="1.35"/><path d="${arrows}" fill="none" stroke="${lot.label}" stroke-opacity="${lot === LOTS.dark ? 0.5 : 0.55}" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/>`
}

const textColourOn = (colour) => (PAINT[colour].light ? '#0E1B24' : '#FFFFFF')
const regoSize = (n, long, k) => Math.min(k, (long - 6) / (n * 0.6))

/* top-down car. Dark lot: edge is white on dark paints, ink on light ones (as built). Light lot: ink edge on every paint plus a soft shadow. */
function car(b, c, lot, pre) {
  const p = PAINT[c.colour]
  const edge = lot === LOTS.light ? '#0E1B24' : textColourOn(c.colour)
  const txt = textColourOn(c.colour)
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2
  const glass = p.light ? 0.24 : 0.4
  const fs = regoSize(c.rego.length, 36, 9)
  const body = `<g fill="#0A0F13"><rect x="-14.5" y="-12.2" width="8" height="4.4" rx="1.4"/><rect x="8.5" y="-12.2" width="8" height="4.4" rx="1.4"/><rect x="-14.5" y="7.8" width="8" height="4.4" rx="1.4"/><rect x="8.5" y="7.8" width="8" height="4.4" rx="1.4"/></g>
<rect x="-20" y="-9.6" width="40" height="19.2" rx="7.8" fill="${p.fill}" stroke="${edge}" stroke-width="1.5"/>
<g fill="#000" fill-opacity="${glass}"><path d="M5.5 -7.6L12.6 -5.6V5.6L5.5 7.6Z"/><path d="M-8.6 -7.2L-14.6 -5.2V5.2L-8.6 7.2Z"/></g>
<path d="M5.5 -7.6V7.6M-8.6 -7.2V7.2" stroke="${edge}" stroke-opacity=".35" stroke-width=".5" fill="none"/>
<ellipse cx="6.5" cy="-10.7" rx="2.2" ry="1.3" fill="${p.fill}" stroke="${edge}" stroke-width=".8"/><ellipse cx="6.5" cy="10.7" rx="2.2" ry="1.3" fill="${p.fill}" stroke="${edge}" stroke-width=".8"/>
<g fill="#FFE9A8"><rect x="17.2" y="-6.6" width="1.8" height="3.2" rx=".8"/><rect x="17.2" y="3.4" width="1.8" height="3.2" rx=".8"/></g>
<g fill="#FF6B6B"><rect x="-19" y="-6.6" width="1.6" height="3" rx=".7"/><rect x="-19" y="3.6" width="1.6" height="3" rx=".7"/></g>
<text x="0" y="0" text-anchor="middle" dominant-baseline="central" font-family="JetBrains Mono" font-weight="600" font-size="${fs}" fill="${txt}" stroke="${p.fill}" stroke-width="1.8" paint-order="stroke" stroke-linejoin="round">${c.rego}</text>`
  const g = `<g transform="translate(${cx} ${cy})${b.vertical ? ' rotate(-90)' : ''}">${body}</g>`
  return lot === LOTS.light ? `<g filter="url(#${pre}shadow)">${g}</g>` : g
}

function badge(b, c, T, lot) {
  const st = STATUS[c.status], col = st.c(T)
  const cx = b.x + b.w - 1.5, cy = b.y + 1.5
  let out = `<g><circle cx="${cx}" cy="${cy}" r="6.8" fill="${T.surface}" stroke="${col}" stroke-width="1.5"/>${icoG(st.icon, cx - 4.6, cy - 4.6, 9.2, col, 2.5)}</g>`
  if (c.yours) {
    const px = b.x + 5.5, py = b.y + b.h - 2.5
    out += `<g transform="translate(${px} ${py})"><path d="M0 -8.5a5.6 5.6 0 0 1 5.6 5.6c0 3.8-5.6 8.6-5.6 8.6s-5.6-4.8-5.6-8.6A5.6 5.6 0 0 1 0 -8.5z" fill="${lot.pin}" stroke="${lot.pinOut}" stroke-width="1.1"/><circle cx="0" cy="-3" r="1.9" fill="${lot.pinDot}"/></g>`
  }
  return out
}
const ring = (b, lot) => {
  const a = `x="${b.x - 1.6}" y="${b.y - 1.6}" width="${b.w + 3.2}" height="${b.h + 3.2}" rx="4.6" fill="none"`
  return `<rect ${a} stroke="${lot.halo}" stroke-width="4.6"/><rect ${a} stroke="${lot.select}" stroke-width="2.6"/>`
}

/* ---------- the map. o: {W,H,ox,oy (slab size and where the yard sits), selected, selSection, editor, round, uid} ---------- */
function drawMap(theme, o) {
  const T = THEMES[theme], lot = lotFor(theme), L = layout(o.mBays ?? 4), pre = 'm' + (o.uid ?? '')
  const W = o.W ?? L.width + 2 * PADX, H = o.H ?? L.height, ox = o.ox ?? PADX, oy = o.oy ?? 0
  const free = L.bays.filter((b) => !CARS[b.code])
  const numText = free.map((b) => `<text x="${b.x + b.w / 2}" y="${b.y + b.h / 2 + 0.6}" text-anchor="middle" dominant-baseline="central" font-family="Outfit" font-weight="600" font-size="12" fill="${lot.label}">${b.n}</text>`).join('')
  const nums = free.map((b) => {
    const stop = b.vertical
      ? `<rect x="${b.x + 7.5}" y="${b.y + 4}" width="11" height="2.1" rx="1" fill="${lot.line}" fill-opacity=".75"/>`
      : `<rect x="${b.s.back === 'left' ? b.x + 4 : b.x + b.w - 6.1}" y="${b.y + 7.5}" width="2.1" height="11" rx="1" fill="${lot.line}" fill-opacity=".75"/>`
    return stop
  }).join('')
  const tags = L.secs.flatMap((s) => Array.from({ length: s.rows }, (_, r) => {
    const t = s.id === 'L' ? 'L' : `${s.id}${r + 1}`
    return s.kind === 'gate'
      ? `<text x="${s.x - 5}" y="${s.y + r * ROWP + 25}" text-anchor="end" font-family="JetBrains Mono" font-weight="600" font-size="7.6" fill="${lot.label}">${t}</text>`
      : `<text x="${s.x + r * ROWP + 22}" y="${s.y - 4}" text-anchor="middle" font-family="JetBrains Mono" font-weight="600" font-size="7.6" fill="${lot.label}">${t}</text>`
  })).join('')
  let names = '', outlines = ''
  for (const s of L.secs) {
    const by = labelY(s), on = o.selSection === s.id
    if (!o.editor) {
      names += `<text x="${s.x}" y="${by}" font-family="Outfit" font-weight="600" font-size="12" fill="${lot.name}">${s.name}</text>`
      continue
    }
    // editor: each section gets a dashed outline and a name chip sitting on its top edge
    const top = by + 4, left = s.x - (s.kind === 'gate' ? 18 : 7), right = s.x + s.w + 7, bottom = s.y + s.h + 7
    outlines += `<rect x="${left}" y="${top}" width="${right - left}" height="${bottom - top}" rx="6" fill="${on ? lot.select : 'none'}" fill-opacity="${on ? 0.1 : 0}" stroke="${on ? lot.select : lot.line}" stroke-width="${on ? 1.6 : 1}" ${on ? '' : 'stroke-dasharray="4 3"'} stroke-opacity="${on ? 1 : 0.9}"/>`
    const cw = s.name.length * 6.5 + 14
    names += `<rect x="${left}" y="${by - 11.5}" width="${cw}" height="15.5" rx="7.75" fill="${on ? lot.select : lot.chip}" stroke="${on ? lot.select : lot.line}" stroke-width="1"/><text x="${left + 7}" y="${by}" font-family="Outfit" font-weight="600" font-size="11.5" fill="${on ? lot.onSel : lot.name}">${s.name}</text>`
  }
  const taken = L.bays.filter((b) => CARS[b.code])
  const dots = o.editor
    ? `<pattern id="${pre}dots" width="${P}" height="${P}" patternUnits="userSpaceOnUse" patternTransform="translate(${ox - 1} ${oy - 1})"><circle cx="0" cy="0" r=".9" fill="${lot.label}" fill-opacity=".5"/></pattern><rect width="${W}" height="${H}" fill="url(#${pre}dots)"/>`
    : ''
  const shadow = `<filter id="${pre}shadow" x="-15%" y="-30%" width="130%" height="170%"><feDropShadow dx=".5" dy="1.4" stdDeviation="1.1" flood-color="#0E1B24" flood-opacity=".5"/></filter>`
  const sel = o.selected ? ring(L.bays.find((b) => b.code === o.selected), lot) : ''
  return `<svg class="map" viewBox="0 0 ${W} ${H}" role="img" aria-label="Moorhouse yard map" xmlns="http://www.w3.org/2000/svg" ${o.style ? `style="${o.style}"` : ''}>
<defs>${shadow}</defs>${slab(lot, W, H, pre, o.round !== false)}${dots}
<g transform="translate(${ox} ${oy})">${outlines}<g filter="url(#${pre}wear)">${markings(L, lot)}${nums}</g>${numText}
${taken.map((b) => car(b, CARS[b.code], lot, pre)).join('')}${sel}${taken.map((b) => badge(b, CARS[b.code], T, lot)).join('')}${names}${tags}</g></svg>`
}

/* ---------- shared page CSS ---------- */
const CSS = `
@font-face{font-family:'Outfit';font-weight:600 700;src:url('${REL}/fonts/Outfit-latin.woff2') format('woff2')}
@font-face{font-family:'Inter';font-weight:100 900;src:url('${REL}/fonts/Inter-latin.woff2') format('woff2')}
@font-face{font-family:'JetBrains Mono';font-weight:100 800;src:url('${REL}/fonts/JetBrainsMono-latin.woff2') format('woff2')}
*{box-sizing:border-box;margin:0}
html{--surface:#FFFFFF;--alt:#F3F6F7;--line:#D7E0E3;--field:#6B7C85;--ink:#0E1B24;--muted:#4A5A63;--brand:#0A7C86;--brand-text:#075E66;--on-brand:#fff;--alert:#C62828;--soon:#8A5F00;--free:#29741B}
html[data-theme=dark]{--surface:#111D24;--alt:#0B141A;--line:#24343D;--field:#6F838C;--ink:#EAF2F4;--muted:#9DB0B8;--brand:#3CC8C4;--brand-text:#6FE0DB;--on-brand:#04262A;--alert:#FF7A7A;--soon:#F5C542;--free:#8BD46E;color-scheme:dark}
body{width:390px;height:844px;overflow:hidden;position:relative;background:var(--alt);color:var(--ink);font:400 16px/1.4 'Inter',system-ui,sans-serif;-webkit-font-smoothing:antialiased}
.ico{flex:none}
.hdr{height:66px;background:var(--surface);border-bottom:1px solid var(--line);display:flex;align-items:center;justify-content:space-between;padding:0 16px}
.hdr img{height:30px;display:block}
.hdr .r{display:flex;gap:10px;align-items:center}
.circ{width:44px;height:44px;border:1px solid var(--line);border-radius:999px;display:grid;place-items:center;color:var(--ink)}
.who{height:44px;border:1px solid var(--line);border-radius:999px;display:flex;align-items:center;gap:8px;padding:0 12px 0 6px}
.who b{width:32px;height:32px;border-radius:50%;background:var(--ink);color:var(--surface);display:grid;place-items:center;font:700 16px 'Inter'}
.who i{width:8px;height:8px;border-radius:50%;background:var(--free)}
.page{padding:14px 16px 0}
h1{font:700 28px/32px 'Outfit';letter-spacing:-.01em}
.sub{color:var(--muted);font-size:15px;line-height:20px;margin-top:2px}
.tabs{display:flex;gap:6px;border-bottom:1px solid var(--line);margin-top:14px}
.tabs span{padding:9px 14px 10px;font:600 17px/24px 'Inter';color:var(--muted);border-bottom:3px solid transparent;margin-bottom:-1px}
.tabs .on{color:var(--ink);border-bottom-color:var(--brand)}
.rowA{display:flex;justify-content:space-between;align-items:center;margin-top:12px;gap:8px}
.seg{display:flex;border:1px solid var(--line);border-radius:4px;overflow:hidden;background:var(--surface)}
.seg span{height:40px;padding:0 14px;display:grid;place-items:center;font:600 16px 'Inter'}
.seg .on{background:var(--ink);color:var(--surface)}
.meta{font-size:14px;color:var(--muted);text-align:right}
.mapwrap{margin:10px -8px 0}
.map{display:block;width:100%;height:auto}
.rowB{display:flex;justify-content:space-between;align-items:center;margin-top:8px}
.zgrp{display:flex;border:1px solid var(--line);border-radius:4px;background:var(--surface);overflow:hidden;height:44px}
.zgrp>div{display:flex;align-items:center;justify-content:center;gap:6px;min-width:44px;padding:0 10px;font:600 14.5px 'Inter';color:var(--ink)}
.zgrp>div+div{border-left:1px solid var(--line)}
.zgrp .off{color:var(--muted);opacity:.5}
.elink{display:flex;align-items:center;gap:6px;color:var(--ink);font:600 15px 'Inter';text-decoration:underline;text-underline-offset:3px;min-height:44px}
.key{display:flex;flex-wrap:wrap;gap:6px 16px;margin-top:6px;font:600 14.5px/20px 'Inter'}
.key span{display:flex;gap:5px;align-items:center}
.sum{margin-top:10px;font-size:14.5px;line-height:21px;color:var(--muted)}
.sum b{color:var(--ink)}
h2{font:600 22px/28px 'Outfit';display:flex;gap:8px;align-items:center;margin-top:18px}
.card{background:var(--surface);border:1px solid var(--line);border-radius:8px;padding:12px;margin-top:10px;display:flex;gap:12px;align-items:center}
.plate{font:600 18px 'JetBrains Mono';border:2px solid var(--ink);border-radius:4px;padding:6px 10px}
.tabbar{position:absolute;left:0;right:0;bottom:0;height:64px;background:var(--surface);border-top:1px solid var(--line);display:grid;grid-template-columns:repeat(4,1fr)}
.tabbar div{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;font:600 13.5px 'Inter';color:var(--muted);position:relative}
.tabbar .on{color:var(--ink)}
.tabbar .on::before{content:'';position:absolute;top:-1px;width:56px;height:3px;background:var(--brand)}
/* pop-up */
.dim{position:absolute;inset:0;background:rgba(0,0,0,.45);-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px)}
.dlg{position:absolute;left:12px;right:12px;top:12px;background:var(--surface);border:1px solid var(--line);border-radius:8px;padding:16px;color:var(--ink)}
.dlg h3{font:700 22px/28px 'Outfit';padding-right:48px}
.dsub{font-size:14.5px;line-height:20px;color:var(--muted);margin-top:2px;padding-right:40px}
.dlg .x{position:absolute;top:6px;right:6px;width:44px;height:44px;display:grid;place-items:center}
.fld{display:grid;gap:4px;margin-top:12px}
.lab{font:600 12px/16px 'Inter';letter-spacing:.06em;text-transform:uppercase;color:var(--muted)}
.inp{height:44px;border:1px solid var(--field);background:var(--surface);border-radius:4px;padding:0 12px;display:flex;align-items:center;justify-content:space-between;font-size:16px;color:var(--ink)}
.inp.ph{color:var(--muted)}
.inp.focus{outline:2px solid var(--brand-text);outline-offset:2px}
.inp.mono{font-family:'JetBrains Mono';text-transform:uppercase}
.btn{height:44px;border-radius:4px;border:1px solid var(--field);background:var(--surface);display:flex;align-items:center;justify-content:center;gap:6px;padding:0 16px;font:600 16px 'Inter';color:var(--ink);white-space:nowrap}
.btn.main{background:var(--brand);border-color:var(--brand);color:var(--on-brand)}
.row2{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.sts{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.sts div{height:44px;border:1px solid var(--field);border-radius:4px;display:flex;align-items:center;gap:7px;padding:0 10px;font:600 14.5px 'Inter';white-space:nowrap}
.sts .on{border:2px solid var(--brand);padding:0 9px}
.sts .wide{grid-column:span 2}
.note{margin-top:14px;display:flex;gap:10px;background:var(--alt);border:1px solid var(--line);border-radius:6px;padding:10px 12px;font-size:14.5px;line-height:20px}
.links{display:flex;justify-content:space-between;align-items:center;margin-top:10px}
.links a{display:flex;align-items:center;gap:6px;min-height:44px;font:600 15px 'Inter';text-decoration:underline;text-underline-offset:3px;color:var(--ink)}
.links a.bad{color:var(--alert)}
/* editor (focus mode) */
.etop{position:absolute;left:0;right:0;top:0;height:56px;background:var(--surface);border-bottom:1px solid var(--line);display:flex;align-items:center;gap:6px;padding:0 8px;z-index:3}
.etop .close{display:flex;align-items:center;gap:4px;height:44px;padding:0 10px 0 6px;font:600 15.5px 'Inter';color:var(--ink)}
.etop .ttl{flex:1;min-width:0;line-height:1.15}
.etop .ttl b{display:block;font:600 17px 'Outfit'}
.etop .ttl span{font-size:13px;color:var(--muted)}
.ib{width:44px;height:44px;border:1px solid var(--field);border-radius:4px;display:grid;place-items:center;color:var(--ink);background:var(--surface)}
.ib.dis{opacity:.4}
.etop .btn{height:44px;padding:0 18px}
.canvas{position:absolute;left:0;right:0;top:56px;bottom:0}
.canvas .map{width:100%;height:100%}
.bottom{position:absolute;left:0;right:0;bottom:0;z-index:2;display:flex;flex-direction:column}
.addrow{display:flex;justify-content:flex-end;padding:0 12px 12px}
.addchip{display:flex;align-items:center;gap:6px;height:44px;padding:0 16px 0 12px;border-radius:999px;background:var(--surface);border:1px solid var(--field);font:600 15px 'Inter';color:var(--ink)}
.sheet{background:var(--surface);border-top:1px solid var(--line);border-radius:14px 14px 0 0;padding:8px 16px 16px;position:relative}
.sheet::before{content:'';display:block;width:36px;height:4px;border-radius:2px;background:var(--line);margin:0 auto 6px}
.sh{display:flex;align-items:center;justify-content:space-between;min-height:48px}
.sh b{display:block;font:600 18px/22px 'Outfit'}
.sh span{font-size:13.5px;line-height:18px;color:var(--muted)}
.sh .hint{font-size:15px;color:var(--muted);display:flex;gap:8px;align-items:center}
.sbody .fld:first-child{margin-top:4px}
.nm{display:flex;gap:8px;align-items:flex-end}.nm .fld{flex:1;margin:0}
.icobtn{width:44px;height:44px;border:1px solid var(--field);border-radius:4px;display:grid;place-items:center;color:var(--alert)}
.face{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.fb{height:48px;border:1px solid var(--field);border-radius:4px;display:flex;align-items:center;gap:10px;padding:0 12px;font:600 15px 'Inter'}
.fb.on{border:2px solid var(--brand);color:var(--brand-text);padding:0 11px}
.step{display:flex;border:1px solid var(--field);border-radius:4px;overflow:hidden;height:44px;background:var(--surface)}
.step i{width:46px;display:grid;place-items:center}
.step b{flex:1;display:grid;place-items:center;font:600 18px 'Outfit';border-left:1px solid var(--line);border-right:1px solid var(--line)}
.move{display:flex;align-items:center;justify-content:space-between;margin-top:12px}
.dpad{display:flex;gap:6px}
.dpad i{width:44px;height:44px;border:1px solid var(--field);border-radius:4px;display:grid;place-items:center}
.dpad i.dis{opacity:.38;border-style:dashed}
`

const head = (theme, w = 390, h = 844, extra = '') => `<!doctype html><html lang="en-NZ" data-theme="${theme}"><head><meta charset="utf-8"><meta name="viewport" content="width=${w}"><title>Ottobay round-two mock-up</title><style>${CSS}${extra}body{width:${w}px;height:${h}px}</style></head>`
const headerHtml = (T) => `<header class="hdr"><img src="${REL}/brand/${T.logo}" alt="ottobay"><div class="r"><div class="circ">${ico('search', 22)}</div><div class="who"><b>E</b><i></i>${ico('chevron-down', 18)}</div></div></header>`
const tabbarHtml = `<nav class="tabbar"><div>${ico('list-checks', 24)}My jobs</div><div class="on">${ico('map', 24)}Map</div><div>${ico('calendar-days', 24)}Calendar</div><div>${ico('layout-dashboard', 24)}Office</div></nav>`
const keyHtml = (T, lot) => {
  const k = (s) => `<span style="color:${STATUS[s].c(T)}">${ico(STATUS[s].icon, 17)}${STATUS[s].word}</span>`
  const pin = `<span style="color:var(--ink)"><svg width="14" height="18" viewBox="-7 -10 14 20"><path d="M0 -8.5a5.6 5.6 0 0 1 5.6 5.6c0 3.8-5.6 8.6-5.6 8.6s-5.6-4.8-5.6-8.6A5.6 5.6 0 0 1 0 -8.5z" fill="${T.brand}"/><circle cx="0" cy="-3" r="1.9" fill="${T === THEMES.light ? '#fff' : '#04262A'}"/></svg>Your job</span>`
  return `<div class="key">${k('needs_groom')}${k('being_groomed')}${k('ready')}${k('sold')}${k('on_hold')}${pin}</div>`
}

/* ---------- 1. main map ---------- */
function mapPage(theme, o = {}) {
  const T = THEMES[theme], lot = lotFor(theme)
  return `${head(theme)}<body>${headerHtml(T)}<main class="page">
<h1>Map</h1><p class="sub">Where every car is parked, and which are ready.</p>
<div class="tabs"><span class="on">Moorhouse</span><span>St David St</span></div>
<div class="rowA"><div class="seg"><span class="on">Map</span><span>List</span></div><span class="meta">22 bays, 7 cars, 15 free</span></div>
<div class="mapwrap">${drawMap(theme, { selected: o.selected })}</div>
<div class="rowB"><div class="zgrp"><div class="off" aria-label="Zoom out">${ico('minus', 20)}</div><div aria-label="Zoom in">${ico('plus', 20)}</div><div class="off">${ico('scan', 18)}Whole yard</div></div><a class="elink">${ico('pencil', 16)}Edit layout</a></div>
${keyHtml(T, lot)}
<p class="sum"><b>Moorhouse:</b> 3 ready, 2 need a groom, 1 being groomed, 1 sold, awaiting pickup<br><b>St David St:</b> 1 ready, 1 needs a groom, 1 sold, awaiting pickup, 1 on hold</p>
<h2>${ico('circle-check', 24)}Ready cars (4)</h2>
<div class="card"><span class="plate">GBA101</span><div><b>White Toyota RAV4</b><div style="color:var(--muted);font-size:14px">Moorhouse, fence, bay 1</div></div></div>
</main>${tabbarHtml}${o.overlay ?? ''}</body></html>`
}

/* ---------- 2. pop-ups ---------- */
const popupAdd = (theme) => mapPage(theme, { selected: 'M1-3', overlay: `<div class="dim"></div><div class="dlg" role="dialog" aria-modal="true" aria-labelledby="t">
<h3 id="t">Add a car, bay M1-3</h3><p class="dsub">Moorhouse, middle rows, row 1, bay 3</p><div class="x">${ico('x', 24)}</div>
<label class="fld"><span class="lab">Rego</span><div class="inp mono focus"><span style="border-left:2px solid var(--brand-text);height:22px"></span></div></label>
<label class="fld"><span class="lab">Make and model</span><div class="inp ph">Make and model</div></label>
<div class="row2"><label class="fld"><span class="lab">Colour</span><div class="inp"><span>White</span>${ico('chevron-down', 18)}</div></label>
<label class="fld"><span class="lab">Body type</span><div class="inp"><span style="white-space:nowrap">Auto (guessed)</span>${ico('chevron-down', 18)}</div></label></div>
<label class="fld"><span class="lab">Bay</span><div class="inp"><span>Moorhouse, row 1, bay 3</span>${ico('chevron-down', 18)}</div></label>
<label class="fld"><span class="lab">Note (optional)</span><div class="inp ph">Came back from the panel shop</div></label>
<div style="margin-top:16px"><div class="btn main" style="display:inline-flex">Add car</div></div></div>` })

const popupCar = (theme) => {
  const T = THEMES[theme], s = (k, on, wide) => `<div class="${on ? 'on' : ''} ${wide ? 'wide' : ''}" style="color:var(--ink)"><span style="color:${STATUS[k].c(T)};display:flex">${ico(STATUS[k].icon, 18)}</span>${STATUS[k].word}</div>`
  return mapPage(theme, { selected: 'R2-2', overlay: `<div class="dim"></div><div class="dlg" role="dialog" aria-modal="true" aria-labelledby="t">
<h3 id="t">GBB616, bay R2-2</h3><p class="dsub">Silver Toyota Prius<br>Moorhouse, right rows, row 2, bay 2</p><div class="x">${ico('x', 24)}</div>
<div class="fld"><span class="lab">Status</span><div class="sts">${s('needs_groom', true)}${s('being_groomed')}${s('ready')}${s('on_hold')}${s('sold', false, true)}</div></div>
<div class="fld"><span class="lab">Move to another bay</span><div style="display:flex;gap:8px"><div class="inp" style="flex:1"><span>Row 1, bay 3</span>${ico('chevron-down', 18)}</div><div class="btn main">Move car</div></div></div>
<div class="note"><span style="color:var(--muted)">${ico('notebook-pen', 18)}</span><span>Scratch on the rear bumper, already there. Photo sent to Tracy.</span></div>
<div class="links"><a>${ico('history', 18)}History</a><a>${ico('pencil', 18)}Edit details</a><a class="bad">${ico('trash-2', 18)}Remove car</a></div></div>` })
}

/* ---------- 3. editor (focus mode) ---------- */
const pictoAcross = `<svg width="40" height="28" viewBox="0 0 46 34" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.5"><path d="M3 31V5M15 31V5M27 31V5M39 31V5M3 5H39"/></g><rect x="5.5" y="9" width="8" height="15" rx="2.5" fill="currentColor" opacity=".85"/><rect x="29.5" y="9" width="8" height="15" rx="2.5" fill="currentColor" opacity=".85"/></svg>`
const pictoSide = `<svg width="40" height="28" viewBox="0 0 46 34" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.5"><path d="M6 3H40M6 13H40M6 23H40M6 33H40M40 3V33"/></g><rect x="14" y="5.5" width="21" height="6" rx="2.5" fill="currentColor" opacity=".85"/><rect x="14" y="25.5" width="21" height="6" rx="2.5" fill="currentColor" opacity=".85"/></svg>`
const steppers = `<div class="row2" style="margin-top:12px"><div class="fld" style="margin:0"><span class="lab">Rows</span><div class="step"><i>${ico('minus', 20)}</i><b>2</b><i>${ico('plus', 20)}</i></div></div>
<div class="fld" style="margin:0"><span class="lab">Bays in each row</span><div class="step"><i>${ico('minus', 20)}</i><b>5</b><i>${ico('plus', 20)}</i></div></div></div>`
const faceRow = `<div class="fld"><span class="lab">Bays face</span><div class="face"><div class="fb on">${pictoAcross}Nose in</div><div class="fb">${pictoSide}Side on</div></div></div>`
const moveRow = `<div class="move"><span class="lab" style="color:var(--ink)">Move one bay</span><div class="dpad"><i>${ico('arrow-left', 20)}</i><i>${ico('arrow-up', 20)}</i><i>${ico('arrow-down', 20)}</i><i class="dis">${ico('arrow-right', 20)}</i></div></div>`
const nameRow = `<div class="nm"><label class="fld"><span class="lab">Name</span><div class="inp">Middle rows</div></label><div class="icobtn" aria-label="Remove section">${ico('trash-2', 20)}</div></div>`
const topBar = (undo) => `<div class="etop"><div class="close">${ico('x', 22)}Close</div><div class="ttl"><b>Edit layout</b><span>Moorhouse</span></div><div class="ib ${undo ? '' : 'dis'}" aria-label="Undo">${ico('undo-2', 20)}</div><div class="btn main">Save</div></div>`

function editorPhone(theme, state) {
  const T = THEMES[theme], L = layout(5)
  const W = L.width + 2 * PADX, ph = 788, H = ph * (W / 390)
  const map = drawMap(theme, { mBays: 5, W, H, ox: PADX, oy: 14, editor: true, round: false, selSection: state === 'idle' ? null : 'M', uid: 'e' })
  const sheet = state === 'idle'
    ? `<div class="sheet"><div class="sh"><div class="hint">${ico('pointer', 20)}Tap a section on the map to edit it.</div></div></div>`
    : state === 'selected'
      ? `<div class="sheet"><div class="sh"><div><b>Middle rows</b><span>2 rows, 5 bays each. Nose in.</span></div><div class="ib" aria-label="Show section controls">${ico('chevron-up', 22)}</div></div></div>`
      : `<div class="sheet"><div class="sh"><div><b>Middle rows</b><span>2 rows, 5 bays each. Nose in.</span></div><div class="ib" aria-label="Hide section controls">${ico('chevron-down', 22)}</div></div><div class="sbody">${nameRow}${faceRow}${steppers}${moveRow}</div></div>`
  return `${head(theme)}<body>${topBar(state !== 'idle')}<div class="canvas">${map}</div>
<div class="bottom"><div class="addrow"><div class="addchip">${ico('plus', 20, 2.5)}Add section</div></div>${sheet}</div></body></html>`
}

function editorLaptop(theme) {
  const T = THEMES[theme], L = layout(5)
  const W = 480, cw = 920, ch = 744, H = (W * ch) / cw
  const map = drawMap(theme, { mBays: 5, W, H, ox: (W - L.width) / 2, oy: 44, editor: true, round: false, selSection: 'M', uid: 'l', style: `width:${cw}px;height:${ch}px` })
  const css = `body{display:flex;flex-direction:column}.etop{position:static;height:56px;padding:0 20px;gap:12px}.etop .btn{padding:0 22px}.etop .ttl{flex:none;margin-right:auto;display:flex;align-items:baseline;gap:10px}.etop .ttl b{font-size:20px}.etop .ttl span{font-size:15px}.etop .close{padding-left:0}
.work{display:flex;flex:1;min-height:0}.cv{position:relative;width:${cw}px;height:${ch}px}.cv .map{width:${cw}px;height:${ch}px}.cv .addchip{position:absolute;left:24px;bottom:24px}
.panel{width:360px;background:var(--surface);border-left:1px solid var(--line);padding:20px;overflow:hidden}.panel h2{margin:0 0 2px;font:600 22px/28px 'Outfit'}.panel .sm{font-size:14px;color:var(--muted)}.panel .fb{font-size:15px}`
  return `${head(theme, 1280, 800, css)}<body>${topBar(true)}<div class="work"><div class="cv">${map}<div class="addchip">${ico('plus', 20, 2.5)}Add section</div></div>
<aside class="panel"><span class="lab">Selected section</span><h2>Middle rows</h2><p class="sm">2 rows, 5 bays each. Nose in.</p><div style="margin-top:6px">${nameRow}${faceRow}${steppers.replace('class="row2" style="margin-top:12px"', 'style="display:grid;gap:12px;margin-top:12px"')}${moveRow}</div></aside></div></body></html>`
}

/* ---------- compare ---------- */
const compare = `<!doctype html><html lang="en-NZ"><head><meta charset="utf-8"><title>Ottobay map: today, round two light, round two dark</title><style>
@font-face{font-family:'Outfit';font-weight:600 700;src:url('${REL}/fonts/Outfit-latin.woff2') format('woff2')}
@font-face{font-family:'Inter';font-weight:100 900;src:url('${REL}/fonts/Inter-latin.woff2') format('woff2')}
*{box-sizing:border-box;margin:0}
body{width:1380px;background:#E4EAEC;font-family:'Inter',sans-serif;color:#0E1B24;padding:36px 40px 40px}
.row{display:flex;gap:40px;justify-content:center}.col{width:390px}
h2{font:700 24px/30px 'Outfit'}p{font-size:14.5px;line-height:20px;color:#4A5A63;margin:2px 0 14px;min-height:60px}
.shot{width:390px;height:844px;border-radius:22px;overflow:hidden;border:1px solid #BCC8CD;background:#fff}
.shot img{width:390px;height:844px;object-fit:cover;object-position:top;display:block}
</style></head><body><div class="row">
<div class="col"><h2>Today</h2><p>Bays 40 apart, rows 150 apart. About three quarters of the box is empty on a phone.</p><div class="shot"><img src="../../../before/map-phone-light.png" alt="Today's map"></div></div>
<div class="col"><h2>Round two, light mode</h2><p>The dark lot, as built in round one. Bigger names, regos and bay numbers; calmer toolbar.</p><div class="shot"><img src="../r2-1-map-light.png" alt="Round two, light mode"></div></div>
<div class="col"><h2>Round two, dark mode</h2><p>The map flips to a pale concrete lot on the dark page. Same drawing, ink edges and shadows on every car.</p><div class="shot"><img src="../r2-1-map-dark.png" alt="Round two, dark mode"></div></div>
</div></body></html>`

const files = {
  'r2-1-map-light.html': mapPage('light', { selected: 'R2-2' }),
  'r2-1-map-dark.html': mapPage('dark', { selected: 'R2-2' }),
  'r2-2-popup-add-light.html': popupAdd('light'),
  'r2-2-popup-add-dark.html': popupAdd('dark'),
  'r2-2-popup-car-light.html': popupCar('light'),
  'r2-3-editor-phone-idle.html': editorPhone('light', 'idle'),
  'r2-3-editor-phone-selected.html': editorPhone('light', 'selected'),
  'r2-3-editor-phone-expanded.html': editorPhone('light', 'expanded'),
  'r2-3-editor-phone-selected-dark.html': editorPhone('dark', 'selected'),
  'r2-3-editor-laptop.html': editorLaptop('light'),
  'compare.html': compare,
}
for (const [n, h] of Object.entries(files)) fs.writeFileSync(path.join(HERE, n), h)
console.log(Object.keys(files).length, 'files')
