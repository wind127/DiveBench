import manifest from '../../experiments/desktop/index.json'
import bytesUrl from '../../experiments/desktop/holdout.json?url'
import { desktopStudy } from '../core/desktop'
import { identical } from '../core/record'
import { VERSION } from '../core/spec'
import { fetchEvidenceUrl } from './data'

export { bytesUrl }
export async function desktopEvidence() {
  const episodes = await fetchEvidenceUrl(bytesUrl, manifest.sha256)
  const study = desktopStudy(episodes)
  if (!identical(manifest, { protocol: VERSION, sha256: manifest.sha256, ...study.summary }))
    throw new Error('Different desktop outcomes')
  return { episodes, study }
}
