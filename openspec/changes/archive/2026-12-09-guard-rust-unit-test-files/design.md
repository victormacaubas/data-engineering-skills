# Design

## Context

The mod identifies a path as test code only when the path matches a glob in the test-tree list in `mods/agent-write-guard/hooks/rules.ts`. All other paths in the working directory are production code for `test-author`. The mod has no rule that is specific to `src/`.

Rust has two layouts for unit tests. Both are child modules of the module under test, so both can use private items through `use super::*`, and both compile only under `cargo test`:

- Inline: `#[cfg(test)] mod tests { ... }` at the end of the production file. The Rust skills in this repository recommend this layout.
- File-backed: `#[cfg(test)] mod tests;` in the production file, with the body in `<module>/tests.rs`. The fission project uses this layout (ADR 0006).

The glob `**/tests/**` already matches a `tests/` directory at any depth, so `src/<module>/tests/mod.rs` is already in the test tree. Only the file `tests.rs` is missing.

## Goals / Non-Goals

**Goals:**

- `test-author` can write a file-backed Rust unit test module, and `implementer` cannot.
- A user can find how to turn off the guard for one session or for one repository.

**Non-Goals:**

- Guard inline Rust tests.
- Change the Rust standards in the skills.
- Add a plugin option.
- Make `test-author` find a missing `#[cfg(test)] mod tests;` declaration. Its existing rule (report a needed production change) applies. A general rule for a selector that runs zero tests is a separate change.

## Decisions

### D1. Add `**/tests.rs` as a glob in the test-tree list

The existing glob converter accepts `**/tests.rs` without changes. The glob matches the file at any depth, including a `tests.rs` at the crate root.

- Alternative: `**/src/**/tests.rs`. Rejected. The narrower glob adds a rule about `src/` that the mod does not have for any other language, and a `tests.rs` outside `src/` is test code too.
- Alternative: also add `**/*_test.rs` or `**/test_*.rs`. Rejected. These names are not a Rust convention, and `cargo` does not use them.

### D2. Do not guard inline Rust tests

A path rule cannot give two owners to one file. To guard an inline test block, the mod must parse Rust to find the block (braces, strings, raw strings, comments). It must also compare the full old and new file for a `Write` call. The mod API is early access. An error in that parser can let `test-author` write production code. Thus the agent instructions are the only boundary for inline tests, and `docs/mods.md` tells this.

- Alternative: let `test-author` write all `.rs` files under `src/`. Rejected. This removes the guard's main function for Rust.

### D3. Document the off switch with `enabledPlugins`. Do not add a plugin option

Claude Code reads plugin `userConfig` values only from user and managed settings, and it ignores project and local values. A cloned repository thus cannot supply values to a plugin's hooks. An option to turn off the test boundary would thus apply to all repositories of the user. The `enabledPlugins` setting is read at all scopes. It turns off the full mod, at the scope that the user selects:

| Scope | Command or setting |
|---|---|
| One session | `claude --settings '{"enabledPlugins": {"agent-write-guard@data-engineering-skills": false}}'` |
| One repository, one user | `claude plugin disable agent-write-guard@data-engineering-skills --scope local` |
| One repository, all users | The same `false` entry in the committed `.claude/settings.json` |
| All repositories | `claude plugin disable agent-write-guard@data-engineering-skills` |

- Alternative: a `testBoundaryMode` option with the values `off`, `observe`, and `enforce`, the same as `gateConfigMode`. Rejected because of the user-only scope. The option has one advantage: it can turn off the test boundary but keep the gate-configuration rule. That is important only when `gateConfigMode` is `enforce`.

Sources: the Claude Code settings reference (`enabledPlugins`, `pluginConfigs`) and the plugin manifest reference (user configuration).

## Risks / Trade-offs

- [In a repository with a `tests.rs` file, `implementer` can no longer write the file. Before this change, it could.] → This is the purpose of the change. The deny reason tells `implementer` to use `Disputed tests`.
- [A repository can use `tests.rs` as the name of a production module.] → This is rare. The user can turn off the mod for that repository with the local-scope command in D3.
- [The documentation does not tell whether a change to `enabledPlugins` has an effect in the current session.] → Task 2.2 tests this before the section states it.
- [A committed `false` entry in `.claude/settings.json` turns off the guard for all users of that repository.] → The section tells the reader this, and recommends the local scope for one user.
