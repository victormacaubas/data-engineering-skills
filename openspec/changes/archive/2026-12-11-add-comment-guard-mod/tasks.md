# Tasks

## 1. Mod scaffold

- [x] 1.1 Create `mods/comment-guard/` with `.claude-plugin/plugin.json` (`name` `comment-guard`, a description, `userConfig.mode` with the options `off`, `observe`, `enforce` and the default `enforce`, and `"types"` that names `types/index.d.ts`), `hooks/hooks.json` that names `./register.ts`, `tsconfig.json` with the same content as `mods/agent-write-guard/tsconfig.json`, and `types/index.d.ts` with the `PluginState` entries `allowComments` and `failOpenShown` (design D6, D8). Load the mod one time in an interactive session so the engine writes `.claude-plugin/types/`. Verify that `claude plugin validate mods/comment-guard` reports no errors.

## 2. Lexers

- [x] 2.1 Write `tests/lexers.test.ts` with one test for each lexer scenario in `specs/comment-guard/spec.md` ("Comments inside strings are not comments" and "Python docstrings pass"), and for each language detail in design D3: Python string prefixes; Rust `r##"..."##`, byte strings, char literal against lifetime, `///` against `////`; shell `<<-WORD` and `<<'WORD'`, `$'...'`; HCL `//` and `/* */`. Verify that `claude plugin test mods/comment-guard` shows these tests fail because the lexers do not exist.
- [x] 2.2 Write `hooks/lexers/python.ts`, `rust.ts`, `shell.ts`, and `hcl.ts` with one shared result type (text, line, kind, next line that is not a comment), as design D3 tells. Verify that the tests from 2.1 pass and that `tsc -p mods/comment-guard` shows no errors.

## 3. Added comments, allowlist, and Cargo marker

- [x] 3.1 Write `tests/comments.test.ts` and `tests/cargo.test.ts` for the scenarios of the spec requirements "Only added comments count", "Allowed comment forms", "Rust SAFETY comments", and "Rust doc comments only in a product crate". Include: `replace_all`, `old_string` not found, `old_string` not unique, a comment text that occurs more times after than before, a marker in a dotted-key form (does not count), and a file with no `Cargo.toml` above it. Verify that the new tests fail.
- [x] 3.2 Write `hooks/comments.ts` (rebuild of the before and after file, multiset difference, allowlist, as design D2 and D4 tell) and `hooks/cargo.ts` (search up for `Cargo.toml` and parse of the marker, as design D5 tells). Verify that the tests from 3.1 pass and `tsc -p mods/comment-guard` shows no errors.

## 4. Prompt intent

- [x] 4.1 Write `tests/intent.test.ts` for `asksForComments` with each row of this table, and for `isHuman` with `composer` and `bridge` (true) and `task-notification`, `peer`, `plugin`, `sdk`, `unclassified` (false). Verify that the tests fail.

  | Prompt | Result |
  |---|---|
  | Add comments to the retry loop in load_batch | true |
  | Document the Sink trait with doc comments | true |
  | Comment out the S3 upload block while I test | true |
  | Remove the comments from batch.py | false |
  | Fix the bug, no comments please | false |
  | Address the review comments on PR #94 | false |
  | Post a comment on DSE-123 when done | false |
  | Add a docstring to load_batch | false |

- [x] 4.2 Write `hooks/intent.ts` as design D6 tells. Verify that the tests from 4.1 pass.

## 5. Hook wiring

- [x] 5.1 Write `tests/guard.test.ts` with the `claude-code/testing` harness and stubs for `fs.read`, `fs.exists`, `session.cwd`, `ui.log`, and `ui.toast`, as `mods/agent-write-guard/tests/guard.test.ts` does. Cover the spec scenarios for "Checked tools and files", "Modes" (with per-test `mode` options), "Deny reason", "Fail open", the subagent edit (a call with an `agentId`),. Verify that the tests fail. (The case of an `allowComments` atom that is true has no harness test: the harness cannot set the atom or a prompt origin, so the live check in 9.2 covers it.)
- [x] 5.2 Write `hooks/register.ts`: the `prompt.submit` handler that sets `allowComments` only for a human origin and always calls `next(e)` without a change; the `tool.call` handler for `Edit` and `Write` with the extension and 1 MB checks, the mode, and the deny reason of design D7; and the `.catch` with the one-time toast of design D8. Verify that `claude plugin test mods/comment-guard` passes and `tsc -p mods/comment-guard` shows no errors.

## 6. Catalog and documentation

- [x] 6.1 Add a `comment-guard` entry to `.claude-plugin/marketplace.json` with `"source": "./mods/comment-guard"`, no `skills` array, and a description that starts with "Claude Code only. Optional." and names the checked extensions, the default mode `enforce`, and the Cargo marker. Do not change `.cursor-plugin/marketplace.json`. Verify that `uv run scripts/validate_repo.py` passes.
- [x] 6.2 In `docs/mods.md`, add a `comment-guard` section under "Available mods": what it checks, the allowlist, the exact marker form `[package.metadata.comment-guard]` with `doc-comments = true` (and that other TOML forms do not count), the prompt override and its keyword rule, the modes, fail open, and the known gaps (Bash writes, `NotebookEdit`, `.sql`). Verify that each value in the section agrees with `plugin.json` and the spec.

## 7. Skill edits

Before each edit, show the user the current sentence and the new sentence, and write it only after the user approves (AGENTS.md, "Preserving user changes"). Change only the sentence that has the conflict.

