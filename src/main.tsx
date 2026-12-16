import './web/no-eval'
import { lazy, Suspense, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Home } from './web/Home'
import { CN, Header, REPO } from './web/ui'
import { type Board, loadBoard, put, type Race, read } from './web/data'
import { collection, type Collection } from './core/record'
import './web/style.css'
import './web/details.css'
import './web/mobile.css'
import './web/desktop.css'
import './web/lab.css'
import './web/interrupt.css'
import './web/timing.css'
import './web/menu-study.css'

const Arena = lazy(() => import('./web/Arena').then((m) => ({ default: m.Arena })))
const Leaderboard = lazy(() => import('./web/Board').then((m) => ({ default: m.Leaderboard })))
const Replays = lazy(() => import('./web/Replays').then((m) => ({ default: m.Replays })))
const Guide = lazy(() => import('./web/Guide').then((m) => ({ default: m.Guide })))
const Desktop = lazy(() => import('./web/Desktop').then((m) => ({ default: m.Desktop })))
const Lab = lazy(() => import('./web/Lab').then((m) => ({ default: m.Lab })))
const Intervention = lazy(() =>
  import('./web/Intervention').then((m) => ({ default: m.Intervention })),
)
const RestartLab = lazy(() => import('./web/RestartLab').then((m) => ({ default: m.RestartLab })))
const MenuLab = lazy(() => import('./web/MenuLab').then((m) => ({ default: m.MenuLab })))
const Conditions = lazy(() => import('./web/Conditions'))
const DesktopResults = lazy(() => import('./web/DesktopResults'))

// Let the board request overlap local font loading. Canvas text needs its
// exact font metrics before the first draw and template training.
const initialBoard = loadBoard().catch(() => undefined)
const taskFonts = Promise.allSettled([
  document.fonts.load('700 20px DiveSans'),
  document.fonts.load('600 16px Plex'),
])
function language() {
  try {
    return (localStorage.getItem('divebench-language') ?? navigator.language).startsWith('zh')
  } catch {
    return false
  }
}
function decode(s: string | undefined) {
  try {
    return s && decodeURIComponent(s)
  } catch {
    return undefined
  }
}
function App() {
  const [zh, setZh] = useState(language)
  const [hash, setHash] = useState(location.hash)
  const [history, setHistory] = useState(read)
  const [imported, setImported] = useState<Collection>(() => collection([]))
  const [board, setBoard] = useState<Board>()
  const [error, setError] = useState(false)
  const [fontsReady, setFontsReady] = useState(false)
  const [route, query] = hash.replace(/^#\/?/, '').split('?')
  const [path, id, item] = route!.split('/')
  const page =
    path && ['arena', 'leaderboard', 'replays', 'guide', 'desktop', 'lab'].includes(path)
      ? path
      : 'home'
  const params = new URLSearchParams(query)
  useEffect(() => {
    const navigate = () => {
      setHash(location.hash)
      window.scrollTo({ top: 0, behavior: 'instant' })
    }
    window.addEventListener('hashchange', navigate)
    void initialBoard.then((value) => (value ? setBoard(value) : setError(true)))
    void taskFonts.then(() => setFontsReady(true))
    return () => window.removeEventListener('hashchange', navigate)
  }, [])
  useEffect(() => {
    document.documentElement.lang = zh ? 'zh-CN' : 'en'
    const name = document.querySelector('.topbar nav [aria-current="page"]')?.textContent ?? 'Arena'
    document.title =
      'DiveBench · ' + (page === 'home' ? 'The arena for real-time computer-use agents.' : name)
  }, [zh, page])
  function toggle() {
    try {
      localStorage.setItem('divebench-language', zh ? 'en' : 'zh')
    } catch {}
    setZh(!zh)
  }
  const save = (r: Race | Race[]) => {
    const { rows, stored } = put(r, history)
    setHistory(rows)
    return stored
  }
  return (
    <CN.Provider value={zh}>
      <Header page={page} toggle={toggle} />
      <main className={'wrap' + (page === 'home' ? ' home-main' : '')}>
        <Suspense
          fallback={
            <p className="route-load" role="status">
              {zh ? '加载中…' : 'Loading…'}
            </p>
          }
        >
          {page === 'home' ? (
            <Home board={board} error={error} fontsReady={fontsReady} />
          ) : !fontsReady && page !== 'guide' ? (
            <p className="route-load" role="status">
              {zh ? '正在加载任务字体…' : 'Loading task fonts…'}
            </p>
          ) : page === 'arena' ? (
            <Arena
              key={hash}
              taskParam={params.get('task')}
              save={save}
              board={board}
              boardError={error}
            />
          ) : page === 'desktop' && id === 'results' ? (
            <Suspense
              fallback={
                <p role="status">{zh ? '正在核验桌面记录…' : 'Checking desktop evidence…'}</p>
              }
            >
              <DesktopResults key={hash} params={params} />
            </Suspense>
          ) : page === 'desktop' ? (
            <Desktop key={hash} save={save} params={params} setImported={setImported} />
          ) : page === 'lab' && id === 'conditions' ? (
            <Suspense
              fallback={<p role="status">{zh ? '正在加载对照实验…' : 'Loading comparison…'}</p>}
            >
              <Conditions key={hash} board={board} error={error} params={params} />
            </Suspense>
          ) : page === 'lab' ? (
            id === 'restart' ? (
              <RestartLab key={hash} params={params} />
            ) : id === 'menu' ? (
              <MenuLab key={hash} params={params} />
            ) : id === 'interrupt' ? (
              <Intervention key={hash} params={params} />
            ) : (
              <Lab key={hash} params={params} />
            )
          ) : page === 'leaderboard' ? (
            <Leaderboard
              key={id}
              board={board}
              error={error}
              id={id}
              initialName={decode(item)}
              imported={imported}
              setImported={setImported}
            />
          ) : page === 'replays' ? (
            <Replays
              board={board}
              boardError={error}
              history={history}
              id={id}
              match={item}
              params={params}
              imported={imported}
              setImported={setImported}
            />
          ) : (
            <Guide part={id} />
          )}
        </Suspense>
      </main>
      <footer className="wrap">
        <span>
          DiveBench <span>v0.1.0</span>
        </span>
        <span>
          {zh
            ? '独立开源项目，与 OpenAI 无隶属关系。'
            : 'Independent open-source benchmark. Unaffiliated with OpenAI.'}
        </span>
        <span className="actions">
          <a href="./THIRD_PARTY_NOTICES.txt" target="_blank" rel="noreferrer">
            {zh ? '第三方许可' : 'Notices'}
          </a>
          <a href={REPO + '/blob/main/LICENSE'} target="_blank" rel="noreferrer">
            MIT
          </a>
        </span>
      </footer>
    </CN.Provider>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
