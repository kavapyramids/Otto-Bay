import { useCallback, useRef, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router'
import { useApp } from '../state.tsx'
import CarPanel, { POPUP_TITLE } from './CarPanel.tsx'
import { OpenCarContext, PanelClosings, type OpenCar } from './carPanelContext.ts'
import Drawer from './Drawer.tsx'

/**
 * Mounted once, in App (Phase 38): any rego plate or car opens its panel over the page the person is on, and closing it leaves
 * them there with focus back on what they tapped. The panel is a native dialog, so one opened over the job pop-up sits on top of it,
 * Escape closes only the top one, and the page behind stays still. Any move to another address (Send a job, See on Map, History)
 * ends it. The Map keeps its own panel for `?car=`, with Move.
 */
export function CarPanelProvider({ children }: { children: ReactNode }) {
  const { state, error } = useApp()
  const { key } = useLocation()
  const [open, setOpen] = useState<{ rego: string; key: string } | null>(null)
  const [closings, setClosings] = useState(0)
  const opener = useRef<HTMLElement | null>(null)
  const openCar = useCallback<OpenCar>(
    (rego, from) => {
      opener.current = from ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null)
      setOpen({ rego, key })
    },
    [key],
  )
  const close = () => {
    setOpen(null)
    setClosings((n) => n + 1)
    const from = opener.current
    opener.current = null
    if (from?.isConnected) from.focus()
  }
  const car = open && open.key === key ? state.cars.find((c) => c.rego === open.rego) : undefined
  return (
    <OpenCarContext.Provider value={openCar}>
      <PanelClosings.Provider value={closings}>{children}</PanelClosings.Provider>
      {car && (
        <Drawer labelledBy={POPUP_TITLE} look="car" onClose={close}>
          <CarPanel key={car.rego} car={car} onSaved={(c) => setOpen({ rego: c.rego, key })} onLeave={close} />
          {error && (
            <p role="alert" className="mt-3 font-semibold text-alert">
              {error}
            </p>
          )}
        </Drawer>
      )}
    </OpenCarContext.Provider>
  )
}
