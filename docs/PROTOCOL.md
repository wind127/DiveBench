# DiveBench 1.0 protocol

The unit of evidence is an **episode**. One controller operates one isolated 960 × 540 screen from time zero until success or a terminal event. Each input, the observable time of the corresponding decision, and the terminal reason travel with the result. The protocol identifier is `divebench/1.0`. Package versions are separate.

- [Task generation and timing](#task-generation-and-timing)
- [Scoring](#scoring)
- [Comparison and uncertainty](#comparison-and-uncertainty)
- [Evidence and trust](#evidence-and-trust)

## Task generation and timing

`settings` contains a task, a seed in [0, 2147483647] and a pace. The seeded 32-bit generator in [course.ts](../src/core/course.ts) builds all geometry before the first frame. Drawing consumes no random numbers. Layout, scheduled updates and the solution path can therefore be reconstructed independently of frame rate.

| Task ID | Standard limit | Required actions | Time-sensitive behavior |
| --- | ---: | --- | --- |
| `tracking` | 11 s | Hit the filled yellow disk in each of five waves | A new disk appears every 2.2 s. Direction, speed and starting position vary. The disk reflects off the bounds. Rings distract. |
| `drag` | 12 s | File three items in the matching folders | The folders move horizontally. Hold the source for at least 80 ms and release inside the right folder. |
| `menu` | 9 s | Follow a shuffled root, branch and leaf | Each correct selection reveals another level. A wrong choice closes the path. Reopening a credited level earns no extra points. |
| `popup` | 10 s | Prepare, dismiss the specified dialog and save | A modal appears 950–1699 ms after the start, even if Prepare has not been clicked. While open it intercepts the underlying controls. |
| `sequence` | 15 s | New, team, field focus, four code digits and Submit | Eight credited steps. Enter can submit. Backspace allows recovery. A code must match exactly when submitted. |
| `redirect` | 9 s | Send three dispatches to the current team | The route changes at 3 and 6 s. A correct send closes only the current dispatch. Manual changes are recorded separately. |

Extended pace multiplies deadlines, scheduled changes, motion periods and the scoring response window by five. The same seed yields the same positions at equal fractions of the task. Action durations and device latency remain in real milliseconds.

### Observation boundary

At capture the agent gets the current task pixels, the exact visible English instruction, elapsed time and image dimensions. The transport can add an opaque session ID. The seed, planned route, target velocity, rectangle list, outcome flags and internal log are outside the API. The message history available to a chat policy is part of the policy and must be disclosed. See [adapters](ADAPTERS.md).

The raster sent to an API omits spectator trails and controls. A manually operated canvas shows the task surface directly. Browser interface translations leave task text fixed. Reference policies know the public vocabulary, colors and configured action delay. They read rendered pixels at runtime. Their task-specific priors make them useful diagnostic controls.

### Clocks and order

All timestamps are integer milliseconds relative to episode start. Standard and extended are paces. Wall and virtual are clocks.

1. The wall runner reads a monotonic host clock. Screenshot generation, encoding, model inference, network round trips, parsing, scheduling and input delivery all consume time. The clock keeps advancing during a request. There is no server-supplied timestamp override.
2. The virtual runner advances by requested waits, scheduled inputs and the minimum observation interval. Reference inference consumes zero virtual time. External agents require the wall clock.
3. Each sequential decision records `capturedAt` before rendering and `returnedAt` when the validated result reaches the runner. The default minimum capture interval is 80 ms. Only one request per controller is outstanding. A batch may contain up to 16 commands.
4. A batch containing any non-wait command pays `delayMs` once after it returns. Within the batch, waits and drag durations advance the offset. Other atomic commands at the same millisecond execute in array order. A wait-only batch pays its specified duration. The next capture waits until both the interval and the full plan are satisfied.
5. A drag is expanded into pointer down, interpolated waypoints and pointer up. Default duration is 280 ms. The final position is tested at release. See [commands.ts](../src/core/commands.ts).
6. The engine applies every scheduled event through the input timestamp **before** evaluating the input. Deadlines are exclusive. At the limit, time wins. Late actions are discarded. Crossing a cue boundary does not refresh an older decision.
7. When no more inputs are expected, the runner advances to the terminal state. A request cut short by the deadline can have an empty action array. Its time is bounded at the episode end. The runner cancels outstanding work where the transport supports it.

Streaming observations add a camera feed during a pending turn. Each new observation must respect the minimum interval. The next turn starts no sooner than one interval after the last capture. `frames[0]` starts decision time and `capturedAt` refers to the agent's selected frame. The host records capture attempts, including bridge frames that may be skipped under backpressure. It validates the referenced frame against those actually offered to the agent. See [streaming](ADAPTERS.md#websocket-live-frames).

The default limits are 1024 decisions and 5000 delivered inputs per episode. Wall time is capped at the deadline for scoring. The local bridge and CLI send only task images and associated instruction and session data. The browser can show both agents concurrently on separate task states. The CLI alternates the first agent by seed and task and executes episodes serially. Single-GPU local models may instead be run in separate blocks with the same plan. Disclose run order and resource contention.

### Cues, progress and interruption

A cue starts at task onset, each new wave, the blocking dialog, a route switch or an operator change. Its response time ends at the **first newly credited action under that cue**. If the cue is replaced before any correct action it remains unanswered. Steps within a menu, form or drag sequence count toward progress without starting another timing window. If the modal appears before Prepare, the start cue may go unanswered even when the task later succeeds.

| Task | Expected cues | Expected interruptions |
| --- | ---: | ---: |
| Tracking | 5 | 0 |
| Drag, menu, sequence | 1 each | 0 |
| Pop-up | 2 | 1 |
| Live instructions | 3 | 2 |

Stopping early does not erase scheduled cues from the denominator. A manual route change adds a cue and an interruption. It replaces an unanswered dispatch or opens an extra one if the previous dispatch was already sent. Manually steered runs are exhibition-only. The stale counter records a click on the previous team during a new unanswered dispatch or an incorrect click while the modal is blocking. Inspect the replay to distinguish a stale intention from a general pointing error.

## Scoring

Each episode earns 0–100 points. Terms use unrounded quantities until the final score, which is rounded to three decimal places. The executable definition lives in [metrics.ts](../src/core/metrics.ts).

| Symbol | Definition |
| --- | --- |
| S | 1 for full completion, 0 otherwise |
| P | Distinct required steps achieved divided by steps required |
| A | Correct attempts divided by all scored attempts, or 0 if none |
| V | On success, (deadline − finish time) / (deadline − last mandatory gate), capped at 1. Otherwise 0. |
| R | Sum of cue credits divided by expected cues |
| I | Sum of interruption credits divided by expected interruptions |

One answered cue earns `max(0, 1 − response_ms / window_ms)`. The window is 1500 ms on standard pace and 7500 ms on extended. An unanswered cue earns zero. The last mandatory gate is wave five, dispatch three or dialog onset, as applicable. It is zero for the other tasks.

```text
timing = 10 R + 5 I     when interruptions are scheduled or injected
timing = 15 R           otherwise
score  = 50 S + 15 P + 10 A P + 10 V + timing
```

For example, three correct menu choices at 200, 400 and 600 ms yield S = P = A = 1, V = 8400 / 9000 and R = 1300 / 1500. This gives **97.333** points. A successful last-second guess can earn completion credit with little timing credit.

A correct attempt advances a newly credited step. A wrong click, invalid drop, wrong digit or ineffective action is a miss. A drag counts at release. Each entered digit is assessed separately. Movement, waits, valid backspaces, menu dismissal, and retracing already credited correct prefixes are neutral. Repetition cannot farm points. See [engine.ts](../src/core/engine.ts) for exact hit tests.

### Read the metrics together

| Measure | Population and interpretation |
| --- | --- |
| Completion | Successful episodes / scheduled episodes, including timeouts and agent errors |
| Accuracy | Total correct attempts / total scored attempts, pooled across episodes |
| Response p50 / p95 | Time from cue to first newly correct action, on **answered cues**. Pair with `responded / cueCount`. This is an end-to-end proxy for perception. |
| Interrupt p50 / p95 | Same statistic restricted to dialogs and instruction changes. Read with `interrupted / interruptionCount` and stale actions. |
| Decision p50 / p95 | First capture of a turn to validated return, including requests that return a wait. Excludes calls without actions. A batch can contain more than one action. |
| Frame age p50 | Time from the selected capture to validated return. For a sequential request this equals decision p50. The inspector also reports time through execution. |
| Finish time | Median duration over successful episodes only |
| Actions per second | Total newly credited steps / total active seconds, including unsuccessful episodes |
| Cost | Reported input and output tokens, estimated API USD and USD per successful episode. Missing prices or unknown charges make USD null. |

A missing percentile is null. A zero in a simulated run can be real. Quantiles linearly interpolate adjacent order statistics at position `(n − 1)q`. The score leaves cost separate so that pricing changes do not rewrite historical performance.

The [CSV exporter](../src/core/csv.ts) writes one row per episode, with protocol, suite, surface, agent type, clock, pace, delay, interval and call limit. Time columns use milliseconds and fractions use 0–1. Empty cells indicate unavailable values or an undeclared optional field. An explicit zero API fee remains 0. Text values starting with a formula marker receive a leading apostrophe in CSV. The original JSON retains the exact text.

Token totals cover the usage returned to the adapter. Timeouts, cancellations and malformed outputs can leave usage unobserved. Providers may still bill for them. A declared zero local API rate excludes hardware, energy, setup and subscription costs. For metered adapters, input and output prices are per million tokens. Cached tokens, tool surcharges and discounts need provider-side reconciliation.

### Response attribution

An end-to-end response is observable. The instant a model internally recognizes an instruction is hidden. The [timing analyzer](../src/core/timing.ts) therefore reports two additional diagnostics for all cues and for interruptions alone. These do not change scores.

**Capture lag** starts at the cue and ends at the first logged capture at or after that cue, before the next change. A streamed turn may log many frames. This measures a host-side opportunity to see an update. A recorded frame may be dropped later or ignored by the controller. Coverage includes every expected cue in the denominator. Quantiles use only cues with a recorded capture.

**Time to the first correct input** can be split when the input can be linked to a decision that selected a frame captured under the active cue. Match each delivered input in sequence to its command, including waypoints, multiple inputs at one timestamp and the exact step that first earned credit. For cue time T, selected frame F, validated return R and credited input A, the three components are

| Component | Duration | What it includes |
| --- | ---: | --- |
| Cue to selected frame | F − T | Time until the chosen observation, including earlier unsuccessful turns |
| Frame to reply | R − F | Frame age at return, including encoding, transport and remaining decision time |
| Reply to input | A − R | Imposed delay, scheduling and any steps in the same batch before the first correct input |

All three means use the same linked responses and sum to the mean response time up to rounding. The dashboard also lists correct inputs derived from a **prior frame** (F < T). Such actions can reflect prediction or coincidence. They count toward observed task outcomes and stay out of this decomposition. Desktop runs have no camera log, so their component timings are unavailable. A controller's claim about its selected frame cannot be independently authenticated.

For the [scripted instruction study](EXPERIMENTS.md#interrupt-an-active-decision), the operator cue has its own first-click measure. The [live leaderboard](https://wind127.github.io/DiveBench/#/leaderboard) excludes all operator-edited runs.

### Repeated misses

A long time limit can let an agent retry the same action hundreds of times. The [decision inspector](../src/web/Inspector.tsx) flags the longest sequence of **five or more consecutive identical failed decisions** in a single episode. This exploratory diagnostic was added after inspecting the extended trials. It has no impact on ranking.

1. Omit decisions that contain only waits or no actions. For other decisions compare the entire command arrays after normalization. Two commands with different coordinates, durations, digit strings or batching count as different.
2. Require the complete batch to have reached the environment, with one or more scored misses, zero newly credited steps, and no cue change between the selected observation and the last input. A turn that fails these conditions ends the series.
3. Keep attempts under a single cue. The first matching failed decision is part of the count. Report the first and last delivery timestamps. When lengths tie the earliest series wins.

Repeated misses can include deliberate retries. The count says nothing about the controller's internal state. The [statistical appendix](MEASUREMENTS.md#repeated-misses) links to the first miss in the longest published example for each model and track. The CSV columns `repeated_miss_series`, `decisions_in_series` and `longest_miss_series` report the corresponding number of series, total qualifying decisions and maximum length. All are zero if no sequence meets the threshold. A desktop trace has no decision metadata, so this analysis is unavailable for that surface.

## Comparison and uncertainty

A ranked comparison requires a single protocol, clock, surface, pace, imposed delay, minimum interval and call limit. Each agent has one identity and version, with exactly one episode for every shared (task, seed) pair. A public suite requires all six tasks for each seed, including every failure. Duplicate or unmatched cases, manually steered runs, hidden tabs and cancelled matches are rejected. Direct desktop comparisons are self-reported and isolated from the instrumented board.

The primary score is the arithmetic mean of episode scores. Equal task coverage gives each task equal weight. `report --json` calculates differences against the leader using a paired seed-block bootstrap. Each draw resamples whole seeds with replacement, keeping the tasks and agents together. The generator uses seed `0x5eeda11` and 4000 draws. The interval spans the 2.5th and 97.5th percentiles. Fewer than two seeds give no interval. The board repeats this calculation within each task when filtered. Intervals describe the finite course sample. They do not quantify hardware, provider, model sampling, or repeated-run variability.

### Published suites

| `--suite` | Seeds | Clock and pace | Added delay | Purpose |
| --- | ---: | --- | ---: | --- |
| `realtime` | 12 | Wall, standard | 0 ms | Timed model runs with a common action schema |
| `extended` | 6 | Wall, extended | 0 ms | More time and slower motion under the same schema |
| `json` | 12 | Wall, standard | 0 ms | Paired decoding control with JSON output only |
| `stream` | 6 | Wall, standard | 0 ms | First-frame and latest-frame controllers over WebSocket |
| `reference` | 20 | Virtual, standard | 200 ms | Deterministic screenshot policies |

Named suites fix the timing, course and observation interface. The CLI checks the decoder setting of a chat endpoint before any request. Use a streaming controller for `stream`, visual rules for `reference`, JSON object chat for `json`, or a schema-enabled chat, HTTP or Responses controller for `realtime` and `extended`. A custom run without `--suite` can test other combinations.

A named collection declares its `suite` alongside the protocol and episode list. The verifier checks the declared grid and timing in the browser and CLI. Files carrying different suite labels cannot be pooled, even when their seeds and timing match. An explicit `--suite` can check and label a complete unlabelled collection during a merge. A label conveys an operator declaration. The reviewer still needs the exact adapter and decoding configuration. The first 32 bits of SHA-256 of `DiveBench-v1-test-` plus the zero-based decimal index, read big-endian and reduced modulo 10000, yield the seeds. The six and twelve seed sets are prefixes of the twenty seed list. The browser and CLI share [the frozen seed lists](../src/core/suites.ts). [The Node implementation](../node/suites.ts) regenerates them for the test suite. The [latency lab](RESULTS.md) treats each delay as a separate condition.

## Evidence and trust

Use `node divebench.mjs verify file.json` for structural validation, chronological replay, matching of decisions to delivered inputs and score recomputation. Add `--full` for a comparable complete six-task grid, or `--suite realtime` to enforce one published plan. `npm run board:check` verifies every published table, SHA-256 digest and interval from its traces. `npm run study:check` verifies the latency conditions. `npm run interrupt:check` and `npm run desktop:check` cover the operator and desktop experiments. Use `npm run menu:check` for the duplicate-label study and `npm run restart:check` for the model cancellation study. The [matched model comparison](https://wind127.github.io/DiveBench/#/lab/conditions) checks both source tracks before displaying cells. It pairs a chat model with the same display name and version for the pace contrast. For the decoder contrast the schema version carries the `-schema1` suffix. These are declared versions of one model. The software cannot authenticate the underlying weights. The wire formats are available as [JSON Schemas](../schemas).

Replay rebuilds the deterministic environment from settings and events. Fonts and antialiasing can differ across platforms. The decision inspector reconstructs the state at capture and immediately before the last delivered input of that decision. The cross on both panels marks the same final pointer coordinate. Its bars omit decisions that contain only waits or no actions. For a delivered single click, the inspector can compare its distance to the moving target center with the target radius. On other click tasks it shows the nearest enabled control, measuring Euclidean distance to the nearest accepted integer coordinate. A rectangle includes its top and left edges and excludes its bottom and right edges. A click inside the wrong control still misses. These distances are post-run diagnostics and never enter the agent observation or score.

**Trust boundary.** A hash identifies bytes. A successful replay proves consistency with this engine. Neither verifies controller identity, hidden model state, claimed costs, clock authenticity or the operator's hardware. The public board is curated. Independent reruns, disclosed adapters and matched hardware matter for performance claims. Local history and imported files do not submit scores. See [contribution rules](../CONTRIBUTING.md).
