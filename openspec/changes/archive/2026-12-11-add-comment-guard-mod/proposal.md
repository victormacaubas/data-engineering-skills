# Proposal

## Why

Agents write narrative code comments and Rust doc comments, although the user-level rule and the Python and Rust standards tell them not to. Prompt rules alone do not stop this (anthropics/claude-code#65961 is open). In the `fission` repository, `missing_docs` is off, but agents wrote approximately 575 doc-comment lines in crates where the standard permits none. A hook that stops the edit before it occurs is necessary.

The standards also have conflicts with the rule. They tell a product crate to turn on `missing_docs`, which causes a doc comment on almost every item. The code-audit rubric gives points for "comments that explain *why*". A mod that blocks comments makes these conflicts into failed edits, so the skills must change in the same change.

## What Changes

- Add the `comment-guard` mod at `mods/comment-guard/`. It denies an `Edit` or `Write` call on a `.py`, `.rs`, `.tf`, or `.sh` file when the call adds a code comment that is not on an allowlist.
- The mod compares the full file before and after the edit, so only comments that the edit adds count. Comments that are already in the file never cause a block.
- The allowlist contains TODO comments, a `#!` line 1, tool directives that name a rule, a `// SAFETY:` block above `unsafe`, and Rust doc comments in a product crate.
- A product crate is a crate whose `Cargo.toml` has `[package.metadata.comment-guard]` with `doc-comments = true`. This marker replaces `missing_docs` as the sign of a product crate.
- When a human prompt asks for comments, the mod permits comments until the next human prompt. There is no slash command.
- The mod has the modes `off`, `observe`, and `enforce`. The default is `enforce`.
- Add the mod to the Claude Code catalog only, and document it in `docs/mods.md`.
- **BREAKING** for the standards: remove `missing_docs` from `rust-engineering-standards`, `architecture-baseline`, and `code-audit`. A product crate now carries the manifest marker. A crate that followed the old advice keeps its `#![warn(missing_docs, ...)]` line until someone removes it, and it needs the marker before the mod permits its doc comments.
- Remove "comments that explain *why*" from the code-audit Readability rubric.
- Change the clap example in `rust-engineering-standards` to `#[arg(help = "...")]`. Remove "and a reason" from the `# noqa` advice in `architecture-baseline`.
- In the `fission` repository, add the marker to `crates/fission-core/Cargo.toml`.

`.sql` files are not checked. The `sql-data-analysis` skill keeps its comment guidance. Bash commands that write files are a known gap. The user's private `~/.claude/CLAUDE.md` is out of scope.

## Capabilities

### New Capabilities
- `comment-guard`: the mod that blocks added code comments in agent edits, with its allowlist, product-crate marker, prompt override, and modes.
- `doc-comment-policy`: the rules in the engineering standards, baseline, and audit skills for doc comments and code comments, including the product-crate marker that replaces `missing_docs`.

### Modified Capabilities

None. `mod-distribution` already covers a new mod and its catalog entry.

## Impact

- New: `mods/comment-guard/` (plugin manifest, hooks module, lexers, type contract, tests).
- Changed: `.claude-plugin/marketplace.json`, `docs/mods.md`.
- Changed skills: `skills/craft/rust-engineering-standards/` (`SKILL.md`, `references/tooling.md`, `references/operational.md`), `skills/craft/architecture-baseline/` (`SKILL.md`, `references/rust.md`, `references/python.md`), `skills/craft/code-audit/` (`SKILL.md`, `references/rust.md`).
- Other repository: `fission`, `crates/fission-core/Cargo.toml`.
- No new runtime dependency. The mod imports only the `claude-code` API and its own `.ts` files.
- No model tokens on an allowed edit or a prompt. A blocked edit costs the deny reason and one retry of the edit.
