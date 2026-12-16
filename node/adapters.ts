import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { type Agent, type Observation, EndSession, InvalidAction } from '../src/agents/protocol'
import {
  AGENT_INFO,
  COMMAND,
  COST,
  type Cost,
  type Command,
  DECISION,
  type Decision,
  HEIGHT,
  WIDTH,
  UNKNOWN,
  type AgentInfo,
  type Point,
} from '../src/core/spec'
import { round } from '../src/core/metrics'
import { wireFrame } from './frame'
import { createStream } from './stream'
export { wireFrame } from './frame'

export type Gateway = {
  info: AgentInfo
  endpoint: string
  token?: string
  model?: string
  prices?: { input: number; output: number }
  normalized?: boolean
  jsonMode?: boolean | 'schema'
}

export function validateGateway(cfg: Gateway) {
  const url = new URL(cfg.endpoint)
  const local = ['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname)
  const streaming = cfg.info.kind === 'stream'
  const allowed = streaming
    ? url.protocol === 'wss:' || (local && url.protocol === 'ws:')
    : url.protocol === 'https:' || (local && url.protocol === 'http:')
  if (!allowed || url.username || url.password || url.search || url.hash)
    throw new Error(
      'Use an HTTPS or WSS endpoint or a local loopback URL, without credentials or query strings',
    )
  AGENT_INFO.parse(cfg.info)
  if (cfg.info.kind === 'openai' && (url.origin !== 'https://api.openai.com' || !cfg.token))
    throw new Error('Set OPENAI_API_KEY for the OpenAI Responses API')
  if (!['http', 'openai', 'chat', 'stream'].includes(cfg.info.kind))
    throw new Error('Unsupported remote agent type')
  if (!streaming && cfg.info.kind !== 'http' && !cfg.model)
    throw new Error('A model name is required')
  if (cfg.prices)
    z.strictObject({ input: z.number().nonnegative(), output: z.number().nonnegative() }).parse(
      cfg.prices,
    )
}

export function charge(usage: unknown, cfg: Gateway): Cost {
  const result = z
    .object({
      input_tokens: z.number().int().nonnegative().optional(),
      output_tokens: z.number().int().nonnegative().optional(),
      prompt_tokens: z.number().int().nonnegative().optional(),
      completion_tokens: z.number().int().nonnegative().optional(),
    })
    .safeParse(usage)
  if (!result.success) return UNKNOWN
  const inputTokens = result.data.input_tokens ?? result.data.prompt_tokens
  const outputTokens = result.data.output_tokens ?? result.data.completion_tokens
  if (inputTokens === undefined || outputTokens === undefined) return UNKNOWN
  const usd = cfg.prices
    ? round((inputTokens * cfg.prices.input + outputTokens * cfg.prices.output) / 1e6, 9)
    : null
  const valid = COST.safeParse({ inputTokens, outputTokens, usd })
  return valid.success ? valid.data : UNKNOWN
}

async function post(cfg: Gateway, payload: unknown, signal: AbortSignal) {
  const res = await fetch(cfg.endpoint, {
    method: 'POST',
    body: JSON.stringify(payload),
    redirect: 'error',
    signal,
    headers: {
      'Content-Type': 'application/json',
      ...(cfg.token ? { Authorization: 'Bearer ' + cfg.token } : {}),
    },
  })
  if (!res.ok) {
    await res.body?.cancel()
    throw new Error('Agent returned HTTP ' + res.status)
  }
  const limit = 1024 * 1024
  if (Number(res.headers.get('content-length')) > limit) {
    await res.body?.cancel()
    throw new Error('Response too large')
  }
  if (!res.body) throw new Error('Empty agent response')
  const reader = res.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > limit) {
      await reader.cancel()
      throw new Error('Response too large')
    }
    chunks.push(value)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown
  } catch {
    throw new Error('Expected a JSON agent response')
  }
}

const rawPoint = z.object({ x: z.number().finite(), y: z.number().finite() })
function coordinate(p: unknown, normalized = false): Point {
  const { x, y } = rawPoint.parse(p)
  if (normalized) {
    if (x < 0 || x > 1000 || y < 0 || y > 1000)
      throw new Error('Point outside the normalized screen')
    return { x: Math.round((x * (WIDTH - 1)) / 1000), y: Math.round((y * (HEIGHT - 1)) / 1000) }
  }
  return { x: Math.round(x), y: Math.round(y) }
}

