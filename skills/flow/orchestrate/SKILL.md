---
name: orchestrate
description: Have workers build a bounded plan instead of coding inline in the main session: use `test-author` to write the tests first, `implementer` to write code and `pathfinder` or `researcher` to close gaps that would otherwise require guesses. Use when a plan is ready to build - "implement the plan", "apply the OpenSpec change <name>", "dispatch the implementer", "orchestrate this", "build tasks 3–7", or right after a plan-mode plan is approved and you want a worker to build it. Use it mid-build when a slice needs an unknown resolved - a syntax or API shape, a convention outside the plan, a fact about the data - or when the plan may have drifted from the code. Not for trivial single-file edits.
---

# Orchestrate

The main session plans, reviews, and ticks tasks; workers handle bounded work in fresh context windows. The `test-author` writes a scope's tests before any code exists; the `implementer` writes the code that makes them pass. `pathfinder` and `researcher` close gaps in the build. Send deterministic edits and bulk reading to workers to keep the orchestrator's context free for judgment.

Dispatch runs in both directions, but task tracking is one-way: the main session is **always the single writer of task tracking**.

**Escape hatch:** handle a trivial, single-file, low-risk edit inline. Do not use the dispatch ceremony for a one-line fix.

## Resolve the plan source on entry

First, identify the plan source. It is one of:

1. **An OpenSpec change directory**: `openspec/changes/<name>/`. Resolve it through the CLI, not filename convention. If you do not know the name, use `openspec list --json` to see what is active. `openspec status --change "<name>" --json` returns `schemaName`, `changeRoot`, and per-artifact progress. `openspec instructions apply --change "<name>" --json` returns `contextFiles`: the concrete paths for *this* schema, not assumed `tasks.md`/`proposal.md`/`design.md` paths (other schemas use different artifact names). Read those paths. They preserve intent and acceptance criteria that task titles compress, making them the richest source. Resolve rather than guess. If the change lives in a **store** (a standalone OpenSpec repo registered on this machine), run `openspec store list --json` for its id and pass `--store <id>` on every command above.
2. **A plan file**: a path you were given, or `~/.claude/plans/<name>.md` if a plan-mode plan was approved this session.
3. **A plan that exists nowhere on disk**: settled in conversation, never written to a file. Externalize it before dispatch (next section).

Then read only material you do not already hold reliably. **Re-read when:**

- The plan predates a compaction, or you cannot state its task list and acceptance criteria without hedging.
- You have not read it: the user pointed you to a change directory another person authored.
- It's the task-tracking artifact (`tasks.md` under spec-driven, or whatever `contextFiles` resolved for this schema). Always re-read: re-run `openspec status --change "<name>" --json` for the progress summary, and open the file itself for full task text, because it's mutable tracking state that a prior loop iteration or a parallel session may have changed since.

**Don't re-read when you authored the artifacts this session and nothing has written to them since.** You already retain the intent, trade-offs, and acceptance criteria at full fidelity. Re-reading a `design.md` you wrote twenty minutes ago wastes the context this skill protects. Say so in one line and move on.

Test whether your understanding of the plan is *stale*, not whether this skill just fired.

## The run folder

Everything this skill writes lives in `.orchestrate/<slug>/` at the repo root. `<slug>` is the OpenSpec change name, the plan file's basename, or a short kebab-case name for a session-only plan. It holds a session-only `plan.md` (next section), the `test-author` report(s), and one `implementer` report for each round of each slice.

Before the first dispatch, make sure `.orchestrate/.gitignore` exists containing `*`; create it if not. The `implementer` also creates it when missing. The folder then stays out of `git status`, out of a worker's overlap check, and out of a reviewer's diff, without editing the repo's own `.gitignore`.

Keep the folder until *Closing the build* resolves. A re-dispatch for a partial slice and the closing review both read from it.

## Externalize a session-only plan before dispatch

**Only for plan source 3.** An OpenSpec change or a plan file already is the written plan. Never copy it into a scratch file, and never create one to hold decisions taken in conversation; *Pre-flight → Record what you settled* says where those go.

A fresh-context worker cannot read the session. Write the full plan to `.orchestrate/<slug>/plan.md`: tasks, acceptance criteria, and the decisions the worker needs. Pass its path in the dispatch.

It is the only written statement of the change's intended result, so the closing review is handed its path too. That is why it lives as long as the run folder, not just the dispatch loop.

## Pre-flight

