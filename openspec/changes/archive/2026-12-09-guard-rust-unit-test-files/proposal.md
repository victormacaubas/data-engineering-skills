# Proposal

## Why

The `agent-write-guard` mod stops `test-author` when it writes a Rust unit test module that is in a separate file (`src/<module>/tests.rs`, declared with `#[cfg(test)] mod tests;`). The test-tree globs have no Rust file pattern. Thus the mod identifies the file as production code. This problem occurred in the fission project, where ADR 0006 sets this layout. In that project, `test-author` cannot write unit tests for a pure core.

Also, the documentation does not tell the user how to turn off the guard for one session or for one repository.

## What Changes

- Add `**/tests.rs` to the test tree. Then `test-author` can write a file-backed Rust test module, and `implementer` cannot write it.
- Do not change how the mod identifies the production file that declares the module (`src/<module>.rs`, `src/lib.rs`). It stays production code.
- Write in `docs/mods.md` that the mod cannot guard inline Rust tests (`#[cfg(test)] mod tests { ... }` in a production file). A path rule cannot give two owners to one file. For inline tests, the agent instructions are the only boundary.
- Add a "Turning the guard off" section to `docs/mods.md`. It uses the `enabledPlugins` setting at the four scopes that Claude Code supports: one session, one repository for one user, one repository for all users, and all repositories.
- Do not add a plugin option for the off switch. Claude Code reads plugin `userConfig` values only from user and managed settings. It ignores project values on purpose. An option would thus turn off the guard in all repositories.
- Do not change skills or agent definitions. The Rust standards continue to recommend inline unit tests.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `agent-write-guard`: the "Test tree definition" requirement adds `**/tests.rs` to the list of test-tree globs.

## Impact

- `mods/agent-write-guard/hooks/rules.ts`: one more glob in the test-tree list.
- `mods/agent-write-guard/tests/guard.test.ts`: new tests for the Rust paths.
- `docs/mods.md`: the updated glob list, the inline-test limit, and the off-switch section.
- Behavior for users: in each repository that has a `tests.rs` file, `implementer` can no longer write that file. Before this change, `implementer` could write it.
- No change to install scripts, catalogs, skills, or agents.
