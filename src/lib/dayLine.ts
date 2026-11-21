export interface DayCounts {
  done: number
  onTheGo: number
  waiting: number
  avgJobMin: number | null
}

/** "2 done, average 21 min. 2 waiting for you." in words, so the squares never carry the meaning alone. */
export function dayLine({ done, onTheGo, waiting, avgJobMin }: DayCounts): string {
  const parts = [done ? `${done} done${avgJobMin === null ? '' : `, average ${avgJobMin} min`}.` : 'Nothing done yet.']
  if (onTheGo) parts.push('1 on the go.')
  parts.push(waiting ? `${waiting} waiting for you.` : 'Nothing waiting for you.')
  return parts.join(' ')
}
