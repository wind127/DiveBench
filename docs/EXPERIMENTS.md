# Reproducing the experiments

Start in the repository root with Node.js 22.12+ and `npm ci`. The shipped traces work offline after installing dependencies. Verifying an existing run does not contact a model.

## Audit the release

```sh
npm run schemas:check
npm run board:check
npm run study:check
npm run interrupt:check
npm run desktop:check
npm run menu:check
npm run restart:check
npm run results:check
python experiments/test_audit.py
python experiments/audit.py
node divebench.mjs report public/data/realtime.json --suite realtime --json
node divebench.mjs verify public/data/extended.json --suite extended
node divebench.mjs report public/data/realtime.json --csv --out runs/realtime.csv
```

The Python 3.10+ audit uses only the standard library. It independently reconstructs the hit boxes, movement, cues, input outcomes, scores and seed bootstrap. It expands batched actions into pointer samples, checks captured frames and delivery times, and attributes correct inputs to their originating decisions. For the board it checks the response components, costs, coverage and throughput as well as published file hashes. It repeats the manual intervention, cancellation, menu and desktop analyses. The negative controls in [test_audit.py](../experiments/test_audit.py) exercise the rejection paths. Pass one or more exported JSON files to audit individual runs. Use the TypeScript verifier for the full wire schema and suite restrictions.

The [public manifest](../public/data/board.json) includes per-track SHA-256 digests and the complete aggregate rows. The browser's Verify locally button also computes the digest, replays all input traces and compares the result with the published summary. A score report cannot be converted back into evidence. Retain the full episode file.

## Repeat a reference or latency run

The included controllers run on Node canvas without network access or weights. This is the fastest way to reproduce a complete suite.

```sh
node divebench.mjs run --suite reference --agents vector,pixel,anchor --quiet --out runs/reference.json
node divebench.mjs verify runs/reference.json --suite reference
npm run study -- --compare
```

On Windows PowerShell use `npm.cmd` if the npm wrapper consumes the `--` separator. A direct equivalent of the final command is `node --import tsx node/study.ts --compare`. It runs both visual policies, all 20 seeds and all 11 input delays. It compares raw episode files byte for byte to the release. The 200 ms condition is additionally checked against the tracking episodes in the independent reference run.

The virtual clock eliminates scheduling variance. Rendering uses the bundled Manrope face. Changes in canvas back ends, rasterization or locked dependencies can still change a pixel policy's behavior. The historical input replay checks are independent of rasterization.

## Measure image transport overhead

```sh
node --import tsx experiments/encoding.ts --out runs/encoding.json
```

This CPU microbenchmark uses the initial screen of each task at seed 42. It alternates the order of two encoders for 32 pairs per task. One uses the native canvas PNG data URL. The other copies the RGBA rows and uses level 1 DEFLATE without per-row filtering. Timings include base64 conversion and the pixel read required by the second path. Rendering, decoding, file writes and network transport are outside the timer. Before timing each task the program checks both decoded images against every byte of the source pixels. The result includes individual latencies and compressed byte counts so that another system can inspect the latency and size tradeoff.

