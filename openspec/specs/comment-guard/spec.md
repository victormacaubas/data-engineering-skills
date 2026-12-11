# comment-guard Specification

## Purpose

An optional Claude Code mod that stops agent edits which add code comments to Python, Rust, Terraform, and shell files, unless the comment is on an allowlist or the user asked for comments in the current prompt.

## Requirements

### Requirement: Checked tools and files
The mod SHALL check only `Edit` and `Write` calls, from the main session and from every subagent, whose target path ends in `.py`, `.rs`, `.tf`, or `.sh`. Calls to other tools, calls on other files, and calls on a file larger than 1 MB SHALL proceed unchanged.

#### Scenario: Markdown file
- **WHEN** an agent calls `Write` on `docs/notes.md` with content that contains `# heading`
- **THEN** the call proceeds unchanged

#### Scenario: SQL file
- **WHEN** an agent calls `Edit` on `models/orders.sql` and the new text adds `-- business rule`
- **THEN** the call proceeds unchanged

#### Scenario: Subagent edit
- **WHEN** an `implementer` subagent calls `Edit` on `src/load.py` and adds `# retry because of timeouts`
- **THEN** the mod checks the call as it checks a call from the main session

#### Scenario: Large file
- **WHEN** an agent calls `Write` on a `.py` file and the content is larger than 1 MB
- **THEN** the call proceeds unchanged

### Requirement: Only added comments count
The mod SHALL compare the comments in the full file before the call with the comments in the full file after the call. A comment SHALL count as added only when it occurs more times after the call than before. A comment that is already in the file SHALL NOT cause a block, also when a `Write` replaces the full file.

#### Scenario: Rewrite of a file that has comments
- **WHEN** `src/a.py` contains `# legacy note` and an agent calls `Write` on it with new content that keeps `# legacy note`
- **THEN** the call proceeds unchanged

#### Scenario: Edit that moves a comment
- **WHEN** an `Edit` moves an existing comment to a different line and adds no other comment
- **THEN** the call proceeds unchanged

#### Scenario: New file
- **WHEN** an agent calls `Write` on a `.py` file that does not exist and the content contains `# set up the client`
- **THEN** the mod treats `# set up the client` as added

#### Scenario: Edit text not found
- **WHEN** the `old_string` of an `Edit` does not occur in the file, or occurs more than one time and `replace_all` is not set
- **THEN** the mod lets the call proceed, so the tool reports its own error

### Requirement: Comments inside strings are not comments
The mod SHALL find comments with the comment syntax of each language. Comment markers inside string literals, raw strings, heredocs, and shell parameter expansions SHALL NOT count as comments.

#### Scenario: Hash in a Python string
- **WHEN** an edit adds `url = "http://host/#anchor"` to a `.py` file
- **THEN** the mod finds no added comment

#### Scenario: Python triple-quoted string
- **WHEN** an edit adds a triple-quoted string that contains a line `# not a comment`
- **THEN** the mod finds no added comment

#### Scenario: Rust raw string
- **WHEN** an edit adds `let s = r#"// not a comment"#;` to a `.rs` file
- **THEN** the mod finds no added comment

#### Scenario: Shell parameter expansion
- **WHEN** an edit adds `echo "${#items[@]}" $#` to a `.sh` file
- **THEN** the mod finds no added comment

#### Scenario: Shell heredoc
- **WHEN** an edit adds a heredoc whose body contains `# config line`
- **THEN** the mod finds no added comment

#### Scenario: Terraform heredoc
- **WHEN** an edit adds a `<<EOT` heredoc whose body contains `# inside`
- **THEN** the mod finds no added comment

#### Scenario: Nested Rust block comment
- **WHEN** an edit adds `/* outer /* inner */ still outer */` to a `.rs` file
- **THEN** the mod finds one added comment

### Requirement: Python docstrings pass
The mod SHALL NOT treat a Python docstring or any other string literal as a comment.

#### Scenario: Function docstring
- **WHEN** an edit adds a function with a `"""Return the batch size."""` docstring
- **THEN** the call proceeds unchanged

### Requirement: Allowed comment forms
The mod SHALL permit an added comment when it contains `TODO`, when it is a `#!` line at line 1, or when it is a tool directive that names its rule: Python `# noqa: <code>`, `# type: ignore[<code>]`, `# pyright: ignore[<rule>]`, `# pylint: disable=<rule>`, `# fmt: off`, `# fmt: on`, `# pragma: no cover`; Terraform `# tflint-ignore: <rule>`, `# checkov:skip=<id>`, `# trivy:ignore:<id>`; shell `# shellcheck disable=<code>`.

#### Scenario: TODO comment
- **WHEN** an edit adds `# TODO(boto3#1234): drop when fixed`
- **THEN** the call proceeds unchanged

#### Scenario: Shebang in a shell script
- **WHEN** an agent calls `Write` on a new `.sh` file whose line 1 is `#!/bin/sh`
- **THEN** the call proceeds unchanged

