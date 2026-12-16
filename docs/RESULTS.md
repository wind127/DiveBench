# DiveBench v0.1 evaluation

**What does a completion rate miss?** Two controllers in a timed streaming experiment both finished 30 of 36 tasks. While they were deciding, the screen kept moving. Changing which frame informed a decision raised moving-target hits from 4 of 30 to 17 of 30. During a separate intervention at a requested 120 ms, the controller using an older frame clicked the former destination on every seed. The one reading newer frames chose the revised destination on its first click on all six.

[中文](RESULTS.zh-CN.md) · [Live board](https://wind127.github.io/DiveBench/#/leaderboard) · [All tables](MEASUREMENTS.md) · [Methods and commands](EXPERIMENTS.md) · [Scoring protocol](PROTOCOL.md)

| Question | Evidence | Episodes |
| --- | --- | ---: |
| How well do three local vision models act under real time pressure? | [Standard pace, action schema](../public/data/realtime.json) | 216 |
| Does changing pace affect the outcome? | [Extended pace, same schema](../public/data/extended.json) | 108 |
| How much does action formatting matter? | [Standard pace, JSON only](../public/data/json.json) | 216 |
| Which frame should a controller use? | [Two WebSocket policies](../public/data/stream.json) | 72 |
| Can known policies reproduce the task scores? | [Fixed-delay reference](../public/data/reference.json) | 360 |
| What if the user changes a target during a decision? | [Scripted changes](../public/data/interrupt/index.json) | 48 |
| Does the timing pattern replicate on the same host? | [Second set of scripted changes](../public/data/interrupt-repeat/index.json) | 48 |
| Should a model wrapper abandon a pending decision on a new cue? | [Finish or restart](../public/data/restart/index.json) | 72 |
| Is the instruction banner drawing clicks? | [Paired menu study](../public/data/menu/index.json) | 72 |
| How does performance change across input delays? | [Eleven delays](../public/data/latency/index.json) | 440 |
| Does the browser record real pointer and keyboard input? | [Desktop holdout](../experiments/desktop/holdout.json) | 72 |
| Can one browser session run the complete fixed plan? | [Single-session check](../experiments/desktop/session.json) | 36 |
| **Total in the release audit** | **972 ranked across five separate tracks, 788 diagnostic** | **1,760** |

The total counts executions. Many conditions deliberately share seeds. Forty reference episodes and their 200 ms latency counterparts repeat the same settings. Exploratory runs used to select the workflow, [terminal pilots](PILOT.md) and encoder measurements are separate. All results below use measured events or explicitly identified virtual time. No trial estimates Skydive performance. The OpenAI Responses adapter was checked with contract tests only.

## Why equal completion can hide a real-time failure

Both WebSocket controllers completed **30 of 36** episodes. Both passed every non-tracking task and failed all six moving-target episodes. Those are the same outcomes at the task level. Watch the [paired tracking replays](https://wind127.github.io/DiveBench/#/replays/stream?agent=First+frame&with=Latest+frame&task=tracking) to see how they differ.

| Measure | First frame | Latest frame |
| --- | ---: | ---: |
| Moving targets hit | 4/30 | 17/30 |
| Pooled action accuracy | 48.1% | 65.9% |
| Decision p50 | 364 ms | 367.5 ms |
| Selected frame age at reply, p50 | 364 ms | 170 ms |
| Correct response p50 | 529.5 ms | 430 ms |
| Interrupts answered | 18/18 | 18/18 |
| Interrupt response p50 | 685 ms | 430.5 ms |
| Overall score | 78.234 | 80.698 |

The two controllers share a screenshot policy. Each waits 240 ms from the first received observation in a turn. The first holds that image. The second replaces it with the most recent available image until the timer fires. Decision durations include the socket and processing overhead. The difference in median frame age at reply was 194 ms. The paired advantage of the latest frame was +2.465 points when computed before rounding the two overall scores. The [statistical appendix](MEASUREMENTS.md#stream) includes the number of logged frames and the response decomposition.

For interruptions, the first-frame controller took a mean 341.5 ms to select the frame behind its correct response, another 360.9 ms to return the decision and 0.2 ms to deliver it. The latest-frame controller took 264.2, 173.9 and 0 ms respectively. These means refer to the same 18 answered interruptions in each condition. The first capture after a change could occur much earlier and be ignored by the policy.

[Raw WebSocket episodes](../public/data/stream.json) · [Controller implementation](../examples/stream.ts) · [Repeat the comparison](EXPERIMENTS.md#repeat-the-websocket-comparison)

## An instruction arrives while an agent is deciding

A scripted operator issued a revised destination at four requested times under the same two WebSocket controllers. All 48 runs eventually answered that extra cue. A first click toward the former destination was still a mistake. Every row below uses all six matched seeds. Times are relative to the actual change for response, and relative to task start for the requested offset.

| Requested change | First frame, correct first click | Latest frame, correct first click | First frame, response p50 | Latest frame, response p50 |
| ---: | ---: | ---: | ---: | ---: |
| 40 ms | 0/6 | 6/6 | 618.5 ms | 262.5 ms |
| 120 ms | 0/6 | 6/6 | 539 ms | 194.5 ms |
| 200 ms | 0/6 | 3/6 | 464.5 ms | 296.5 ms |
| 280 ms | 2/6 | 1/6 | 372.5 ms | 370.5 ms |

At [120 ms, seed 396](https://wind127.github.io/DiveBench/#/lab/interrupt?offset=120&seed=396), the operator changed Delta to Lunar. The first controller used the 0 ms frame, clicked the old team at 332 ms and corrected 549 ms after the change. The other selected a frame at 270 ms and clicked the correct team at 329 ms, 198 ms after its change. The two clicks happened only three milliseconds apart.

At 280 ms the update arrived during the first decision in only 4/6 and 5/6 cases, respectively. Some first actions had already finished. The measured 280 ms row mixes in-flight changes with a new dispatch after the first one. Timer overshoot and socket delivery matter, especially at the end of a decision window. The paired intervals reflect just six seeds. Identical outcomes on all seeds give a zero-width empirical interval and say little about another machine.

These operator-edited runs are excluded from ranking. The collector initially finished writing all four trace files but missed the child-process shutdown event. Rebuilding the manifest from the original files retained all 48 runs. The independent Python audit rechecked the event outcomes and timings.

### What changed on a second run?

After the collector fix we repeated all 48 episodes. The collector exited normally and both implementations rechecked the new files. Every additional cue was answered again. These repeats use the same six seeds on the same host. They measure sensitivity to timing and provide no additional independent tasks.

| Requested change | First frame, correct first click | Latest frame, correct first click | First frame, response p50 | Latest frame, response p50 |
| ---: | ---: | ---: | ---: | ---: |
| 40 ms | 0/6 | 6/6 | 607 ms | 252 ms |
| 120 ms | 0/6 | 6/6 | 521 ms | 174.5 ms |
| 200 ms | 0/6 | 0/6 | 440.5 ms | 440 ms |
| 280 ms | 2/6 | 0/6 | 342.5 ms | 345.5 ms |

The behavior at 40 and 120 ms held up. The 200 ms result for Latest frame fell from 3/6 to 0/6. At [seed 817 in the original](https://wind127.github.io/DiveBench/#/lab/interrupt?offset=200&seed=817), the cue arrived at 224 ms and the controller acted on a frame captured at 276 ms. [On repeat](https://wind127.github.io/DiveBench/#/lab/interrupt?offset=200&seed=817&run=2), the cue arrived at 207 ms and the controller used a 187 ms frame. The host had captured another frame at 280 ms before it received the reply at 299 ms. The capture log alone cannot tell us when that frame reached the controller. The choice of frame and its age can matter as much as the nominal camera rate.

[Repeat traces](../public/data/interrupt-repeat) · [Interactive timeline](https://wind127.github.io/DiveBench/#/lab/interrupt) · [Evidence](../public/data/interrupt) · [Intervention design](EXPERIMENTS.md#interrupt-an-active-decision)


## Should the controller cancel a pending request?

The streaming experiment let a controller switch to a newer observation just before it acted. A screenshot model may already be generating a reply to the old instruction. In [this follow-up](REDIRECT-STUDY.md), we requested a new destination at 400 ms. One controller let the model finish. The other watched the visible text, dropped the pending reply on a change, and started a new request. The next scheduled dispatch at 3,000 ms closed the window. Each controller saw the same 12 new seeds per model.

| Model | Policy | New team first | Old team first | Other | No click | Answered before 3 s | Response p50 | In flight | Calls | Cancellations |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| GUI-Owl | Finish | 0 | 6 | 3 | 3 | 2 | 2,361 ms | 12 | 53 | 0 |
| GUI-Owl | Restart | 0 | 0 | 0 | 12 | 0 | — | 12 | 63 | 35 |
| UI-Venus | Finish | 0 | 11 | 0 | 1 | 3 | 2,348 ms | 12 | 53 | 0 |
| UI-Venus | Restart | 3 | 0 | 0 | 9 | 3 | 2,211 ms | 11 | 64 | 34 |
| Qwen | Finish | 0 | 8 | 0 | 4 | 1 | 2,312 ms | 12 | 51 | 0 |
| Qwen | Restart | 3 | 0 | 0 | 9 | 3 | 2,224 ms | 12 | 65 | 36 |

The first four outcome counts add to 12 in each row. An answer can follow a wrong first click. Response p50 counts only those answers, measured from the actual change. In flight counts episodes with a first decision pending when the change arrived. Calls and cancellations include the entire nine-second episode, including the two later switches. All 72 full tasks reached the deadline. The runner recorded no adapter errors.

| Change in correct first clicks, Restart minus Finish | Percentage points | Paired 95% interval |
| --- | ---: | ---: |
| GUI-Owl | 0 | [0, 0] |
| UI-Venus | +25 | [0, +50] |
| Qwen | +25 | [0, +50] |

[UI-Venus at seed 8941](https://wind127.github.io/DiveBench/#/lab/restart?model=venus&seed=8941) clicked the former team at 2,602 ms under Finish. With Restart it discarded the first request, used a frame at 550 ms and selected Delta at 2,834 ms. It beat the next dispatch by 166 ms. [At seed 7233](https://wind127.github.io/DiveBench/#/lab/restart?model=venus&seed=7233), Finish made the old choice at 701 ms and corrected it at 2,855 ms. Restart never clicked within the window. Both policies answered the change on three seeds, with no overlap between the two sets.

Across models, first clicks on the old team fell from 25/36 to 0/36. Trials with no click rose from 8/36 to 30/36. In both conditions the controllers answered six changes within the window, including recoveries. In one [UI-Venus Restart trial](https://wind127.github.io/DiveBench/#/lab/restart?model=venus&seed=5561), the initial action and the change both landed at 403 ms. The recorded order puts that click first. The first click after the change came at 2,468 ms. This trial stays in the comparison even though its initial request was already complete.

GUI-Owl made six first clicks on the old team under Finish. Restart eliminated those clicks but also missed all twelve windows, losing two recoveries. For Qwen, three restarts produced a correct first click and the remaining nine produced no click during the window. Its interval includes zero. The signal to cancel is sent to the client. The server can continue computing, and aborted calls may have no reported token count. The results describe this host and its deadlines. They give no guarantee of compute savings or equivalent behavior on another serving stack.

[All model pairs](../public/data/restart) · [Study design](REDIRECT-STUDY.md) · [Interactive inspection](https://wind127.github.io/DiveBench/#/lab/restart)

## Three local vision models under time pressure

We compared [three 2B models](EXPERIMENTS.md#repeat-the-local-vision-model-runs) on one laptop with a GTX 1650 Ti. The agents received screenshots, current instructions and recent actions. Each served one decision per request. All three used Q4_K_M weights, Q8_0 projectors and the same action prompt. The benchmark clock ran during capture, transport and inference. No additional input delay was injected.

### Standard pace

The action schema permits a click, drag, number entry, key or wait. The [real-time leaderboard](https://wind127.github.io/DiveBench/#/leaderboard/realtime) uses 12 seeds, six tasks per seed. All 216 episodes reached success or a time limit. The intervals in this table are 95% seed-block bootstrap intervals.

| Controller | Score / 100 | Completed | Accuracy | Steps/s | Correct responses | Interruptions handled |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| UI-Venus 1.5 2B | 26.896 [24.753, 28.490] | 22/72 | 37.2% | 0.229 | 57/156 | 24/36 |
| GUI-Owl 1.5 2B | 15.085 [12.585, 16.994] | 11/72 | 10.2% | 0.108 | 51/156 | 18/36 |
| Qwen3-VL 2B | 6.880 [3.906, 10.180] | 3/72 | 13.2% | 0.099 | 38/156 | 10/36 |

The largest difference came from the form. UI-Venus made **96 correct steps in 96 attempts**, completing all 12 forms. GUI-Owl took 422 attempts, gained 20 steps and submitted no correct form. In the interrupted export GUI-Owl finished 11/12, one more than UI-Venus. Each model had at least one successful export.

All three struggled with the time-dependent tasks. The agents missed all 154 scored moving-target attempts. None completed all three live dispatches on any seed, although UI-Venus got 24/36 individual dispatches right. Its median response to an answered interruption was 2,562.5 ms. A standard dispatch lasts 3,000 ms. The [timing breakdown](MEASUREMENTS.md#realtime) attributes a mean of 572 ms to waiting for the selected screenshot and 2,046 ms to obtaining the action on 24 linked interruption responses.

### Does the output format matter?

At the same pace and on the same 72 cases per model, we changed the decoder from any JSON object to the action schema. The model prompt and image geometry stayed fixed. The two conditions ran in separate blocks.

| Controller | JSON only | Action schema | Paired change in completion, percentage points [95% interval] |
| --- | ---: | ---: | ---: |
| UI-Venus | 1/72 | 22/72 | +29.17 [25.00, 33.33] |
| GUI-Owl | 10/72 | 11/72 | +1.39 [0.00, 4.17] |
| Qwen | 5/72 | 3/72 | −2.78 [−6.94, 0.00] |

UI-Venus had **60 agent errors** with JSON alone and none with the schema. All 60 error episodes ended in a reported model response with token usage and no accepted action. The [adapter](../node/adapters.ts) retains usage on invalid actions and omits raw model text. The evidence cannot recover the exact invalid strings. Reporting only accuracy on accepted actions would hide this failure. The other two models had no error terminations under either condition. The gain from restricting the output was specific to this controller.

[Compare matched cases](https://wind127.github.io/DiveBench/#/lab/conditions?mode=decoder&agent=UI-Venus+1.5+2B) · [JSON-only traces](../public/data/json.json) · [Paired estimates](MEASUREMENTS.md#matched-model-conditions)

### Does a slower environment help?

We repeated the action-schema runs on six shared seeds with the task clock slowed fivefold. This expands the deadlines, intervals between changes and timing credit windows together. The comparisons below keep only the same 36 cases per model on each side.

| Controller | Standard pace | Extended pace | Paired change in completion, percentage points [95% interval] |
| --- | ---: | ---: | ---: |
| UI-Venus | 11/36 | 18/36 | +19.44 [16.67, 25.00] |
| Qwen | 3/36 | 10/36 | +19.44 [11.11, 27.78] |
| GUI-Owl | 6/36 | 3/36 | −8.33 [−13.89, −2.78] |

UI-Venus completed all six dispatch tasks under extended timing. Qwen completed five. GUI-Owl lost three previously successful exports. The three models together achieved just **seven moving-target hits in 460 attempts**. No model finished a complete five-wave round, drag task or menu in either timing condition. Extra time gave some controllers scope to correct an error and others more chances to repeat it.

[Inspect the pace comparison](https://wind127.github.io/DiveBench/#/lab/conditions?mode=pace&agent=UI-Venus+1.5+2B) · [Extended traces](../public/data/extended.json) · [Complete per-task results](MEASUREMENTS.md#extended)

## Can duplicate text draw clicks away from controls?

In the extended run UI-Venus sent 420 of its 542 menu clicks to the read-only banner. The same text was already provided separately. For a [paired follow-up](MENU-STUDY.md), we hid only that duplicate text in the image. The model still received the exact written instruction. All clickable pixels and coordinates stayed the same. We used 12 additional seeds per model, alternating the two conditions in each pair. The 72 episodes in this table are excluded from the leaderboard.

| Model | Full menu, original | Full menu, masked | Completion difference, pp [95% interval] | Correct root, original → masked | First click in banner, original → masked |
| --- | ---: | ---: | ---: | ---: | ---: |
| GUI-Owl | 4/12 | 12/12 | +66.7 [41.7, 91.7] | 5 → 12 | 1 → 0 |
| UI-Venus | 0/12 | 3/12 | +25.0 [0, 50.0] | 4 → 12 | 11 → 0 |
| Qwen | 1/12 | 4/12 | +25.0 [−8.3, 58.3] | 2 → 12 | 10 → 0 |

On [seed 7166](https://wind127.github.io/DiveBench/#/lab/menu?model=owl&seed=7166), the full-screen GUI-Owl trial made 22 clicks in the banner. Its first click went to (96, 25). With the duplicate text hidden, the first click went to Edit at (175, 132). It completed Edit → Transform → Mirror in three clicks and 6,419 ms. Across the 12 pairs, however, **only one original first click** was in the banner. Avoiding that one error cannot explain the entire GUI-Owl gain.

UI-Venus sent 101 of 114 original clicks to the banner. It reached the correct root on every masked trial. Nine still ended without completing the path. At [seed 8985](https://wind127.github.io/DiveBench/#/lab/menu?model=venus&seed=8985), the first two choices were correct on the masked screenshot. The third click failed. The sequence reveals a residual difficulty that the first-click metric misses.

Qwen sent 175 of 218 original clicks to the banner. It completed four masked trials and lost its sole original success at [seed 8985](https://wind127.github.io/DiveBench/#/lab/menu?model=qwen&seed=8985). The interval for its completion change includes both gains and losses. All three models opened the right root in 12/12 masked trials. Across the three models, only 19 of those 36 masked trials finished all three steps.

The new layouts, prior images in the server cache and requested paths differ from the main suite. The estimates compare only the two views within the new pairs. Removing repeated pixels may affect localization or caching. The results cannot identify an internal attention mechanism or justify hiding content in an arbitrary application.

[Full study summary](../public/data/menu/index.json) · [Unaggregated pairs](../public/data/menu) · [Inspection view](https://wind127.github.io/DiveBench/#/lab/menu)

## When more time buys more wrong clicks

A post-run diagnostic flags sequences of at least five identical, fully delivered decisions that miss without progress or a new cue. Wait-only calls are omitted. The [decision inspector](https://wind127.github.io/DiveBench/#/replays/extended/sequence-3756-extended-canvas-node-wall-0-80-1024-0?agent=Qwen3-VL+2B&task=sequence&at=3838) links the first and last misses in the longest such sequence. The diagnostic leaves the original scoring rules intact.

- On seed 3756, Qwen opened a new request at 1,915 ms. From 3,838 through 74,751 ms, it made **249 consecutive unsuccessful clicks** at (647, 215). It never chose the requested team. The clock allowed many more attempts at the same action.
- On seed 817, GUI-Owl [completed the standard pop-up task](https://wind127.github.io/DiveBench/#/replays/realtime/popup-817-standard-canvas-node-wall-0-80-1024-0?agent=GUI-Owl+1.5+2B&task=popup&at=7686) in 7,686 ms. In the extended condition it prepared the copy before the dialog appeared. A click at (659, 346) dismissed that dialog at 10,558 ms. The following **133 clicks** landed on exactly the same pixel. The Save copy button started at y = 348. The [last click](https://wind127.github.io/DiveBench/#/replays/extended/popup-817-extended-canvas-node-wall-0-80-1024-0?agent=GUI-Owl+1.5+2B&task=popup&at=49777) was still two pixels above it.

Repeated near misses can inflate attempts and reduce pooled accuracy. A course can also get harder for a specific policy when moving the cue changes the preceding screen or the action history. These traces show the sequence of errors. They cannot tell us why the model kept selecting the same coordinate.

## A controlled input delay sweep

The [latency lab](https://wind127.github.io/DiveBench/#/lab) contains **440 deterministic episodes**. For each of 20 seeds, two screenshot controllers face the same five moving targets at 11 imposed input delays. Both know the configured delay. Vector estimates velocity from successive frames for delays of at least 80 ms. Pixel uses the latest observed center.

- At 80 ms both controllers passed 20/20 runs.
- At 200 ms Vector hit 100/100 targets, completing 20/20 runs. Pixel hit 65/100, completing 3/20. The paired gap in targets hit was **35 percentage points**, with a seed-block interval of 25 to 44 points.
- At 400 ms Vector still passed 20/20 runs. Pixel passed none. The position saved in a screenshot can be correct while the delivered click misses.

The 200 ms condition is a separate execution of the same cases as the tracking subset of the reference suite. It is checked for exact equality and provides no additional independent seeds. The [reference track](https://wind127.github.io/DiveBench/#/leaderboard/reference) also includes Anchor, a controller that keeps following the first routing instruction. Its missed changes demonstrate why interruption coverage belongs next to the latency percentile.

[Study manifest](../public/data/latency/index.json) · [All reference episodes](../public/data/reference.json) · [Reproduction](EXPERIMENTS.md#repeat-a-reference-or-latency-run)

## Reducing screenshot overhead

Encoding six task screens inside the decision loop exposed a transport cost that the virtual clock excludes. A second lossless path reads RGBA pixels and applies level 1 DEFLATE to unfiltered scanlines. Each of the six screens was checked byte for byte after decoding. The timing test alternated encoder order for 32 pairs per screen.

| PNG path | Samples | p50 | p95 | Median bytes |
| --- | ---: | ---: | ---: | ---: |
| Native canvas | 192 | 80.389 ms | 298.358 ms | 109,292 |
| Fast RGBA | 192 | 14.999 ms | 40.023 ms | 165,926.5 |

The median encoding time fell by about 81%, while the median file grew by about 52%. The Node runner uses the faster path for these local evaluations. On a remote endpoint, the larger upload could offset the gain. [Paired measurements](../experiments/encoding/paired.json) and [measurement method](EXPERIMENTS.md#measure-image-transport-overhead).

A first end-to-end Python HTTP pilot on seed 80 hit 3/5 targets in 24 attempts with the [native encoder](../experiments/encoding/http-native.json). A later run hit 5/5 in five attempts with the [fast encoder](../experiments/encoding/http-fast.json). The pilots were sequential, single-seed debugging runs with uncontrolled host load. They motivated the paired microbenchmark. They cannot isolate the encoder's effect on success.


## Did prediction help through the real browser?

The first browser trial changed how we tested screenshot age. [Pixel](../experiments/desktop/pixel-396.json) used the center seen in the image. It hit one of five moving targets in 24 clicks. [Vector](../experiments/desktop/vector-396.json) estimated how much time had elapsed during capture and processing, then extrapolated from two positions. It hit all five in six attempts. That single seed informed development and stays out of the following analysis.

We ran fresh browser sessions on six previously unused seeds. Both policies read Playwright screenshots and the accessible instruction label, then used the browser mouse and keyboard. Order alternated across seeds. **Both passed all 30 non-tracking cases.** The difference came from moving targets.

| Measure on the six held-out seeds | Vector | Pixel |
| --- | ---: | ---: |
| All tasks completed | 36/36 | 30/36 |
| Moving targets hit | 30/30 | 13/30 |
| Tracking attempts | 39 | 167 |
| Hit on first attempt | 23/30 | 3/30 |
| Median distance from center on first attempt | 3.4 px | 52.9 px |
| Accuracy across all tasks | 94.3% | 46.3% |
| Interrupt response p50 | 220.5 ms | 195.5 ms |
| Mean score | 93.932 | 81.956 |

Vector's advantage in target coverage was 56.7 percentage points, with a 95% paired interval from 40.0 to 73.3. The score difference was 11.976 points [11.419, 12.537]. Pixel had the lower median interruption time on these runs. The extra first-attempt analysis was added during data collection. It shows where a click landed relative to the center of the disk at delivery. The disk radius ranged from 28 to 36 px. Averaging across successful and failed waves helps reveal errors hidden by retries.

These are task-specific controllers in a 1400 × 900 headless Edge window at scale 1. The results check browser input and recording under one timing setup. They cannot authenticate the controller, infer its capture timestamps from the browser trace or predict how a desktop agent would perform in other software.

[Inspect every first click](https://wind127.github.io/DiveBench/#/desktop/results) · [Desktop episodes](../experiments/desktop/holdout.json) · [Summary and intervals](../experiments/desktop/index.json) · [Reproduction](EXPERIMENTS.md#repeat-the-desktop-validation)

As an additional integration check, the coding agent that developed DiveBench operated the desktop surface in an isolated browser with screenshots and keyboard and pointer input. It finished five of six tasks on one Extended seed. The [pilot notes](PILOT.md#a-second-interface-check-in-the-browser) include this non-independent check and a separate terminal run. Neither is included in the tables.

### One session from start to export

After adding the [fixed 36-task mode](https://wind127.github.io/DiveBench/#/desktop?set=study), we repeated the Vector run in one uninterrupted browser session. The controller completed 36/36, hit all 30 moving targets in 37 attempts and made 150 correct attempts out of 157 across all tasks. All 18 interruptions were answered. The median interruption response was 276.5 ms. This test exercised automatic transitions and one combined export on the same six seeds. The measured differences from the earlier run mix timing, browser state and session effects. The [session evidence](../experiments/desktop/session.json) and [summary](../experiments/desktop/session-summary.json) are kept separate from the original pairs.

## How far the results travel

- **Controller and model.** The comparison measures each quantized model with a shared prompt, image encoder, action mapping, server build and host. Different task-specific prompts, precision, image token budgets or machines may change the order. The llama.cpp server warned that Qwen-VL grounding can benefit from at least 1,024 image tokens. We used its default image settings throughout. The same 960 × 540 PNG need not yield the same visual representation across models.
- **Timing.** Wall time includes frame construction, transport, inference and scheduling. The first correct action is a proxy for observable response. It cannot reveal the moment of internal recognition. Response medians omit unanswered cues. A slow or failing agent may answer only easy cues. Read medians with coverage and stale actions. The extended suite changes several timing quantities at once.
- **Sample and order.** The planned cases use small, public seed sets on one laptop. Repeated layouts and host cache effects are possible. Blocks ran serially with fixed order and warmups. Seed-block intervals use 4,000 resamples. They describe variation across this set of tasks and seeds. They do not cover repeated model sampling, hardware variance or statistical multiplicity.
- **Scope.** Six synthetic screens cover specific control skills. They use English instructions, one viewport, a limited action vocabulary and scheduled changes. They do not measure unrestricted desktop navigation or long-horizon productivity. The operator study uses a scripted change, with genuine live changes also available in the arena.
- **Cost.** All three models ran locally. An API cost of USD 0 excludes hardware, energy, model storage and staff time. Interrupted calls may consume tokens without returning usage. The appendix reports tokens received by the adapter. Use provider bills to reconcile a paid run.

## Verify the results

From a clean checkout run the [audit commands](EXPERIMENTS.md#audit-the-release). In the browser, select **Verify locally** on a leaderboard track to hash its data and replay the recorded inputs. A verified trace proves that its metrics follow from these events and rules. It does not prove which controller generated them.
