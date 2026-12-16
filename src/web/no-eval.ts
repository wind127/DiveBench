import { z } from 'zod'

// Avoid the schema compiler's dynamic code probe on strict-CSP hosts.
z.config({ jitless: true })
