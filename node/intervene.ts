import { revisedTeam } from '../src/core/interrupt'
import type { Session } from '../src/core/runner'

/** Request a single change through the live operator interface at a wall clock offset. */
export async function intervene(session: Session, offset: number) {
  const { signal } = session.controller
  const team = revisedTeam(session.trial.route, session.trial.settings.seed)
  while (!signal.aborted) {
    const ms = offset - session.clock.now()
    if (ms <= 0) break
    await session.clock.wait(ms, signal)
  }
  if (!signal.aborted) session.steer(team)
}
