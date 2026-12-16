import { useState } from 'react'
import { Timer } from 'lucide-react'
import type { Timing } from '../core/timing'
import { fmtMs, useText } from './ui'

export function ResponseTiming({ timing }: { timing: Timing }) {
  const t = useText()
  const [onlyChanges, filter] = useState(false)
  const changes = onlyChanges && timing.interruptions.expected > 0
  const s = changes ? timing.interruptions : timing.all
  const columns = [
    { title: t('Cue to selected frame', '提示到选用截图'), value: s.toFrameMean },
    { title: t('Frame to reply', '截图到决策返回'), value: s.fromFrameMean },
    { title: t('Reply to input', '返回到操作生效'), value: s.deliveryMean },
  ]
  return (
    <section className="response-time">
      <div className="response-title">
        <h3>
          <Timer size={17} />
          {t('Response timing', '响应耗时分解')}
        </h3>
        {!!timing.interruptions.expected && (
          <div
            className="segments"
            role="group"
            aria-label={t('Response population', '响应统计范围')}
          >
            <button aria-pressed={!changes} onClick={() => filter(false)}>
              {t('All cues', '全部提示')}
            </button>
            <button aria-pressed={changes} onClick={() => filter(true)}>
              {t('Interruptions', '仅中断')}
            </button>
          </div>
        )}
      </div>
      <div className="response-values">
        <div className="response-lag">
          <div>
            <span>{t('First capture p50', '首次采集 p50')}</span>
            <strong>{fmtMs(s.firstCaptureP50)}</strong>
          </div>
          <p>
            {t('Capture logged for', '有截图记录的提示')} {s.observed} / {s.expected}{' '}
            {t('cues', '次')}
          </p>
          <p>
            {t('First correct action for', '有正确响应的提示')} {s.answered} / {s.expected}{' '}
            {t('cues', '次')}
          </p>
        </div>
        {s.linked ? (
          <div className="time-split">
            <div className="split-total">
              <b>{t('Mean time to first correct input', '到首次正确操作的平均用时')}</b>
              <strong>{fmtMs(s.linkedResponseMean)}</strong>
            </div>
            <div className="split-track" aria-hidden="true">
              {columns.map(({ value }, i) => (
                <i
                  key={i}
                  className={'part-' + i}
                  style={{
                    width: ((value ?? 0) / Math.max(1, s.linkedResponseMean ?? 0)) * 100 + '%',
                  }}
                />
              ))}
            </div>
            <div className="split-keys">
              {columns.map(({ title, value }, i) => (
                <span key={i}>
                  <i className={'part-' + i} />
                  {title} <b>{fmtMs(value)}</b>
                </span>
              ))}
            </div>
          </div>
        ) : (
          <p>
            {t(
              'No correct response could be linked to a frame captured under the active cue.',
              '没有可关联到本轮画面的正确响应。',
            )}
          </p>
        )}
      </div>
      <p>
        {t(
          'First capture is the earliest logged frame under a cue. The split averages',
          '首次采集指提示生效后记录的第一帧。耗时按',
        )}{' '}
        {s.linked}{' '}
        {t(
          'responses linked to a frame from that cue. Time to the selected frame includes earlier attempts. Internal perception is unobserved.',
          '次能关联到当轮截图的正确响应取均值，到选用截图的时间包含之前的尝试。无法直接观测模型内部感知耗时。',
        )}{' '}
        {s.prior > 0 && (
          <>
            {s.prior}{' '}
            {t(
              'correct responses used earlier frames and are excluded from the split.',
              '次正确响应使用了提示前的旧画面，未计入分解。',
            )}
          </>
        )}
      </p>
    </section>
  )
}
