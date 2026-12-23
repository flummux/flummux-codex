// Plain timestamps count towards the shared budget, including older installs.
// Only recent Stop attempts need a pane key.
export function nextHistory(history, now, stopKey) {
  const recent = []
  for (const entry of history) {
    const time = typeof entry === 'number' ? entry : entry?.time
    const age = now - time
    if (!Number.isFinite(time) || age < 0 || age >= 60_000) continue
    if (age < 3000 && typeof entry.key === 'string') {
      if (entry.key === stopKey) return null
      recent.push({ time, key: entry.key })
    } else {
      recent.push(time)
    }
  }
  if (recent.length >= 5) return null
  recent.push(stopKey === undefined ? now : { time: now, key: stopKey })
  return recent
}
