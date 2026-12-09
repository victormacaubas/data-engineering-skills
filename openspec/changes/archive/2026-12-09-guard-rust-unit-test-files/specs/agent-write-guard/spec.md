# Spec Delta

## MODIFIED Requirements

### Requirement: Test tree definition
The mod SHALL treat a path as in the test tree when, relative to the session's working directory, it matches any of `**/tests/**`, `**/__tests__/**`, `**/conftest.py`, `**/test_*.py`, `**/*_test.py`, `**/*.test.ts`, `**/*.spec.ts`, `**/tests.rs`. A path outside the session's working directory SHALL NOT be guarded by either rule.

#### Scenario: Nested test directory
- **WHEN** a guarded agent's call targets `pkg/sub/tests/data/fixture.json`
- **THEN** the mod treats it as in the test tree

#### Scenario: Test file beside production code
- **WHEN** a guarded agent's call targets `src/foo.test.ts`
- **THEN** the mod treats it as in the test tree

#### Scenario: File-backed Rust unit test module
- **WHEN** a guarded agent's call targets `crates/core/src/backoff/tests.rs`
- **THEN** the mod treats it as in the test tree

#### Scenario: Rust test directory under src
- **WHEN** a guarded agent's call targets `crates/core/src/backoff/tests/mod.rs`
- **THEN** the mod treats it as in the test tree

#### Scenario: Rust file that declares the test module
- **WHEN** a guarded agent's call targets `crates/core/src/backoff.rs` or `crates/core/src/lib.rs`
- **THEN** the mod does not treat it as in the test tree

#### Scenario: Path outside the working directory
- **WHEN** a guarded agent's call targets a file under `/tmp`
- **THEN** neither rule applies and the call proceeds

## ADDED Requirements

### Requirement: Rust unit test module ownership
The mod SHALL let a `test-author` subagent write a file-backed Rust unit test module (`tests.rs`), and SHALL deny an `implementer` subagent the same write with the test-tree reason.

#### Scenario: test-author writes a Rust unit test module
- **WHEN** a `test-author` subagent calls `Write` on `crates/core/src/backoff/tests.rs`
- **THEN** the call proceeds unchanged

#### Scenario: implementer writes a Rust unit test module
- **WHEN** an `implementer` subagent calls `Edit` on `crates/core/src/backoff/tests.rs`
- **THEN** the call is denied and the model sees a reason naming `test-author` and `Disputed tests`

#### Scenario: test-author edits the module that declares the tests
- **WHEN** a `test-author` subagent calls `Edit` on `crates/core/src/backoff.rs`
- **THEN** the call is denied and the model sees a reason telling it to report the needed production change