For an end-to-end check, see the [Python controller](ADAPTERS.md#http-in-five-minutes) and [desktop controls](ADAPTERS.md#exercise-the-desktop-path-without-a-model).

## Repeat the WebSocket comparison

Start the example and leave it running for the duration of the suite.

```sh
npm run example:stream
```

In another terminal run both agents on the same six seeds.

```sh
node divebench.mjs run --agents first,latest --config examples/stream.json --suite stream --out runs/stream.json
node divebench.mjs report runs/stream.json --suite stream --json
```

Both controllers use the same screenshot policy, server, 240 ms turn window, 80 ms minimum capture interval and zero additional delivery delay. The CLI alternates order. The selected observation differs. A WebSocket handshake, PNG transport, the controller's work, timer overshoot and event-loop pressure all count. Inspect `calls[].frames`, `capturedAt` and `returnedAt` to see which observation informed a reply.

## Interrupt an active decision

```sh
node --import tsx node/interrupt.ts --out runs/interrupt
npm run interrupt:check
```

The first command starts a separate local process for the two WebSocket agents, then runs 48 wall-time redirect episodes. It chooses an available loopback port and closes its own server. Use a fresh output directory. The second command verifies both the [original](../public/data/interrupt) and [repeat](../public/data/interrupt-repeat) series offline. To check a fresh run instead use `node --import tsx node/interrupt.ts --check --out runs/interrupt`.

The scripted operator requests a change 40, 120, 200 or 280 ms after task start. Host scheduling can delay a change. Each trace records its actual timestamp. The six seeds are the streaming suite seeds. Within each seed the four requested offsets rotate by one position. Controller order reverses between seeds. The new destination is the team one plus (seed modulo three) positions ahead of the original team in the public team list, wrapping around. This rule is available to the experimenter. Only rendered observations and the visible instruction go to the agent.

Each intervention concerns one dispatch. The first click after the operator event and before the scheduled switch at 3000 ms counts as new team, old team, other or missing. The primary fraction is new team clicks divided by **all scheduled trials**. Recovery time starts at the actual change and ends at the first correct click inside the same window. A wrong first click can be followed by a correct recovery. A new instruction can also arrive after the first decision. The in-flight count records actual overlap with the first turn. Every trial remains in the denominator. The changes can reorder subsequent dispatches, so these trials are exhibition-only.

The [interactive comparison](https://wind127.github.io/DiveBench/#/lab/interrupt?offset=200&seed=817) lets you select either run at the same seed. Both runs use the same hardware and plan. The second follows a fix to how the collector waits for the local child process to exit. The change is outside the trial clock. The original 48 complete records remain available. Separate tables in [the report](RESULTS.md#what-changed-on-a-second-run) show agreement and disagreement.

## Repeat the model interventions

Two follow-ups use disjoint sets of twelve additional seeds apiece. They run after the nine main model blocks. The [menu study](MENU-STUDY.md) changes the appearance of duplicate instruction text. The [cancellation study](REDIRECT-STUDY.md) tests accepting an old reply versus cancelling the request when the visible text changes. Both use the same local launcher described below, a fresh server for each model and one paired condition per seed. Their custom settings exclude them from the five public rankings.

Use `--suite menu` or `--suite restart` with `experiments/local.mjs` and a fresh output file for each model. The paired runner alternates the first condition across seeds, saves line-delimited progress, verifies the final data, and prints the summary. Custom studies require a fresh block. To rebuild a manifest in a separate checkout, put the three outputs under `public/data/menu` or `public/data/restart` as `owl.json`, `venus.json` and `qwen.json`, then run `npm run menu:index` or `npm run restart:index`. The corresponding `:check` scripts verify archived results without rewriting them.

## Repeat the desktop validation

```sh
npm run build
npx playwright install chromium
node --import tsx experiments/desktop.ts --out runs/desktop
node divebench.mjs report runs/desktop/holdout.json --full
```

The [runner](../experiments/desktop.ts) launches the [desktop controller](../examples/desktop.ts) in a fresh browser for each suite, closes it, then launches the next one. It alternates which policy runs first across the six seeds. The desktop seed string is `DiveBench-v1-desktop-` followed by the decimal index 0 to 5, with the same hash and reduction as the published suites. The resulting seeds 4816, 9945, 7126, 1481, 2268 and 2792 are distinct from the published seed pool. The earlier seed 396 pilot is excluded.

The test uses a 1400 × 900 headless window with device scale factor 1, English UI and browser GPU acceleration disabled. It captures the 960 × 540 task screen using Playwright, reads its accessible instruction, applies recognized commands through the real input path and downloads each complete suite. It does not read target positions from the page. Pixel clicks the last observed center. Vector estimates the time spent taking and reading that screenshot and extrapolates from two samples when the delay is at least 80 ms. Both know this environment's prompts and appearance. The site records desktop sessions as self-reported and cannot recover their camera times.

The [browser results](https://wind127.github.io/DiveBench/#/desktop/results) use an additional diagnostic for pointing precision introduced during collection. Find the first scored pointer attempt in each of the five waves and measure the distance to the disk center when that input takes effect. Disk radii run from 36 down to 28 logical pixels, in steps of two. A wave without an attempt stays in the first-hit denominator and contributes no distance. Retries can improve the total number of targets hit. The visualization scales each wave by its radius, with a labeled distance in original pixels. Both first-hit and eventual-hit differences use paired whole-seed resampling. The [desktop manifest](../experiments/desktop/index.json) includes the digest and both intervals.

A separate [36-task run](../experiments/desktop/session.json) checks the new fixed-plan workflow in one uninterrupted browser session. Run `node --import tsx examples/desktop.ts --pilot vector --study --out runs/desktop-session.json` after building. It reuses all six desktop seeds. The per-seed study and the single-session test have separate summaries. Use `npm run desktop:check` to verify both.

## Repeat the local vision model runs

### Hardware and software

| Item | Release configuration |
| --- | --- |
| Host | Windows 11 Pro build 22631, AMD Ryzen 5 4600H, 6 cores / 12 threads, 16 GB RAM |
| GPU | NVIDIA GeForce GTX 1650 Ti, 4096 MiB, driver 572.83, Vulkan0 |
| Runner | Node.js 22.17.1, npm 10.9.2, lockfile in this repository |
| Model server | [llama.cpp b13361](https://github.com/ggml-org/llama.cpp/releases/tag/b13361), Windows Vulkan x64, one slot, four CPU threads, 3072 context, 512 MiB host prompt cache |
| Model input | Single 960 × 540 task PNG, visible instruction, four most recent requests. Default llama.cpp image token settings. |
| Sampling | Temperature 0, maximum 120 generated tokens, native chat template, normalized 0–1000 coordinates |
| Timing | Monotonic wall time, minimum interval 80 ms, zero added delay, maximum 1024 decisions per episode |

All measured agents are local quantized models using the common [chat adapter](../node/adapters.ts). Each has a Q4_K_M language model and a Q8_0 image projector. The selected GGUF artifacts, precise upstream revisions and SHA-256 digests are in [models.json](../experiments/models.json). No model weights, inference binaries, access tokens or billing credentials are distributed.

| Alias | Model card | GGUF source |
| --- | --- | --- |
| `qwen` | [Qwen3-VL-2B-Instruct](https://huggingface.co/Qwen/Qwen3-VL-2B-Instruct) | [Qwen](https://huggingface.co/Qwen/Qwen3-VL-2B-Instruct-GGUF/tree/52d6c8ffea26cc873ac5ad116f8631268d7eb503) |
| `owl` | [GUI-Owl-1.5-2B-Instruct](https://huggingface.co/mPLUG/GUI-Owl-1.5-2B-Instruct) | [mradermacher](https://huggingface.co/mradermacher/GUI-Owl-1.5-2B-Instruct-GGUF/tree/a0592aa615540e507a918bc6281fdbfc1b441361) |
| `venus` | [UI-Venus-1.5-2B](https://huggingface.co/inclusionAI/UI-Venus-1.5-2B) | [mradermacher](https://huggingface.co/mradermacher/UI-Venus-1.5-2B-GGUF/tree/bce3aba5c3c00c260c690092a0cbb60ab8a8df4c) |

### Prepare the server and weights

Read the model cards and their terms before downloading. Use the packaged release of llama.cpp for your platform. The tested build is listed in the manifest. For the command below, put the extracted Windows executable and its runtime libraries in `.local/llama`. See the [multimodal server guide](https://github.com/ggml-org/llama.cpp/blob/master/docs/multimodal.md) and [server options](https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md).

The Python helper uses only the standard library. Omit `--fetch` to check existing files. A partial download is kept under its own name. The three sets together require about 4.8 GB of storage.

```sh
python experiments/weights.py .local/weights --fetch --model qwen
python experiments/weights.py .local/weights --model qwen
node experiments/local.mjs --agent qwen --suite realtime --weights .local/weights --llama .local/llama/llama-server.exe --out runs/qwen-realtime.json
```

Run `python experiments/weights.py .local/weights --fetch` to prepare all three models. Select one model and one suite per launcher invocation. The [single-block runner](../experiments/local.mjs) verifies both file digests, checks the loopback port, starts one dedicated process, waits for the model alias, warms up the six initial task frames at seed 42, runs the requested suite and closes its own server. The server listens only on `127.0.0.1:17631`. The equivalent launch flags, using paths and aliases from the manifest and config, are

```text
-m WEIGHTS --mmproj PROJECTOR --host 127.0.0.1 --port 17631
-c 3072 -np 1 -ngl 99 --device Vulkan0 -t 4 --cache-ram 512
--jinja --no-ui --no-agent --cors-origins http://127.0.0.1:17631 --alias MODEL
```

For a manually managed server, the corresponding commands for one model are

```sh
node --import tsx node/warmup.ts --config examples/qwen-schema.json --agents qwen
node divebench.mjs run --config examples/qwen-schema.json --agents qwen --suite realtime --out runs/qwen-timed.json
```

For `json` choose `examples/qwen.json`. For `extended` choose the schema config. Swap the alias consistently for `owl` and `venus`. The JSON-only condition asks the server for a JSON object. The schema condition constrains generation to the same five operation forms described in the prompt. Both use identical messages for the same observation and history. Invalid actions are failures and never retried. An invalid initial warmup action in JSON-only mode is allowed because this is one of the failure modes under study.

### Order and aggregation

The release uses a fresh server per block. Within a block, the CLI runs the configured seeds in generator order and tasks in `tracking,drag,menu,popup,sequence,redirect` order. Only the 72 standard, 36 extended or 72 JSON-only scored trials per agent enter that track. The block order rotates the model and condition positions. The extended condition adds a 45 s cooling break between seed groups on all three models. These five pauses happen outside the episode clock. Include `--seed-break 45000` if running this condition manually. The checkpoint header records this setting. The shorter blocks have no scheduled breaks.

| Block group | First | Second | Third |
| --- | --- | --- | --- |
| 1 | Qwen realtime | Owl JSON | Venus extended |
| 2 | Venus JSON | Qwen extended | Owl realtime |
| 3 | Owl extended | Venus realtime | Qwen JSON |

Merge single-agent files only within a matched cohort. The following example keeps a fresh output for the result.

```sh
node divebench.mjs merge runs/qwen-realtime.json runs/owl-realtime.json runs/venus-realtime.json --suite realtime --out runs/realtime.json
node divebench.mjs report runs/realtime.json --json
```

The CLI maintains a line-delimited checkpoint next to the requested output. Use the original command with `--resume` only after an interrupted run. The runner verifies the header, ordered cases and completed traces before continuing. For selected external agents the checkpoint includes a digest of the endpoint, model, coordinate mode, decoding mode, prices and public agent metadata. Credential values are excluded. A partial final line must be recovered from a good copy. An existing final output is never overwritten. Keep the endpoint, prompt, model revision and machine unchanged across a resume. These details cannot all be inferred from the trace.

See the separate [menu experiment](MENU-STUDY.md) for the follow-up study of duplicate labels in the screenshot. The three model blocks for this question follow completion of the nine main blocks. The [in-flight cancellation study](REDIRECT-STUDY.md) follows the menu blocks. Each study uses new fixed seeds. The order inside each pair alternates by seed.

The first three bounded-cache blocks predated the extra suite name and adapter fingerprint in checkpoint headers. Those headers contain the actual seeds, ordered tasks, agent metadata, pace and environment. Their completed trials were verified against the same suite definitions used for the other six blocks. All 684 model episodes in the five published conditions match the original line-delimited records, including action failures and timeouts.

### Exploratory runs

The first 216 model trials used the server's default prompt cache with JSON-only decoding. The UI-Venus follow-up used the schema on the same 72 cases. These records are preserved in [experiments/discovery](../experiments/discovery). Memory pressure on the host motivated the bounded cache for every published model block. The original observations informed the design of the repeat. The repeats share seeds with the exploratory runs and must not be interpreted as independent new test sets.

For the shipped results, uncertainty and additional limitations see [RESULTS.md](RESULTS.md). A fresh wall-time run is expected to differ. The saved event stream and its scores should reproduce exactly.
