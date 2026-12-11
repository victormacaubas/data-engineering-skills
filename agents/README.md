# Agents

Complete custom-agent definitions for Claude Code, Codex, and Cursor CLI live in separate platform directories:

```text
agents/
├── claude/
│   └── <agent-name>.md
├── codex/
│   └── <agent-name>.toml
└── cursor/
    └── <agent-name>.md
```

Every supported agent has one variant in each directory with the same basename and `name`. Review all three variants together when changing an agent.

## Available agents

| Agent | Variants | Claude Code model | Cursor CLI model | Description | Intentional Cursor CLI difference |
|-------|----------|-------------------|------------------|-------------|-----------------------------------|
| `pathfinder` | [Claude](claude/pathfinder.md) · [Cursor](cursor/pathfinder.md) | `claude-haiku-5-5[1m]` (effort `high`) | `claude-haiku-5-5[thinking=true,context=1m,reasoning_effort=high]` | Explores code, documents, tickets, wikis, and data warehouses and returns a compressed, source-grounded briefing. | Uses `readonly: true`. Cursor pins Claude Haiku 5.5 with thinking on, 1M context, and high reasoning effort, and works from available read capabilities instead of Claude's tool allowlist. It cannot preload skills, so the prompt names the governance and Atlassian CLI skills in both prefixed and unprefixed forms and records the fallback. |
| `researcher` | [Claude](claude/researcher.md) · [Cursor](cursor/researcher.md) | `claude-haiku-5-5` (effort `high`) | `claude-haiku-5-5[thinking=true,context=1m,reasoning_effort=high]` | Researches bounded web questions and public GitHub issues, pull requests, and releases, and returns structured findings with fetched sources. | Uses `readonly: true`. Cursor adds 1M context, and prompt references use generic web-search and page-fetching capabilities because Claude-specific tool identifiers are not portable. |
| `implementer` | [Claude](claude/implementer.md) · [Cursor](cursor/implementer.md) | `claude-sonnet-5-5[1m]` (effort `high`) | `kimi-k3[reasoning=max]` | Implements bounded plan slices as code only, runs verification against the tests `test-author` wrote, and returns a structured status report with any disputed tests. It does not create or edit test files. | Not read-only because it writes implementation artifacts. Cursor cannot reproduce Claude's tool allowlist, `permissionMode`, or skill preloading; the prompt loads `craft:python-engineering-standards` and `craft:rust-engineering-standards` when installed and otherwise records the fallback. The test-tree boundary is enforced on Claude Code by the optional [`agent-write-guard`](../mods/agent-write-guard) mod when installed (see [docs/agents.md](../docs/agents.md)); without it, and on Codex and Cursor, it holds by instruction only. The same mod also has a `gate-configuration` rule for `implementer` edits to linter, type-checker, import-linter, and pre-commit config files, with modes `off`, `observe`, and `enforce`; the default is `observe`, which allows the edit and logs one line. |
| `code-auditor` | [Claude](claude/code-auditor.md) · [Cursor](cursor/code-auditor.md) | `claude-opus-5-5[1m]` (effort `medium`) | `gemini-4-argon[reasoning_effort=medium]` | Runs a defect-focused code audit and writes the JSON review artifact before returning its verdict and score. | Not read-only because it writes `.code-audit/` reports. Cursor cannot restrict writes to only that report path or preload `craft:code-audit`; prompt guardrails preserve the source-read-only contract and require loading the installed skill. |
| `structure-reviewer` | [Claude](claude/structure-reviewer.md) · [Cursor](cursor/structure-reviewer.md) | `claude-opus-5-5[1m]` (effort `medium`) | `gemini-4-argon[reasoning_effort=medium]` | Reviews structure and project conformance, writes a markdown report, and returns the gate verdict and highest-leverage fixes. | Not read-only because it writes `.structure-review/` reports. Cursor cannot restrict writes to only that report path or preload `craft:structure-review`; prompt guardrails preserve the source-read-only contract and require loading the installed skill. |
| `test-author` | [Claude](claude/test-author.md) · [Cursor](cursor/test-author.md) | `claude-haiku-5-5[1m]` (effort `high`) | `claude-haiku-5-5[thinking=true,context=1m,reasoning_effort=high]` | Writes tests from the scenarios and named public seams its brief supplies, triages every scenario, checks each new test against the expected outcome (`fail` or `pass`), and returns a task-to-selector map and a structured report. | Not read-only on any platform because it writes the test tree; the Codex variant (`gpt-5.6-luna`, high reasoning, 1M context) likewise runs `workspace-write`. The production-code boundary is enforced on Claude Code by the optional [`agent-write-guard`](../mods/agent-write-guard) mod when installed; without it, and on Codex and Cursor CLI, it holds by instruction only, since no frontmatter hook or sandbox setting can express "test files only". The Claude variant preloads `craft:testing-standards`; the Codex and Cursor variants name it in prose, and Cursor loads it when installed. |

`pathfinder` reads Jira and Confluence through the [Atlassian CLI](https://developer.atlassian.com/cloud/acli/), which the installer does not provide. Install and authenticate `acli` separately, or Jira and Confluence assignments fail while code and Snowflake assignments still work.

## Platform behavior

Claude Code variants retain their existing model pins, tool allowlists, permission modes, effort settings, and skill preloads. Cursor CLI variants use only supported frontmatter: `name`, `description`, `model`, `readonly`, and `is_background`. The review agents pin Gemini 4 Argon at medium reasoning effort, `implementer` pins Kimi K3 at max reasoning, and `pathfinder`, `researcher`, and `test-author` pin Claude Haiku 5.5 with thinking enabled, 1M context, and high reasoning effort. None sets `is_background`.

### Skill preloads are namespaced

Claude Code namespaces every plugin-provided skill as `<plugin-name>:<skill-name>`, so a `skills:` preload must name the marketplace plugin too. Preloads span all three plugins, and `pathfinder` preloads two:

| Agent | Preload |
|---|---|
| `pathfinder` | `data:data-governance`, `flow:atlassian-cli` |
| `implementer` | `craft:python-engineering-standards`, `craft:rust-engineering-standards` |
| `code-auditor` | `craft:code-audit` |
| `structure-reviewer` | `craft:structure-review` |

Two consequences worth knowing before changing any of these:

- **A preload that doesn't resolve fails silently.** Claude Code skips it and writes a warning to the debug log; the agent still launches and still produces output, just without the skill. A successful launch therefore proves nothing. Verify a preload change by running the agent and confirming the skill's method actually shows up in its behaviour.
- **The prefix is the plugin name, so group membership is part of the identifier.** Moving a skill to a different group breaks every preload naming it, silently, per the point above. Regrouping is a breaking change and needs its own tracked change.

Cursor CLI has no frontmatter equivalent for Claude's granular tool allowlists, `permissionMode`, `effort`, or `skills`. `readonly: true` provides an enforceable read-only boundary for `pathfinder` and `researcher`. Writing agents omit `readonly` so they can produce implementation or report artifacts; their prompt-level write restrictions remain operational guidance rather than a CLI-enforced path allowlist.

## Installing

```bash
./scripts/install-agents.sh --platform claude --agents all
./scripts/install-agents.sh --platform codex --agents all
./scripts/install-agents.sh --platform cursor --agents all
./scripts/install-agents.sh --platform both --agents pathfinder,implementer
```

Agents are symlinked into `~/.claude/agents/`, `~/.codex/agents/`, or `~/.cursor/agents/` by default; the installer also supports copy mode and target-directory overrides. See [docs/agents.md](../docs/agents.md) for full install and authoring instructions.
