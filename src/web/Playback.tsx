import { useEffect, useMemo, useRef, useState } from 'react'
import { restore } from '../core/engine'
import { type Episode } from '../core/record'
import { type Lane, Stage } from './Stage'
import { Events, LivePanel } from './Telemetry'
import { Inspector } from './Inspector'
import { CopyCode, useText } from './ui'
import { momentLink } from './links'
import { Clock3, Info, Link2 } from 'lucide-react'

export function PlaybackView({
  episodes,
  finished = false,
  initialAt = 0,
  shareable = false,
}: {
  episodes: Episode[]
  finished?: boolean
  initialAt?: number
  shareable?: boolean
}) {
  const t = useText()
  const first = episodes[0]!
  const end = Math.max(...episodes.map((e) => e.metrics.durationMs))
  const [at, setAt] = useState(finished ? end : Math.max(0, Math.min(end, initialAt)))
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [link, setLink] = useState<string | null>(null)
  const points = useMemo(
    () =>
      [
        ...new Set([
          0,
          end,
          ...episodes.flatMap((ep) => {
            const trial = restore(ep.settings, ep.events, ep.metrics.durationMs)
            return [
              ...trial.log.map((e) => e.at),
              ...ep.events.filter((e) => e.input.type !== 'move').map((e) => e.at),
            ]
          }),
        ]),
      ].sort((a, b) => a - b),
    [episodes, end],
  )
  const position = useRef(at)
  const move = (value: number) => {
    if (link) setLink(null)
    position.current = Math.max(0, Math.min(end, value))
    setAt(position.current)
  }
  const seek = (value: number) => {
    setPlaying(false)
    move(value)
  }
  const toggle = () => {
    if (at >= end && !playing) move(0)
    setPlaying((p) => !p)
  }
  const step = (dir: 1 | -1) =>
    seek(dir === 1 ? (points.find((v) => v > at) ?? end) : (points.findLast((v) => v < at) ?? 0))
  useEffect(() => {
    if (!playing) return
    const start = performance.now(),
      offset = position.current
    let id = 0
    const update = (now: number) => {
      const next = offset + Math.floor((now - start) * speed)
      move(next)
      if (next >= end) setPlaying(false)
      else id = requestAnimationFrame(update)
    }
    id = requestAnimationFrame(update)
    return () => cancelAnimationFrame(id)
  }, [playing, speed, end])
  const lanes: Lane[] = episodes.map((ep) => ({
    t: restore(ep.settings, ep.events, Math.min(at, ep.metrics.durationMs)),
    agent: ep.agent,
    calls: ep.calls.filter((c) => c.returnedAt <= at),
  }))
  return (
    <>
      <div className="workspace">
        <Stage
          lanes={lanes}
          mode={finished && at >= end ? 'finished' : 'replay'}
          time={at}
          end={end}
          playback={{ playing, speed, seek, toggle, setSpeed, step }}
        />
        <LivePanel lanes={lanes} results={at >= end ? episodes : undefined} />
      </div>
      <div className="evidence-bar">
        <span>
          <Clock3 size={15} />
          {first.env.clock === 'wall' ? t('Wall time', '真实时钟') : t('Virtual clock', '模拟时钟')}
        </span>
        <span>
          {t('Seed', '种子')} {first.settings.seed}
        </span>
        <span>
          {first.settings.pace === 'standard' ? t('Standard', '标准') : t('Extended', '延长')}
        </span>
        <span>
          {first.env.delayMs} ms {t('added delay', '附加延迟')}
        </span>
        <span>{first.env.surface}</span>
        {episodes.some((e) => e.events.some(({ input }) => input.type === 'steer')) && (
          <span>{t('Manual changes · exhibition', '含手动更改 · 仅供展示')}</span>
        )}
        {shareable && (
          <button
            className="link moment-link"
            aria-expanded={!!link}
            onClick={() => {
              setPlaying(false)
              setLink(link ? null : momentLink(location.href, at))
            }}
          >
            <Link2 size={15} />
            {t('Link to this moment', '此刻的链接')}
          </button>
        )}
        <a href="#/guide/scoring" className="link">
          <Info size={14} />
          {t('Scoring', '评分规则')}
        </a>
      </div>
      {link && (
        <div className="moment-code">
          <CopyCode value={link} />
        </div>
      )}
      <Inspector episodes={episodes} seek={seek} at={at} />
      <Events lanes={lanes} results={episodes} seek={seek} />
    </>
  )
}
