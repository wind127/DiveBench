import {
  UNKNOWN,
  type AgentInfo,
  type Decision,
  type Cost,
  type WIDTH,
  type HEIGHT,
} from '../core/spec'

/** The metadata is frozen. Read pixels or PNG before the next capture, including in stream.send.
 * No DOM, course seed, widget list or verifier state is exposed.
 */
export type Observation = {
  readonly width: typeof WIDTH
  readonly height: typeof HEIGHT
  readonly elapsedMs: number
  readonly instruction: string
  pixels(): Uint8ClampedArray
  png(): string
}
export interface Agent {
  readonly info: AgentInfo
  /** True only when an incomplete call incurs no API charge, e.g. a local model. */
  readonly unmetered?: boolean
  /** Optional live camera. A decision references an observation in this turn by frameMs. */
  readonly stream?: {
    writable(): boolean
    send(frame: Observation): void
    close(): void
  }
  decide(frame: Observation, signal: AbortSignal): Decision | Promise<Decision>
}
export class EndSession extends Error {
  constructor(
    message: string,
    readonly usage: Cost = UNKNOWN,
  ) {
    super(message)
  }
}
/** A provider can charge for a malformed action. Preserve metering without storing the raw response. */
export class InvalidAction extends Error {
  constructor(readonly usage: Cost) {
    super('Agent returned an unsupported or malformed action')
  }
}
