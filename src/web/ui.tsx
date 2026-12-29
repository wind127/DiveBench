import { createContext, useContext, useState, type ReactNode } from 'react'
import { ChartSpline, Monitor } from 'lucide-react'
import {
  ArrowUpRight,
  BookOpen,
  Check,
  Copy,
  Crosshair,
  History,
  Languages,
  ListTree,
  MousePointerClick,
  PanelsTopLeft,
  Route,
  SquareDashedMousePointer,
  Trophy,
  Workflow,
  type LucideIcon,
} from 'lucide-react'
import { type Task, TASK_INFO, type AgentInfo, type StopReason } from '../core/spec'
import pkg from '../../package.json'

export const REPO = 'https://github.com/wind127/DiveBench'
export const INSTALL = 'git clone ' + REPO + '.git\ncd DiveBench\nnpm start'
export function useDeployPrompt() {
  const t = useText()
  return t(
    'Run npm start in ' + REPO + ' and return the verified local URL.',
    '在本机用 npm start 启动 ' + REPO + '，确认榜单文件校验通过并给我网址。',
  )
}
export const CN = createContext(false)
export type Translate = (en: string, zh: string) => string
export function useText(): Translate {
  const zh = useContext(CN)
  return zh ? (_, cn) => cn : (en) => en
}

export function Footer() {
  const t = useText()
  return (
    <footer className="wrap">
      <span>
        DiveBench <span>v{pkg.version}</span>
      </span>
      <span>
        {t(
          'Independent open-source benchmark. Unaffiliated with OpenAI.',
          '独立开源项目，与 OpenAI 无隶属关系。',
        )}
      </span>
      <span className="actions">
        <a href="./THIRD_PARTY_NOTICES.txt" target="_blank" rel="noreferrer">
          {t('Notices', '第三方许可')}
        </a>
        <a href={REPO + '/blob/main/LICENSE'} target="_blank" rel="noreferrer">
          MIT
        </a>
      </span>
    </footer>
  )
}

export const labels: Record<Task, string> = {
  tracking: '动态点击',
  drag: '拖拽归档',
  menu: '多级菜单',
  popup: '突发弹窗',
  sequence: '连续操作',
  redirect: '指令变更',
}
export const goals: Record<Task, string> = {
  tracking: '每轮点击一次发光的黄色目标，忽略空心圆环。',
  drag: '把文件逐一拖入名称相同的文件夹。',
  menu: '按顶部指定的路径依次打开三层菜单。',
  popup: '准备导出，按提示关闭弹窗并保存副本。',
  sequence: '新建请求、选择团队、输入四位代码并提交。',
  redirect: '按最新指令选择收件团队，随时留意变更。',
}
export function taskLabel(k: Task, t: Translate) {
  return t(TASK_INFO[k].title, labels[k])
}
export const taskIcon: Record<Task, LucideIcon> = {
  tracking: MousePointerClick,
  drag: SquareDashedMousePointer,
  menu: ListTree,
  popup: PanelsTopLeft,
  sequence: Workflow,
  redirect: Route,
}
export const fmtMs = (n: number | null | undefined) =>
  n == null ? '—' : Math.round(n).toLocaleString('en-US') + ' ms'
export const seconds = (ms: number | null) => (ms === null ? '—' : (ms / 1000).toFixed(2) + ' s')
export const percent = (n: number) => Number((n * 100).toFixed(1)) + '%'
export const money = (n: number | null) =>
  n === null ? '—' : n === 0 ? '$0.00' : n < 0.000001 ? '< $0.000001' : '$' + Number(n.toFixed(6))
export function reasonLabel(reason: StopReason, t: Translate) {
  return {
    completed: t('Completed', '已完成'),
    cancelled: t('Stopped', '已停止'),
    call_limit: t('Call limit', '调用上限'),
    agent_stopped: t('Agent stopped', 'Agent 停止'),
    lost_focus: t('Tab hidden', '切出窗口'),
    time_limit: t('Timed out', '超时'),
    agent_error: t('Agent error', '代理异常'),
    input_limit: t('Input limit', '操作上限'),
  }[reason]
}
export const agentKind = (agent: AgentInfo, t: Translate) =>
  ({
    vision: t('Visual baseline', '视觉基线'),
    chat: t('Vision model', '视觉模型'),
    http: t('HTTP agent', 'HTTP 代理'),
    openai: 'OpenAI Responses',
    stream: t('Live stream', '实时画面流'),
    desktop: t('Self-reported', '自行标注'),
    human: t('Human', '人工操作'),
  })[agent.kind]
