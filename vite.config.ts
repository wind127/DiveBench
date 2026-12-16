import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    rolldownOptions: {
      onLog(level, log, handler) {
        // This entry only runs in a browser. Lucide's server component marker has no effect.
        if (
          log.code === 'MODULE_LEVEL_DIRECTIVE' &&
          log.message.includes('use client') &&
          /lucide-react[\\/]/.test(log.id ?? log.message)
        )
          return
        handler(level, log)
      },
    },
  },
})
