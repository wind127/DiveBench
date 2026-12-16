import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { canonical } from '../src/core/record'
import { z } from 'zod'
import { AGENT_INFO } from '../src/core/spec'
import { type Gateway, validateGateway } from './adapters'
import { PILOTS, PILOT_NAMES } from '../src/agents/vision'

const entry = z.strictObject({
  name: AGENT_INFO.shape.name,
  version: AGENT_INFO.shape.version,
  kind: z.enum(['openai', 'http', 'chat', 'stream']),
  endpoint: z.string().optional(),
  model: z.string().optional(),
  keyEnv: z
    .string()
    .regex(/^[A-Z][A-Z_0-9]+$/)
    .optional(),
  normalized: z.boolean().optional(),
  jsonMode: z.union([z.boolean(), z.literal('schema')]).optional(),
  prices: z
    .strictObject({ input: z.number().nonnegative(), output: z.number().nonnegative() })
    .optional(),
})
const config = z.record(z.string().regex(/^[a-z][a-z0-9-]{0,31}$/), entry)

/** Freeze the selected non-secret options so a resume cannot silently switch decoders or hosts. */
export function gatewayFingerprint(names: string[], configs: Map<string, Gateway>) {
  const selected = names.flatMap((name) => {
    const cfg = configs.get(name)
    if (!cfg) return []
    const { info, model, endpoint, normalized, jsonMode, prices } = cfg
    return [{ name, info, model, endpoint, normalized, jsonMode, prices }]
  })
  return createHash('sha256').update(canonical(selected)).digest('hex')
}

export function readGateways(file?: string): Map<string, Gateway> {
  const result = new Map<string, Gateway>()
  if (!file) return result
  const data = config.parse(JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, '')))
  const names = new Set(Object.values(PILOT_NAMES))
  for (const [key, r] of Object.entries(data)) {
    if (PILOTS.some((p) => p === key)) throw new Error('Reserved pilot name ' + key)
    if (names.has(r.name)) throw new Error('Duplicate or reserved agent name ' + r.name)
    names.add(r.name)
    const keyEnv = r.keyEnv ?? (r.kind === 'openai' ? 'OPENAI_API_KEY' : undefined)
    if (keyEnv && !process.env[keyEnv]) throw new Error('Set ' + keyEnv + ' to use ' + key)
    if (keyEnv === 'OPENAI_API_KEY' && r.kind !== 'openai')
      throw new Error('Use a dedicated credential for custom endpoints')
    const gateway: Gateway = {
      info: { name: r.name, kind: r.kind, version: r.version },
      endpoint: r.kind === 'openai' ? 'https://api.openai.com/v1/responses' : (r.endpoint ?? ''),
      model: r.model,
      token: keyEnv ? process.env[keyEnv] : undefined,
      prices: r.prices,
      jsonMode: r.jsonMode,
      normalized: r.normalized,
    }
    validateGateway(gateway)
    result.set(key, gateway)
  }
  return result
}
