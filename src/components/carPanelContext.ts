import { createContext, useContext } from 'react'

/** Opens a car's panel over the page, remembering what to give focus back to (CarPanelHost). */
export type OpenCar = (rego: string, from?: HTMLElement | null) => void

export const OpenCarContext = createContext<OpenCar | null>(null)

/** The way to open a car's panel, or null where none is mounted (a component drawn on its own): then a rego links to the Map instead. */
export const useOpenCar = (): OpenCar | null => useContext(OpenCarContext)

/** True inside a car's panel: a rego plate there is plain, because the panel is already that car. */
export const InCarPanel = createContext(false)
