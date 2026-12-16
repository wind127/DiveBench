import { useRef, useState } from 'react'
import { LoaderCircle, Upload } from 'lucide-react'
import { collection, type Collection, parseEvidence } from '../core/record'
import { commonSuite } from '../core/suites'
import { useText } from './ui'

/** Verify the entire selection before replacing an earlier import. No uploads. */
export function ImportEvidence({
  accept,
  fail,
}: {
  accept: (data: Collection) => void
  fail: (message: string) => void
}) {
  const ref = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const t = useText()
  async function read(files: File[]) {
    if (!files.length) return
    setBusy(true)
    try {
      if (files.reduce((n, f) => n + f.size, 0) > 64 * 1024 * 1024) throw new Error('Too large')
      const sources: Collection[] = []
      let count = 0
      for (const file of files) {
        const source = parseEvidence(await file.text())
        count += source.episodes.length
        if (count > 5000) throw new Error('Too many episodes')
        sources.push(source)
      }
      if (new Set(sources.map((s) => s.suite)).size > 1) {
        fail(
          t(
            'These files declare different suites. Import one condition at a time.',
            '文件的赛道标签不一致，请每次仅导入同一条件下的记录。',
          ),
        )
        return
      }
      fail('')
      accept(
        collection(
          sources.flatMap((s) => s.episodes),
          commonSuite(sources),
        ),
      )
    } catch {
      fail(
        t(
          'Invalid evidence. Select DiveBench v1 JSON files with verifiable scores, up to 64 MiB and 5000 trials in total.',
          '记录无法复算。请使用得分与轨迹一致的 DiveBench v1 JSON 文件，总计不能超过 64 MiB 和 5000 项。',
        ),
      )
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <input
        type="file"
        multiple
        hidden
        accept=".json,application/json"
        ref={ref}
        aria-label={t('Select JSON files', '选择 JSON 文件')}
        onChange={(e) => {
          void read(Array.from(e.target.files ?? []))
          e.target.value = ''
        }}
      />
      <button className="btn" disabled={busy} onClick={() => ref.current?.click()}>
        {busy ? <LoaderCircle className="spin" /> : <Upload />}
        {t('Import JSON', '导入 JSON')}
      </button>
    </>
  )
}
