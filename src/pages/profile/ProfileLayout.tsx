import { ArrowLeft, ChevronRight, Info, Inbox, LogOut, MessageSquare, SlidersHorizontal, User, type LucideIcon } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { Link, NavLink, Navigate, Outlet, useLocation, useOutletContext } from 'react-router'
import { NewReplyDot } from '../../components/FeedbackMenuBits.tsx'
import PageHead from '../../components/PageHead.tsx'
import { BTN } from '../../components/TaskCard.tsx'
import { isAdmin } from '../../domain/permissions.ts'
import type { Staff } from '../../domain/types.ts'
import { useFeedbackSignals } from '../../lib/feedbackSignals.ts'
import { legacyProfilePath } from '../../lib/profileLinks.ts'
import { ROLE_NAME } from '../../lib/status.ts'
import { useMedia } from '../../lib/useMedia.ts'
import { useApp } from '../../state.tsx'
import YouPage from './YouPage.tsx'

/** Tailwind's `sm`: at this width and up Profile shows a left-hand nav, below it a list of pages. */
const WIDE = '(min-width: 640px)'

interface Item {
  /** `/profile` on a laptop; `/profile/you` is the same page reached from the phone list. */
  to: string
  label: string
  icon: LucideIcon
  summary: (me: Staff, unseen: number) => string
  /** Shown only to the people who read all feedback. */
  readersOnly?: true
}

const ITEMS: Item[] = [
  { to: '/profile/you', label: 'Profile', icon: User, summary: (me) => `${me.name}, ${ROLE_NAME[me.role]}` },
  { to: '/profile/settings', label: 'Settings', icon: SlidersHorizontal, summary: (me) => (isAdmin(me) ? 'Alerts and appearance' : 'Alerts, appearance, tutorial') },
  { to: '/profile/feedback', label: 'Feedback', icon: MessageSquare, summary: (_me, unseen) => (unseen > 0 ? `${unseen} new ${unseen === 1 ? 'reply' : 'replies'}` : 'Send and read feedback') },
  { to: '/feedback/inbox', label: 'Feedback inbox', icon: Inbox, summary: () => 'Read and reply to feedback', readersOnly: true },
  { to: '/profile/about', label: 'About', icon: Info, summary: () => `Ottobay, version ${__APP_VERSION__}` },
]

/** On a laptop the Profile page lives at /profile itself. */
const desktopTo = (item: Item) => (item.to === '/profile/you' ? '/profile' : item.to)

function SignOutButton({ className }: { className: string }) {
  const { authKind, signOut } = useApp()
  return (
    <button type="button" onClick={() => void signOut()} className={className}>
      <LogOut className="size-5" aria-hidden />
      {authKind === 'pin' ? 'Sign out' : 'Switch person'}
    </button>
  )
}

const SIGN_OUT = `${BTN} flex min-h-11 w-full items-center justify-center gap-2 sm:justify-start sm:px-4`

const shownItems = (canRead: boolean) => ITEMS.filter((i) => !i.readersOnly || canRead)

