import { FREE, type Decision } from '../core/spec'
import type { Agent, Observation } from './protocol'

export const MODES = ['finish', 'restart'] as const
export type Mode = (typeof MODES)[number]

type Job = {
  instruction: string
  controller: AbortController
  accept: (decision: Decision & { frameMs: number }) => void
  reject: (reason: unknown) => void
}

/** Experimental policy for an unmetered, local screenshot adapter. The watcher uses
 * only the same public instruction that accompanies the PNG in the ordinary prompt.
 */
export function watchInstruction(base: Agent, mode: Mode): Agent {
  if (!base.unmetered || base.info.kind !== 'chat' || base.stream)
    throw new Error('Expected a local unmetered screenshot model')
  let pending: Job | undefined
  let closed = false
  function close() {
    closed = true
    const job = pending
    pending = undefined
    if (!job) return
    job.controller.abort()
    job.reject(new Error('Camera closed'))
  }
  function update(frame: Observation) {
    const job = pending
    if (!job || mode === 'finish' || frame.instruction === job.instruction) return
    pending = undefined
    job.controller.abort()
    // The later observation, not the model, caused this one-frame deferral.
    job.accept({ frameMs: frame.elapsedMs, usage: FREE, actions: [{ type: 'wait', ms: 1 }] })
  }
  return {
    info: { ...base.info, kind: 'stream', name: base.info.name + ' ' + mode },
    unmetered: true,
    stream: { writable: () => !!pending, send: update, close },
    decide(frame, parent) {
      return new Promise<Decision & { frameMs: number }>((accept, reject) => {
        if (closed || pending) throw new Error('Camera closed or already waiting for a decision')
        parent.throwIfAborted()
        const controller = new AbortController()
        const signal = AbortSignal.any([controller.signal, parent])
        const job: Job = { instruction: frame.instruction, controller, accept, reject }
        pending = job
        const failed = (error: unknown) => {
          if (pending === job) {
            pending = undefined
            reject(error)
          }
        }
        try {
          // Start synchronously while the pixels still belong to this frame.
          Promise.resolve(base.decide(frame, signal)).then((answer) => {
            if (pending !== job) return
            pending = undefined
            accept({ ...answer, frameMs: frame.elapsedMs })
          }, failed)
        } catch (error) {
          failed(error)
        }
      })
    },
  }
}
