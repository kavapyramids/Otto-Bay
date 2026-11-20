/** Paint colours for the bay fill; text flips to dark on the light ones. */
export const PAINT: Record<string, { fill: string; light: boolean }> = {
  White: { fill: '#ffffff', light: true },
  Silver: { fill: '#c4c4c0', light: true },
  Grey: { fill: '#7a7a76', light: false },
  Black: { fill: '#1d1d1b', light: false },
  Red: { fill: '#c8081a', light: false },
  Blue: { fill: '#1f4e9c', light: false },
}
export const paint = (colour: string) => PAINT[colour] ?? { fill: '#9a9a96', light: false }
