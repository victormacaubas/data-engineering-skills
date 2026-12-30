# Disputed tests and rounds

## Rule on disputed tests

A receipt with `Disputed tests` entries is a ruling for you, not the implementer. Decide each from the scenario and the design, not from which side is easier to change.

- **The test is wrong** → re-dispatch `test-author` with the entries and your ruling.
- **The code is wrong** → send it back to the `implementer` with the ruling.
- **`flaky`** (identical runs gave a pass and a fail) → run the selector again to confirm, then rule on the cause. When the outputs or the diff show it in production code (state that the code under test keeps between calls), send the slice back to the `implementer`. Otherwise re-dispatch `test-author` with the two outputs: it fixes a cause in the test, reports a cause in production code, or deletes the test when it finds no cause. Do not delete the test yourself: the right action depends on a diagnosis, and a deletion can hide a defect in production code. A deleted test is not a pass: write its scenario as `unverified` in the tracking artifact and in the closing summary, with the reason "test deleted, no cause found".

Fix tests through `test-author`, never inline: the split exists so that whoever makes the code pass never decides what the test asserts. Batch the rulings for one round of dispatches, and keep a disputed task open until its selector passes or the slice reaches the round limit.

## A check that waits for another worker

A check can fail only because a file that another slice or `test-author` owns does not exist yet, for example a formatter that cannot find a declared test module. That is not a failure of the slice and not a round, also when the worker reports `partial` for it. Keep the task open, run the check yourself when the file exists, then tick the task. When the check still fails at that time, it is a failure and the count starts.

## Count rounds for each slice

A round is one dispatch for a slice that returns while a required check of the slice still fails. A re-dispatch after a ruling on a disputed test counts for the slice that the test blocks, whether it goes to `test-author` or to the `implementer`. A dispatch that stops on a permission denial or a broken environment is not a round; handle it as a handoff.

- **Record the count** beside the slice's tasks in the tracking artifact (`round 2 of 3`) each time a round returns.
- **Each round writes its own report.** Round 1 uses the slice's report name; later rounds add `-r2`, `-r3`. The message or brief for a later round names each earlier report and carries the last failing output.
- **After the third round, stop the slice.** Do not send a fourth. Write `blocked: round limit` beside its tasks and hand it back (`../SKILL.md` → *Guardrails*). Continue the slices that do not depend on it.
- **A restart resets the count.** When the user tells you to continue a stopped slice, set its count to zero and dispatch again.

Without a limit, a check the workers cannot fix holds the loop open, because an open task with no blocker always reads as owed work.

## Send each round

**Round 2 resumes the worker that the work goes back to.** Send it a message with `SendMessage`, with the agent ID from its launch result as `to`. It still has the plan, the brief, and its own attempts, so send only what is new:

```
Round 2 for <slice>. This check still fails: <command>
<output>
Ruling: <the ruling on a disputed test>          when there is one
Earlier report: <path>
Report to: .orchestrate/<slug>/<slice>-r2.md
```

After a ruling, that worker is the `implementer` of the slice when the code is wrong, and the `test-author` that wrote the test when the test is wrong. After `test-author` corrects a test, resume the `implementer` to run its selectors again; that message has the same round number.

**Round 3 is a new agent** with the full brief and the two earlier reports. A worker that failed two times can be held by an incorrect idea of the cause, and its history carries that idea.

**When you cannot resume**, dispatch a new agent for round 2 with the full brief. This applies when you do not have the agent ID or the resume returns an error.