Make five checks in one pass over the scope before you dispatch, then record what they settled. Scope each to something the `implementer` genuinely cannot do or know; do not perform checks when you already have the answer.

### Challenge the shape

The `implementer` builds what the plan says, so the plan is the last place to remove code that is not needed. Check each task:

- **Is the task necessary?** Ask if a change to a configuration or an existing setting does the same work. Prefer, in order: code that already exists in the repo, a feature of the platform or the standard library, a dependency the project already declares, then new code.
- **What does the plan add?** List each new module, class, layer, dependency, and configuration option. Link each one to a scenario or an acceptance criterion. Propose to the user the removal of each item that has no link. Do not remove it yourself: a removal changes intent. Record the answer (*Record what you settled*, below).

The *New dependencies* item in the next check applies only to dependencies that pass this check.

### Provision what the worker can't

Scan the slice for anything the worker is forbidden from provisioning, and do it first. Otherwise, the worker halts with a handoff:

- **A working environment to test in** → If none exists, **ask the user** how to handle it (create one, or dispatch without a test bar, where the worker verifies by inspection only) rather than dispatching a worker whose verification step is doomed to fail. A slice built without a test bar is `unverified`: write `unverified` beside its tasks in the tracking artifact and list it in the closing summary. Record a slice the same way when its receipt shows that no check that exercises the change ran. Never describe an unverified slice as verified.
- **New dependencies** → declare them in the project's lock/config and install now. The worker may only `uv sync` deps already declared; it cannot add, upgrade, or install undeclared ones.
- **Terraform** → run `terraform init` yourself (downloads providers, creates `.terraform/`). The worker may only run `validate`, `fmt`, and the `tflint`, `checkov`, or `trivy` checks the repo configures. `validate` is its real check, so without `init` the slice cannot be verified.
- **Validation tooling the verification bar names** (linter, type checker, test runner) → make it runnable now. The worker runs checks; it can't provision them.
- **Shell-heavy setup** (lockfile regeneration, codegen, migrations) → run it up front, so the worker's core action is deterministic edits, not gated shell calls.

If you cannot satisfy a gate item (for example, a dependency decision needs the user), stop and surface it. Do not dispatch a worker into an environment where its slice cannot complete.

### Check for drift

The plan was written against the code as it was. The worker trusts it literally, so a stale instruction produces a wrong edit. Scale the check to the *risk of drift*, not the size of the plan:

- **You read the files while planning and nothing has touched them since** → no check is needed. `git status` on the paths named in the plan confirms that with one command instead of N file reads.
- **The plan is older than the session, or someone else has been in the tree** → read the files the plan names yourself.
- **The surface is large or unfamiliar** → dispatch a bounded `pathfinder` to map it and report drift. Brief it per `references/dispatch-readers.md`.

Resolve any drift (update the plan or the dispatch) *before* dispatch.

### Close the unknowns

The `implementer` is told to trust your research and will not verify it. Resolve anything it would have to guess now:

- **A syntax or API shape you're not certain of**: a Terraform resource's arguments, a library's call signature, a version's behavior. Dispatch `researcher`, or check the docs yourself.
- **A convention or contract living outside the plan**: how a sibling module does this, what shape the upstream caller expects, what a Confluence page or ticket says the acceptance criteria actually are. Dispatch `pathfinder`.
- **A fact about data you're about to transform**: a column's real type, whether a table is populated, how many rows a filter actually matches. Dispatch `pathfinder` with the query, or run it yourself.

`references/dispatch-readers.md` defines the briefing contract for both workers and the fast path for one bounded question. Reading is the inexpensive half of orchestration. Dispatch freely here: an unknown that reaches the `implementer` returns as a guess or `blocking: true`, and either costs a full round trip.

### Ready the scenarios

Collect the scope's testable scenarios: the spec's scenarios, the plan's acceptance criteria, and every "Verify with a test that ..." clause, keyed to its task id. Those clauses are `test-author` input; the `implementer` cannot write tests, so a clause left in its brief is a check it can't satisfy.

For each scenario, confirm the plan names the public seam it goes through (command, hook, entry point, tool name) and that no value a test would assert on is still a placeholder, such as `/<command>`. `test-author` reports these as blocked rather than guess, so one left open costs a round trip. Settling a seam or a name changes intent, so it goes into the plan source (*Record what you settled*, below).

When a scenario says that new behavior must match existing behavior (a migration, a rewrite, "same results as before"), settle its oracle (an existing implementation, never the code under test), input source, normalization, and approved differences now. `test-author` returns a differential scenario with no named oracle as `blocked`.

