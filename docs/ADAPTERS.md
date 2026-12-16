# Connect a controller

Every controller works against the same task state machine. Choose the boundary closest to the system you want to measure.

| Boundary | Input | Output | Entry point |
| --- | --- | --- | --- |
| Desktop or human | Visible browser canvas | Real pointer and keyboard events | [Six-task desktop suite](https://wind127.github.io/DiveBench/#/desktop) |
| HTTP | One PNG data URL and the current instruction | A batch of 1–16 commands | [Python example](../examples/agent.py) |
| WebSocket | Successive PNG frames while a decision is pending | Commands referencing a frame in the current turn | [Live-frame example](../examples/stream.ts) |
| OpenAI Responses | Task screenshots and instruction updates | `computer_call` actions | [OpenAI configuration](../examples/openai.json) |
| Vision chat | Screenshot, instruction and four recent requests | One JSON action | [Qwen example](../examples/qwen-schema.json) |
| In-process | Read-only observation API | A `Decision` or a promise of one | [TypeScript contract](../src/agents/protocol.ts) |

## Desktop controllers and Skydive

[OpenAI introduced Skydive](https://openai.com/index/meet-skydive/) on December 14, 2026. The [official setup and availability guide](https://help.openai.com/en/articles/20001745-using-skydive-on-your-mac) describes the ChatGPT desktop app for Mac. DiveBench works as a page the controller can see and operate. Its desktop input path has no dependency on a private API.

1. On the test machine, open the [desktop suite](https://wind127.github.io/DiveBench/#/desktop). Use a dedicated browser window with other applications and sensitive content out of view. Record the controller build, browser, display size, zoom and input method.
2. Enter the actual controller name, seed and pace. Extended gives five times the active duration. Use the same pace for every controller in a comparison.
3. Send the displayed prompt to the controller. It starts the suite. The task screen stays at a fixed size for the session. Each task advances automatically. A 1.5 s pause before each task is outside the measured time.
4. Keep the tab visible. Hiding it ends the run. The controller should stop when the suite finishes. Export the combined evidence and verify it locally. Trials also appear individually in My runs.
5. To test an unscheduled instruction change, choose Desktop agent and Live instructions in the [arena](https://wind127.github.io/DiveBench/#/arena). The operator may change the destination during the trial. The recorded event lets reviewers inspect stale inputs. Manual changes are exhibition-only.

```text
Click Start suite once. Operate only inside the task screen. Follow its top
instruction and any changes. Each task advances automatically. Wait during
transitions. Stop at Suite complete. Do not use other windows, links or
system controls.
```

Browser input is mapped to the 960 × 540 logical surface. The recorder samples pointer moves at most once per 16 ms, preserves presses and releases, and accepts digits plus the task's supported control keys. It does not record audio, the rest of the desktop, general typing or subscription use. A desktop controller may have wider permissions under its own operating system. The page cannot identify which human or agent generated inputs. The controller name is self-reported.

Choose [Browser study · 36 tasks](https://wind127.github.io/DiveBench/#/desktop?set=study) for a fixed plan. It runs the same six tasks at standard pace on each of the [six desktop seeds](EXPERIMENTS.md#repeat-the-desktop-validation), in one uninterrupted session. Allow up to eight minutes including transitions. Use a distinct agent name. After exporting, **Compare locally** checks the two published desktop baselines and opens a private three-controller comparison. This comparison replaces any previous in-memory import. Data stays in your browser. A run stopped early remains exportable and cannot join this comparison. Browser sessions, device load, hosting and display configuration can differ from the original measurements. The original study used fresh sessions across seeds.

### Exercise the desktop path without a model

The included [Playwright controller](../examples/desktop.ts) opens the production build on a random loopback port. The policy reads a 960 × 540 browser screenshot and the visible instruction through the surface's accessible label. It uses Playwright mouse and keyboard events and downloads the same JSON a user would export. It cannot query the task state. The optional Vector policy estimates frame age from time spent acquiring and reading each screenshot. This estimate is sensitive to browser capture timing.

```sh
npm run build
npx playwright install chromium
node --import tsx examples/desktop.ts --pilot pixel --seed 396 --out runs/desktop-pixel.json
node --import tsx examples/desktop.ts --pilot vector --seed 396 --out runs/desktop-vector.json
node divebench.mjs report runs/desktop-pixel.json runs/desktop-vector.json --full
```

To run all 36 cases in one session use `node --import tsx examples/desktop.ts --pilot vector --study --out runs/desktop-full.json`. Omit `--seed` and `--pace` for this fixed plan. The export records the controller as Playwright Vector single session to keep the original per-seed runs identifiable.

The script uses installed Edge on Windows when available. Both are task-specific screenshot controllers. The experiment checks the browser input path. It does not evaluate the desktop application itself.

## Run from a coding agent's terminal

[Terminal pilot and limitations](PILOT.md)

A coding agent with an interactive terminal and an image viewer can take a pilot without API keys. Use a persistent terminal so that the process can read the next reply on standard input. Run `npm start` once to install the dependencies. In a second terminal run

```sh
npm run pilot -- --name "Example agent"
```

The default is all six tasks at Extended pace on one random seed. Results include the seed for a repeat. Add `--seed 42` for a specific layout, `--task menu` for just one test or `--pace standard` for normal timing.

The [terminal relay](../examples/terminal.ts) starts an HTTP controller on a random loopback port. It writes each observation to a new directory under `runs/`. Read the latest PNG at its original size. Its companion JSON file has the same basename (for example, `001.png` and `001.json`) and contains the numeric ID, image path, dimensions, elapsed time and visible instruction.

Each `FRAME` line contains JSON. A terminal shows just the ID and image path on that line to avoid wrapping. A pipe receives all fields unless you pass `--compact`. Prefer the companion JSON over scraping wrapped text from a terminal. Respond with the same ID and one to sixteen valid [actions](#decision-out) on one line. These examples illustrate the syntax.

```json
{"id":1,"actions":[{"type":"click","x":142,"y":133}]}
```

```json
{"id":2,"actions":[{"type":"drag","path":[{"x":204,"y":192},{"x":679,"y":195}],"durationMs":300}]}
```

Time keeps running during file access, inference, typing and transport. A reply to an expired ID cannot control the next task. Wrongly formatted lines leave the clock running. At the end, import `evidence.json` from the printed folder into [Replays](https://wind127.github.io/DiveBench/#/replays) or use the CLI verifier. Retain the JSON separately from the PNGs if sharing a pilot. The temporary endpoint configuration is local to this run.

On the original machine, run `node --import tsx scripts/check-frames.ts runs/pilot-XXXXXX` with your actual pilot directory. The script rebuilds the observation at every recorded capture time, checks the PNG bytes and compares the visible metadata when present. A request that never reached the relay can leave a missing image. Changes in rendering libraries can also affect pixel comparisons.

The console caps an individual pilot at 512 images or 128 MiB of PNG data. The declared controller is self-reported. An agent with filesystem access could read the evaluator source or previous trials. Instruct it to use only the current observation. These pilots are for integration testing and stay out of the public ranking.

## HTTP in five minutes

Use Node.js 22.12+ and a Python environment with Pillow. After `npm ci`, run each block in a separate terminal.

```sh
python -m pip install Pillow
python examples/agent.py
```

```sh
node divebench.mjs run --config examples/http.json --agents remote --tasks tracking --seeds 80 --clock wall --delay 0 --out runs/http.json
node divebench.mjs verify runs/http.json
```

The example reads the yellow disk directly from the PNG using Pillow. It implements only moving targets. Replace the decision function or serve your own endpoint. [HTTP config](../examples/http.json) maps the CLI alias `remote` to `http://127.0.0.1:17630/act`.

### Frame in

The runner sends `POST` with `Content-Type: application/json`. This abbreviated example elides the PNG bytes. See the [observation schema](../schemas/observation.schema.json).

```json
{
  "protocol": "divebench/1.0",
  "session": "a0830449-21b6-47b9-acb3-cad2bc9946b4",
  "width": 960,
  "height": 540,
  "elapsedMs": 474,
  "instruction": "Click the glowing target. Ignore the hollow rings.",
  "image": "data:image/png;base64,..."
}
```

The session is a fresh UUID per episode. Keep controller memory keyed to that UUID and expire it after inactivity. The host issues at most one pending request per controller per episode. Return promptly or honor cancellation. Elapsed time is captured at frame acquisition. A response may arrive after an instruction changes.

### Decision out

The response must be a JSON object under 1 MiB matching the [decision schema](../schemas/decision.schema.json). Usage is optional and refers to this decision only.

```json
{
  "actions": [
    {"type": "click", "x": 507, "y": 266},
    {"type": "wait", "ms": 80}
  ],
  "usage": {"inputTokens": 0, "outputTokens": 0, "usd": 0}
}
```

| Command | Required fields | Details |
| --- | --- | --- |
| `click`, `move`, `down`, `up` | `x` and `y` | Integer pixels. Origin at top left. x in 0–959, y in 0–539. |
| `drag` | `path` | 2–64 points in order. Optional `durationMs` from 80 to 3000, default 280. |
| `text` | `text` | 1–8 decimal digits. Each digit is assessed separately. |
| `key` | `key` | Enter, Backspace, Escape or Tab |
| `wait` | `ms` | 1–3000 ms |

A wait is the explicit way to request a later frame. Unsupported commands, redirects, extra decision fields, malformed JSON or out-of-bounds input end an episode as `agent_error`. Only the synthetic task engine receives these actions. A controller cannot ask the runner to launch processes or navigate a browser.

## WebSocket live frames

Run `npm run example:stream` in a terminal. In a second terminal, run the two included controllers. No cloud service or model download is required.

```sh
node divebench.mjs run --agents first,latest --config examples/stream.json --tasks tracking,redirect --seeds 396 --clock wall --delay 0 --out runs/live.json
node divebench.mjs report runs/live.json
```

The same controllers can compete in the live browser. After building, run `node --import tsx node/server.ts --config examples/stream.json` and select First frame and Latest frame. Pick Live instructions and change the destination during the match.

The [example](../examples/stream.ts) uses the same Pixel policy in both lanes. It waits 240 ms from receipt of the first frame of each turn, then decodes either that frame or the latest frame received during the interval. This controlled delay is internal to the sample controller. The runner's additional input delay is zero in the published experiment.

### Implement a streaming agent

1. Listen for `ws` on loopback or `wss` on a remote service. Use kind `stream` in the gateway config. One socket represents one episode. A dedicated `keyEnv`, if configured, becomes an Authorization bearer header on the server-side handshake.
2. Read a [stream observation](../schemas/stream-observation.schema.json) as a JSON text message. It is an HTTP frame with the extra integer field `turn`, starting at 1. Keep receiving while thinking. The instruction can change mid-turn. Elapsed time continues to advance.
3. Send one [stream decision](../schemas/stream-decision.schema.json). Echo the turn and put the elapsedMs of the observation used in `frameMs`. If a decision depends on several frames, reference the most recent one used.
4. After the batch finishes, the host opens the next turn on the same socket. Do not start a new turn on the client. Ignore dropped frames and tolerate irregular delivery. The first connection handshake is part of wall time.

```json
{
  "turn": 3,
  "frameMs": 780,
  "actions": [{"type":"click","x":471,"y":320}],
  "usage": {"inputTokens":0,"outputTokens":0,"usd":0}
}
```

There is a single outstanding decision. The camera continues capturing while it is pending, at most once per configured interval. It pauses while the batch executes. A slow connection can skip observations. The bridge uses one auxiliary frame upload at a time. Old replies are ignored. Future turns, fabricated frame references, invalid commands and binary replies cannot drive the engine. Disconnection, cancellation or timeout stops the camera.

Each streamed call records `frames` in host capture order. The first time starts the decision clock. `capturedAt` identifies the observation referenced in the accepted reply. The host checks that this frame was offered on the socket. An agent can still misrepresent what it used internally. The inspector reports the selected frame index and reconstructs that screen.

## OpenAI Responses

The runner implements the request, action and screenshot loop documented in the [OpenAI computer-use guide](https://developers.openai.com/api/docs/guides/tools-computer-use). This adapter evaluates the configured Responses model. Skydive uses the desktop path above.

1. Inspect [examples/openai.json](../examples/openai.json). Choose a currently supported model accessible to your own project.
2. Set `OPENAI_API_KEY` through your shell's secret manager. The built-in adapter always targets the OpenAI Responses endpoint. Keep credentials outside the checkout.
3. Start with a short, capped trial. The command below can incur provider charges.

```sh
node divebench.mjs run --config examples/openai.json --agents responses --tasks menu --seeds 17 --clock wall --pace extended --delay 0 --max-calls 5 --out runs/responses.json
```

A first request sends the screenshot and visible instruction with `tools: [{ "type": "computer" }]`. Follow-ups send a `computer_call_output` with the matching call ID, original-detail screenshot, current instruction and `previous_response_id`. The runner stops on pending safety checks or a final model answer. It never auto-acknowledges a safety check.

The action adapter supports left clicks, double-clicks, moves, drags, supported text and single keys. A tool wait becomes 300 ms. A screenshot request yields a short wait before the next observation. Unsupported tools or inputs end the episode. The contract tests use mocked responses and never request a paid service.

## Vision chat endpoints

Use an OpenAI-compatible `/v1/chat/completions` endpoint that accepts image data URLs. The [sample config](../examples/venus-schema.json) targets a local llama.cpp server. The model alias must match your server.

- `normalized: true` requests 0–1000 coordinates. The adapter rounds `x × 959 / 1000` and `y × 539 / 1000` to integer pixels. Without this flag the model supplies pixel coordinates.
- `jsonMode: true` requests a generic JSON object. `"schema"` requests the strict action grammar in [adapters.ts](../node/adapters.ts). The schema uses a root `oneOf` and numeric bounds. Provider support varies. See [llama.cpp response formats](https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md).
- The common policy asks for one click, drag, text, key or wait. The model sees the current image, visible instruction and up to four recent model requests, each bounded to 512 characters. Sampling uses temperature zero and a 120-token response limit. The prompt is the same for both decoding conditions.
- For a custom endpoint requiring a bearer token, set `keyEnv` to a dedicated environment variable. The custom adapter rejects `OPENAI_API_KEY`. Use HTTPS except for local loopback HTTP. Configuration files are trusted local inputs. Review them before running.
- Set `prices.input` and `prices.output` to the current provider rates in USD per million tokens. Omit prices when unknown. The included local examples declare zero API fees. Review [cost limitations](PROTOCOL.md#read-the-metrics-together).

For exact local weights, hashes, launch flags and commands see [the experiment recipe](EXPERIMENTS.md).

## In-process TypeScript

```ts
import type { Agent } from './src/agents/protocol'

const observer: Agent = {
  info: { name: 'Observer', kind: 'vision', version: 'dev1' },
  decide(frame, signal) {
    signal.throwIfAborted()
    const rgba = frame.pixels()
    // Use pixels before returning. The next capture reuses the render surface.
    const ms = rgba.length === frame.width * frame.height * 4 ? 80 : 100
    return { actions: [{ type: 'wait', ms }] }
  },
}
```

Create a fresh agent per episode, connect it to `Session` with a sensor and call `run()`. See the [CLI](../node/cli.ts) for the factory pattern. The renderer reuses a surface. For a streaming camera, read the image synchronously inside `send(frame)` before retaining it or doing asynchronous work. The HTTP and WebSocket adapters do this when they build the outbound message. The virtual clock is reserved for inspectable reference policies. The in-process boundary is a developer interface and provides no isolation against untrusted code. Use the HTTP adapter for independent implementations.

## Local arena with external agents

```sh
npm run build
node --import tsx node/server.ts --config examples/http.json
```

Open the printed loopback address, select a configured agent and start. The bridge accepts only the configured endpoints and injects a per-process session token into the local page. Model credentials stay in the server process. Keep the server bound to loopback. The hosted site cannot call local model endpoints on its own.

The two lanes of a live duel can contend for compute, particularly on a single GPU. For publication use the serial CLI, document placement and run order, and compare matched settings. The browser does not automatically upload any result.
