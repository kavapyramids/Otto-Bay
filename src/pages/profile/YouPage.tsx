import { BTN } from '../../components/TaskCard.tsx'
import { isAdmin } from '../../domain/permissions.ts'
import { ROLE_NAME } from '../../lib/status.ts'
import { useApp } from '../../state.tsx'
import ChangePin from '../ChangePin.tsx'
import Section from './Section.tsx'
import { useMyProfile } from './useMyProfile.ts'

/** Profile: who you are, and Change PIN for real (PIN) sign-ins. */
export default function YouPage() {
  const { me, authKind } = useApp()
  const { profile, loadError, retry } = useMyProfile()
  if (!me) return null
  const workEmail = profile?.workEmail ?? null

  return (
    <div className="space-y-4">
      <Section id="you" title="You">
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
          <dt className="label self-center">Name</dt>
          <dd className="font-semibold">{me.name}</dd>
          <dt className="label self-center">Role</dt>
          <dd>{ROLE_NAME[me.role]}</dd>
          {isAdmin(me) ? (
            <dd className="col-span-2 text-ink-muted">This login is managed by KP Enterprise. Change your PIN below.</dd>
          ) : (
            <>
              <dt className="label self-center">Work email</dt>
              <dd className="break-all">
                {loadError ? (
                  <div className="space-y-1">
                    <span role="alert" className="block font-semibold text-alert">
                      {loadError}
                    </span>
                    <button type="button" className={`${BTN} min-h-11`} onClick={retry}>
                      Try again
                    </button>
                  </div>
                ) : !profile ? (
                  <span className="text-ink-muted">…</span>
                ) : (
                  (workEmail ?? <span className="text-ink-muted">No work email yet. {me.role === 'manager' ? 'Ask RJ.' : 'Ask Tracy or RJ.'}</span>)
                )}
              </dd>
            </>
          )}
        </dl>
      </Section>
      {authKind === 'pin' && (
        <Section id="change-pin" title="Change PIN">
          <ChangePin />
        </Section>
      )}
    </div>
  )
}