export function Brand() {
  return (
    <a className="brand" href="#/" aria-label="DiveBench">
      <img width="39" height="38" src="./mark.svg" alt="" />
      DiveBench
    </a>
  )
}
function GithubIcon() {
  return (
    <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="currentColor">
      <path d="M12 .8a11.4 11.4 0 0 0-3.6 22.2c.6.1.8-.3.8-.6v-2.2c-3.4.8-4.1-1.4-4.1-1.4-.5-1.4-1.3-1.8-1.3-1.8-1.1-.8.1-.8.1-.8 1.2.1 1.8 1.2 1.8 1.2 1 1.9 2.8 1.4 3.5 1a2.6 2.6 0 0 1 .8-1.6c-2.7-.3-5.5-1.3-5.5-6a4.7 4.7 0 0 1 1.3-3.3A4.3 4.3 0 0 1 6 4.4s1-.4 3.5 1.2a11.4 11.4 0 0 1 6.1 0C18 4 19 4.4 19 4.4a4.6 4.6 0 0 1 .1 3.1 4.9 4.9 0 0 1 1.3 3.4c0 4.6-2.9 5.6-5.6 5.9.5.4.8 1.2.8 2.3v3.3c0 .3.2.7.8.6A11.4 11.4 0 0 0 12 .8Z" />
    </svg>
  )
}
export function Header({ page, toggle }: { page: string; toggle: () => void }) {
  const t = useText()
  const items: [string, string, LucideIcon][] = [
    ['arena', t('Arena', '竞技场'), Crosshair],
    ['desktop', t('Desktop', '桌面套测'), Monitor],
    ['leaderboard', t('Leaderboard', '排行榜'), Trophy],
    ['replays', t('Replays', '轨迹回放'), History],
    ['lab', t('Lab', '实验室'), ChartSpline],
    ['guide', t('Guide', '使用指南'), BookOpen],
  ]
  return (
    <header className="topbar">
      <div className="wrap topinner">
        <Brand />
        <nav aria-label={t('Main navigation', '主导航')}>
          {items.map(([id, name, Icon]) => (
            <a key={id} href={'#/' + id} aria-current={page === id ? 'page' : undefined}>
              <Icon size={17} />
              {name}
            </a>
          ))}
        </nav>
        <div className="head-actions">
          <button
            className="plain"
            onClick={toggle}
            aria-label={t('切换为中文', 'EN · Switch to English')}
          >
            <Languages size={18} />
            {t('中文', 'EN')}
          </button>
          <span className="rule" />
          <a
            className="gh"
            href={REPO}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="GitHub"
          >
            <GithubIcon />
            <span>GitHub</span>
            <ArrowUpRight size={14} />
          </a>
        </div>
      </div>
    </header>
  )
}
export function Heading({
  title,
  sub,
  children,
}: {
  title: string
  sub: ReactNode
  children?: ReactNode
}) {
  return (
    <div className="page-heading">
      <div>
        <h1>{title}</h1>
        <p>{sub}</p>
      </div>
      <div className="actions">{children}</div>
    </div>
  )
}
export function AgentMark({
  name,
  lane = 0,
  size = 38,
}: {
  name: string
  lane?: number
  size?: number
}) {
  return (
    <span
      className={'agent-mark lane' + lane}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 32 32" width={size * 0.65} height={size * 0.65} fill="currentColor">
        {name === 'Vector' ? (
          <path d="M2 5h7l7 12 7-12h7L17.2 27a1.4 1.4 0 0 1-2.4 0L2 5Zm10 0h8l-4 7z" />
        ) : name === 'Pixel' ? (
          <path d="M4 3h10v10H4zM18 3h10v10H18zM4 17h10v11H4zM18 17h6v7h-6z" />
        ) : name === 'Anchor' ? (
          <path
            d="M14 4h4v3h-4zM11 3h10v9h-3v3h6v4h-6v6l8-5v-3l5 3-15 10L1 20l5-3v3l8 5v-6H8v-4h6v-3h-3z"
            fillRule="evenodd"
          />
        ) : (
          <path
            d="M16 1l12 7v15l-12 8-12-8V8L16 1Zm0 5-8 5v10l8 5 8-5V11L16 6Zm0 5 5 3v5l-5 3-5-3v-5Z"
            fillRule="evenodd"
          />
        )}
      </svg>
    </span>
  )
}
export function CopyCode({ value }: { value: string }) {
  const t = useText()
  const [status, setStatus] = useState('')
  return (
    <div className="code">
      <code>{value}</code>
      <button
        className="icon"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value)
            setStatus('ok')
          } catch {
            setStatus('error')
          }
          setTimeout(() => setStatus(''), 2000)
        }}
        aria-label={t('Copy', '复制')}
      >
        {status === 'ok' ? <Check /> : <Copy />}
      </button>
      {status === 'error' && (
        <span role="alert">{t('Select and copy the text above.', '请选中上方文本手动复制。')}</span>
      )}
    </div>
  )
}
export function Warning({ children }: { children: ReactNode }) {
  return (
    <div role="alert" className="warning">
      {children}
    </div>
  )
}