Not every scenario gets a test. For each one, ask: "If this breaks, will something else find it, and how bad is the result?" A scenario gets a test when its failure is silent and costly, or when the code is likely to regress. When another check finds it (a type check, a linter, the build, a command the close checks run), it gets no test. It is not `test-author` input: record it as `covered-elsewhere` in the closing summary, and name the check.

A data-test scenario (dbt tests and `schema.yml` test content, freshness, null, and row-count checks) is not `test-author` input. Record it as `unverified` with the reason "data test, no owner yet".

A scenario that only a system with a credential can check is not `test-author` input, unless the user asked for that test. Such a system needs a real account, key, or secret to connect, or holds production data: AWS, Snowflake, a customer database, a SaaS API. A local emulator in Docker and a public endpoint that needs no account are not; a dummy key for an emulator is not a credential. Data projects rarely have a sandbox, so such a test costs money or touches production data. Make the scenario a task-list step that only the user can run: a manual run or a sampled smoke test with the user, or `unverified` in the closing summary, with the credential fact as the reason. When the user asked for the test, say so in the brief (`references/dispatch-test-author.md`).

Skip `test-author` when the scope has no scenario a test could cover (docs-only, config-only work). Implementers then verify as they do without it.

### Record what you settled

Pre-flight and conversation settle things the plan source doesn't say. Route each one by what it changes:

- **It changes intent** (scope, behavior, a design choice) → edit it into the plan source before dispatch: the change's design or tasks artifact, the plan file, or `plan.md`. The worker reads the plan whole, and the closing review checks the code against it. A decision held anywhere else reads as a violation to both.
- **Only the dispatch needs it** (a resolved API shape, a data fact, the file split between parallel slices) → the brief's `Not in the plan` line.

Nothing else gets a file.

## Write the tests first

**Read `references/dispatch-test-author.md` now**: it holds the brief and the after-return playbook.

Dispatch `test-author` once for the whole scope, with expected outcome `fail`: no code exists yet, so a test that passes is vacuous or covers behavior already there, and the run tells you which tests to look at. For a large change, split by capability into one batch, each worker owning disjoint test files. One pass, not one per slice: per-slice test writing recreates the per-slice loop this split removes, and lets each slice's tests drift toward its own implementation.

Add one harness task-list entry for it. Completing `test-author` ticks no tasks; a task is ticked when its implementer slice passes the task's selectors.

## Slice the scope

Do the dispatch thinking once, here, for the whole bounded scope, then dispatch from the result. **Read `references/dispatch-implementer.md` now**: its contract defines what a brief carries. When `test-author` ran, each brief also carries its tasks' selectors from the `test-author` report.

- **Cut slices along task groups.** Merge two groups when a task's check needs the other group's output.
- **Mark dependencies.** A slice that edits a file another slice edits, or needs its output, is blocked by it. Slices with disjoint files go in the same batch, each with the other's paths as `Must not touch`.
- **Write every brief now.** A brief carries only what the plan source lacks, so for a well-specified OpenSpec change it is about three lines. Dispatching then needs no fresh deliberation.

### Show progress in the harness task list

Mirror the slices into the harness's built-in task list (`TaskCreate`/`TaskUpdate` in Claude Code, `update_plan` in Codex, the todo tool in Cursor) so the user sees live progress. It is a view of the tracking artifact, never a second record.

- **Create the list in one message:** one entry per slice (`Slice A: capture and state (tasks 2.1–2.4)`), plus one per open pre-flight item or step only you can run (a live end-to-end check, a final `openspec validate`). Then add the blocked-by links where the tool supports them.
- **One entry per slice, not per task.** Per-task ticks stay in the tracking artifact.
- **`in_progress`** in the message that dispatches the slice.
- **`completed`** in the same message that ticks the slice's tasks in the tracking artifact, never on a worker's report alone. A `partial` or `blocked` slice stays open, retitled with its blocker (`Slice B … — blocked: 3.2 command name`).
- **Keep it in step** when the scope changes mid-build (a re-slice, a review fix list): update the entries rather than letting the list drift from the artifact.

Workers have no task tools, so the list stays single-writer like the artifact it mirrors.

## Dispatch loop

Send each slice's brief from *Slice the scope* as the dispatch prompt. `references/dispatch-implementer.md` also holds the after-return playbook; `references/dispatch-readers.md` covers briefing a read-only worker (`pathfinder`, `researcher`) when the build hits a gap. Two invariants gate everything:

