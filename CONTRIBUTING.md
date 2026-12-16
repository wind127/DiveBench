# Contributing to DiveBench

A result is useful when another person can replay a failure, reproduce the comparison conditions and understand what the controller was allowed to see. A connector or a small counterexample is welcome even without a leaderboard entry.

## Submit a run for review

1. Pick a track from the [protocol](docs/PROTOCOL.md#published-suites) and read the [experiment recipe](docs/EXPERIMENTS.md). Match the environment, seeds, task order within a seed, pace, clock, input delay, interval and call limit. Run every case once and retain all failures. Keep endpoint and decoder changes under a new controller version.
2. Use an adapter whose inputs are available to other participants. Declare hand-coded task knowledge, templates, preprocessing, prediction, memory and retry logic. Use a unique display name and a stable version. A browser desktop label alone cannot establish a verified model identity.
3. Make a directory under `submissions/<agent>-<version>/` in your fork. Include the compact JSON export as `evidence.json` and the [run description](#run-description) as `README.md`. Provide the adapter source or a pinned public link. Do not include credentials, private screenshots, machine usernames, logs with tokens, or model binaries.
4. Verify the file and compare it against the relevant public cohort. This example assumes the **realtime** suite. Use a fresh path for the merge.

```sh
node divebench.mjs verify submissions/my-agent-v1/evidence.json --suite realtime
node divebench.mjs merge public/data/realtime.json submissions/my-agent-v1/evidence.json --suite realtime --out runs/proposed.json
node divebench.mjs report runs/proposed.json --json
```

5. Open a pull request with the evidence, description and any proposed integration. Leave published data unchanged until review. For new hardware, clocks, paces or input privileges, propose a separate cohort. Multiple versions with the same agent name cannot appear in one ranking.

The [leaderboard](https://wind127.github.io/DiveBench/#/leaderboard) is a reviewed snapshot. Import JSON compares one or several files in browser memory. No browser action uploads a score. The verifier reconstructs outcomes and chronology. Controller identity, access to hidden state, send times and provider usage remain trust questions for reviewers.

### Run description

- Agent name, version, source revision, model identifier, weight digest or provider snapshot.
- Commands from a clean checkout, exact config with secret values removed, prompt and sampling settings.
- Inputs available to the controller. Include any pretraining on public cases, prior instruction history and whether it can receive concurrent frames.
- Collection date in UTC, OS and runtime, CPU/GPU and RAM or API region, model cache, parallelism, network, rate limits and warmup.
- Number of scheduled cases, terminal reasons, interruptions, retries, excluded data and explanation of any restart. Include raw evidence for every scored case.
- Cost source and date, price units, any known missing usage, or explicit unknowns.
- Evidence SHA-256 and a short failure analysis. Include both a success and a failure when available.

### Review process

Reviewers first replay the evidence using a trusted copy of the verifier. They check the manifest against the track, review the adapter and reproduction instructions, and request an independent rerun where appropriate. They do not execute untrusted submission code with provider credentials. If accepted, they merge complete cohorts and regenerate `public/data/board.json` with `npm run board`. Then run `npm run results` and review the updated report and both README files before release. The experimental pairing view uses only the matching models described in the [protocol](docs/PROTOCOL.md#evidence-and-trust). A new track also needs a suite definition and accurate interface copy.

For private work, keep results in `runs/`, which Git ignores. A new dashboard snapshot can be tested locally with `npm run build` and `npm run arena`.

## Develop the framework

```sh
npm ci
npm run dev
npm test
npm run check
```

On a host without a supported browser, install the matching Chromium build with `npx playwright install chromium`. The test config uses Edge when present on Windows. See [the README](README.md) for individual commands. To test another rendering engine, use `npx playwright install webkit` or `npx playwright install firefox`. Set `DIVEBENCH_BROWSER` to `webkit` or `firefox` for the `npm run test:e2e` invocation. These optional runs exercise the site. The desktop holdout keeps its declared browser and display settings.

- Keep task state and scoring in `src/core`. Rendering reads state. Controllers receive pixels and the visible task instruction. Never send the seed or answer key to a controller.
- Add deterministic tests for the success, recovery, timeout and interruption paths. Use actual pointer and keyboard input for browser regressions.
- Use `npm run schemas` after changing the wire types. Preserve v1 replay semantics. Changes to scoring, geometry or event order that invalidate historical evidence require a new protocol version and a migration plan.
- Match the bilingual interface. Keep the English task instructions constant across display languages.
- Format source with `npm run format`. Generated evidence files are compact data, so avoid reformatting them by hand.

## Update the recorded demo

Run `npm run showcase` to render the README animation, a still frame, a WebP loading poster and a social preview under `runs/showcase/`. The script uses the same task renderer and cursor overlay as the site. It samples the measured WebSocket duel at 100 ms intervals. The playback starts at 9,170 ms, wraps at the end of the 11 s trial and repeats. The two hit counters cover the full six-seed comparison.

When changing the featured episode, update the landing page and both READMEs together. Review `duel.gif` and `social.png` before copying them to `docs/assets/` and `poster.webp` to `public/`. Run the homepage browser tests to check the links, data and deployment instructions.

Code contributions are accepted under the repository's [MIT license](LICENSE). Only submit traces and other material you have permission to publish.
