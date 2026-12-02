import { CalendarDays, ChartColumn, ChevronDown, LayoutDashboard, ListChecks, LogOut, Map, Search, SlidersHorizontal, User, Users, type LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState, type FocusEvent } from 'react'
import { Link, NavLink, useLocation } from 'react-router'
import { can, canManageStaff, isAdmin } from '../domain/permissions.ts'
import type { ShiftStatus, Staff } from '../domain/types.ts'
import { useApp } from '../state.tsx'
import { FeedbackInboxLink, NewReplyDot } from './FeedbackMenuBits.tsx'
import RegoSearch from './RegoSearch.tsx'
import { useFeedbackSignals } from '../lib/feedbackSignals.ts'

const SHIFTS: [ShiftStatus, string][] = [
  ['on_shift', 'On shift'],
  ['on_break', 'On break'],
  ['off', 'Off'],
]
const SHIFT_DOT: Record<ShiftStatus, string> = { on_shift: 'bg-free', on_break: 'bg-soon', off: 'bg-ink-muted' }

type Tab = [path: string, label: string, icon: LucideIcon]

/** The tabs for each role. History is no tab: the Office page links to it. */
function tabsFor(me: Staff): Tab[] {
  // The admin does everything: My jobs, Map, Office, Reports, Staff.
  if (isAdmin(me)) return [['/groomer', 'My jobs', ListChecks], ['/yards', 'Map', Map], ['/calendar', 'Calendar', CalendarDays], ['/office', 'Office', LayoutDashboard], ['/reports', 'Reports', ChartColumn], ['/staff', 'Staff', Users]]
  if (me.role === 'groomer') return [['/groomer', 'My jobs', ListChecks], ['/yards', 'Map', Map], ['/calendar', 'Calendar', CalendarDays], ['/office', 'Office', LayoutDashboard]]
  const tabs: Tab[] = [['/office', 'Office', LayoutDashboard], ['/yards', 'Map', Map], ['/calendar', 'Calendar', CalendarDays]]
  if (can(me, 'viewReports')) tabs.push(['/reports', 'Reports', ChartColumn])
  if (canManageStaff(me)) tabs.push(['/staff', 'Staff', Users])
  return tabs
}

const tab = ({ isActive }: { isActive: boolean }) =>
  `relative flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-xs font-semibold sm:min-h-0 sm:pointer-coarse:min-h-11 sm:flex-none sm:-mb-px sm:flex-row sm:gap-2 sm:border-b-2 sm:px-3 sm:py-2 sm:font-display sm:text-base ${
    isActive
      ? 'text-ink before:absolute before:inset-x-1/4 before:top-0 before:h-[3px] before:rounded-b-sm before:bg-brand sm:border-brand sm:before:hidden'
      : 'text-ink-muted hover:text-ink sm:border-transparent'
  }`

/** The site header: logo, Find a rego, the name menu and the tabs (a fixed bar along the bottom on phones). */
export default function Header() {
  const { me } = useApp()
  const { pathname } = useLocation()
  // The phone search row closes by itself when the page changes (it's open only for the page it was opened on).
  const [searchPath, setSearchPath] = useState<string | null>(null)
  const searchOpen = searchPath === pathname
  useEffect(() => {
    if (searchOpen) document.getElementById('rego-search')?.focus()
  }, [searchOpen])

  return (
    <header className="border-b border-line bg-surface px-4 md:px-8">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-3 gap-y-2 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2 sm:pb-0">
        <Link to="/" className="flex items-center gap-3 pointer-coarse:min-h-11">
          <img src="/brand/ottobay-logo.svg" alt="Ottobay" width={110} height={33} className="logo-light" />
          <img src="/brand/ottobay-logo-reversed.svg" alt="Ottobay" width={110} height={33} className="logo-dark" />
        </Link>
        {me && (
          <>
            <div className="ml-auto flex items-center gap-2 sm:order-last sm:ml-0">
              <button
                type="button"
                aria-label="Search"
                data-tour="search"
                aria-expanded={searchOpen}
                onClick={() => setSearchPath(searchOpen ? null : pathname)}
                className="grid size-11 place-items-center rounded-full border border-line hover:border-ink sm:hidden"
              >
                <Search className="size-5" aria-hidden />
              </button>
              <AccountMenu me={me} />
            </div>
            <div data-tour="search" className={`${searchOpen ? 'order-last w-full' : 'hidden'} sm:order-none sm:ml-auto sm:block sm:w-64`}>
              <RegoSearch me={me} />
            </div>
          </>
        )}
      </div>
      {me && (
        <nav
          aria-label="Dashboards"
          className="fixed inset-x-0 bottom-0 z-30 flex border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] sm:static sm:mx-auto sm:max-w-6xl sm:gap-1 sm:border-t-0 sm:bg-transparent sm:pb-0"
        >
          {tabsFor(me).map(([to, label, Icon]) => (
            <NavLink key={to} to={to} className={tab} data-tour={`tab-${label.toLowerCase().replace(' ', '-')}`}>
              <Icon className="size-5" aria-hidden />
              {label}
            </NavLink>
          ))}
        </nav>
      )}
    </header>
  )
}