- **Bound every slice** with explicit task numbers ("tasks 3–7"), never "implement the plan."
- **You are the single writer of task tracking.** The worker never touches `tasks.md`, checklists, or plan/spec docs; that's what keeps parallel workers from colliding on the tracking artifact. Tick tasks only after reading the worker's receipt, resolving `blocking: true` items, running handed-off commands, and spot-checking the reported status; the playbook has the full sequence.

### Rule on disputed tests

A receipt with `Disputed tests` entries is a ruling for you, not the implementer. Decide each from the scenario and the design, not from which side is easier to change.

- **The test is wrong** → re-dispatch `test-author` with the entries and your ruling.
- **The code is wrong** → send it back to the `implementer` with the ruling under `Not in the plan`.
- **`flaky`** (identical runs gave a pass and a fail) → run the selector again to confirm, then rule on the cause. When the outputs or the diff show it in production code (state that the code under test keeps between calls), send the slice back to the `implementer`. Otherwise re-dispatch `test-author` with the two outputs: it fixes a cause in the test, reports a cause in production code, or deletes the test when it finds no cause. Do not delete the test yourself: the right action depends on a diagnosis, and a deletion can hide a defect in production code. A deleted test is not a pass: write its scenario as `unverified` in the tracking artifact and in the closing summary, with the reason "test deleted, no cause found".

Fix tests through `test-author`, never inline: the split exists so that whoever makes the code pass never decides what the test asserts. Batch the rulings for one round of dispatches, and keep a disputed task open until its selector passes or the slice reaches the round limit.

### Count rounds for each slice

A round is one dispatch for a slice that returns while a required check of the slice still fails. A re-dispatch after a ruling on a disputed test counts for the slice that the test blocks, whether it goes to `test-author` or to the `implementer`. A dispatch that stops on a permission denial or a broken environment is not a round; handle it as a handoff.

- **Record the count** beside the slice's tasks in the tracking artifact (`round 2 of 3`) each time a round returns.
- **Each round writes its own report.** Round 1 uses the slice's report name; later rounds add `-r2`, `-r3`. The brief for a later round names each earlier report and carries the last failing output (`references/dispatch-implementer.md`).
- **After the third round, stop the slice.** Do not send a fourth. Write `blocked: round limit` beside its tasks, retitle its task-list entry, and hand it back (*Guardrails*). Continue the slices that do not depend on it.
- **A restart resets the count.** When the user tells you to continue a stopped slice, set its count to zero and dispatch again.

Without a limit, a check the workers cannot fix holds the loop open, because an open task with no blocker always reads as owed work.

### Dispatch as one batch, synthesize once

When a step needs several workers on independent assignments, emit **all** of their dispatches in a single message. Never dispatch, comment, then dispatch again: staggered starts stagger the returns, and every return arrives as a separate turn you then have to resist filling.

Before the batch, write one line per worker naming it and its scope. Nothing more. No hypotheses, no expected findings, no reasoning about what the code probably does. Anything you assert before the evidence lands is something you may have to retract in front of the user.

The returns wake you one at a time. **On a partial return, the whole turn is recording, not reasoning:** note that the worker is back (`pathfinder (auth) back — 2 of 3`), tick tasks that worker actually verified and update its task-list entry, log a `blocking: true` to resolve later. Then stop. No summary of the finding, no conclusion drawn from it, no revised plan, no answer to the user's question.

The batch is a barrier: reasoning on return 1 of 3 is usually voided by return 2, so the next substantive thing you say comes after the last worker is back.

One return justifies breaking the barrier: one that makes the rest of the batch moot, whether a `blocking: true` you cannot resolve or a finding that invalidates the other assignments. Say that in one line and stop the remaining work rather than synthesizing around it.

Wait on the task notification for each return. Never poll, sleep-and-check, or start a `Monitor`; a waiter adds cost without value.

### Keep the loop moving

Run straight through the bounded scope. When a batch is fully back and its tasks are ticked, and the scope still has open tasks that nothing blocks, put the status note in the same message as the next dispatch. A message with no tool call ends your turn, and the build stops there until the user asks you to continue.

Three endings leave owed work undone. Don't use them:

- A summary of the finished slices that closes by announcing the next dispatch ("next I'll send tasks 8–10") without sending it.
- An offer to continue unless the user would prefer otherwise.
- A list of decisions for the user when, by your own account, none of them blocks the next slice. Put your recommendation next to each one and keep dispatching whatever doesn't depend on the answer.

