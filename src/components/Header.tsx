import { CalendarDays, Car, ChartColumn, ChevronDown, LayoutDashboard, ListChecks, LogOut, Map, Search, SlidersHorizontal, User, Users, type LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState, type FocusEvent } from 'react'
import { Link, NavLink, useLocation } from 'react-router'
import { can, canManageStaff, isAdmin, isWorker, worksJobs } from '../domain/permissions.ts'
import type { ShiftStatus, Staff } from '../domain/types.ts'
import { useApp } from '../state.tsx'
import { NewReplyDot } from './FeedbackMenuBits.tsx'
import Logo from './Logo.tsx'
import RegoSearch from './RegoSearch.tsx'
import { useFeedbackSignals } from '../lib/feedbackSignals.ts'
import { BTN_ICON } from './buttons.ts'
import StatusDot from './StatusDot.tsx'
import { staffKind } from '../lib/lanes.ts'

const SHIFTS: [ShiftStatus, string][] = [
  ['on_shift', 'On shift'],
  ['on_break', 'On a break'],
  ['off', 'Off shift'],
]

type Tab = [path: string, label: string, icon: LucideIcon]

/** The tabs for each role. History is no tab: the Office page links to it. */
function tabsFor(me: Staff): Tab[] {
  const office: Tab = ['/office', 'Office', LayoutDashboard]
  const jobs: Tab = ['/groomer', 'My jobs', ListChecks]
  const map: Tab = ['/yards', 'Map', Map]
  const cars: Tab = ['/cars', 'Cars', Car]
  const calendar: Tab = ['/calendar', 'Calendar', CalendarDays]
  const reports: Tab = ['/reports', 'Reports', ChartColumn]
  const staff: Tab = ['/staff', 'Staff', Users]
  // Always this order: Office, My jobs, Map, Cars, Calendar, Reports, Staff. The admin sees all; a groomer has My jobs
  // instead of Office and no Reports or Staff, and so does a mechanic (owner, 16 Dec 2026).
  if (isAdmin(me)) return [office, jobs, map, cars, calendar, reports, staff]
  if (isWorker(me)) return [jobs, map, cars, calendar]
  // Anyone else who works jobs (none today but the admin) has My jobs after Office.
  const tabs: Tab[] = worksJobs(me) ? [office, jobs, map, cars, calendar] : [office, map, cars, calendar]
  if (can(me, 'viewReports')) tabs.push(reports)
  if (canManageStaff(me)) tabs.push(staff)
  return tabs
}

// The tab you're on: a teal-tinted fill, bold label, teal icon and a thick teal bar (top on a phone, underline on a
// laptop), so it never rests on colour alone. The pages no longer repeat their name in a big heading.
const tab = ({ isActive }: { isActive: boolean }) =>
  `relative flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-xs sm:min-h-11 sm:flex-none sm:-mb-px sm:flex-row sm:gap-2 sm:rounded-t-sm sm:border-b-[3px] sm:px-3 sm:py-2 sm:font-display sm:text-base ${
    isActive
      ? 'bg-brand-tint font-bold text-brand-text before:absolute before:inset-x-3 before:top-0 before:h-1 before:rounded-b-sm before:bg-brand sm:border-brand sm:before:hidden'
      : 'font-semibold text-ink-muted hover:text-ink sm:border-transparent'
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
          {/* Smaller on the narrowest phones so the name button and its status word stay on this row. */}
          <Logo width={110} className="h-auto w-[84px] min-[400px]:w-[110px]" />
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
                className={`${BTN_ICON} sm:hidden`}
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
  const { authKind, signOut, act, state } = useApp()
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const isGroomer = isWorker(me)
  const { unseen } = useFeedbackSignals(me)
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
        className="relative flex h-11 items-center gap-2 rounded-sm border border-line bg-surface pr-2 pl-1.5 font-semibold hover:border-ink"
      >
        <span aria-hidden className="hidden size-8 place-items-center rounded-full bg-ink font-display text-surface min-[360px]:grid">
          {me.name.charAt(0).toUpperCase()}
        </span>
        <span className="sr-only sm:not-sr-only">{me.name}</span>
        {isGroomer && (
          <StatusDot kind={staffKind(me, state.tasks)} className="text-[13px] sm:text-sm" />
        )}
        <ChevronDown className="size-4" aria-hidden />
        {unseen > 0 && <NewReplyDot className="absolute -top-0.5 -right-0.5" />}
      </button>
      {open && (
        <div id="account-menu" className="absolute top-full right-0 z-40 mt-1 w-64 space-y-1 rounded-md border border-line bg-surface p-2">
          {isGroomer && (
            <div role="group" aria-label="Your status" className="space-y-1 px-1 pb-1">
              <p className="label px-2">Your status</p>
              {SHIFTS.map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={me.shiftStatus === value}
                  onClick={() => act((store) => store.setShiftStatus(me.id, value))}
                  className={`block min-h-11 w-full rounded-sm px-3 text-left font-semibold ${me.shiftStatus === value ? 'bg-brand-tint text-brand-text ring-2 ring-brand ring-inset' : 'hover:bg-surface-alt'}`}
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
