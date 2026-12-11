# Authoring a mod

A mod is a Claude Code plugin that hooks into a session's events and draws its own interface, instead of adding skills. Mods live under `mods/<name>/` and are released as their own plugins in the Claude Code catalog only.

The mod API is early access and may change between Claude Code releases. Re-run the checks below after every Claude Code update.

## One plugin per mod

Each mod is a separate plugin entry. A `hooks.json` names one hooks module, so a mod does one job, and users install, update, and remove mods independently of each other and of the `craft`, `flow`, and `data` skill groups.

A mod's plugin name must not collide with a skill group (`craft`, `flow`, `data`) or with another mod. The name equals the directory name and is kebab-case.

## Package layout

```text
mods/my-mod/
├── .claude-plugin/
│   └── plugin.json      # Required
├── hooks/
│   ├── hooks.json       # Required
│   └── register.tsx     # Required: the module hooks.json names
├── types/
│   └── index.d.ts       # Required when the mod keeps session state
└── *.test.ts            # Tests, run by `claude plugin test`
```

| File | Contents |
|------|----------|
| `.claude-plugin/plugin.json` | `name` (equal to the directory), `description`, and `"types": "./types/index.d.ts"` when the mod keeps state. Omit `version`: an explicit one pins the install cache, so `/plugin` reports "already at the latest version" and skips new commits. Without it the commit SHA is the version. |
| `hooks/hooks.json` | Names one hooks module: `{ "modules": ["./register.tsx"] }`. |
| `hooks/register.tsx` | Exports `register`, typed `Register` from `'claude-code'`. It registers the mod's hooks. |
| `types/index.d.ts` | Declares each `$.state` value the mod reads or writes under `interface PluginState`, keyed by the plugin name. This is the state contract. |
| `*.test.ts` | Tests for the hooks, run by `claude plugin test`. |

## State contract

Everything a mod stores in `$.state` is declared in `types/index.d.ts` under `interface PluginState`, keyed by the plugin name, and named in `plugin.json` as `"types"`. Hooks read and write only declared keys. State lasts for the session and is not persisted.

## Develop locally

Load the mod straight from the checkout:

```bash
claude --plugin-dir mods/my-mod
```

Unlike skill groups, a mod directory is a single plugin root, so `--plugin-dir` works on it directly.

## Validate and test

Run all three checks before release:

```bash
claude plugin validate mods/my-mod
claude plugin test mods/my-mod
tsc -p mods/my-mod
```

- `claude plugin validate` checks `plugin.json`, `hooks.json`, and that the named module exists. It must report no errors.
- `claude plugin test` runs the mod's `*.test.ts` files.
- `tsc -p` type-checks the mod, but only after the engine has loaded it once: loading lays the API types in `<mod>/.claude-plugin/types/` along with a tsconfig that the mod extends. Load the mod in an interactive session (`claude --plugin-dir mods/my-mod`) before the first `tsc` run; a print-mode run (`claude -p`) does not write the types.

Re-run all three after a Claude Code update. A release that changes the mod API shows up here first.

## Add the catalog entry

Add one entry per mod to `.claude-plugin/marketplace.json`:

```json
{
  "name": "my-mod",
  "source": "./mods/my-mod",
  "description": "Claude Code only. What the mod shows or does, and anything it requires.",
  "strict": false
}
```

- `source` is `./mods/<name>`, never the repository root.
- There is no `skills` array; a mod has no skills.
- Do not touch `.cursor-plugin/marketplace.json`. Mods are Claude Code only. Cursor CLI and Codex have no equivalent, and the Cursor fallback installer and the Codex installers do not list or install mods.
- Catalog parity between Claude Code and Cursor CLI covers skill groups only. A mod entry in the Claude catalog is not a parity failure.
- The description says the mod is Claude Code only and names anything it requires, such as an MCP server.

Run `uv run scripts/validate_repo.py` to check that the catalog and `mods/` agree. It fails when:

- a `mods/<name>/` with a `.claude-plugin/plugin.json` has no Claude catalog entry sourced from it, or more than one;
- a Claude catalog entry sourced under `mods/` does not resolve to such a directory;
- a plugin name appears twice in a catalog.

## Install

A user registers the marketplace as for skills, then installs the mod by name:

```text
/plugin marketplace add https://github.com/victormacaubas/data-engineering-skills.git
/plugin install snowflake-query-panel@data-engineering-skills
```

Installing a mod installs only that mod. Marketplace installs are snapshots from Git, so use `/plugin` to refresh the marketplace and update an installed mod after a change.

## Available mods

### `snowflake-query-panel`

Shows the SQL that the main session and its subagents run through the `snowflake-raw` MCP server in a pane. It requires that MCP server.

