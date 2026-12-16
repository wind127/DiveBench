# Terminal controller pilot

This integration check uses a coding agent with an interactive terminal and an image viewer. It exercises the [HTTP relay](../examples/terminal.ts) and the [standard action contract](ADAPTERS.md#decision-out). The operator is the same Codex session used to build the project. It has seen the source, the task descriptions and previous measurements. It cannot serve as an independent model evaluation. All these traces stay outside the public rankings.

## Plan

The first check used a single randomly generated menu, Extended pace and the controller label **Codex trial**. It selected View → Zoom → Actual in three clicks at seed 213369881. All three arrived within the 45 s limit. The last was at 21,900 ms.

For the full check, run one new randomly seeded six-task session. Keep all outcomes. Operate from each current PNG and its visible instruction, without inspecting the seed, evaluator state, logs, source or the answer key during the run. Use a persistent terminal to send JSON actions. A local helper may display the latest FRAME image, translate literal points, commands or waits into JSON and associate them with the last observed ID. It cannot choose coordinates, recognize buttons or calculate target motion. Use the default live clock, Extended pace and no injected delay. The clock runs during tool use and model processing. Stop when the CLI exits. Report transport problems and retain incomplete evidence if they occur.

```sh
npm run pilot -- --name "Codex terminal pilot"
```

If a request expires before input arrives, the simulator can start the next task. An expired ID cannot act in a new task. The current observation may already be stale when the terminal displays it. Input bundles allow several commands such as code entry and submission. Model token use and cost are unknown to this relay.

The session is a small end-to-end check. Do not use it to estimate the performance of a product, compare providers, or infer how a desktop controller such as Skydive would behave. Task generation and score recomputation are deterministic. The operator's live decision times are specific to this session.
