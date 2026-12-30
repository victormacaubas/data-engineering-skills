# Dispatching the test-author — briefing playbook

The `test-author` carries its own triage method, test rules, command allow/forbid lists, and output
template; don't restate them. It writes tests only, never production code.

## Scenarios to settle first

Do this in pre-flight, before you write the brief.

When a scenario says that new behavior must match existing behavior (a migration, a rewrite, "same results as before"), settle its oracle (an existing implementation, never the code under test), input source, normalization, and approved differences now. `test-author` returns a differential scenario with no named oracle as `blocked`.

A scenario that only a system with a credential can check is not `test-author` input, unless the user asked for that test. Such a system needs a real account, key, or secret to connect, or holds production data: AWS, Snowflake, a customer database, a SaaS API. A local emulator in Docker and a public endpoint that needs no account are not; a dummy key for an emulator is not a credential. Data projects rarely have a sandbox, so such a test costs money or touches production data. Make the scenario a task-list step that only the user can run: a manual run or a sampled smoke test with the user, or `unverified` in the closing summary, with the credential fact as the reason. When the user asked for the test, say so in the brief (*User asked for*, below).

## The dispatch contract

**The brief supplies the scenarios and the seams.** The worker reads what you point it at but has
no other source for seams or settled values, so anything pre-flight settled outside the plan goes
in the brief. Write it during *Write the tests first* in `../SKILL.md`.

```
Scenarios: <change dir and spec paths, or the list>                          always
Expected outcome: fail | pass                                                always
Report to: .orchestrate/<slug>/test-author[-<capability>].md                 always
Task map: <task id → scenarios, incl. quoted "Verify with a test" clauses>   when tasks exist
Seams / settled values: <ones pre-flight settled outside the plan>           when any exist
Capability scope + Must not touch: <other workers' test files>               split batches only
Not in the plan: <resolved facts>                                            when any exist
Oracle: <scenario → existing implementation seam>                             differential scenarios only
Input source: <fixture file | generator | sample extract path>                differential scenarios only
Normalization: <what is made equal before the compare>                        differential scenarios only
Approved differences: <difference → reason>                                   differential scenarios only
User asked for: <scenario → system with a credential>                         when the user asked
```

For an OpenSpec change whose design names its seams, the brief is the first three lines plus the
task map. For example:

```
Scenarios: openspec/changes/add-mods-group-snowflake-panel/specs/
Expected outcome: fail
Report to: .orchestrate/add-mods-group-snowflake-panel/test-author.md
Task map: 2.1 → <scenario names>; 2.2 → "Verify with a test that <behavior>"
```

## Filling the slots

**Expected outcome.** `fail` for a change not yet built, since no code exists. `pass` when the
behavior is already built and the tests pin it. Without one, the worker reports raw outcomes and
flags the gap, which leaves the classification to you.

**Task map.** Map each task id to the scenarios it covers, and quote any "Verify with a test that
..." clause verbatim as a scenario. The worker returns one selector command per task, which is what
the implementer briefs carry. Task ids stay out of the test code.

**Differential slots.** When a scenario says that new behavior must match existing behavior (a
migration, a rewrite, "same results as before"), fill all four before you dispatch. The oracle is an
existing implementation, never the code under test. When the plan names no oracle, settle it in
pre-flight and record it in the plan source (`../SKILL.md` → *Record what you settled*); a brief
without one returns the scenario as `blocked`.

**User asked for.** Fill it only when the user asked, in the plan or in the session, for a test against a system with a credential (a real account, key, or secret, or production data). Without the line, the worker reports each such scenario as manual and writes no test for it.

**Capability split.** For a large change, give each worker one capability, its own report name, and
the other workers' test files as `Must not touch`. Overlapping fixtures or `conftest.py` edits are a
merge collision, so split along files, not along scenarios within one file.

## After the worker returns

**Read the receipt, not the report.** It carries the status, the triage counts, the tests added by
type (the build report uses them), the run command, and
the lists below. Open the report when the status is `partial` or `blocked`, or when the map of tasks
to selectors is needed: the receipt gives one run command, and the per-task `Task-to-selector map`
lives in the report.

- **Blocked scenarios** → settle the seam or value, record it (`../SKILL.md` → *Record what you
  settled*), and re-dispatch only those scenarios.
- **Unexpected outcomes** under `fail` (a test passes) → decide whether the test is vacuous
  (re-dispatch with the reason) or the behavior already exists (note it; no code task is needed).
  Under `pass`, a failing test is a finding about the code or the test; rule on it the same way.
- **Needed production changes** → into the plan source if they change intent, otherwise into the
  brief of the implementer that owns the code.
- **Files modified** outside the test tree → a boundary breach. Revert it or rule on it; the
  production-code boundary is held by the agent's prompt only.
- **Suggested scenarios** → offer them to the user. Adding a scenario changes intent, so it is
  theirs to accept.
- **Selector map** → copy each task's selectors into the brief of the implementer that owns it
  (`dispatch-implementer.md`).

Completing `test-author` ticks no tasks.

## Refusals

`test-author` runs on Haiku 5.5, whose safety classifiers can decline
security-adjacent work (auth, input validation tests) and return no receipt. Resending the same brief
usually draws the same refusal: split the flagged scenarios out or reword them, and surface it to
the user if it persists.

## Re-dispatch for disputes

When you rule that a disputed test is wrong (`rounds.md` → *Rule on disputed tests*), resume the
`test-author` that wrote it (`rounds.md` → *Send each round*). The message or brief
carries the `Disputed tests` entries, your ruling, and the expected outcome the corrected tests
should produce. Usually that is `pass`, because the implementer's code for the task already exists.
Then resume the implementer to re-run its selectors.

It also names the earlier `test-author` report and the implementer report that raised the
dispute, and carries the failing output of the selector. Report to a new name with the round suffix
(`test-author-r2.md`). The re-dispatch counts as a round for the slice that the test blocks.

For a `flaky` entry, send the passing and the failing output. `test-author` fixes a cause in the
test, reports a cause in production code under `Needed production changes` (send that to the
`implementer`), or deletes the test with the reason when it finds no cause. For a deleted test, write its scenario as `unverified` (reason: "test deleted, no cause found") beside its
task in the tracking artifact and carry it to the closing summary.
