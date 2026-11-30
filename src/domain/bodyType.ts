import type { BodyType, Car } from './types.ts'

export type { BodyType }

/**
 * A car's body type (Phase 18), for its icon. Guessed from the make and model text; staff can correct it on the car
 * form, and a stored correction always wins. 'unknown' is the neutral icon when the guess can't tell.
 */
export type CarShape = BodyType | 'unknown'

/** In the order the car form lists them. Same six values as the cars_body_type check in the database. */
export const BODY_TYPES: BodyType[] = ['hatch', 'sedan', 'suv', 'ute', 'van', 'people_mover']

export const BODY_TYPE_LABEL: Record<CarShape, string> = {
  hatch: 'Hatch',
  sedan: 'Sedan',
  suv: 'SUV',
  ute: 'Ute',
  van: 'Van',
  people_mover: 'People mover',
  unknown: 'Not sure',
}

export const isBodyType = (x: unknown): x is BodyType => BODY_TYPES.includes(x as BodyType)

/**
 * Words are written without spaces or hyphens ("landcruiser" matches "Land Cruiser", "LandCruiser" and "land-cruiser").
 * Body words someone typed win over model names. Model names only, never makes, and across many makes: makes and models
 * are each yard's own data. Add a model when a yard keeps getting the wrong icon (or staff correct the car on its form).
 */
const BODY_WORDS: Record<BodyType, string[]> = {
  hatch: ['hatch', 'hatchback'],
  sedan: ['sedan', 'saloon'],
  suv: ['suv', 'crossover'],
  ute: ['ute', 'pickup', 'doublecab', 'dualcab', 'singlecab', 'crewcab', 'extracab', 'cabchassis'],
  van: ['van', 'panelvan'],
  people_mover: ['peoplemover', 'minivan', 'mpv'],
}

const MODELS: Record<BodyType, string[]> = {
  hatch: [
    'yaris', 'corolla', 'aqua', 'vitz', 'prius', 'auris', 'swift', 'baleno', 'ignis', 'celerio', 'fit', 'jazz', 'civic',
    'mazda2', 'demio', 'mazda3', 'axela', 'note', 'tiida', 'micra', 'leaf', 'golf', 'polo', 'i20', 'i30', 'getz', 'rio',
    'fiesta', 'focus', 'mirage', 'colt', 'clio', 'megane', 'zoe', 'astra', 'barina', 'spark', 'impreza', 'cooper', 'mg3',
    'mg4', 'dolphin', 'fabia', 'ibiza', 'ioniq',
  ],
  sedan: [
    'camry', 'crown', 'markx', 'allion', 'premio', 'accord', 'atenza', 'mazda6', 'legacy', 'commodore', 'falcon',
    'skyline', 'teana', 'sonata', 'elantra', 'cerato', 'jetta', 'passat', 'octavia', 'superb', 'mondeo', 'lancer',
    'galant', 'model3', 'models', 'ioniq6', 'seal', '3series', '5series', 'cclass', 'eclass', 'a4', 'a6', 'is300',
  ],
  suv: [
    'rav4', 'landcruiser', 'prado', 'highlander', 'kluger', 'chr', 'fortuner', 'rush', 'harrier', 'corollacross',
    'yariscross', 'bz4x', 'hiluxsurf', 'xtrail', 'qashqai', 'juke', 'pathfinder', 'patrol', 'murano', 'outlander', 'asx',
    'eclipsecross', 'pajero', 'cx3', 'cx30', 'cx5', 'cx50', 'cx60', 'cx8', 'cx9', 'cx90', 'tucson', 'santafe', 'kona',
    'palisade', 'venue', 'ioniq5', 'sportage', 'sorento', 'seltos', 'stonic', 'niro', 'ev6', 'ev9', 'forester',
    'outback', 'xv', 'crosstrek', 'solterra', 'crv', 'hrv', 'zrv', 'vezel', 'everest', 'escape', 'kuga', 'puma',
    'territory', 'ecosport', 'tiguan', 'touareg', 'tcross', 'troc', 'id4', 'id5', 'karoq', 'kodiaq', 'q3', 'q5', 'q7', 'x1',
    'x3', 'x5', 'glc', 'gle', 'xc40', 'xc60', 'xc90', 'macan', 'cayenne', 'rangerover', 'discovery', 'defender',
    'evoque', 'jimny', 'vitara', 'scross', 'captur', 'koleos', 'duster', '2008', '3008', '5008', 'zs', 'hs', 'atto3',
    'sealion', 'wrangler', 'cherokee', 'compass', 'modely', 'modelx', 'h6', 'jolion', 'rx', 'nx', 'ux',
  ],
  ute: [
    'hilux', 'ranger', 'navara', 'triton', 'dmax', 'bt50', 'amarok', 'colorado', 'np300', 'courier', 'tunland', 't60',
    'cannon', 'f150', 'ram', 'silverado', 'tundra', 'gladiator', 'musso',
  ],
  van: [
    'hiace', 'transit', 'sprinter', 'vito', 'crafter', 'transporter', 'caravan', 'nv200', 'nv350', 'iload', 'bongo',
    'townace', 'kangoo', 'trafic', 'master', 'ducato', 'proace', 'expert',
  ],
  people_mover: [
    'previa', 'estima', 'alphard', 'vellfire', 'noah', 'voxy', 'granvia', 'sienna', 'odyssey', 'stepwgn', 'elgrand',
    'serena', 'carnival', 'staria', 'imax', 'tarago', 'sharan', 'touran', 'multivan', 'delica',
  ],
}

const lookup = (table: Record<BodyType, string[]>) =>
  new Map(BODY_TYPES.flatMap((type) => table[type].map((word) => [word, type] as const)))
const WORD_TYPE = lookup(BODY_WORDS)
const MODEL_TYPE = lookup(MODELS)

/** Lower case, accents stripped ("Mégane" is "megane"), then split into words. */
const wordsOf = (text: string): string[] =>
  text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)

/** A year in the text ("2008 Toyota Corolla") is not a model, unless it is all there is ("Peugeot 2008"). */
const isYear = (word: string) => /^(19|20)\d\d$/.test(word)

/** Pairs and triples of words run together too, longest first ("Corolla Cross" before "Corolla"), and later words first ("Legacy Outback" is an Outback). */
function phrases(words: string[]): string[] {
  const out: string[] = []
  for (let n = 3; n >= 1; n--) for (let i = words.length - n; i >= 0; i--) out.push(words.slice(i, i + n).join(''))
  return out
}

const GUESSES = new Map<string, CarShape>()
const GUESS_LIMIT = 500

function guess(text: string): CarShape {
  const words = wordsOf(text)
  for (const list of [words.filter((w) => !isYear(w)), words]) {
    const all = phrases(list)
    for (const table of [WORD_TYPE, MODEL_TYPE]) {
      for (const p of all) {
        const type = table.get(p)
        if (type) return type
      }
    }
  }
  return 'unknown'
}

/** Remembered by text: the yard map asks for every bay on every pan and zoom. */
export function guessBodyType(make: string | null | undefined, model?: string | null): CarShape {
  const text = `${make ?? ''} ${model ?? ''}`
  let shape = GUESSES.get(text)
  if (!shape) {
    shape = guess(text)
    if (GUESSES.size >= GUESS_LIMIT) GUESSES.clear()
    GUESSES.set(text, shape)
  }
  return shape
}

/** What a car's icon shows: the stored correction if there is one, else the guess from its make and model. */
export const bodyTypeOf = (car: Pick<Car, 'make' | 'bodyType'>): CarShape => car.bodyType ?? guessBodyType(car.make)
