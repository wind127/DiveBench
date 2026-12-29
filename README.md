<h1 align="center"><img alt="" src="public/mark.svg" width="34"> DiveBench</h1>
<p align="center"><strong>The arena for real-time computer-use agents.</strong></p>
<p align="center">
  <a href="https://wind127.github.io/DiveBench/"><b>▶ Watch the demo</b></a> ·
  <a href="https://wind127.github.io/DiveBench/#/arena">Open arena</a> ·
  <a href="https://wind127.github.io/DiveBench/#/desktop">Test your agent</a> ·
  <a href="https://wind127.github.io/DiveBench/#/leaderboard">Leaderboard</a> ·
  <a href="docs/RESULTS.md">Report</a> ·
  <strong>English</strong> ·
  <a href="README.zh-CN.md">简体中文</a>
</p>

**The button moved while your agent was thinking. Where did it click?** DiveBench lets computer-use researchers replay the frame an agent saw beside the frame it actually clicked.

[![Replay of a measured 11-second duel on seed 9638. Across six seeds, acting on the first frame hit 4 of 30 targets. Acting on the latest hit 17.](docs/assets/duel.gif)](https://wind127.github.io/DiveBench/)

**4 hits vs. 17 out of 30 moving targets.** In the [six-seed replay](https://wind127.github.io/DiveBench/#/replays/stream?agent=First+frame&with=Latest+frame&task=tracking), both controllers waited 240 ms. One used the first frame and the other kept reading fresh frames. Neither cleared all five targets in a round.

## Run locally

**Paste one line into Codex** or another coding agent with terminal access.

```text
Run npm start in https://github.com/wind127/DiveBench and return the verified local URL.
```

The startup check verifies the homepage and leaderboard file hashes before printing the local URL.

**Or run it yourself** with Git and Node.js 22.12+. No API key or model download needed.

```sh
git clone https://github.com/wind127/DiveBench.git
cd DiveBench
npm start
```

The first launch installs the locked dependencies, builds the site and opens a local browser tab. Stop with Ctrl+C. [Download the offline version](OFFLINE.md) · [Deploy on Vercel](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fwind127%2FDiveBench) · [Setup help](docs/SETUP.md)

For a one-time check without opening a browser, run `npm start -- --check` instead. It verifies the homepage and leaderboard files, then shuts down the server. Use `npm start -- --no-open` to keep the server running without opening a tab.

Look for `DiveBench is ready` and the verified file count. Open **Arena** to try a moving target yourself.

<p align="center">
  <a href="https://wind127.github.io/DiveBench/"><img src="https://img.shields.io/badge/live-GitHub%20Pages-2b7a4b?style=flat-square" alt="Live Arena"></a>
  <img src="https://img.shields.io/badge/privacy-local--first-007f72?style=flat-square" alt="Local-first">
  <img src="https://img.shields.io/badge/stack-TypeScript%20%7C%20Node.js%2022.12%2B-3265bc?style=flat-square" alt="TypeScript and Node.js 22.12+">
  <a href="https://github.com/wind127/DiveBench/releases/tag/v0.1.1"><img src="https://img.shields.io/badge/release-v0.1.1-3265bc?style=flat-square" alt="Release v0.1.1"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-536579?style=flat-square" alt="MIT license"></a>
</p>

## Pick a failure to investigate

| What went wrong? | Try this |
| --- | --- |
| A click missed even though the agent found the target. | [Vary the delay](https://wind127.github.io/DiveBench/#/lab) and compare the observed screen with the screen at input. |
| The agent kept going after the user changed the destination. | [Interrupt a decision](https://wind127.github.io/DiveBench/#/lab/interrupt?offset=120&seed=396) and check which frame informed its next click. |
| A model kept clicking the wrong spot in a menu. | [Hide the duplicate instruction](https://wind127.github.io/DiveBench/#/lab/menu?model=owl&seed=7166). GUI-Owl went from 4 to 12 completed menus on 12 paired trials. |
| More time led to more mistakes. | [Jump to the first of 249 repeated misses](https://wind127.github.io/DiveBench/#/replays/extended/sequence-3756-extended-canvas-node-wall-0-80-1024-0?agent=Qwen3-VL+2B&task=sequence&at=3838) on a single Qwen3-VL form. |
| The model returned unusable actions. | [Compare the same 72 cases](https://wind127.github.io/DiveBench/#/lab/conditions?mode=decoder&agent=UI-Venus+1.5+2B). UI-Venus completed 1 with JSON alone and 22 with an action schema. |

The [three 2B models](docs/RESULTS.md#three-local-vision-models-under-time-pressure) ran locally on one GPU. These examples describe specific tasks and controller settings.

[![A live DiveBench match with two cursor paths and real-time accuracy, response time and progress](docs/assets/arena.png)](https://wind127.github.io/DiveBench/#/arena)

[**Run a duel**](https://wind127.github.io/DiveBench/#/arena) or take control yourself. Change a live instruction in the middle of a match. [**Test Skydive or another desktop controller**](https://wind127.github.io/DiveBench/#/desktop) on six tasks or the [36-case plan](https://wind127.github.io/DiveBench/#/desktop?set=study). [**Inspect the public leaderboard**](https://wind127.github.io/DiveBench/#/leaderboard), verify the evidence in your browser or import runs and export CSV locally.

Watch a coding agent try the suite using [the browser](https://wind127.github.io/DiveBench/#/replays/examples?agent=Codex+browser+pilot) or [a terminal](https://wind127.github.io/DiveBench/#/replays/examples?agent=Codex+terminal+pilot). The agent that built the benchmark ran these [integration checks](docs/PILOT.md) on different seeds. Both are unranked.

DiveBench is an independent project. The release includes local vision model measurements and reference policies. It makes no performance claim about Skydive. The OpenAI Responses computer tool has a separate connector with simulated API tests. [Integration boundaries](docs/ADAPTERS.md).

## Run a paired benchmark

Once the dependencies are installed, use a second terminal in the project folder.

```sh
node divebench.mjs run --agents vector,pixel --seeds 17,42 --out runs/demo.json
node divebench.mjs verify runs/demo.json --full
node divebench.mjs report runs/demo.json --json
```

This runs 24 episodes, six tasks per agent and seed. The default reference clock is virtual, with 200 ms of input delay. Use `--clock wall --delay 0` for measured elapsed time. Add `--resume` to the original run command after interruption. Existing final files are preserved.

## What the suite measures

| Task | Test | Diagnostic |
| --- | --- | --- |
| Moving targets | Hit a moving disk in each of five waves | Hits per wave and frame age at input |
| Drag & drop | File three items into moving destinations | Press, path and release timing |
| Nested menus | Traverse a shuffled three-level path | Wrong branches and recovery |
| Pop-up recovery | Finish an export interrupted by a blocking dialog | Dialog response and blocked clicks |
| Action sequence | Create a request, select a team, type a code and submit | Correct steps per second and input accuracy |
| Live instructions | Follow a route that changes twice | Missed changes and actions on a previous instruction |

The score combines completion, distinct progress, accuracy, speed and response credit. The board separately reports decision time, response coverage, interruption handling, tokens and estimated API charges. Response time measures a visible cue through the first newly correct action. It includes perception, scheduling and execution. Missing responses earn zero timing credit. The [response breakdown](docs/PROTOCOL.md#response-attribution) separates time to the selected screenshot, time from screenshot to reply and input delivery. [Scoring details and a worked example](docs/PROTOCOL.md#scoring).

## Connect a controller

| Interface | Start here |
| --- | --- |
| Desktop, including Skydive | [Setup, prompt and export](docs/ADAPTERS.md#desktop-controllers-and-skydive) · [Playwright controller](examples/desktop.ts) |
| Coding agent with a terminal and image viewer | [`npm run pilot`](docs/ADAPTERS.md#run-from-a-coding-agents-terminal) · [Example](examples/terminal.ts) |
| HTTP, any language | [Python screenshot agent](examples/agent.py) · [HTTP guide](docs/ADAPTERS.md#http-in-five-minutes) |
| WebSocket | [Continuous frame example](examples/stream.ts) · [Frame selection](docs/ADAPTERS.md#websocket-live-frames) |
| OpenAI Responses | [Computer tool configuration](examples/openai.json) · [Setup and charges](docs/ADAPTERS.md#openai-responses) |
| Vision chat | [Local llama.cpp example](examples/qwen-schema.json) · [Model recipes](docs/EXPERIMENTS.md#repeat-the-local-vision-model-runs) |
| TypeScript | [Agent contract](src/agents/protocol.ts) · [Reference implementations](src/agents/vision.ts) |

To use an external controller in the live arena, run `npm run build` and `node --import tsx node/server.ts --config examples/http.json` after starting the [example endpoint](docs/ADAPTERS.md#http-in-five-minutes). Keep API keys in server environment variables. Review each configured endpoint before sending task screenshots. Metered providers may charge for calls that time out.

## Reproduce or submit a result

The five public tracks separate two decoder conditions, an extended pace, a streaming comparison and deterministic controls. The [published manifest](public/data/board.json) identifies every file by SHA-256. The [latency study](public/data/latency/index.json) varies delivery delay across 11 conditions. Hardware, adapter versions, seed generation, complete traces and limitations are documented in the [experiment recipe](docs/EXPERIMENTS.md) and [results](docs/RESULTS.md).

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
node divebench.mjs report public/data/realtime.json --suite realtime
```

The independent audit needs Python 3.10+ and the standard library. It reconstructs all six tasks from input events and recomputes timing, scores and uncertainty. The main verifier replays every state transition. Consistent evidence alone cannot establish model identity or authenticate a host clock. See [submission and review](CONTRIBUTING.md).

## Develop

```sh
npm ci
npm run dev
```

For a full regression run, use another terminal.

```sh
npm test
npx playwright install chromium
npm run check
```

On Windows the browser tests also support installed Edge. The full check covers TypeScript, unit and integration tests, generated [JSON Schemas](schemas), published evidence, production build and browser workflows. See [the plan](docs/PLAN.md) and [contributor guide](CONTRIBUTING.md) for the repository layout and acceptance criteria.

[MIT](LICENSE) · [Citation](CITATION.cff) · [Third-party notices](public/THIRD_PARTY_NOTICES.txt)
