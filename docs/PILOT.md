# Terminal and desktop controller pilots

This integration check uses a coding agent with an interactive terminal and an image viewer. It exercises the [HTTP relay](../examples/terminal.ts) and the [standard action contract](ADAPTERS.md#decision-out). The operator is the same Codex session used to build the project. It has seen the source, the task descriptions and previous measurements. It cannot serve as an independent model evaluation. All these traces stay outside the public rankings.

## Plan

The first check used a single randomly generated menu, Extended pace and the controller label **Codex trial**. It selected View → Zoom → Actual in three clicks at seed 213369881. All three arrived within the 45 s limit. The last was at 21,900 ms.

For the full check, run one new randomly seeded six-task session. Keep all outcomes. Operate from each current PNG and its visible instruction, without inspecting the seed, evaluator state, logs, source or the answer key during the run. Use a persistent terminal to send JSON actions. A local helper may display the latest FRAME image, translate literal points, commands or waits into JSON and associate them with the last observed ID. It cannot choose coordinates, recognize buttons or calculate target motion. Use the default live clock, Extended pace and no injected delay. The clock runs during tool use and model processing. Stop when the CLI exits. Report transport problems and retain incomplete evidence if they occur.

```sh
npm run pilot -- --name "Codex terminal pilot"
```

If a request expires before input arrives, the simulator can start the next task. An expired ID cannot act in a new task. The current observation may already be stale when the terminal displays it. Input bundles allow several commands such as code entry and submission. Model token use and cost are unknown to this relay.

The session is a small end-to-end check. Do not use it to estimate the performance of a product, compare providers, or infer how a desktop controller such as Skydive would behave. Task generation and score recomputation are deterministic. The operator's live decision times are specific to this session.

## What happened

The [full run](../experiments/pilot/session.json) drew seed **481226190**. The operator completed **4/6 tasks** with 20 correct attempts out of 27 and responded to all three interruptions. The menu trial scored 100% accuracy despite its missed deadline.

| Task | Result | Correct / attempts | Duration | Observation |
| --- | --- | ---: | ---: | --- |
| Moving targets | Timeout | 1/7 | 55,000 ms | The first reply took 13,265 ms. The first wave was already over. After two views of the last target, the operator anticipated its position and hit it at 54,369 ms. |
| Drag and drop | Completed | 3/3 | 16,038 ms | The three file names and their destinations were visible at once. One response supplied all three paths. |
| Nested menus | Timeout | 2/2 | 45,000 ms | View and Panels opened correctly. History was visible in the next image. The third response came too late. Its expired ID could not affect the following task. |
| Pop-up recovery | Completed | 3/4 | 20,725 ms | Prepare was blocked by a dialog. The next response selected Skip, Prepare and Save copy. |
| Action sequence | Completed | 8/8 | 17,213 ms | The final batch entered the four digits and submitted the form. |
| Live instructions | Completed | 3/3 | 38,065 ms | Delta, Coral and Lunar were each selected while active. The two switches took 7,693 and 8,065 ms to answer. |

The relay recorded 20 observations. Reconstructing the state before every decision on the original machine reproduced all 20 PNG files byte for byte, including the observation with the missed menu deadline. The three images in the [initial menu trial](../experiments/pilot/menu.json) also matched. The published event files omit the temporary server configuration and local images. The relay received no model usage information. Zero recorded tokens here means no count was supplied.

On the Windows pseudo-terminal, long lines sometimes displayed a repeated character or a distorted field name after wrapping. The PNG carried the correct instruction. Following this test the terminal relay began printing a short ID and image path on one line and writing the full observation metadata to a separate file alongside the PNG. Full-length JSON is still available over a pipe. The two trials above use the original output format.

## A second interface check in the browser

The same operator then used the [desktop suite](https://wind127.github.io/DiveBench/#/desktop?seed=1682535&pace=extended) once in the Codex in-app browser, on a different seed. The viewport was 1280 × 720. The operator used the visible interface, screenshots, pointer clicks, drags and individual digit keys. The browser's accessibility label signalled when a new dispatch was available. No model API was called by the evaluator. This check used the public Extended preset and the Chinese site with the same English task text.

The [downloaded record](../experiments/pilot/browser.json) shows **5/6 tasks completed**, 21/24 correct attempts, 3/3 interruptions handled and an interruption response p50 of 7,904 ms. The agent hit one target in four attempts. It completed all three drag operations, the File → Import → Table menu, the export, the form and the three successive dispatches to Pine, Lunar and Delta. The test ended with the results screen and one combined export.

The browser records input times only. It does not observe internal reasoning, screenshot timing, token usage or cost. The operator built the benchmark and knew its design. The terminal and browser checks differ in seed, transport, timing and available controls. They cannot establish a performance difference between the two interfaces. All 13 pilot episodes stay outside the 1,760-episode release audit.

## Verify the event files

```sh
node divebench.mjs verify experiments/pilot/menu.json
node divebench.mjs verify experiments/pilot/session.json --full
node divebench.mjs report experiments/pilot/session.json
node divebench.mjs verify experiments/pilot/browser.json --full
python experiments/audit.py experiments/pilot/menu.json experiments/pilot/session.json experiments/pilot/browser.json
```

Open the [browser timeline](https://wind127.github.io/DiveBench/#/replays/examples?agent=Codex+browser+pilot) or the [terminal timeline](https://wind127.github.io/DiveBench/#/replays/examples?agent=Codex+terminal+pilot) to step through all six tasks. To inspect the separate menu pilot, open [Replays](https://wind127.github.io/DiveBench/#/replays) and import `menu.json`. These files cannot form a paired comparison.
