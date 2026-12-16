import { type AgentInfo, type Environment, type Settings, VERSION } from '../core/spec'
import {
  type Episode,
  type Ranking,
  collection,
  identical,
  parseEvidence,
  rank,
  verify,
} from '../core/record'
import type { Summary } from '../core/metrics'
import type { SuiteId } from '../core/suites'
import { replayKey } from './links'

export type Track = {
  id: string
  file: string
  sha256: string
  count: number
  seeds: number[]
  pace: Settings['pace']
  env: Environment
  rows: Ranking
  collected: string
}
export type Board = { protocol: typeof VERSION; tracks: Track[] }
export type Race = {
  id: string
  source: 'local' | 'import' | 'public'
  date?: number
  episodes: Episode[]
  track?: string
}
export const STORE = 'divebench-v1:history'

export const HISTORY_LIMIT = 60
export function put(race: Race | Race[], previous: Race[]) {
  const incoming = Array.isArray(race) ? race : [race]
  const rows = [...incoming, ...previous].slice(0, Math.max(HISTORY_LIMIT, incoming.length))
  try {
    let data = JSON.stringify(rows)
    while (data.length > 3000000 && rows.length > incoming.length) {
      rows.pop()
      data = JSON.stringify(rows)
    }
    localStorage.setItem(STORE, data)
    return { rows, stored: true }
  } catch {
    return { rows, stored: false }
  }
}
export function read(): Race[] {
  try {
    const data = JSON.parse(localStorage.getItem(STORE) ?? '[]') as Race[]
    return data.slice(0, HISTORY_LIMIT).map((row) => ({
      ...row,
      source: 'local',
      episodes: verify(collection(row.episodes)).episodes,
    }))
  } catch {
    return []
  }
}
export function download(episodes: Episode[], name?: string, suite?: SuiteId) {
  const blob = new Blob([JSON.stringify(collection(episodes, suite)) + '\n'], {
    type: 'application/json',
  })
  const first = episodes[0]!
  saveFile(blob, 'divebench-' + (name ?? first.settings.task) + '-' + first.settings.seed + '.json')
}

export function saveFile(blob: Blob, filename: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 3000)
}

export async function loadBoard(): Promise<Board> {
  const res = await fetch('./data/board.json', { cache: 'no-cache' })
  if (!res.ok) throw new Error('Could not load published board')
  const result = await res.json()
  if (result.protocol !== VERSION || !result.tracks?.length) throw new Error('Incompatible board')
  return result
}
export async function fetchEvidence(file: string, sha256: string, expectedSuite?: string) {
  return fetchEvidenceUrl('./data/' + file, sha256, expectedSuite)
}
export async function fetchEvidenceUrl(url: string, sha256: string, expectedSuite?: string) {
  const res = await fetch(url)
  if (!res.ok) throw new Error('Could not load the requested evidence')
  const bytes = await res.arrayBuffer()
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (i) =>
    i.toString(16).padStart(2, '0'),
  ).join('')
  if (hash !== sha256) throw new Error('Evidence digest mismatch')
  const data = parseEvidence(new TextDecoder().decode(bytes))
  if (data.suite !== expectedSuite) throw new Error('Wrong suite label')
  return data.episodes
}
const cache = new Map<string, Promise<Episode[]>>()
export function loadTrack(track: Track): Promise<Episode[]> {
  const load = async () => {
    const episodes = await fetchEvidence(track.file, track.sha256, track.id)
    const first = episodes[0]!
    const seeds = [...new Set(episodes.map((e) => e.settings.seed))].sort((a, b) => a - b)
    if (
      episodes.length !== track.count ||
      !identical(rank(episodes, true), track.rows) ||
      !identical(first.env, track.env) ||
      first.settings.pace !== track.pace ||
      !identical(seeds, track.seeds)
    )
      throw new Error('Evidence does not reproduce the board')
    return episodes
  }
  if (!cache.has(track.sha256))
    cache.set(
      track.sha256,
      load().catch((e) => {
        cache.delete(track.sha256)
        throw e
      }),
    )
  return cache.get(track.sha256)!
}

export function group(episodes: Episode[], source: Race['source'], track?: string): Race[] {
  const groups = new Map<string, Episode[]>()
  for (const ep of episodes) {
    const key = replayKey(ep)
    const row = groups.get(key) ?? []
    row.push(ep)
    groups.set(key, row)
  }
  return [...groups.entries()].flatMap(([key, entries]) => {
    const rows: Race[] = []
    for (let i = 0; i < entries.length; i += 2)
      rows.push({ id: key + '-' + i, source, track, episodes: entries.slice(i, i + 2) })
    return rows
  })
}
export type Leader = { agent: AgentInfo; summary: Summary }