function SideNav({ unseen, canRead }: { unseen: number; canRead: boolean }) {
  return (
    <div className="space-y-3">
      <nav aria-label="Profile">
        <ul className="space-y-1">
          {shownItems(canRead).map((item) => (
            <li key={item.to}>
              <NavLink
                to={desktopTo(item)}
                end
                className={({ isActive }) =>
                  `flex min-h-11 items-center gap-3 rounded-sm border-l-4 px-3 font-display font-semibold hover:bg-surface ${isActive ? 'border-brand bg-surface' : 'border-transparent'}`
                }
              >
                <item.icon className="size-5 text-ink-muted" aria-hidden />
                {item.label}
                {item.to === '/profile/feedback' && unseen > 0 && <NewReplyDot className="ml-auto" />}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      <div className="border-t border-line pt-3">
        <SignOutButton className={SIGN_OUT} />
      </div>
    </div>
  )
}

/** The phone's list of pages: big rows (Feedback inbox only for those who read feedback), then Sign out. */
function PhoneList({ me, unseen, canRead }: { me: Staff; unseen: number; canRead: boolean }) {
  return (
    <div className="space-y-4">
      <nav aria-label="Profile">
        <ul className="space-y-3">
          {shownItems(canRead).map((item) => (
            <li key={item.to}>
              <Link to={item.to} className="flex min-h-16 items-center gap-3 rounded-md border border-line bg-surface px-4 py-2 hover:border-ink">
                <item.icon className="size-5 shrink-0 text-brand-text" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block font-display font-bold">{item.label}</span>
                  <span className="block text-sm text-ink-muted">{item.summary(me, unseen)}</span>
                </span>
                {item.to === '/profile/feedback' && unseen > 0 && <NewReplyDot />}
                <ChevronRight className="size-5 shrink-0 text-ink-muted" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <SignOutButton className={SIGN_OUT} />
    </div>
  )
}

/** /profile itself: the Profile page on a laptop, the list of pages on a phone. Old `/profile#section` links are sent on. */
export function ProfileIndex() {
  const { me } = useApp()
  return me ? <Index me={me} /> : null
}

/** What the layout hands its pages: the count of unseen feedback replies (loaded once, in the layout). */
interface ProfileContext {
  unseen: number
  canRead: boolean
}

function Index({ me }: { me: Staff }) {
  const { hash } = useLocation()
  const wide = useMedia(WIDE)
  const { unseen, canRead } = useOutletContext<ProfileContext>()
  const moved = legacyProfilePath(hash)
  if (moved) return <Navigate to={moved} replace />
  if (wide) return <YouPage />
  // The phone's Profile page has its own address; a link to /profile#change-pin goes there.
  if (hash) return <Navigate to={`/profile/you${hash}`} replace />
  return <PhoneList me={me} unseen={unseen} canRead={canRead} />
}

/** /profile/you: the Profile page for the phone; on a laptop it is just /profile. */
export function ProfileYou() {
  const wide = useMedia(WIDE)
  const { hash } = useLocation()
  return wide ? <Navigate to={`/profile${hash}`} replace /> : <YouPage />
}

/** Profile, Settings, Feedback and About: a left-hand nav on a laptop, a list of pages and a back link on a phone. */
export default function ProfileLayout() {
  const { me } = useApp()
  return me ? <Layout me={me} /> : null
}

function Layout({ me }: { me: Staff }) {
  const { pathname, hash } = useLocation()
  const wide = useMedia(WIDE)
  const { unseen, canRead } = useFeedbackSignals(me)
  // A `#section` link jumps to its card once the page under it has drawn.
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView()
  }, [pathname, hash, wide])
  // Moving to another Profile page (not the first draw, not a #section link) starts at its title, for a keyboard or screen reader user too.
  const lastPath = useRef(pathname)
  useEffect(() => {
    if (lastPath.current === pathname) return
    lastPath.current = pathname
    if (hash) return
    window.scrollTo(0, 0)
    document.querySelector<HTMLElement>('h1')?.focus()
  }, [pathname, hash])
  const path = pathname.replace(/\/+$/, '')
  const atList = path === '/profile'
  const title = ITEMS.find((i) => i.to === path)?.label ?? 'Profile'

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      {!wide && !atList && (
        <Link to="/profile" className="inline-flex min-h-11 items-center gap-1 font-semibold text-brand-text">
          <ArrowLeft className="size-5" aria-hidden />
          Profile
        </Link>
      )}
      <PageHead title={title} />
      <div className="sm:grid sm:grid-cols-[15rem_minmax(0,1fr)] sm:items-start sm:gap-6">
        {wide && <SideNav unseen={unseen} canRead={canRead} />}
        <div className="min-w-0 sm:max-w-xl">
          <Outlet context={{ unseen, canRead } satisfies ProfileContext} />
        </div>
      </div>
    </div>
  )
}
