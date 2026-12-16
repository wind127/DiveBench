# Should an agent cancel work when the user changes their mind?

The scripted [interruption experiment](../node/interrupt.ts) lets a controller choose the newest frame before sending an action. A screenshot model has already started computing on an earlier image. If the user changes instructions during that computation, should a controller let the model finish, or should it abort and ask again?

This exploratory protocol was fixed after viewing the scripted intervention and the first part of the main model benchmark, before collecting the following paired runs. The results are outside the ranked suites.

## Design

Use the same three local 2B models, quantizations, schema decoder, prompt, action history and resource limits as in the [real-time track](EXPERIMENTS.md). Run UI-Venus, GUI-Owl, then Qwen, serially. Start a fresh server and run the six calibration prompts at seed 42 before each model. Start a new controller for each episode, with one request in flight at a time on the client. The inference server can retain its bounded cache between trials.

Each episode uses the standard 9 s dispatch task at 960 × 540. The harness requests a single manual change at 400 ms, records its actual delivery time, and leaves the scheduled 3000 and 6000 ms changes in place. To replace the original destination, move ahead by `1 + (seed % 3)` in the circular list Coral, Delta, Lunar, Pine. The controller gets the current visible instruction and a screenshot. It has no access to the steering event, seed, next destination or scoring state.

Both policies take their first screenshot at the beginning of a decision and continue to sample the public instruction at a minimum interval of 80 ms while waiting. Only the initial screenshot and its instruction are sent to the local model. The ordinary rendering, encoding, transport and model overhead are on the clock. The benchmark adds no artificial delay.

- **Finish** accepts the original reply, even when its instruction is out of date. The next decision sees the current state.
- **Restart** compares the visible text on each new observation against the pending request. On a change, it signals cancellation to the client and discards the old response. It records a one-millisecond wait based on the new frame, then starts a fresh decision at the ordinary camera cadence. This applies to manual and scheduled changes. The controller cannot undo an action that already arrived.

The cancellation marker is a call that cites a later frame in the same turn, with that frame last in the captured list, and whose only command is `{"type":"wait","ms":1}`. A model-issued wait cites the initial frame. The local server may continue working after a client aborts. A cancellation does not prove compute savings. Aborted requests have no reported token count. The local API fee is zero, and no energy or equipment costs are estimated.

## Sample

Calculate SHA-256 of `DiveBench-v1-restart-` followed by an integer from 0 to 11. Reduce the unsigned big-endian value of the first four bytes modulo 10000. In order, the seeds are 1588, 2436, 5120, 7233, 1159, 2472, 8941, 8144, 3304, 1282, 5561 and 7583. They are disjoint from the benchmark, desktop and menu seed sets. Each model sees both policies at each seed. Start with Finish at the first seed and alternate the leading policy. This yields 72 episodes.

## Outcomes

The primary outcome is a correct **first click after the manual change**, strictly before 3000 ms. Keep all 12 seeds per policy, including failures, timeouts and episodes with no qualifying click. Mark the first click as current destination, previous destination, other coordinate, or missing. Later scheduled switches cannot rescue a miss in this window.

For each model, report the mean paired difference in first-click success (Restart minus Finish), with a percentile interval from 4000 whole-seed bootstrap draws. A zero-width interval reflects the observed sample only. Also report how often the first decision was pending at the change, how often the new request was answered before 3000 ms, the median cue-to-correct-click time among those answers, the number of calls and cancellation markers, and complete task success. A lower conditional latency with fewer responses can be misleading. Delays, errors and later interruptions stay in the trace.

This is a comparison of local controller policies, specific to these prompts, models, seeds, hardware and change timing. Each pair is a separate wall-clock run. It does not isolate model internals, predict server-side cancellation on a paid service or establish general performance on native applications.

## Run and inspect

After [preparing the server](EXPERIMENTS.md#prepare-the-server-and-weights), repeat the following for `venus`, `owl` and `qwen` with fresh output files.

```sh
node experiments/local.mjs --agent venus --suite restart --weights .local/weights --llama .local/llama/llama-server.exe --out runs/restart-venus.json
```

Use `npm run restart:check` to verify the archived pairs. The [interactive comparison](https://wind127.github.io/DiveBench/#/lab/restart) links each policy to its recorded inputs.
