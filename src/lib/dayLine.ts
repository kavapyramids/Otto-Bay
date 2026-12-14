export interface DayCounts {
  done: number
  onTheGo: number
  waiting: number
  avgJobMin: number | null
}

/** Your day under its ring (Phase 32): "1 on the go, 2 waiting" and "Average job 21 min"; the ring's own name says how many are done. */
export function dayLine({ done, onTheGo, waiting, avgJobMin }: DayCounts): [string, string | null] {
  const open = done + onTheGo + waiting ? `${onTheGo} on the go, ${waiting} waiting` : 'No jobs yet today.'
  return [open, avgJobMin === null ? null : `Average job ${avgJobMin} min`]
}