export function computerActions(raw: unknown): Command[] {
  const list = z
    .array(
      z.object({
        type: z.string(),
        button: z.string().optional(),
        keys: z.array(z.string()).optional(),
        path: z.array(rawPoint).min(2).max(64).optional(),
        x: z.number().optional(),
        y: z.number().optional(),
        text: z.string().optional(),
      }),
    )
    .min(1)
    .max(16)
    .parse(raw)
  const actions: Command[] = []
  for (const a of list) {
    if (a.button && a.button !== 'left') throw new Error('Unsupported pointer button')
    if (a.keys?.length && a.type !== 'keypress') throw new Error('Modifier keys are unsupported')
    switch (a.type) {
      case 'move':
      case 'click':
      case 'double_click': {
        const p = coordinate(a)
        actions.push(COMMAND.parse({ type: a.type === 'move' ? 'move' : 'click', ...p }))
        if (a.type === 'double_click') actions.push({ type: 'click', ...p })
        break
      }
      case 'drag':
        actions.push(COMMAND.parse({ type: 'drag', path: a.path?.map((p) => coordinate(p)) }))
        break
      case 'type':
        actions.push(COMMAND.parse({ type: 'text', text: a.text }))
        break
      case 'keypress': {
        if (a.keys?.length !== 1) throw new Error('Only single keys are supported')
        const key = a.keys[0]!.toLowerCase()
        const names: Record<string, string> = {
          enter: 'Enter',
          return: 'Enter',
          esc: 'Escape',
          escape: 'Escape',
          backspace: 'Backspace',
          tab: 'Tab',
        }
        actions.push(
          COMMAND.parse(
            /^\d$/.test(key) ? { type: 'text', text: key } : { type: 'key', key: names[key] },
          ),
        )
        break
      }
      case 'wait':
        actions.push({ type: 'wait', ms: 300 })
        break
      case 'screenshot':
        actions.push({ type: 'wait', ms: 1 })
        break
      default:
        throw new Error('Action not supported by this viewport')
    }
  }
  return DECISION.parse({ actions }).actions
}

const SCOPE =
  'Operate only the supplied 960 by 540 task screen. Obey the latest task instruction. Never navigate, run code, open a link or touch the host system. Use only left click, drag, move, wait, digits, Enter, Tab or Backspace.'
export function responsesBody(
  frame: Observation,
  model: string,
  prev?: { id: string; callId: string },
) {
  const image = { image_url: frame.png(), detail: 'original' }
  const prompt = { type: 'input_text', text: 'Current instruction: ' + frame.instruction }
  return {
    model,
    tools: [{ type: 'computer' }],
    instructions:
      SCOPE + ' Return computer tool actions. Check the new screenshot after each action.',
    ...(prev ? { previous_response_id: prev.id } : {}),
    input: prev
      ? [
          {
            type: 'computer_call_output',
            call_id: prev.callId,
            output: { type: 'computer_screenshot', ...image },
          },
          { role: 'user', content: [prompt] },
        ]
      : [{ role: 'user', content: [prompt, { type: 'input_image', ...image }] }],
  }
}

const chatSchema = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string() }) })).min(1),
  usage: z.unknown().optional(),
})
export function chatAction(content: string, normalized: boolean): Command {
  let action: Record<string, unknown>
  try {
    action = JSON.parse(
      content
        .replace(/^\s*```(?:json)?\s*/i, '')
        .replace(/\s*```\s*$/, '')
        .trim(),
    )
  } catch {
    throw new Error('Expected one JSON action from the vision model')
  }
  if (action.type === 'click' || action.type === 'move')
    return COMMAND.parse({ type: action.type, ...coordinate(action, normalized) })
  if (action.type === 'drag')
    return COMMAND.parse({
      type: 'drag',
      path: [coordinate(action.from, normalized), coordinate(action.to, normalized)],
    })
  return COMMAND.parse(action)
}

