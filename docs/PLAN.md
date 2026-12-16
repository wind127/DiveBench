# DiveBench v0.1 delivery plan

**Goal** — Ship a reproducible, open-source arena for real-time computer-use agents. A visitor should be able to watch two agents compete, drive the same tasks directly, change a live instruction, and trace a leaderboard score back to the input events that produced it.

| Phase | Acceptance test |
| --- | --- |
| 1 · Protocol | Freeze the viewport, time units, observation boundary, task generator, versions, and event order. The same seed and inputs produce the same state. |
| 2 · Environment | Exercise hits and misses, pointer capture and drops, cascading menus, modal blocking, keyboard entry and revised instructions. Check deadlines, wrong actions and recoverability. |
| 3 · Agents | Feed pixels and visible instructions to at least two independent policies, a language-neutral adapter and the Responses computer tool. No model credentials in the browser. Keep desktop sessions separate. |
| 4 · Evidence | Retain ordered inputs, decisions, charges, terminal reasons and raw response times. Recompute outcomes from inputs. Reject malformed or incomparable runs. |
| 5 · Arena | Run head-to-head or by hand. Support live changes, pause and seek in replay, local import/export, per-task analysis, mobile viewing and keyboard controls. |
| 6 · Experiments | Run paired trials with fixed seeds, inspect failures, test improvements on held-out seeds and publish actual traces, uncertainty and limitations. Separate measured, virtual and desktop runs. |
| 7 · First visit | Explain which failures the benchmark catches. Show the same recorded duel on GitHub and the bilingual site. Check seek, paired replay, task previews, clipboard fallback and three-line setup on a fresh clone. |
| 8 · Release | Check a clean installation, tests, visual snapshots, browser workflows, license, documentation, GitHub source and the public board. Confirm the deployed version against the tested revision and test the offline launcher. |

## Interface brief

A race should be legible from the first frame. Use a single arena with course selectors and a right-hand timing desk. A shared trajectory is useful for moving targets. Split or switch viewpoints when the two desktops diverge. The home page uses an actual pair of trials. A user can seek to any millisecond, open the decision inspector or enter a task directly.

```text
DiveBench      Arena    Desktop    Leaderboard    Replays    Lab    Guide       Language   GitHub
Live arena / slogan                                   Seed       Start match
Moving targets     Drag & drop    ...                             Live switch
[ instrumented viewport with cursor trails ]  [ agents and comparable times ]
[ playback, clock and event markers        ]  [ chronological action feed  ]
```

Use Manrope for interface text, IBM Plex Sans for compact data and tabular numerals. The palette pairs ink (#13213a) and mist (#f5f7fb) with cobalt (#305bff), a deep-water field (#0b2146), cyan (#34e1eb) and tangerine (#ff9852). Keep controls quietly left aligned. Reserve the most saturated colors and animation for the task, agent identities and the primary action. Always pair color with a label or shape.

The initial dashboard concept emphasized aggregate cards. It hid the handoff that distinguishes live control. The final structure prioritizes the actual screen, two cursor paths and their synchronized event log.