/** The name button (initial, name, a groomer's status) and its small menu: shift status, Profile, Settings, Sign out or Switch person. */
function AccountMenu({ me }: { me: Staff }) {
  const { authKind, signOut, act } = useApp()
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const isGroomer = me.role === 'groomer'
  const { canRead, unseen } = useFeedbackSignals(me)
  const shift = SHIFTS.find(([v]) => v === me.shiftStatus)?.[1]
  const close = () => setOpen(false)
  const wrapper = useRef<HTMLDivElement>(null)
  // Tabbing away closes it. A blur with no related target is iOS Safari not focusing a tapped button, so the pointer rule below handles that one.
  const leave = (e: FocusEvent<HTMLDivElement>) => {
    if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) close()
  }
  // A tap or click outside closes it.
  useEffect(() => {
    if (!open) return
    const outside = (e: PointerEvent) => {
      if (!wrapper.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open])
  const item = 'flex min-h-11 w-full items-center rounded-sm px-3 py-2.5 text-left font-semibold hover:bg-surface-alt'

  return (
    <div
      ref={wrapper}
      className="relative"
      onBlur={leave}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) {
          close()
          button.current?.focus()
        }
      }}
    >
      <button
        ref={button}
        id="account-button"
        data-tour="account"
        type="button"
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls="account-menu"
        onClick={() => setOpen((o) => !o)}
        className="relative flex h-11 items-center gap-2 rounded-full border border-line bg-surface pr-2 pl-1.5 font-semibold hover:border-ink"
      >
        <span aria-hidden className="grid size-8 place-items-center rounded-full bg-ink font-display text-surface">
          {me.name.charAt(0).toUpperCase()}
        </span>
        <span className="sr-only sm:not-sr-only">{me.name}</span>
        {isGroomer && (
          <span className="flex items-center gap-1.5 text-sm font-normal text-ink-muted">
            <span aria-hidden className={`size-2 rounded-full ${SHIFT_DOT[me.shiftStatus]}`} />
            <span className="sr-only sm:not-sr-only">{shift}</span>
          </span>
        )}
        <ChevronDown className="size-4" aria-hidden />
        {unseen > 0 && <NewReplyDot className="absolute -top-0.5 -right-0.5" />}
      </button>
      {open && (
        <div id="account-menu" className="absolute top-full right-0 z-40 mt-1 w-64 space-y-1 rounded-md border border-line bg-surface p-2 shadow-lg">
          {isGroomer && (
            <div role="group" aria-label="Your status" className="space-y-1 px-1 pb-1">
              <p className="label px-2">Your status</p>
              {SHIFTS.map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={me.shiftStatus === value}
                  onClick={() => act((store) => store.setShiftStatus(me.id, value))}
                  className={`block min-h-11 w-full rounded-sm px-3 text-left font-semibold ${me.shiftStatus === value ? 'bg-ink text-surface' : 'hover:bg-surface-alt'}`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          <Link to="/profile" onClick={close} className={item}>
            <User className="mr-3 size-5 text-ink-muted" aria-hidden />
            Profile
            {unseen > 0 && <NewReplyDot className="ml-2" />}
          </Link>
          <Link to="/profile/settings" onClick={close} className={item}>
            <SlidersHorizontal className="mr-3 size-5 text-ink-muted" aria-hidden />
            Settings
          </Link>
          <FeedbackInboxLink canRead={canRead} close={close} className={item} />
          <div role="separator" className="my-1 border-t border-line" />
          <button type="button" onClick={() => void signOut()} className={item}>
            <LogOut className="mr-3 size-5 text-ink-muted" aria-hidden />
            {authKind === 'pin' ? 'Sign out' : 'Switch person'}
          </button>
        </div>
      )}
    </div>
  )
}