// Encode the same five actions advertised by the text prompt. Only the response
// format changes between the JSON-only and schema experiments.
export function actionSchema(normalized: boolean) {
  const object = (properties: Record<string, unknown>) => ({
    type: 'object',
    properties,
    required: Object.keys(properties),
    additionalProperties: false,
  })
  const integer = (maximum: number, minimum = 0) => ({ type: 'integer', minimum, maximum })
  const xy = {
    x: integer(normalized ? 1000 : WIDTH - 1),
    y: integer(normalized ? 1000 : HEIGHT - 1),
  }
  const tag = (value: string) => ({ type: 'string', const: value })
  return {
    oneOf: [
      object({ type: tag('click'), ...xy }),
      object({ type: tag('drag'), from: object(xy), to: object(xy) }),
      object({ type: tag('text'), text: { type: 'string', pattern: '^[0-9]{1,8}$' } }),
      object({ type: tag('key'), key: { type: 'string', enum: ['Enter', 'Backspace', 'Tab'] } }),
      object({ type: tag('wait'), ms: integer(3000, 1) }),
    ],
  }
}

export function chatBody(frame: Observation, cfg: Gateway, history: readonly string[]) {
  const coords = cfg.normalized
    ? 'Both x and y use the 0 to 1000 normalized scale.'
    : 'Use pixel coordinates, x from 0 to 959 and y from 0 to 539.'
  return {
    model: cfg.model,
    temperature: 0,
    max_tokens: 120,
    ...(cfg.jsonMode === 'schema'
      ? {
          response_format: {
            type: 'json_schema',
            json_schema: {
              name: 'divebench_action',
              strict: true,
              schema: actionSchema(!!cfg.normalized),
            },
          },
        }
      : cfg.jsonMode
        ? { response_format: { type: 'json_object' } }
        : {}),
    messages: [
      {
        role: 'system',
        content:
          SCOPE +
          ' ' +
          coords +
          ' Return exactly one JSON object for the next action. Use one of these forms: {"type":"click","x":500,"y":500}, {"type":"drag","from":{"x":100,"y":200},"to":{"x":500,"y":200}}, {"type":"text","text":"1234"}, {"type":"key","key":"Enter"}, {"type":"wait","ms":200}. The dark instruction bar at the top is read-only. Interact with the app below it. Follow menu paths from left to right. Match items by label when dragging. Once text is entered, submit it. If the screen has not changed, try a different action. If asked to wait, use wait. Aim at the center of the control. No explanation.',
      },
      {
        role: 'user',
        content: [
          { type: 'image_url', image_url: { url: frame.png() } },
          {
            type: 'text',
            text:
              'Recent requests: ' +
              (history.slice(-4).join(' ') || 'none') +
              '\nCurrent instruction: ' +
              frame.instruction +
              '\nChoose one next action.',
          },
        ],
      },
    ],
  }
}
const responseSchema = z.object({
  id: z.string(),
  usage: z.unknown().optional(),
  output: z.array(
    z.object({
      type: z.string(),
      call_id: z.string().optional(),
      actions: z.unknown().optional(),
      pending_safety_checks: z.array(z.unknown()).optional(),
    }),
  ),
})

export function createGateway(cfg: Gateway): Agent {
  validateGateway(cfg)
  if (cfg.info.kind === 'stream') return createStream(cfg)
  const session = randomUUID()
  let prev: { id: string; callId: string } | undefined
  const history: string[] = []
  return {
    info: cfg.info,
    unmetered: cfg.prices?.input === 0 && cfg.prices.output === 0,
    async decide(f, signal): Promise<Decision> {
      if (cfg.info.kind === 'http')
        return DECISION.parse(await post(cfg, wireFrame(f, session), signal))
      if (cfg.info.kind === 'chat') {
        const raw = chatSchema.parse(await post(cfg, chatBody(f, cfg, history), signal))
        const content = raw.choices[0]!.message.content
        const usage = charge(raw.usage, cfg)
        let action: Command
        try {
          action = chatAction(content, !!cfg.normalized)
        } catch {
          throw new InvalidAction(usage)
        }
        history.push(content.slice(0, 512))
        return { actions: [action], usage }
      }
      const raw = responseSchema.parse(await post(cfg, responsesBody(f, cfg.model!, prev), signal))
      const calls = raw.output.filter((o) => o.type === 'computer_call')
      if (!calls.length || calls.some((c) => c.pending_safety_checks?.length))
        throw new EndSession('Model stopped or requested approval', charge(raw.usage, cfg))
      const call = calls[0]!
      const usage = charge(raw.usage, cfg)
      if (calls.length !== 1 || !call.call_id) throw new InvalidAction(usage)
      prev = { id: raw.id, callId: call.call_id }
      try {
        return { actions: computerActions(call.actions), usage }
      } catch {
        throw new InvalidAction(usage)
      }
    },
  }
}
