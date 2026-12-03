/** Bay codes: the fence letter and how a code reads back as a row and a bay. Kept apart so the drawing and the layout rules can share them. */

/** The fence letter: a single line of bays numbered L-1, L-2 (the v0.1.0 scheme). Other letters number rows: M1-2. */
export const FENCE = 'L'

/** A row and bay number back out of a code: M2-3 is row 1, bay 2 (0-based); L-4 is row 0, bay 3. */
export function place(bayCode: string): { row: number; bay: number } {
  const [row, bay] = bayCode.split('-')
  return { row: row.length > 1 ? Number(row.slice(1)) - 1 : 0, bay: Number(bay) - 1 }
}
