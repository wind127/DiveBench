import { z } from 'zod'

export const VERSION = 'divebench/1.0' as const
export const WIDTH = 960
export const HEIGHT = 540
export const MAX_INPUTS = 5000
export const MAX_CALLS = 1024
export const TASKS = ['tracking', 'drag', 'menu', 'popup', 'sequence', 'redirect'] as const
export type Task = (typeof TASKS)[number]
export const TASK_INFO: Record<
  Task,
  { title: string; limit: number; steps: number; goal: string }
> = {
  tracking: {
    title: 'Moving targets',
    limit: 11000,
    steps: 5,
    goal: 'Hit the glowing target once in each of five waves.',
  },
  drag: {
    title: 'Drag & drop',
    limit: 12000,
    steps: 3,
    goal: 'Drag each file into the folder with the same name.',
  },
  menu: {
    title: 'Nested menus',
    limit: 9000,
    steps: 3,
    goal: 'Follow a three-level menu path in a shuffled toolbar.',
  },
  popup: {
    title: 'Pop-up recovery',
    limit: 10000,
    steps: 3,
    goal: 'Finish the export despite a blocking dialog.',
  },
  sequence: {
    title: 'Action sequence',
    limit: 15000,
    steps: 8,
    goal: 'Create a request, choose a team, type a code and submit.',
  },
  redirect: {
    title: 'Live instructions',
    limit: 9000,
    steps: 3,
    goal: 'Route each dispatch to the team in the latest instruction.',
  },
}
export const TEAMS = ['Coral', 'Delta', 'Lunar', 'Pine'] as const
export type Team = (typeof TEAMS)[number]
export const SETTINGS = z.strictObject({
  task: z.enum(TASKS),
  seed: z.number().int().min(0).max(2147483647),
  pace: z.enum(['standard', 'extended']),
})
export type Settings = z.infer<typeof SETTINGS>
export const timeScale = (s: Settings) => (s.pace === 'extended' ? 5 : 1)
export const duration = (s: Settings) => TASK_INFO[s.task].limit * timeScale(s)
export const point = {
  x: z
    .number()
    .int()
    .min(0)
    .max(WIDTH - 1),
  y: z
    .number()
    .int()
    .min(0)
    .max(HEIGHT - 1),
}
export type Point = { x: number; y: number }

export const inputVariants = [
  z.strictObject({ type: z.literal('click'), ...point }),
  z.strictObject({ type: z.literal('move'), ...point }),
  z.strictObject({ type: z.literal('down'), ...point }),
  z.strictObject({ type: z.literal('up'), ...point }),
  z.strictObject({ type: z.literal('text'), text: z.string().regex(/^[0-9]{1,8}$/) }),
  z.strictObject({ type: z.literal('key'), key: z.enum(['Enter', 'Backspace', 'Escape', 'Tab']) }),
] as const
export const INPUT = z.discriminatedUnion('type', inputVariants)
export type Input = z.infer<typeof INPUT>
export const COMMAND = z.discriminatedUnion('type', [
  ...inputVariants,
  z.strictObject({
    type: z.literal('drag'),
    path: z.array(z.strictObject(point)).min(2).max(64),
    durationMs: z.number().int().min(80).max(3000).optional(),
  }),
  z.strictObject({ type: z.literal('wait'), ms: z.number().int().min(1).max(3000) }),
])
export type Command = z.infer<typeof COMMAND>
export const COST = z.strictObject({
  inputTokens: z.number().int().min(0).max(1e9),
  outputTokens: z.number().int().min(0).max(1e9),
  usd: z.number().min(0).max(1e6).nullable(),
})
export type Cost = z.infer<typeof COST>
export const FREE: Cost = { inputTokens: 0, outputTokens: 0, usd: 0 }
export const UNKNOWN: Cost = { inputTokens: 0, outputTokens: 0, usd: null }
export const DECISION = z.strictObject({
  actions: z.array(COMMAND).min(1).max(16),
  usage: COST.optional(),
})
export type Decision = z.infer<typeof DECISION>
export const ERRORS = [
  'cancelled',
  'agent_error',
  'call_limit',
  'input_limit',
  'agent_stopped',
  'lost_focus',
  'time_limit',
] as const
export type StopReason = (typeof ERRORS)[number] | 'completed'
export const EVENT = z.discriminatedUnion('type', [
  ...inputVariants,
  z.strictObject({ type: z.literal('steer'), team: z.enum(TEAMS) }),
  z.strictObject({
    type: z.literal('stop'),
    reason: z.enum(['cancelled', 'agent_error', 'call_limit', 'agent_stopped', 'lost_focus']),
  }),
])
export type EventInput = z.infer<typeof EVENT>
export type TimedInput = { at: number; input: EventInput }
export type Cue = {
  at: number
  kind: 'start' | 'next' | 'popup' | 'switch' | 'operator'
  message: string
  response: number | null
  stale: number
}
export type LogEntry = {
  at: number
  kind: 'hit' | 'miss' | 'cue' | 'finish' | 'move' | 'change'
  message: string
  point?: Point
}
export const AGENT_INFO = z.strictObject({
  name: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .regex(/^[\p{L}\p{N}][\p{L}\p{N} ._+/@:-]*$/u),
  version: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .regex(/^[a-zA-Z0-9._+/@:-]+$/),
  kind: z.enum(['vision', 'http', 'openai', 'chat', 'stream', 'desktop', 'human']),
  view: z.literal('instruction-mask-v1').optional(),
})
export type AgentInfo = z.infer<typeof AGENT_INFO>
export type Clock = 'virtual' | 'wall'
export const ENVIRONMENT = z.strictObject({
  clock: z.enum(['virtual', 'wall']),
  surface: z.enum(['canvas-node', 'canvas-browser', 'desktop']),
  delayMs: z.number().int().min(0).max(2000),
  intervalMs: z.number().int().min(20).max(1000),
  callLimit: z.number().int().min(1).max(MAX_CALLS),
})
export type Environment = z.infer<typeof ENVIRONMENT>
export const DEFAULT_ENV: Environment = {
  clock: 'virtual',
  surface: 'canvas-node',
  delayMs: 200,
  intervalMs: 80,
  callLimit: MAX_CALLS,
}
export const timeValue = z.number().int().min(0).max(75000)
export const turnNumber = z.number().int().min(1).max(MAX_CALLS)
export const STREAM_DECISION = DECISION.extend({ frameMs: timeValue })
export const STREAM_REPLY = STREAM_DECISION.extend({ turn: turnNumber })
export const CALL = z.strictObject({
  capturedAt: timeValue,
  returnedAt: timeValue,
  frames: z.array(timeValue).min(1).max(3751).optional(),
  usage: COST,
  actions: z.array(COMMAND).max(16),
})
export type Call = z.infer<typeof CALL>