Ending a turn while workers in the batch are still running is waiting, not stopping; that is what a partial-return turn does. Otherwise, stop only when nothing can move without the user: a `blocking: true` you can't resolve from the code or the plan, a slice at the round limit once the slices that do not depend on it are done, a pre-flight item that needs their decision, or every task in scope ticked, which moves you to *Closing the build*. Before ending any turn, re-read the tracking artifact: open tasks in scope with no stated blocker mean the turn isn't over. The task list shows the same thing at a glance: an open entry with no blocker in its title is owed work. This does not override asking before risky or destructive actions.

## Closing the build

The build is finished once you complete the last slice's after-return work (read the receipt, resolve `blocking: true` items, run handed-off commands, and tick tasks) and the close checks pass. Then ask one question: should someone review this change before it goes further? Two reviews are available: a structure review of its shape, and a defect audit.

Offer a review only when the signals below apply; a prompt that is usually noise trains users to dismiss it. Default to silence.

The order is fixed: the close checks, then the offer, then the selected reviewers. A reviewer never reads a tree that fails its gate.

### Run the close checks

Run them one time for each build, after the last slice is ticked and before you report the build as finished. Run each command yourself.

1. **The declared gate.** It is the command, or the commands, that the project `AGENTS.md` or `CLAUDE.md` names as the definition of done or as the checks to run before a commit or a push. Run it with no question. Do not run a command that the project instructions reserve for the user, such as one that needs credentials. Give each one to the user, such as `terraform plan`. When the user runs it and confirms that the result agrees with the intended change, record `<command> (user)` as a passed check. When the user does not run it, state in the closing summary that it did not run.
2. **No declared gate: a found gate**, in this order: a `check` or `test` target in the `Makefile`, then the test suite and the configured linters and type checks. Do not run a found gate without approval. Ask one time for each build, in one question that names each command and says that a declaration of the gate in the project instructions removes the question. On yes, run them. On no, run none; the build has no gate. A later close run in the same build uses the first answer.
3. **The command-verified scenarios**: each command that the `test-author` report lists for a `command` scenario.
4. **The project `verify` skill**, only after steps 1 to 3 pass: the file `.claude/skills/verify/SKILL.md`, or a verify skill path that the project instructions name. When the file exists, follow its steps one time and record the command and the evidence it says to capture. A flow that does not meet its pass condition is a failure. A flow that cannot start for a reason outside the change is `not run`, with the reason; it is not a pass and not a failure.

A failure opens a new slice for it, and the round limit applies. Do not run the later steps in that close run, and do not report the build as finished. When no gate ran and the project has no verify skill, record the build as unverified, and say why: no check was found, or the user did not approve the found gate.

A found command can do more than its name shows: a `test` target can rebuild a container stack and replace a database, and a suite can drop the tables of a default database. The project instructions are the owner's statement that a command is safe to run.

**The closing summary** states each close command and its result; the verify command and its evidence, or `not run` with the reason, or that no verify skill was found; each `unverified` slice; one status for each scenario; and one line on the verification trailers: enabled by the project instructions, enabled because the user asked, turned off by the project instructions, or not enabled because no source names them. The checks record what ran. They do not state that the change is correct.

The status of a scenario is one of these:

- `tested`: give the test selector.
- `covered-elsewhere`: name the check that finds it. A manual run that the user did and confirmed is `covered-elsewhere`: name "manual run with the user" and its result.
- `unverified`: state the fact that stopped the check, for example "needs a Snowflake credential" or "data test, no owner yet".

Map the `test-author` triage to a status. `testable` with a passing test gives `tested`. `command`, and a scenario that an existing test already covers, give `covered-elsewhere`. `manual`, a credential-only scenario, a data test, and a deleted flaky test give `unverified`.

### Signals worth offering on

You can assess each without a fresh read of the tree. Each fact is in the tracking artifact, the plan, or a worker report.

**Structure review**: the shape of the change can have drifted.

- **More than one slice was dispatched.** Independent workers make locally sensible choices, and shape drift accumulates in the seams between them.
- **A new module or package appeared.** Its boundaries are being set now, and they're cheapest to move before anything imports it.
- **A touched module grew past the point where you'd want to read it whole.** Run one `wc -l` on paths you already hold.
- **A worker's handoff mentioned copying a helper, introducing an abstraction, or following a test pattern.** Each is a shape decision from a worker that could not see the rest of the change.
- **The plan source was an OpenSpec change.** It has a stated design to check the implementation against, which is the richest thing a review of this kind can have.

