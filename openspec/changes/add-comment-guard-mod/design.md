# Design

## Context

See proposal.md, Why. The mod uses the early-access mod API, as `agent-write-guard` does. The type files under `.claude-plugin/types/` are the contract. The facts below are from those files:

- `tool.call` fires for every loop, also for subagents. It fires before the permission prompt and before the tool checks its input. A `{ deny: reason }` result goes to the model of the loop that made the call. The payload has the tool arguments and `agentId`. It has no prompt id.
- `prompt.submit` gives `text` and `origin.kind`. `composer` is a prompt that the user typed at the terminal. `bridge` is the user on the phone or web client. `isMeta` does not identify a human prompt.
- An `atom` is a session value that the host holds. All loops of the session read the same value. Reads and writes are async. The value survives a hot reload of the plugin code. Module variables are not durable.
- `$.fs.read` and `$.fs.exists` read files. `$.fs.read` rejects a missing file and a file over 4 MiB. `$.fs.ancestors` finds only `.md` files.
- A hooks module can import its own `.ts` files. There are no npm packages and no TOML parser.
- A handler that throws is skipped and the call proceeds. Any `{ deny }` from any mod stops the call.
- `$.ui.log` writes to the transcript or the debug log. The model does not receive it. `$.ui.toast` shows a short notice.
- The `claude-code/testing` harness can fire `tool.call` and stub `fs.read`, `fs.exists`, and `ui.*`. It cannot set `origin` on a prompt.

## Goals / Non-Goals

**Goals:**
- Zero model tokens on an allowed edit and on each prompt.
- A deny reason that lets the agent fix the edit with one retry.
- No block for a comment that was already in the file.

**Non-Goals:**
- Bash commands that write files (`cat > x.py`, `sed -i`). The mod does not parse shell commands.
- `NotebookEdit` and `.ipynb` files.
- Removal of comments that are already in a file. This includes the doc comments in `fission` crates other than `fission-core`.
- A comment check for SQL.

## Decisions

### D1: A separate mod, not a rule in agent-write-guard
`agent-write-guard` guards the role boundaries of two agents. `comment-guard` applies to every loop, and the user turns it on and off separately. Two denies from two mods combine without conflict, because any deny stops the call.

### D2: Compare the full file before and after
The mod rebuilds the full file before and after the call: the disk content, or an empty string for a new file, and the content with the `Edit` applied in memory (`replace_all` replaces each occurrence). It finds the comments in each version and subtracts the multiset of comments before from the multiset of comments after. The key for each comment is its text with whitespace normalized, so a moved comment does not count.

Alternatives: lex only `new_string`, or the full `Write` content. A fragment can start inside a string, and the lexer then gives a wrong result. A full `Write` of a file that has comments would be blocked, and the easiest way for the agent to pass is to delete the existing comments. The cost of D2 is one file read and two lexer passes, which takes a few milliseconds.

For line numbers in the deny reason, the mod uses the position of the added comment in the after version. When a comment text occurs more often after than before, the mod reports the last occurrences.

### D3: Hand-written lexers in TypeScript
Each language has one small state machine in its own `.ts` module. It has the states code, string (with the variants of the language), and comment. It returns each comment with its text, its line, its kind (line, block, or doc), and the next line that is not a comment. That next line is necessary for the `// SAFETY:` and `unsafe fn` checks.

Language details:
- Python: `#`; single, double, and triple quotes; string prefixes (`r`, `b`, `f`, `rb`, and others in any case).
- Rust: `//`, `///`, `//!`, `/* */` with nesting, `/** */`, `/*! */`; strings with escapes; raw strings `r"..."` and `r#"..."#` with any count of `#`; byte strings. A `'` starts a char literal only when a closing `'` follows within the length of a char or an escape. Otherwise it is a lifetime.
- Shell: `#` starts a comment only at the start of a word. `$#`, `${#x}`, and `#` inside a word are not comments. Single quotes, double quotes, and `$'...'`. Heredocs `<<WORD`, `<<-WORD`, and `<<'WORD'`: the body is skipped to the end marker.
- HCL: `#`, `//`, `/* */`; strings with `${...}` interpolation; heredocs `<<EOT` and `<<-EOT`.

Alternatives: tree-sitter grammars as WASM, or Python `tokenize` through `$.process.run`. Tree-sitter needs an npm runtime, and the mod API does not support npm packages. `tokenize` covers Python only and adds a process start to each edit. The research found no public hook that detects comments in strings correctly, so there is no library to copy.

