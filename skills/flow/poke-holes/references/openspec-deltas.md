# OpenSpec delta mistakes that survive validation

`openspec validate --strict` checks structure. It does not check what the archive does to the main spec. Archiving applies each delta to `openspec/specs/<capability>/spec.md` in this order: RENAMED, REMOVED, MODIFIED, ADDED. Check each delta file for these mistakes.

## Structure the validator does check

- Section headers are `## ADDED Requirements`, `## MODIFIED Requirements`, `## REMOVED Requirements`, `## RENAMED Requirements`.
- A requirement header is `### Requirement: <name>`. A scenario header is `#### Scenario: <name>`, with exactly four `#`.
- Each ADDED or MODIFIED requirement has normative text (SHALL or MUST) and at least one scenario.

## What it does not check

**A MODIFIED body replaces the whole requirement.** On archive, the delta's requirement text and scenarios replace the main spec's requirement completely. A MODIFIED block that copies only the changed scenario deletes every scenario it left out. Compare the scenario list in the delta with the main spec and account for each missing one: deliberately removed, or dropped by mistake.

**A MODIFIED header must match an existing requirement name.** The archive finds the requirement by its header text. A MODIFIED header with a new title does not update the old requirement: the archive fails, or the result holds two requirements. A rename needs a RENAMED entry, and the MODIFIED block then uses the new name:

```markdown
## RENAMED Requirements
- FROM: `### Requirement: A source ends a drain with a marker`
- TO: `### Requirement: A source covers every positioned item before a drain returns`
```

**An ADDED requirement can duplicate an existing one under another name.** The validator accepts it, and the main spec then states the rule twice, perhaps in two versions. Search the main spec for the behavior, not only the name.

**A REMOVED requirement needs a reason and a migration.** Give both under the header. Check that no other requirement, scenario, or test mapping still depends on the removed one.

**A capability folder with no main spec is a new capability.** Its delta can only use ADDED. The proposal's Capabilities section must list it under new capabilities, and the reverse.

**Scenario names usually become test names.** When the project maps scenarios to tests by name, a renamed scenario must rename its test in the design's mapping and in the tasks.

## Useful commands

- `openspec status --change <name> --json`: the artifact paths and their state.
- `openspec show <name> --json`: how the CLI parsed the change, including its deltas.
- `openspec validate <name> --strict`: structural validation.
