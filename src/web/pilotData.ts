import browser from '../../experiments/pilot/browser.json?url'
import terminal from '../../experiments/pilot/session.json?url'
import { fetchEvidenceUrl } from './data'

// Published integration examples. They are not a matched comparison or a ranking.
export const pilots = {
  browser: {
    file: browser,
    sha256: 'b5269ad97bfac3291786c9a562c388e73e852b487715ce241f83101ec03746ef',
  },
  terminal: {
    file: terminal,
    sha256: '94c858a7c9fe341e00fba101342495a1d35fcd7dcc28f8d097f62bd1dc286453',
  },
}
export async function pilotExamples() {
  const results = await Promise.all(
    Object.values(pilots).map((p) => fetchEvidenceUrl(p.file, p.sha256)),
  )
  return results.flat()
}
