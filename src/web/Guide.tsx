import { ArrowRight, ExternalLink } from 'lucide-react'
import { TASK_INFO, TASKS } from '../core/spec'
import {
  CopyCode,
  goals,
  Heading,
  INSTALL,
  REPO,
  useDeployPrompt,
  taskIcon,
  taskLabel,
  useText,
} from './ui'

const prompt =
  'Click Start match. Work only inside the DiveBench task screen. Follow the instruction in the top bar and any updates. Stop when the match ends.'
export function Guide({ part }: { part?: string }) {
  const t = useText()
  const deployPrompt = useDeployPrompt()
  const topics = [
    ['start', t('Quick start', '快速开始')],
    ['desktop', t('Skydive & desktop', 'Skydive 与桌面端')],
    ['tasks', t('Six tasks', '六类任务')],
    ['agents', t('Connect an agent', '接入 Agent')],
    ['scoring', t('Scoring', '评分方法')],
    ['reproduce', t('Reproducibility', '复现与核查')],
  ]
  const current = topics.some(([id]) => id === part) ? part : 'start'
  const currentIndex = topics.findIndex(([id]) => id === current)
  const next = topics[currentIndex + 1]
  const formula = [
    [
      t('Completion', '完整完成'),
      50,
      t('Earned only when every required step succeeds.', '完成全部必需步骤才能获得。'),
    ],
    [
      t('Progress', '进度'),
      15,
      t(
        'Unique required steps completed divided by required steps.',
        '完成的必要步骤数除以总步骤数。',
      ),
    ],
    [
      t('Accuracy', '准确率'),
      10,
      t('Fraction of correct attempts multiplied by progress.', '正确尝试占比乘以进度。'),
    ],
    [
      t('Speed', '速度'),
      10,
      t(
        'Remaining time after the final compulsory wait, for successes only.',
        '仅成功样本计分，扣除必需等待后计算剩余时间占比。',
      ),
    ],
    [
      t('Response', '响应'),
      15,
      t(
        'Credit decreases linearly to zero at 1.5 s, or 7.5 s on Extended. Five points are reserved for interruptions when present.',
        '响应越慢，得分线性下降。标准模式 1.5 秒、延长模式 7.5 秒后为零。有中断时将其中 5 分专门用于中断响应。',
      ),
    ],
  ] as const
  return (
    <>
      <Heading
        title={t('Field guide', '使用指南')}
        sub={t(
          'Run a match, connect a controller or audit a result.',
          '运行比赛、接入控制器并核查评测结果。',
        )}
      >
        <a className="btn" href={REPO} target="_blank" rel="noreferrer">
          {t('Source code', '源代码')}
          <ExternalLink />
        </a>
      </Heading>
      <div className="guide">
        <nav>
          {topics.map(([id, label]) => (
            <a href={'#/guide/' + id} key={id} aria-current={current === id ? 'page' : undefined}>
              {label}
            </a>
          ))}
        </nav>
        <article className="panel prose">
          <h2>{topics[currentIndex]?.[1]}</h2>
          {current === 'start' && (
            <>
              <p>
                {t(
                  'Choose a task in the arena, select two agents and start the match. Both see the same seeded course on independent 960 × 540 screens. Switch viewpoints when their screens diverge.',
                  '在竞技场选择一项任务和两个 Agent，点击开始。两者使用同一个随机种子，分别在独立的 960 × 540 画面上操作。两块画面出现差异时可以切换视角。',
                )}
              </p>
              <a href="#/arena" className="link">
                {t('Try the arena', '试用竞技场')}
                <ArrowRight size={16} />
              </a>
              <h3>{t('Try an interruption', '试试中途改指令')}</h3>
              <p>
                {t(
                  'Choose Live instructions. Once the match starts, change the destination below the viewport. You can see if an action based on the old instruction arrives too late. Manual changes make the result exhibition-only.',
                  '选择「指令变更」，开始后在画面下方更改目的地。观察先前指令下的操作是否在变更后才执行。含手动变更的记录只作展示。',
                )}
              </p>
              <a href="#/lab/interrupt" className="link">
                {t('Inspect a change during a decision', '查看决策中的改派实验')}
                <ArrowRight size={16} />
              </a>
              <p>
                <a href="#/lab/restart" className="link">
                  {t(
                    'Compare cancellation strategies on three vision models',
                    '对照三款视觉模型的请求取消策略',
                  )}
                  <ArrowRight size={16} />
                </a>
              </p>
              <h3>{t('Paste one line into Codex', '复制给 Codex，一句话部署')}</h3>
              <CopyCode value={deployPrompt} />
              <p>
                {t(
                  'Or use Git and Node.js 22.12+. The first run installs dependencies and opens the local site.',
                  '也可以使用 Git 和 Node.js 22.12+，首次启动自动安装依赖并打开本地站点。',
                )}
              </p>
              <CopyCode value={INSTALL} />
              <p>
                {t(
                  'Run a benchmark in another terminal from the project folder.',
                  '在项目目录另开一个终端，运行一次配对评测。',
                )}
              </p>
              <CopyCode value="node divebench.mjs run --agents vector,pixel --seeds 17,42 --out runs/demo.json" />
              <p>
                {t(
                  'The included pilots use screenshot template matching. Vector predicts motion, Pixel reacts to one frame, and Anchor deliberately ignores rerouting. Their delays are configurable.',
                  '内置基线通过截图匹配文字。Vector 预测运动，Pixel 只看当前帧，Anchor 刻意忽略路线变更。可单独设置附加延迟。',
                )}
              </p>
            </>
          )}
          {current === 'desktop' && (
            <>
              <p>
                <a href="#/desktop" className="btn primary">
                  {t('Open the six-task suite', '进入六项桌面套测')}
                  <ArrowRight />
                </a>
              </p>
              <p>
                {t(
                  'For a full run, use the controller prompt on the suite page. Tasks advance automatically. To test one task, follow the steps below.',
                  '完整评测请使用套测页的提示词，任务会自动切换。也可以按下方步骤单独测试一项。',
                )}
              </p>
              <p>
                {t(
                  'For Skydive on a supported Mac or any desktop controller, use Desktop agent mode. Type the actual controller name and choose a task. Select Extended for a fivefold time budget.',
                  '在支持 Skydive 的 Mac 或其他桌面控制器上选择「桌面 Agent」。填入实际使用的控制器名称，选择任务。延长模式提供五倍时间。',
                )}
              </p>
              <p>
                <a className="link" href="#/desktop?set=study">
                  {t('Match all 36 browser study cases', '跑完与浏览器实测一致的 36 题')}
                  <ArrowRight size={16} />
                </a>
              </p>
              <p>
                {t(
                  'Keep the browser visible. Close unrelated windows and ask the controller to start the match with this instruction.',
                  '保持浏览器可见，关闭无关窗口。可向控制器提供下面的指令，让它启动比赛。',
                )}
              </p>
              <CopyCode value={prompt} />
              <p>
                {t(
                  'This measures pointer and keyboard input inside the task viewport. It cannot identify the controller or measure internal perception, microphone activity or subscription usage. Desktop results are self-reported and kept separate.',
                  '此模式只记录任务区内的指针和键盘操作，无法识别控制器身份，也无法测量内部感知、麦克风活动和订阅用量。此类结果单独标为自行申报。',
                )}
              </p>
              <a
                className="link"
                href="https://help.openai.com/en/articles/20001745-using-skydive-on-your-mac"
                target="_blank"
                rel="noreferrer"
              >
                {t('Official Skydive guide', 'Skydive 官方说明')}
                <ExternalLink size={15} />
              </a>
            </>
          )}
          {current === 'tasks' && (
            <div className="guide-tasks">
              {TASKS.map((k) => {
                const Icon = taskIcon[k]
                return (
                  <div key={k}>
                    <Icon size={22} />
                    <div>
                      <h3>
                        {taskLabel(k, t)} · {TASK_INFO[k].limit / 1000} s
                      </h3>
                      <p>{t(TASK_INFO[k].goal, goals[k])}</p>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
          {current === 'agents' && (
            <>
              <p>
                {t(
                  'Connect HTTP or WebSocket agents, OpenAI Responses computer actions and compatible vision chat endpoints. The runner sends task images, instructions and session data. Hosted matches use local pilots.',
                  '运行器支持 HTTP 和 WebSocket Agent、OpenAI Responses 电脑操作工具与兼容的视觉对话接口。只发送任务画面、指令和会话数据。公开站点使用本地基线。',
                )}
              </p>
              <h3>{t('Test a coding agent without an API', '不用 API，直接测试编程 Agent')}</h3>
              <p>
                {t(
                  'After installation, give an agent with a terminal and image viewer this prompt. The wall clock includes the time to open each image.',
                  '安装后，把下面这句话交给能使用交互终端和查看图片的 Agent。计时包含打开截图的时间。',
                )}
              </p>
              <CopyCode
                value={t(
                  'Run npm run pilot in an interactive terminal. Read each new FRAME image, reply to that ID with one line of DiveBench actions and report the final score. Use only the images and their instructions.',
                  '在交互终端运行 npm run pilot，只看每个 FRAME 的截图和指令，用对应 id 回复单行 JSON 动作。跑完六项后报告成绩。',
                )}
              />
              <a
                className="link"
                href={REPO + '/blob/main/docs/ADAPTERS.md#run-from-a-coding-agents-terminal'}
              >
                {t('Action examples', '操作格式示例')}
                <ArrowRight size={16} />
              </a>
              <p>
                <a className="link" href="#/replays/examples?agent=Codex+terminal+pilot">
                  {t('Inspect a terminal agent’s six tasks', '查看终端 Agent 的六项联调回放')}
                  <ArrowRight size={16} />
                </a>
              </p>
              <h3>{t('Try continuous frames', '体验连续画面输入')}</h3>
              <p>
                {t(
                  'A streaming agent can see new instructions while deciding. Start the sample controllers and use a second terminal for the run.',
                  '流式 Agent 在决策期间仍能看到新指令。启动示例控制器后，另开一个终端运行测试。',
                )}
              </p>
              <CopyCode value={'npm run example:stream'} />
              <CopyCode
                value={
                  'node divebench.mjs run --config examples/stream.json --agents first,latest --tasks tracking,redirect --seeds 396 --delay 0'
                }
              />
              <h3>{t('Run the example HTTP agent', '运行 HTTP 示例')}</h3>
              <CopyCode value={'python -m pip install Pillow\npython examples/agent.py'} />
              <p>
                {t(
                  'In a second terminal, run a test or open the local arena.',
                  '另开一个终端运行测试，或启动本地竞技场。',
                )}
              </p>
              <CopyCode
                value={
                  'node divebench.mjs run --config examples/http.json --agents remote --tasks tracking --delay 0\nnpm run build\nnode --import tsx node/server.ts --config examples/http.json'
                }
              />
              <p>
                {t(
                  'For providers that charge by use, configure credentials in server environment variables and set a call limit. Token prices are optional. Without them, cost stays unknown.',
                  '按量付费的服务请在服务器环境变量中配置密钥，并设置调用上限。未提供价格时费用显示为未知。',
                )}
              </p>
              <a
                className="link"
                href={REPO + '/blob/main/docs/ADAPTERS.md'}
                target="_blank"
                rel="noreferrer"
              >
                {t('Adapter contract', '接入协议')}
                <ExternalLink size={15} />
              </a>
            </>
          )}
          {current === 'scoring' && (
            <>
              <p>
                {t(
                  'Each trial is worth 100 points. The total is the arithmetic mean across the same task and seed pairs. Unanswered cues earn zero timing credit.',
                  '每次测试满分 100 分。总分取相同任务与种子组合的算术平均。未响应的提示无法取得时效分。',
                )}
              </p>
              <dl className="rubric">
                {formula.map(([label, n, detail]) => (
                  <div key={label}>
                    <dt>
                      {label} · {n}
                    </dt>
                    <dd>{detail}</dd>
                  </div>
                ))}
              </dl>
              <p>
                {t(
                  'Response is an observable proxy for perception, measured from a new cue to the first correct action. It includes capture, inference, transport and execution. Read the median alongside the number of answered cues. Cost is reported separately.',
                  '响应延迟是感知的外部代理指标，从提示出现计至首次正确动作，包含截图、推理、传输和执行。请同时查看中位数与响应覆盖率。成本单独报告。',
                )}
              </p>
              <p>
                {t(
                  'The response breakdown uses only inputs linked to a frame from the active cue. It shows the wait for that frame, time to return a decision and time to deliver the input. Correct guesses based on an earlier frame are counted separately.',
                  '耗时分解只统计能关联到本轮截图的正确响应，分别显示等待这张截图、返回决策、交付操作的时间。依据更早画面碰巧点对的动作单独列出。',
                )}
              </p>
              <a
                className="link"
                href={REPO + '/blob/main/docs/PROTOCOL.md'}
                target="_blank"
                rel="noreferrer"
              >
                {t('Full protocol', '完整评测协议')}
                <ExternalLink size={15} />
              </a>
            </>
          )}
          {current === 'reproduce' && (
            <>
              <p>
                {t(
                  'Download the JSON traces, select Verify locally or use the CLI. The replay engine reconstructs each task, checks delivery times and compares reported scores.',
                  '下载 JSON 轨迹，在浏览器点击「本地复算」或使用命令行。系统会重建每个任务、检查操作时间并复算得分。',
                )}
              </p>
              <CopyCode
                value={
                  'node divebench.mjs verify runs/demo.json --full\nnode divebench.mjs report runs/demo.json --csv --out runs/demo.csv'
                }
              />
              <p>
                {t(
                  'Virtual time makes a fixed policy repeatable. Wall time includes real computation and can vary by machine. Public results use matched settings within each track. Confidence intervals resample whole seeds.',
                  '固定策略可在模拟时钟下重复运行。真实时钟包含实际计算时间，会随机器变化。每条公开赛道使用相同的评测配置，置信区间按完整种子重采样。',
                )}
              </p>
              <a
                className="link"
                href={REPO + '/blob/main/docs/RESULTS.md'}
                target="_blank"
                rel="noreferrer"
              >
                {t('Read the evaluation report', '评测报告')}
                <ExternalLink size={15} />
              </a>
            </>
          )}
          {next && (
            <a className="next-topic link" href={'#/guide/' + next[0]}>
              {next[1]} <ArrowRight size={16} />
            </a>
          )}
        </article>
      </div>
    </>
  )
}
