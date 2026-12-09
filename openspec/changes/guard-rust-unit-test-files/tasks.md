# Tasks

## 1. Test tree glob

- [x] 1.1 In `mods/agent-write-guard/tests/guard.test.ts`, add tests for the spec scenarios: `test-author` writes `crates/core/src/backoff/tests.rs` and the call proceeds; `implementer` edits the same file and gets `IMPLEMENTER_REASON`; `crates/core/src/backoff/tests/mod.rs` is in the test tree; `test-author` edits `crates/core/src/backoff.rs` and `crates/core/src/lib.rs` and gets `TEST_AUTHOR_REASON`. Verify that `claude plugin test mods/agent-write-guard` shows the two `tests.rs` tests fail and all other tests pass.
- [x] 1.2 Add `'**/tests.rs'` to `TEST_TREE` in `mods/agent-write-guard/hooks/rules.ts`. Verify that `claude plugin test mods/agent-write-guard` passes and `tsc -p mods/agent-write-guard` shows no errors.
- [x] 1.3 In `docs/mods.md`, add `**/tests.rs` to the test-tree list. Add one item that tells: the mod cannot guard inline Rust tests (`#[cfg(test)] mod tests { ... }` in a production file), so the agent instructions are the only boundary for them. Verify that the list in `docs/mods.md` is the same as `TEST_TREE`.

## 2. Off-switch documentation

- [x] 2.1 In `docs/mods.md`, add a "Turning the guard off" part to the `agent-write-guard` section, with the four scopes from design D3. Tell the reader that a committed `false` entry applies to all users of the repository, and that no plugin option turns off the test boundary. Verify that each command uses the plugin ID `agent-write-guard@data-engineering-skills`.
- [ ] 2.2 In a live Claude Code session, run `claude plugin disable agent-write-guard@data-engineering-skills --scope local` in a test repository. Then find if the change has an effect in the current session, after `/reload-plugins`, or only in a new session. Record the result in the section from 2.1. Then run `claude plugin enable agent-write-guard@data-engineering-skills --scope local` and remove the local entry that the test made.

## 3. Integration checks

- [x] 3.1 Run `claude plugin validate mods/agent-write-guard`, `claude plugin test mods/agent-write-guard`, and `tsc -p mods/agent-write-guard`. Verify that all three pass.
- [x] 3.2 Run `openspec validate guard-rust-unit-test-files --strict` and the project `verify` skill. Verify that both pass.

## Workflow follow-up

- Update the fission memory note `write-guard-blocks-unit-test-files.md`: `src/**/tests/**` was never blocked, `tests.rs` is now in the test tree, and add the off-switch commands.
- Archive the change after review.
