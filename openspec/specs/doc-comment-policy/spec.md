# doc-comment-policy Specification

## Purpose

The rules that the Rust and Python engineering standards, the architecture baseline, and the code audit give for code comments and doc comments, so that the skills agree with the user-level comment rule and with the comment-guard mod.

## Requirements

### Requirement: Manifest marker identifies a product crate
The Rust standards, the architecture baseline, and the code-audit Rust pack SHALL define a product crate as a crate whose `Cargo.toml` has `[package.metadata.comment-guard]` with `doc-comments = true`. They SHALL tell agents to write `///` and `//!` only in such a crate, and to add the marker only to a published library or to the workspace crate that holds the contracts other crates implement.

#### Scenario: Agent reads the Rust standard
- **WHEN** an agent reads the doc comment rules in `rust-engineering-standards`
- **THEN** it finds the manifest marker as the sign of a product crate
- **AND** it finds no reference to `missing_docs`

#### Scenario: Baseline scaffolds a workspace
- **WHEN** an agent follows `architecture-baseline` for a Rust workspace with a contract crate
- **THEN** the baseline adds the marker to the `Cargo.toml` of that crate only

### Requirement: No missing_docs lint
The Rust standards, the architecture baseline, and the code audit SHALL NOT tell an agent to turn on `missing_docs`. `clippy::missing_errors_doc` and `clippy::missing_panics_doc` SHALL stay `allow`. The baseline gate SHALL keep `cargo test --doc` and `RUSTDOCFLAGS="-D warnings" cargo doc` for a product crate.

#### Scenario: Search for the lint
- **WHEN** a search for `missing_docs` runs over `skills/craft/`
- **THEN** it finds no instruction to turn the lint on

#### Scenario: Product crate gate
- **WHEN** an agent reads the baseline gate for a product crate
- **THEN** the gate runs doctests and `cargo doc` with warnings as errors

### Requirement: Audit uses the marker for doc findings
The code-audit Rust pack SHALL report a missing doc comment only on a public item of a crate that has the marker. A doc comment in a crate without the marker SHALL be a Readability finding. A missing `# Safety` section on an `unsafe fn` SHALL stay a finding in every crate.

#### Scenario: Missing doc in a crate without the marker
- **WHEN** an auditor reviews a public function without a doc comment in a crate that has no marker
- **THEN** the auditor reports no finding for the missing doc comment

#### Scenario: Doc comment in a crate without the marker
- **WHEN** an auditor finds `///` on a function in a crate that has no marker
- **THEN** the auditor reports a Readability finding

### Requirement: Audit does not ask for explanatory comments
The code-audit Readability rubric SHALL NOT give credit for comments that explain why code exists, and an auditor SHALL NOT suggest an added code comment as a fix. Docstrings on a public Python surface and doc comments in a product crate SHALL stay in the rubric.

#### Scenario: Auditor reads the Readability rubric
- **WHEN** an auditor reads the Readability dimension in `code-audit`
- **THEN** it finds no credit for "comments that explain *why*"

### Requirement: Examples follow the comment rule
Code examples in the Rust standards and the baseline SHALL NOT contain a comment that the user-level rule or the comment-guard mod forbids. A clap argument SHALL get its help text from `#[arg(help = "...")]`, not from a doc comment. A `# noqa` directive SHALL name its rule and SHALL NOT need a reason text after it.

#### Scenario: CLI example
- **WHEN** an agent reads the clap example in `rust-engineering-standards/references/operational.md`
- **THEN** each field uses `help = "..."` and has no `///` line

#### Scenario: Ruff suppression advice
- **WHEN** an agent reads the ruff suppression advice in `architecture-baseline/references/python.md`
- **THEN** it finds `# noqa: <rule>` with no request for a reason text

### Requirement: SQL comment guidance is unchanged
The `sql-data-analysis` skill SHALL keep its guidance to comment business rules, unusual filters, warehouse-specific choices, data quality assumptions, and the source of a hardcoded ID or date.

#### Scenario: Agent reads the SQL skill
- **WHEN** an agent reads `sql-data-analysis`
- **THEN** it finds the comment guidance for business rules and hardcoded values
