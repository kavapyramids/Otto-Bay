import { Ellipsis } from 'lucide-react'
import { jobKind } from '../domain/jobs.ts'
import { TASK_TYPES, type TaskType } from '../domain/types.ts'
import { segment } from './buttons.ts'
import { JOB_ICON } from './jobIcons.ts'

export function JobIcon({ type, className = 'size-5' }: { type: TaskType; className?: string }) {
  const Icon = JOB_ICON[type] ?? Ellipsis
  return <Icon className={`${className} shrink-0`} aria-hidden />
}

/** The five job types as icon buttons, one pressed (the Send a job panel). `only` limits it to one when a job is being changed. */
export default function JobTypeButtons({ value, onPick, only }: { value: TaskType; onPick: (t: TaskType) => void; only?: boolean }) {
  const types = only ? [value] : TASK_TYPES
  return (
    <div role="group" aria-label="Job" className="grid grid-cols-3 gap-2 sm:grid-cols-5">
      {types.map((t) => (
        <button key={t} type="button" aria-pressed={t === value} disabled={only && t !== value} onClick={() => onPick(t)} className={`${segment(t === value, true)} flex flex-col items-center justify-center gap-1 px-1 text-sm`}>
          <JobIcon type={t} />
          {jobKind(t)}
        </button>
      ))}
    </div>
  )
}