- It hooks only `mcp__snowflake-raw__sql_exec_tool`.
- The pane opens on the first query of the session. Claude Code draws it automatically from 144 terminal columns, or from 110 once you have opened it yourself. Without fullscreen it sits inline above the prompt.
- `/sql-panel` opens the pane by hand, at any terminal width.
- It groups the last 10 queries by agent. A row expands to show the full SQL.
- A summary line sits above the rows. Finished queries stay listed, so you can expand past SQL after everything is done.
- State is session-only. The mod adds no tokens to the model's context and runs no Snowflake queries of its own.

### `agent-write-guard`

Holds the write boundary between the `implementer` and `test-author` agents on Claude Code. It is optional: without it, both agents are bounded by their instructions only, as on Codex and Cursor CLI.

- It denies `implementer` `Edit`, `Write`, and `NotebookEdit` calls on the test tree: `**/tests/**`, `**/__tests__/**`, `**/conftest.py`, `**/test_*.py`, `**/*_test.py`, `**/*.test.ts`, `**/*.spec.ts`, `**/tests.rs`.
- For Rust, the test tree holds a file-backed unit test module (`#[cfg(test)] mod tests;` in the production file, with the body in `<module>/tests.rs`) and a `tests/` directory at any depth. The file that declares the module stays production code. The mod cannot guard inline tests (`#[cfg(test)] mod tests { ... }` in a production file), because a path rule cannot give two owners to one file. For inline tests, the agents' instructions are the only boundary, and `test-author` is denied the file.
- It denies `test-author` the same tools outside the test tree, except `.orchestrate/**` and test-runner config (`pytest.ini`, `pyproject.toml`, `setup.cfg`, `tox.ini`, `jest.config.*`, `vitest.config.*`, `playwright.config.*`).
- Each denial gives the model a reason pointing at `Disputed tests` or `Needed production changes`.
- A third rule, `gate-configuration`, covers `implementer` calls on gate configuration files at any depth: `ruff.toml`, `.ruff.toml`, `mypy.ini`, `.mypy.ini`, `.importlinter`, `.pre-commit-config.yaml`, `clippy.toml`, `.clippy.toml`, `rustfmt.toml`, `.rustfmt.toml`, `deny.toml`. It does not cover `pyproject.toml`, `Cargo.toml`, a `Makefile`, or CI workflow files, because an `implementer` changes those as normal work.
- Only the `gate-configuration` rule has a mode. Set it with the plugin option `gateConfigMode` (the `/config` menu or plugin settings). The default is `observe`.
  - `observe`: the call proceeds, and one line in the session transcript names the agent type, the tool, the path, the rule, and that `enforce` would deny it.
  - `enforce`: the call is denied. The reason tells the model to report the configuration change it needs and not to make it.
  - `off`: the call proceeds and nothing is written.
- Claude Code turns an unknown value into `observe` and reports it; the mod does not check the value a second time. The two test-boundary rules deny in every mode.
- It applies only to subagents of those two types. The main session, including one started with `--agent implementer`, and every other agent are untouched, as are paths outside the session's working directory.
- It does not cover `Bash`. Shell writes stay bounded by the agents' instructions.
- When it cannot tell which agent made a call, it lets the call through and writes the reason to the debug log.
- It sees every `Edit`, `Write`, and `NotebookEdit` call in the session, not only those two agents' calls, because a mod hook cannot be scoped to a subagent; it filters inside the hook. A main-session call passes at once, and a subagent call costs one in-process agent-list lookup and a handful of path regexes. It makes no model call and spends no tokens beyond a denial's reason text.
- It runs in every session and project where it is installed, since plugins install per user. Sessions that never dispatch the two agents only pass calls through.
- It caches nothing, so every guarded call repeats the agent lookup. A cache would need declared session state, and the lookup is cheap.
- A mod API change in a Claude Code update makes the hook fail open: calls go through unguarded, and nothing reports it. Re-run the checks in *Validate and test* after each update.

#### Turning the guard off

No plugin option turns off the test-boundary rules. Claude Code reads plugin options only from user and managed settings, so an option would apply to every repository. To turn off the mod, set its `enabledPlugins` entry to `false` at the scope you need:

| Scope | Command or setting |
|---|---|
| One session | `claude --settings '{"enabledPlugins": {"agent-write-guard@data-engineering-skills": false}}'` |
| One repository, only you | `claude plugin disable agent-write-guard@data-engineering-skills --scope local` (writes `.claude/settings.local.json`) |
| One repository, all its users | `"agent-write-guard@data-engineering-skills": false` under `enabledPlugins` in the committed `.claude/settings.json` |
| All repositories | `claude plugin disable agent-write-guard@data-engineering-skills` |

