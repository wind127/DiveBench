<h1 align="center"><img alt="" src="public/mark.svg" width="34"> DiveBench</h1>
<p align="center"><strong>The arena for real-time computer-use agents.</strong></p>
<p align="center">
  <a href="https://wind127.github.io/DiveBench/"><b>▶ 看实测演示</b></a> ·
  <a href="https://wind127.github.io/DiveBench/#/arena">进入竞技场</a> ·
  <a href="https://wind127.github.io/DiveBench/#/desktop">测自己的 Agent</a> ·
  <a href="https://wind127.github.io/DiveBench/#/leaderboard">公开榜单</a> ·
  <a href="docs/RESULTS.zh-CN.md">评测报告</a> ·
  <a href="README.md">English</a> ·
  <strong>简体中文</strong>
</p>

**智能体还在思考，按钮已经移动。它点中了哪里？** 做电脑操控评测时，用 DiveBench 并排回放决策截图和点击瞬间，查清偏差发生在哪一帧。

[![种子 9638 的 11 秒真实对战回放。六组实验中，按首帧操作的控制器命中 4/30，按最新帧操作的控制器命中 17/30。](docs/assets/duel.gif)](https://wind127.github.io/DiveBench/)

**同样面对 30 个移动目标，一边命中 4 个，另一边命中 17 个。** [六组种子的对照实验](https://wind127.github.io/DiveBench/#/replays/stream?agent=First+frame&with=Latest+frame&task=tracking)里，两个控制器都等了 240 毫秒。前者只看首帧，后者持续接收新画面。两边都没能在一轮里打满五个目标。

## 一句话部署

把这句话复制给能操作终端的 Codex 或其他编程 Agent。

```text
在本机用 npm start 启动 https://github.com/wind127/DiveBench，确认榜单文件校验通过并给我网址。
```

也可以自己运行。准备好 Git 和 Node.js 22.12 或更高版本即可，无需 API 密钥和模型权重。

```sh
git clone https://github.com/wind127/DiveBench.git
cd DiveBench
npm start
```

首次启动自动安装锁定版本的依赖、构建网站并打开浏览器。在终端按 Ctrl+C 停止。[下载离线包](OFFLINE.md) · [部署到 Vercel](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fwind127%2FDiveBench) · [安装帮助](docs/SETUP.md#中文)

如只需检查安装，改用 `npm start -- --check`，程序会校验首页和排行榜文件，随后关闭服务，全程不打开浏览器。需要保留服务并自行打开页面时，运行 `npm start -- --no-open`。

终端出现 `DiveBench is ready` 和已校验的文件数后，进入「竞技场」试着点中移动目标。

<p align="center">
  <a href="https://wind127.github.io/DiveBench/"><img src="https://img.shields.io/badge/live-GitHub%20Pages-2b7a4b?style=flat-square" alt="Live Arena"></a>
  <img src="https://img.shields.io/badge/privacy-local--first-007f72?style=flat-square" alt="Local-first">
  <img src="https://img.shields.io/badge/stack-TypeScript%20%7C%20Node.js%2022.12%2B-3265bc?style=flat-square" alt="TypeScript 和 Node.js 22.12+">
  <a href="https://github.com/wind127/DiveBench/releases/tag/v0.1.1"><img src="https://img.shields.io/badge/release-v0.1.1-3265bc?style=flat-square" alt="Release v0.1.1"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-536579?style=flat-square" alt="MIT license"></a>
</p>

## 从一次失误开始

| 想查清的问题 | 打开真实记录 |
| --- | --- |
| 明明找到了目标，为什么点偏了？ | 在[延迟实验室](https://wind127.github.io/DiveBench/#/lab)切换延迟，比较截图与点击生效时的目标位置。 |
| 用户刚改了主意，Agent 还在执行旧指令吗？ | [逐帧检查改派后的第一下点击](https://wind127.github.io/DiveBench/#/lab/interrupt?offset=120&seed=396)，再看[取消旧请求](https://wind127.github.io/DiveBench/#/lab/restart)有没有用。 |
| 为什么菜单总是点错？ | [遮住截图里重复的指令](https://wind127.github.io/DiveBench/#/lab/menu?model=owl&seed=7166)，GUI-Owl 在同一批 12 题上的通过数从 4 变为 12。 |
| 给更多时间有用吗？ | [跳到第一次误点](https://wind127.github.io/DiveBench/#/replays/extended/sequence-3756-extended-canvas-node-wall-0-80-1024-0?agent=Qwen3-VL+2B&task=sequence&at=3838)。在一轮填表任务里，Qwen3-VL 对着同一处空白误点了 249 次。 |
| 返回的动作无法执行怎么办？ | [查看同一批 72 题](https://wind127.github.io/DiveBench/#/lab/conditions?mode=decoder&agent=UI-Venus+1.5+2B)。仅要求 JSON 时 UI-Venus 完成 1 题，限定动作格式后完成 22 题。 |

以上[三款 2B 模型](docs/RESULTS.zh-CN.md#同一台电脑上的三款-2b-视觉模型)均在同一块 GPU 上运行。结果受模型量化、提示词、任务节奏和硬件影响。

[![DiveBench 实时双人对战，画面显示两条操作轨迹以及双方的命中率、进度和响应时间](docs/assets/arena.png)](https://wind127.github.io/DiveBench/#/arena)

## 自己上场

1. 在[竞技场](https://wind127.github.io/DiveBench/#/arena)选择双 Agent 对战或亲自操作。六类任务覆盖移动目标、拖放文件、级联菜单、突发弹窗、连续填表和实时改派。页面支持中英文切换，任务内的英文指令保持一致。
2. 尝试实时改派。运行过程中换一个目标团队，观察 Agent 是否继续执行旧指令。人工改过的场次可以导出和回放，仅供展示。
3. 在[公开榜单](https://wind127.github.io/DiveBench/#/leaderboard)切换赛道，按任务查看成绩，点击本地核验即可下载原始记录、计算摘要并重放输入。导入自己的多个 JSON 文件后，页面会检查两组任务能否公平比较。文件留在当前浏览器中。选定任务筛选条件后还可以导出 CSV，每行对应一次试验。
4. 回放公开记录时，选「此刻的链接」即可分享具体时刻。「决策分析」会标出同一提示下连续五次或更多的重复失误，点击首末两次失误即可检查前后画面。

## 用 Skydive 或其他桌面 Agent 跑完整套任务

在测试机上打开[桌面评测](https://wind127.github.io/DiveBench/#/desktop)，填写实际控制器名称，选好种子和节奏，再把页面给出的操作指令交给 Agent。它会点击开始，依次操作六个任务。过程中保持窗口可见，结束后导出整套 JSON。

要和内置浏览器基线做对照，可以选[固定 36 题](https://wind127.github.io/DiveBench/#/desktop?set=study)。一次启动，按相同的 6 个种子、6 类任务和标准节奏依次运行，含切换约需 8 分钟以内。先导出本次记录，再点「本地对比」，即可查看三组成绩和逐题回放。数据留在浏览器内，不会自动提交到公开榜单。设备、浏览器会话及负载的差异仍可能影响成绩。

[浏览器实测回放](https://wind127.github.io/DiveBench/#/desktop/results)使用 6 个未参与调试的种子，保留了 72 局浏览器操作。30 个移动目标中，直接点击截图位置的策略第一次就命中了 3 个，估计截图延迟并预判位置的策略首次命中 23 个。点选任一落点，可以回看对应时刻。

也可以看编写本项目的 Codex 如何通过[浏览器鼠标和键盘](https://wind127.github.io/DiveBench/#/replays/examples?agent=Codex+browser+pilot)或[交互终端截图](https://wind127.github.io/DiveBench/#/replays/examples?agent=Codex+terminal+pilot)操作六个任务。两次[接入验证](docs/PILOT.md)的种子不同，都不参与排名。

桌面评测只记录任务区域内支持的操作。请使用独立窗口，避免让桌面 Agent 看到其他敏感内容。外部桌面程序的身份、权限、订阅费用和内部推理时间无法由网页独立核验。

DiveBench 是独立开源项目。首版包含本地视觉模型实测、像素策略对照和浏览器自动操作验证，尚无 Skydive 实测成绩。OpenAI Responses 的 computer 工具单独接入，测试使用模拟响应。详见[桌面环境与操作说明](docs/ADAPTERS.md#desktop-controllers-and-skydive)。

## 本地跑一个可复现的对照组

执行过 `npm start` 后，在项目目录另开一个终端。

```sh
node divebench.mjs run --agents vector,pixel --seeds 17,42 --out runs/demo.json
node divebench.mjs verify runs/demo.json --full
node divebench.mjs report runs/demo.json --csv --out runs/demo.csv
```

这次会跑 24 局。打开终端给出的网址，在榜单中导入 `runs/demo.json` 即可逐局回看。CSV 适合进一步分析，回放需要原始 JSON。命令行会保留已有文件，再跑时换一个输出名。意外中断后，用原来的命令加 `--resume` 从已完成的场次继续。

默认内置策略使用虚拟时钟并注入 200 ms 延迟。要测本机实际耗时，使用 `--clock wall --delay 0`。外部模型统一使用真实经过时间。两种时钟、不同输入延迟、不同任务节奏各自分组。

## 接入自己的 Agent

**先跑一个不需要密钥的 HTTP 示例。** 这个 Python 控制器用 Pillow 在截图中找黄色圆盘，只处理移动目标。如果还没运行过 `npm start`，先在仓库根目录执行 `npm ci`。准备好 Python 环境，打开两个终端，均从仓库根目录开始。

在第一个终端启动[本地控制器](examples/agent.py)，等它显示 `http://127.0.0.1:17630/act`。

```sh
python -m pip install Pillow
python examples/agent.py
```

在第二个终端运行一局，再校验刚保存的回放。

```sh
node divebench.mjs run --config examples/http.json --agents remote --tasks tracking --seeds 80 --clock wall --delay 0 --out runs/http.json
node divebench.mjs verify runs/http.json
```

校验通过后，在第一个终端按 Ctrl+C 停止服务。重复试跑时，给两条命令换同一个新文件名。接入自己的服务时，在[配置文件](examples/http.json)里修改 `remote.endpoint`。

| 场景 | 入口 |
| --- | --- |
| 能读图片、使用交互终端的编程 Agent | [运行 `npm run pilot`，逐帧接收任务截图并返回操作](docs/ADAPTERS.md#run-from-a-coding-agents-terminal) |
| 已有 Python 服务 | [HTTP 截图协议（英文）](docs/ADAPTERS.md#http-in-five-minutes) 和[最小示例](examples/agent.py) |
| 决策过程中要接收新画面 | [WebSocket 协议](docs/ADAPTERS.md#websocket-live-frames) 和[连续观察示例](examples/stream.ts) |
| 直接操纵浏览器 | [Playwright 控制器](examples/desktop.ts) |
| 本地视觉模型 | [llama.cpp 版本、模型哈希、启动参数](docs/EXPERIMENTS.md) |
| OpenAI Responses | [配置与调用说明](docs/ADAPTERS.md#openai-responses) |
| 自定义 TypeScript 策略 | [Agent 接口](src/agents/protocol.ts) 和[像素策略源码](src/agents/vision.ts) |

外部模型接入实时对战时，先启动所选服务，再执行 `npm run build` 和 `node --import tsx node/server.ts --config examples/http.json`。将配置文件换成自己的版本。密钥留在服务端环境变量中。使用付费 API 前请确认模型、价格和调用上限，超时请求也可能产生费用。

## 怎么读分数

- **完成率和进度**分别回答整项任务是否完成、关键步骤做对了多少。
- **操作准确率和执行速度**统计正确尝试的比例、每秒新增正确步骤数和成功用时。
- **感知响应**从屏幕出现新提示计到首次正确操作，包含观察、推理、传输和执行时间。延迟分位数只统计有响应的提示，需同时看响应覆盖率。
- **中断处理**单独统计弹窗和改派。漏掉的提示保留在分母里，未响应的计时项得零分。
- **成本**单列输入输出 token 和估算 API 费用。未获得价格或用量时保留未知值。本地模型的零 API 费不包含设备和电费。

[评分协议](docs/PROTOCOL.md)给出了时间边界、公式、计算示例和按种子配对的置信区间。可用以下命令从发布数据复算。Python 核验脚本只用标准库，要求 Python 3.10 或更高版本。

```sh
npm run board:check
npm run study:check
npm run interrupt:check
npm run desktop:check
npm run menu:check
npm run restart:check
npm run results:check
python experiments/test_audit.py
python experiments/audit.py
```

如需提交新结果，请保留所有失败记录，按[贡献说明](CONTRIBUTING.md)提供环境与控制器版本。完整回归测试使用 `npm run check`。没有可用浏览器时先执行 `npx playwright install chromium`。

[MIT 许可](LICENSE) · [引用信息](CITATION.cff) · [第三方声明](public/THIRD_PARTY_NOTICES.txt)