#### Scenario: Named suppression
- **WHEN** an edit adds `import os  # noqa: F401`
- **THEN** the call proceeds unchanged

#### Scenario: Bare suppression
- **WHEN** an edit adds `x = f()  # type: ignore`
- **THEN** the mod treats the comment as not allowed

### Requirement: Rust SAFETY comments
The mod SHALL permit an added Rust comment block that starts with `// SAFETY:`, including the `//` lines that directly follow it, when the next line that is not a comment contains `unsafe`.

#### Scenario: SAFETY above an unsafe block
- **WHEN** an edit adds `// SAFETY: the pointer is valid for len bytes` and a second `//` line, directly above `unsafe { ... }`
- **THEN** the call proceeds unchanged

#### Scenario: SAFETY not above unsafe
- **WHEN** an edit adds `// SAFETY: fine` above a line with no `unsafe`
- **THEN** the mod treats the comment as not allowed

### Requirement: Rust doc comments only in a product crate
The mod SHALL permit added Rust doc comments (`///`, `//!`, `/** */`, `/*! */`) only when the nearest `Cargo.toml` above the file has a `[package.metadata.comment-guard]` table with `doc-comments = true`. A doc comment block directly above an `unsafe fn` or `unsafe trait` SHALL be permitted in every crate.

#### Scenario: Doc comment in a product crate
- **WHEN** `crates/core/Cargo.toml` has the marker and an edit adds `/// Fails when the version changed.` to `crates/core/src/state.rs`
- **THEN** the call proceeds unchanged

#### Scenario: Doc comment in another crate
- **WHEN** `crates/engine/Cargo.toml` has no marker and an edit adds `/// Runs the flow.` to `crates/engine/src/flow.rs`
- **THEN** the mod treats the comment as not allowed

#### Scenario: Safety section on an unsafe fn
- **WHEN** a crate has no marker and an edit adds a `/// # Safety` doc block directly above `pub unsafe fn from_raw`
- **THEN** the call proceeds unchanged

#### Scenario: Plain comment in a product crate
- **WHEN** a crate has the marker and an edit adds `// loop over the partitions`
- **THEN** the mod treats the comment as not allowed

### Requirement: Explicit request permits comments for one prompt
When a prompt that the user typed asks for comments, the mod SHALL permit all added comments until the user types the next prompt. Prompts that the user did not type, such as task notifications, peer messages, and plugin prompts, SHALL NOT change this state. The mod SHALL add nothing to the model context.

#### Scenario: User asks for comments
- **WHEN** the user types "Add comments to the retry loop in load_batch"
- **THEN** edits in that prompt, also from subagents, can add comments

#### Scenario: Next prompt
- **WHEN** the user types a prompt that does not ask for comments after a prompt that did
- **THEN** the mod blocks added comments again

#### Scenario: Request to remove comments
- **WHEN** the user types "Remove the comments from batch.py"
- **THEN** the mod does not permit added comments

#### Scenario: Non-code comment
- **WHEN** the user types "Address the review comments on PR #94" or "Post a comment on DSE-123"
- **THEN** the mod does not permit added comments

#### Scenario: Task notification during a permitted prompt
- **WHEN** comments are permitted and a task notification arrives before the user types again
- **THEN** comments stay permitted

### Requirement: Modes
The mod SHALL have a `mode` option with the values `off`, `observe`, and `enforce`, and the default SHALL be `enforce`. In `off`, every call proceeds and nothing is logged. In `observe`, a call that has a comment that is not allowed proceeds, and the mod writes one line to the transcript that the model does not receive.

#### Scenario: Default mode
- **WHEN** the mod is installed and the user does not set `mode`
- **THEN** the mod uses `enforce`

#### Scenario: Observe mode
- **WHEN** `mode` is `observe` and an edit adds a comment that is not allowed
- **THEN** the edit occurs and the transcript shows one line that names the file and the comment

#### Scenario: Off mode
- **WHEN** `mode` is `off` and an edit adds a comment that is not allowed
- **THEN** the edit occurs and the mod logs nothing

### Requirement: Deny reason
In `enforce`, the mod SHALL deny a call that adds a comment that is not allowed. The deny reason SHALL give the line number and text of each such comment and the allowed forms, so that the agent can send the edit again without the comment.

#### Scenario: Blocked edit
- **WHEN** an edit to `loaders/batch.py` adds `# Try the load again, because Snowflake can time out` at line 2 of the result
- **THEN** the call is denied and the model sees a reason that names line 2, the comment text, and the allowed forms
- **AND** the file does not change

### Requirement: Fail open
If the mod has an error while it checks a call, the call SHALL proceed. The first time this occurs in a session, the mod SHALL show a toast to the user.

#### Scenario: Lexer error
- **WHEN** the check of a call raises an error
- **THEN** the call proceeds and the user sees one toast for that session