- A committed `false` entry turns off the guard for everyone who clones the repository. To turn it off only for yourself, use the local scope.
- Each scope turns off all three rules, including `gate-configuration`.
- The local scope changes only that repository. Other repositories keep the user-scope setting.
- A session that is running does not see the change. Run `/reload-plugins` in that session, or start a new session.
- To turn the mod on again, run `claude plugin enable` with the same scope, which writes a `true` entry, or remove the entry.

### `comment-guard`

Stops agent edits that add a code comment. It is optional: without it, the comment rules in the engineering standards and in your own instructions are the only boundary.

- It checks `Edit` and `Write` calls from the main session and from every subagent. It checks only files that end in `.py`, `.rs`, `.tf`, or `.sh`. Other tools, other files, and `.sql` files pass.
- It reads the whole file before the call and after the call, and it compares the comments in the two versions. A comment counts as added only when it occurs more times after the call than before. A comment that is already in a file never blocks an edit, also when a `Write` replaces the whole file.
- A comment marker inside a string, a raw string, a heredoc, or a shell parameter expansion is not a comment. A Python docstring is a string, so it always passes.
- An added comment is allowed when it is one of these:
  - It contains `TODO`.
  - It is a `#!` line at line 1.
  - It is a tool directive that names its rule: `# noqa: <code>`, `# type: ignore[<code>]`, `# pyright: ignore[<rule>]`, `# pylint: disable=<rule>`, `# fmt: off`, `# fmt: on`, `# pragma: no cover`, `# tflint-ignore: <rule>`, `# checkov:skip=<id>`, `# trivy:ignore:<id>`, `# shellcheck disable=<code>`. A bare `# noqa` or `# type: ignore` is not allowed.
  - In Rust, it is a `// SAFETY:` block, with the `//` lines that follow it, and the next line that is not a comment contains `unsafe`.
  - In Rust, it is a doc comment (`///`, `//!`, `/** */`, `/*! */`) in a product crate, or a doc comment block directly above an `unsafe fn` or `unsafe trait` in any crate.
- A product crate is a crate whose nearest `Cargo.toml` above the file has this table and key:

  ```toml
  [package.metadata.comment-guard]
  doc-comments = true
  ```

  Only this exact form counts. A dotted key, an inline table, or any other TOML form does not count. Cargo ignores `[package.metadata]`, so the marker has no effect on the build.
- A prompt that you type at the terminal, or send through Remote Control, and that asks for comments permits all added comments until the next such prompt. The permit also covers subagents. A task notification, a peer message, or a plugin prompt does not start the permit, does not end it, and does not change it.
- The keyword rule: the prompt must contain `comment`, `comments`, `commented`, `commenting`, `doc comment`, or `comment out`. A negation word (`remove`, `delete`, `strip`, `drop`, `no`, `without`, `don't`, `fewer`, `less`) in the 3 words before it cancels it. A non-code meaning (`comment on`, `PR comment`, `review comment`, `ticket`, `Jira`, `Slack`) also cancels it. `docstring` is not a keyword, because docstrings always pass. If the guard blocks an edit that you want, type the prompt again with the word "comment".
- It adds nothing to the model context. An allowed edit and a prompt cost no tokens. A denied edit costs the deny reason and one retry. The reason gives the line number and text of each added comment and the allowed forms.

#### Modes

Set the plugin option `mode` (the `/config` menu or plugin settings). The default is `enforce`.

| Mode | Effect |
|---|---|
| `enforce` | The call is denied when it adds a comment that is not allowed. |
| `observe` | The call proceeds. One line in the session transcript names the file and the comment. The model does not receive the line. |
| `off` | Every call proceeds and nothing is written. |

To turn the guard off, set `mode` to `off`, or uninstall the plugin.

#### Limits and known gaps

- It does not cover `Bash`. A shell command that writes a file (`cat > x.py`, `sed -i`) goes around the guard.
- It does not cover `NotebookEdit` or `.ipynb` files.
- It does not check `.sql` files.
- It does not remove comments that are already in a file.
- A file larger than 1 MB is not checked.
- The lexers are hand-written and have known gaps:
  - Python 3.12 f-strings with the same quote nested inside (`f"{d["#"]}"`).
  - Shell arithmetic such as `$((x<<y))` is read as a heredoc.
  - Nested quotes inside `"$(...)"`.
- If the check fails for any reason, the edit proceeds. The guard shows one toast for each session, so you know that a call was not checked.
- A mod API change in a Claude Code update can make the hook fail open. Re-run the checks in *Validate and test* after each update.