### D4: Allowlist
An added comment is allowed when one of these is true:
1. Its text contains `TODO`.
2. It is a `#!` line at line 1 of the file.
3. It matches a tool directive of the language that names a rule. The patterns are in the spec.
4. Rust: it is part of a block that starts with `// SAFETY:`, and the next line that is not a comment contains `unsafe`.
5. Rust doc comment: the crate has the marker (D5), or the doc block is directly above `unsafe fn` or `unsafe trait`.
6. The user asked for comments in the current prompt (D6).

Bare `# noqa` and bare `# type: ignore` do not match a pattern. The deny reason tells the agent to name the rule.

### D5: The product-crate marker in Cargo.toml
For a `.rs` file, the mod goes up the directories from the file to the nearest `Cargo.toml`, with `$.fs.exists` at each level. It stops at the first `Cargo.toml` or at the file system root. It then reads that manifest and looks for the line `[package.metadata.comment-guard]` and, in the same table, `doc-comments = true`. Other TOML forms (dotted keys, inline tables) do not count. The mod docs say this.

Alternatives: `missing_docs` at the crate root. The user does not want this lint, because it causes a doc comment on almost every item. A per-repository config file is less direct, because the decision belongs to each crate. A Cargo layout guess (`src/lib.rs` without `src/main.rs`) is wrong for internal libraries. `publish` is inherited from the workspace in `fission`, so it does not separate the crates.

The marker uses `[package.metadata]`, which Cargo ignores. It has no effect on the build.

### D6: The per-prompt override is a session atom
`prompt.submit` sets the atom `allowComments` to `asksForComments(text)` only when `origin.kind` is `composer` or `bridge`. For all other origins, it does not change the atom. The handler always calls `next(e)` without a change and adds no `context`. `tool.call` reads the atom before it denies.

`asksForComments` is a pure function:
- A match of `/\b(comment(s|ed|ing)?|doc ?comments?|comment out)\b/i` is necessary.
- A negation word (`remove`, `delete`, `strip`, `drop`, `no`, `without`, `don't`, `fewer`, `less`) in the 3 words before the match cancels it.
- A non-code meaning (`comment on`, `PR comment`, `review comment`, `review comments`, `ticket`, `Jira`, `Slack`) cancels it.

When a prompt has more than one match, one match that is not canceled is sufficient. `docstring` is not in the pattern, because docstrings always pass.

A false positive permits comments for one prompt, and the user-level rule still applies. A false negative costs one blocked edit, and the user rephrases the prompt with the word "comment". There is no `/comments` command.

### D7: Mode and messages
`plugin.json` declares `userConfig.mode` with the options `off`, `observe`, `enforce` and the default `enforce`. `register` reads it one time. A change of the option reloads the plugin.

The deny reason has this shape:

```text
comment-guard: blocked 1 new comment in loaders/batch.py.
  line 2: # Try the load again, because Snowflake can time out
Remove it, or put the reason in a name. Allowed: TODO, a #! line 1, a tool directive that names its rule.
```

The reason lists only the allowed forms of the language of the file, and the doc-comment rule for a `.rs` file. In `observe`, the mod writes one line with `$.ui.log` to the transcript.

### D8: Fail open with one toast
The `tool.call` registration has `.catch(($, e, next) => next(e))`. The catch also sets a session atom and shows `$.ui.toast` only when that atom was not set before. The user then knows that the guard did not check a call.

### D9: Module layout
- `hooks/register.ts`: the `prompt.submit` and `tool.call` handlers, mode, and messages.
- `hooks/lexers/python.ts`, `rust.ts`, `shell.ts`, `hcl.ts`: one lexer for each language, with the same result type. `hooks/lexers/scan.ts` holds the scan helpers that the four lexers share.
- `hooks/comments.ts`: the before and after rebuild, the multiset difference, and the allowlist. Each tool directive has its pattern and its readable form in one entry, and the deny reason uses those forms, so the two cannot differ.
- `hooks/intent.ts`: `asksForComments`, `isHuman(origin)`, and `permitAfter`, which gives the new value of `allowComments` for a prompt.
- `hooks/cargo.ts`: the search for `Cargo.toml` and the marker parse. `register.ts` gives it the `$.fs` reads as functions, because the engine permits only the `$` calls that the hooks module makes.
- `types/index.d.ts`: the `PluginState` entries for the two atoms, written inline, because `claude plugin validate` does not accept a type alias there.
- `tests/`: unit tests for each pure module, and harness tests for `tool.call` with `fs` stubs.