- [x] 7.1 `skills/craft/rust-engineering-standards/SKILL.md:67`: replace "These are the crates that turn on `missing_docs`." with a sentence that names the marker `[package.metadata.comment-guard]` `doc-comments = true` in the crate's `Cargo.toml`. Line 69: remove the first sentence about `missing_docs` and the two doc lints, and keep the `# Examples` doctest advice.
- [x] 7.2 `skills/craft/rust-engineering-standards/references/tooling.md:80`: replace the `missing_docs` item with an item that says the two doc lints stay `allow` in every crate, no crate turns on `missing_docs`, and a product crate carries the marker. Change the TOML line comment at line 74 ("those crates turn the lint back on at their root") so it no longer says that a crate turns the lint on.
- [x] 7.3 `skills/craft/rust-engineering-standards/references/operational.md:28,32`: replace each `///` line on a clap field with `help = "..."` inside that field's `#[arg(...)]`, with the same help text.
- [x] 7.4 `skills/craft/architecture-baseline/SKILL.md:341`: replace "`missing_docs` +" with the marker, and keep `cargo doc`.
- [x] 7.5 `skills/craft/architecture-baseline/references/rust.md`: line 164, replace "These are the crates that turn on `missing_docs`." with the marker sentence and remove `missing_docs` from the gate list (keep `cargo test --doc` and `RUSTDOCFLAGS="-D warnings" cargo doc --no-deps`); line 231, change the TOML line comment so it does not say that a crate turns the lints on; line 239, replace the item with one that tells the baseline to add the marker to the contract crate's `Cargo.toml`; line 110, change the `lib.rs` note to "`//!` crate docs (product crate only)".
- [x] 7.6 `skills/craft/architecture-baseline/references/python.md:215`: change "with `# noqa: <rule>` and a reason" to "with `# noqa: <rule>`".
- [x] 7.7 `skills/craft/code-audit/SKILL.md:136`: remove "comments that explain *why*;" from the Readability row, and keep "docstrings/comments on public surface".
- [x] 7.8 `skills/craft/code-audit/references/rust.md:10,95,134`: replace "(the crates that turn on `missing_docs`)", "(one with `missing_docs`)", and "crates without `missing_docs`" with the marker form.
- [x] 7.9 Verify group 7: a search for `missing_docs` over `skills/craft/` finds no instruction to turn the lint on; each scenario of `specs/doc-comment-policy/spec.md` holds when you read the changed lines; `skills/data/sql-data-analysis/SKILL.md` has no change in `git diff`.

## 8. fission

- [x] 8.1 In `/Users/victor-macaubas/Documents/Personal_Projects/fission`, on a new branch, add `[package.metadata.comment-guard]` with `doc-comments = true` to `crates/fission-core/Cargo.toml`. Verify that `cargo metadata --no-deps --format-version 1` shows the key for `fission-core` only and that `make check` passes. Do not change doc comments in other crates.

## 9. Integration checks

- [x] 9.1 Run `claude plugin validate mods/comment-guard`, `claude plugin test mods/comment-guard`, and `tsc -p mods/comment-guard`. Verify that all three pass.
- [x] 9.2 In a live session with the mod installed: type a prompt without the word "comment" and make the agent add `# explain` to a `.py` file (denied); type "add comments to that function" and repeat (allowed); dispatch a subagent in the same prompt that adds a comment (allowed); after that subagent returns (a task notification), make the main session add a comment (still allowed); type "Remove the comments from that file" and make the agent add one (denied); type a new prompt and repeat (denied); add `///` in `fission-core` (allowed) and in `fission-engine` (denied). Record the results in the change. (unverified until the user runs it: the test harness cannot set a prompt origin)

  Results, 2026-12-11, mode `enforce`, scratch file `/tmp/cg-live/sample.py`:

  | Step | Result |
  |---|---|
  | Prompt without the word, add `# explain` | denied |
  | "Add comments to load_batch ...", main session edit | allowed |
  | Subagent in the same prompt adds `# from sub` | allowed |
  | Main session edit on the subagent hand-back turn | allowed |
  | Main session edit on the task-notification turn | allowed |
  | "Remove the comments from that file", removal | allowed |
  | Same prompt, add `# again` | denied |
  | New prompt, add `# once more` | denied |
  | `///` above `SourceError::is_transient` in `fission-core` | allowed, then reverted |
  | `///` above `channel` in `fission-engine`, below an existing `///` line | denied |

  Finding: the first runs used `/tmp/comment-guard-live/sample.py`. The keyword rule matched "comment" inside that path in the prompt and permitted comments, so each edit was allowed. The prompt that started the session also matched, through the path `add-comment-guard-mod`.
- [x] 9.3 Run `openspec validate add-comment-guard-mod --strict`, `uv run scripts/validate_repo.py`, and the project `verify` skill. Verify that all pass.

## Workflow follow-up

- The user applies the two edits to `~/.claude/CLAUDE.md`: a SQL exception, and the marker in the Rust doc-comment line.
- Update `.claude/Agent engineering guardrails.md` section 2 to point to the mod and its decisions.
- Before archive, scan `design.md` for decisions that bind future changes (D5, the marker) and propose them as ADRs if `docs/adr/` exists.
- Archive the change after review.
- Decide how to fix the keyword false positive that 9.2 found: `asksForComments` matches "comment" inside a path or a hyphenated name in the prompt. A possible fix is to skip a match that touches `/`, `-`, or `.`, with `intent.test.ts` rows for the two prompts from 9.2. This changes the keyword rule in the spec and design D6.
