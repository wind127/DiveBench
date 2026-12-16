# Duplicate instructions and menu clicks

## Motivation

UI-Venus 1.5 2B made 542 clicks on the nested menu in the six-seed extended run. Of these, 420 landed in the 56-pixel-high read-only banner. In each of the six cases its first click was on the instruction. This suggested a testable explanation. A label such as **File** appears both in the request at the top of the screen and on the control the model needs to press.

This protocol was written after that observation and before running the additional controls. This is an exploratory follow-up. It has no bearing on the five ranked tracks.

## Intervention

Give both controllers the same separate textual instruction, initial layout, prompts, model configuration, sampling limits and input privileges. Both receive the complete 960 × 540 coordinate system. In the masked condition only, the [observation wrapper](../src/agents/mask.ts) fills the fixed rectangle from x = 44 up to 844 and y = 8 up to 48 with the existing banner background color. Upper bounds are exclusive. This hides the duplicate instruction pixels. The status dot, progress count, every selectable item and all pixels below the banner are untouched. The controller never gets hit boxes or hidden trial state. Both conditions still pay image encoding and transport time. The mask operation is on the clock.

A unit test checks the decoded raster, the original unmodified frame and the preserved text channel. The replay inspector uses the recorded view identifier to show the treated image at capture and the actual task screen at input.

## Sample and collection

The study uses the same three quantized models as the leaderboard. Each has a fresh server using the bounded cache, usual schema adapter, six warmup frames at calibration seed 42 and the same 9 s menu limit as the real-time suite. There is no extra delivery delay. Run the models serially in the order GUI-Owl, UI-Venus, Qwen. Within a model, pair full and masked trials and alternate the first condition between successive seeds. Model calls use fresh controller sessions per episode. The server may reuse its cache within a block.

Calculate SHA-256 of `DiveBench-v1-menu-` followed by the zero-based index 0 to 11. Interpret the first four bytes as an unsigned big-endian integer and reduce modulo 10000. The resulting seeds are 8985, 4930, 2316, 7288, 7471, 1548, 9510, 9387, 5455, 2652, 7166 and 830. They are disjoint from the original twenty benchmark seeds. Menu labels and layouts come from the same finite generator. Some particular paths can repeat.

## Analysis

Each model contributes 24 episodes. Retain failures and timeouts. The primary outcome is the fraction of episodes completing all three menu choices. The secondary outcome is the fraction selecting the correct root at least once. For each outcome report masked minus full, resampling whole paired seeds with 4000 draws. Also report the number of first clicks in the banner and the pooled count of banner clicks. Pooled clicks weigh long loops more heavily. A reduction in banner clicks alone does not establish better task performance.

These contrasts are specific to this rendered menu, the tested hardware and the common JSON action prompt. The treatment can change how the model allocates its visual attention. It also changes the image bytes and may affect inference caching. The traces do not expose internal model attention. Other applications may place essential content at the top of the viewport. Do not apply the mask to arbitrary desktops.

## Reproduce

After [preparing the model server and weights](EXPERIMENTS.md#prepare-the-server-and-weights), select each of the three aliases and a fresh output file.

```sh
node experiments/local.mjs --agent owl --suite menu --weights .local/weights --llama .local/llama/llama-server.exe --out runs/menu-owl.json
node divebench.mjs report runs/menu-owl.json --json
```

Here `menu` is a study option of the local model launcher. The general CLI keeps this as a custom, unranked comparison. The [runner](../experiments/menu.ts) saves a new pair of files for each model. `npm run menu:check` verifies the archived study. Inspect individual decisions in the [interactive analysis](https://wind127.github.io/DiveBench/#/lab/menu).