### D11: Seams
Tests and code use these exports. All paths are under `mods/comment-guard/hooks/`.

- `lexers/types.ts`: `type CommentKind = 'line' | 'block' | 'doc'` and `type Comment = { text: string; line: number; kind: CommentKind; nextCode: string | undefined }`. `text` is the comment source with its markers (`# x`, `// x`, `/* x */`, `/// x`), with trailing whitespace removed. `line` is the 1-based line where the comment starts. `nextCode` is the first line after the comment that has code and is not only a comment, with lines that start with `#[` skipped in Rust. A blank line counts as a line with no code and stops the search, so `nextCode` is `undefined` when a blank line follows. Rust `///`, `//!`, `/** */` (not `/**/`), and `/*! */` are `doc`. `////` is `line`.
- `lexers/python.ts`, `lexers/rust.ts`, `lexers/shell.ts`, `lexers/hcl.ts`: each exports `lex(source: string): Comment[]`, in source order.
- `comments.ts`:
  - `type Language = 'python' | 'rust' | 'shell' | 'hcl'` and `languageOf(path: string): Language | undefined` (`.py`, `.rs`, `.sh`, `.tf`).
  - `afterContent(before: string, input: { old_string: string; new_string: string; replace_all?: boolean } | { content: string }): string | undefined`. It returns `undefined` when `old_string` does not occur, or occurs more than one time and `replace_all` is not true.
  - `violations(language: Language, before: string, after: string, options: { docComments: boolean }): Comment[]`. It returns the added comments that are not allowed (design D2, D4), with positions from `after`, in source order.
  - `allowedForms(language: Language): string` gives the allowed forms for the deny reason, from the same entries that the check uses.
- `cargo.ts`: `manifestCandidates(filePath: string): string[]` gives the absolute `Cargo.toml` paths from the directory of the file up to the root, nearest first. `hasDocCommentMarker(manifest: string): boolean` is true only for a `[package.metadata.comment-guard]` table header followed, before the next table header, by `doc-comments = true`. `docCommentsAllowed(filePath: string, files: { exists, read }): Promise<boolean>` reads the nearest `Cargo.toml` and gives false when there is none.
- `intent.ts`: `asksForComments(text: string): boolean`, `isHuman(origin: { kind: string } | undefined): boolean`, and `permitAfter(origin, text: string, current: boolean): boolean`, which is `asksForComments(text)` for a human origin and `current` for all other origins.
- `register.ts`: the deny reason starts with `comment-guard: blocked`, gives `line <n>: <text>` for each violation, and has the word `Allowed`. The observe log line starts with `comment-guard:` and contains the file path and the comment text. The fail-open toast text starts with `comment-guard:`.

### D10: Skill edits
The edits replace `missing_docs` with the marker in all ten places, and remove the guidance that makes an agent add a blocked comment. The tasks give the exact lines. Each edit changes only the sentence that has the conflict. The user approves each edit before it is written, because these files are hand-tuned.

## Risks / Trade-offs

- [A lexer bug blocks a correct edit] → Unit tests for each hard case in the spec. The user can set `observe` or `off` without a code change.
- [A lexer bug lets a comment through] → The user-level rule and the reviews still apply. This is the same result as no mod.
- [Bash writes go around the mod] → Accepted gap. The standards tell agents to use `Edit` and `Write` for files.
- [The keyword check permits comments for a prompt that only mentions comments] → The permit lasts one prompt, and the rule still applies.
- [A blocked `Write` of a large file costs a full retry] → The deny reason names each line, so one retry is sufficient.
- [The mod API is early access and can change] → Run `claude plugin validate`, `claude plugin test`, and `tsc -p` again after each Claude Code update, as `docs/mods.md` says.
- [The harness cannot set `origin`] → `isHuman` and `asksForComments` are pure functions with unit tests. One manual check in a live session confirms the `prompt.submit` wiring.
- [Crates that followed the old advice have `#![warn(missing_docs)]`] → The skills no longer ask for it. Such a crate needs the marker before the mod permits its doc comments.

## Migration Plan

1. Merge the mod and the skill edits in one pull request.
2. The user updates the marketplace and installs `comment-guard`.
3. In `fission`, add the marker to `crates/fission-core/Cargo.toml` in a separate commit and pull request in that repository.
4. Rollback: set `mode` to `off`, or uninstall the plugin. The skill edits do not depend on the mod.
