import { ArrowRightLeft, Droplets, Ellipsis, Fuel, Wrench, type LucideIcon } from 'lucide-react'
import type { TaskType } from '../domain/types.ts'

/** One icon per job type (also used on the job cards), so a job reads the same everywhere. */
export const JOB_ICON: Record<TaskType, LucideIcon> = {
  'Groom car': Droplets,
  'Fill tank': Fuel,
  'Move car': ArrowRightLeft,
  Service: Wrench,
  Other: Ellipsis,
  // The retired types still show on old cards and history.
  'Move to storage yard': ArrowRightLeft,
  'Drop off for work': Wrench,
  'Airport pickup': ArrowRightLeft,
  'Customer pickup prep': Droplets,
}