**Defect audit**: a defect is more probable than usual.

- **A slice is recorded as `unverified`, in a project where tests run** (tracking artifact). No check exercised that code. In a project with no working test environment, each slice is `unverified` from pre-flight, so the record says nothing about one slice and is not a signal.
- **A scenario is recorded as `unverified`** (tracking artifact), for example after a flaky test was deleted.
- **The plan or a worker report puts a slice at a trust boundary**: a SQL statement or a shell command built from input, a secret or a credential, external data that is deserialized, or a permission grant.
- **A slice adds retry, concurrency, or cache logic** (plan or worker report).
- **A slice needed two or more rounds** (round count in the tracking artifact).

A single-slice change to existing files, with no new module or shape note in the handoff, has no structure signal. When no audit signal applies either, ask nothing and end the skill.

### Making the offer

Name each review that has a signal, with at most two signals each in a few words, and the possible answers:

> Review before this goes further? Structure review (3 slices, new module `loader/`) and defect audit (slice B `unverified`, slice C builds SQL from input). Answer: structure, audit, both, or no.

When one review has a signal, name that review only. When neither has a signal, ask nothing. A direct request from the user for either review needs no signal.

Ask once in one line, then accept the answer. Do not argue, raise it again later in the same build, or turn a decline into a smaller version of the same question. If the user says no, the build is done.

When the user selects a review, or asks for one directly, dispatch it under its reference: **`references/dispatch-reviewer.md`** for `structure-reviewer`, **`references/dispatch-auditor.md`** for `code-auditor`. When the user selects both, dispatch the two in one message, for the same commit, and follow `dispatch-reviewer.md` → *Two reviews*. While a reviewer runs, dispatch no `implementer` or `test-author`: a change to the tree makes the result stale. Do not dispatch `code-auditor` for one slice during the dispatch loop, because the other slices change the tree while it reads.

### Clean up the run folder

Once the review question has resolved (answered, or never raised) and every task in scope is ticked, ask once in one line: "Remove `.orchestrate/<slug>/`?" On yes, run `<skill-dir>/scripts/cleanup.sh <slug>` from the repo root. On no, leave it.

Never ask while the build is stopped on a blocker; a later session resumes from those reports. Review reports in `.structure-review/` and `.code-audit/` are not part of the run folder and outlive the build on purpose. The script never touches them.

## Guardrails

- **Never `git commit` / `git push` unless the user asks.** If on the default branch, branch first. On a commit you make, add verification trailers only when the definition of done in the project instructions says that commits carry the `Verified:` trailer, or when the user asks for them (with the commit request or as a standing instruction). A statement there that commits carry no verification trailer turns them off. In all other cases the commit has no verification trailer. In the trailer block: `Verified: <check>, <check>`, with only the checks that passed at close on the committed tree, or `Verified: none`. Name `verify` only when the verify flow ran and passed in that close run. When a slice is `unverified`, also add `Unverified: <slice>, <slice>`. When the tree changed after the close run, run the close checks again before you write the trailer.
- **Cede the deciding phase.** If the plan is not settled, that is conversation, not this skill. Do not force a half-baked plan into a dispatch.
- **Hand back on blocking questions and limits.** When a worker returns a `blocking: true` you can't resolve from the code or the plan, surface it to the user rather than guessing on their behalf. When a slice or a review reaches its limit, give five items: the failing command, the last failing output, the change that each round made, the reason that the workers cannot resolve it, and the decision the user must make. The round reports supply the first three, so the user does not need the diff.
- **Dispatch a batch in one message.** All workers for one step, one message, one line of preamble naming each scope. Dispatch-comment-dispatch staggers the returns and invites narration between them.
- **Don't reason on a partial return.** Record it and stop. Synthesis happens once, after the last worker in the batch is back.
- **Don't build a waiter.** No `Monitor`, no polling loop. Notifications only.
- **Don't stop with owed work.** Open tasks in scope and no blocker means dispatch the next slice, not a summary that announces it.
- **Tests come from `test-author`.** Never brief the `implementer` to write or fix a test; it cannot, and a test it adjusted to pass proves nothing.
- **Never hand the `implementer` an unknown.** It will not research or verify. See *Pre-flight → Close the unknowns*.
- **Don't externalize a plan that's already on disk.** Only a session-only plan gets `plan.md`. Settled decisions go into the plan source or the brief.
- **Don't re-read what you already hold.** Re-establish context only when your understanding is stale. Re-reading your own artifacts uses the context this skill protects.
