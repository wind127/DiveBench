import type { Episode } from '../core/record'

export function replayKey(ep: Episode) {
  return [
    ep.settings.task,
    ep.settings.seed,
    ep.settings.pace,
    ep.env.surface,
    ep.env.clock,
    ep.env.delayMs,
    ep.env.intervalMs,
    ep.env.callLimit,
  ].join('-')
}

/** An exact published task, narrowed to a single controller so position in the source file is immaterial. */
export function publicReplay(ep: Episode, suite: string, at?: number) {
  const query = new URLSearchParams({ agent: ep.agent.name, task: ep.settings.task })
  if (at !== undefined) query.set('at', String(at))
  return '#/replays/' + suite + '/' + replayKey(ep) + '-0?' + query.toString()
}

/** Never include query parameters from the host page or non-replay settings. */
export function momentLink(current: string, ms: number) {
  const url = new URL(current)
  const [route, search] = url.hash.split('?')
  if (
    !route ||
    !/^#\/replays\/(realtime|extended|json|reference|stream|examples)\/[a-z0-9-]+$/.test(route)
  )
    return null
  const params = new URLSearchParams(search)
  const safe = new URLSearchParams()
  for (const key of ['agent', 'with', 'task', 'outcome']) {
    const value = params.get(key)
    if (value) safe.set(key, value)
  }
  safe.set('at', String(Math.max(0, Math.round(ms))))
  return url.origin + url.pathname + route + '?' + safe.toString()
}

export function initialTime(params: URLSearchParams) {
  const n = params.get('at')
  return n && /^\d{1,6}$/.test(n) ? Number(n) : 0
}
