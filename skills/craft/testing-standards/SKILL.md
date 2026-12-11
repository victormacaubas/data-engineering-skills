---
name: testing-standards
description: Canonical testing standards. Covers which scenarios get a test and which do not, which test layer to use (static checks, fakes, Docker emulators, real systems), how each test traces to a requirement, the final status of each scenario (tested, covered-elsewhere, unverified), and the Python (pytest, Hypothesis) and Rust (cargo test, proptest, Tokio) test conventions. Use whenever you write, review, plan, or delete tests in Python or Rust. Also use when you decide whether a scenario or acceptance criterion needs a test, when you choose between a fake, an emulator, and a real system, and when you report what a change verified. Consult it before you write a test, not after. Data tests (dbt tests, freshness, null, and row-count checks) are out of scope.
---

# Testing Standards

A test protects a behavior that a requirement names. Each test costs time to run and to keep current, so write the tests that find silent, costly failures, and no others.

## Which scenarios get a test

Ask one question of each scenario or acceptance criterion: **if this breaks, will something else find it, and how bad is the result?**

- A failure that is silent and costly gets a test: data corrupted with no error, or a wrong number that reaches a report. So does code that changes often or has broken before.
- A failure that another check finds gets no new test. Examples are the type checker, a linter, a schema or catalog validator, a test that already exists, or a build that fails. Name that check.
- Simple wiring and pass-through configuration usually need no test, because a failure there stops the program at its first run.

A scenario that needs a test that cannot run here keeps its place. Record it as `unverified` (see *Status of each scenario*).

## Each test traces to a scenario

Write a test only for a scenario, an acceptance criterion, or a fixed bug. A bug fix gets one regression test that fails before the fix. When the project uses spec-driven development (OpenSpec or similar), the scenarios in the change's spec set the tests: one test for each scenario that passes the filter above, named for the behavior it asserts.

Remove a test that traces to no requirement. Ask this question of every test: **would it break if the behavior stayed the same and the implementation changed?** If yes, it tests the implementation, and it will block the refactor it should protect.

Do not test constructors, getters, plain records, string formatting with no logic, or delegation with no logic.

## Use the least expensive layer

Use the first layer that can find the defect:

1. Static checks: types, lints, schema and contract checks.
2. Unit tests with fakes injected at the seam.
3. Integration tests against a local emulator in Docker.
4. Real systems.

A test against a system with a credential runs only when the user asks. Such a system needs a real account, key, or secret to connect, or holds production data: AWS, Snowflake, a customer database, a SaaS API. A local emulator in Docker and a public endpoint that needs no account are not; a dummy key for an emulator is not a credential. Data projects rarely have a sandbox, so such a test costs money or touches production data.

A scenario that only such a system can check gets no test. Do not write a test against a fake in its place, because that test only restates the code. Record the scenario as `unverified`, and offer the user a manual run or a small sampled smoke test.

## Status of each scenario

Each scenario ends with exactly one status:

- `tested`: give the test selector.
- `covered-elsewhere`: name the check that covers it.
- `unverified`: state the fact that stopped the check, for example "needs a Snowflake credential" or "data test".

Write the fact, not an argument for it. A skipped test is then a recorded decision, not a gap.

## Data tests are out of scope

Data tests check production data, not code: dbt tests and the test content of a `schema.yml`, and freshness, null, and row-count checks. They belong to monitoring, not to the code quality gate. Do not write or edit them under these standards. Record such a scenario as `unverified` with the fact "data test".

## How to write a test

- **Inject the dependency and fake it.** A fake that records calls is better than a mocking framework, and both are better than a patched module path. Drive behavior through public seams and assert on observable output.
- **One path, one test.** Several inputs on the same path become one parameterized (table-driven) test.
- **Assert on values the scenario states.** An expected value computed the way the production code computes it compares the code with itself and cannot fail.
- **Deterministic.** No network in unit tests, no wall-clock time, no unseeded randomness, and no order dependence between tests.
- **Property-based tests only for a stated law.** When a scenario states a law that holds for every input (a round-trip, an invariant, idempotency, or equivalence with a simpler implementation), write a property-based test with a fixed seed. Use the library only when the project declares it. When it does not, write example tests and recommend the library to the user, because a new dependency is the project's decision.
- **Fix a flaky test; do not mask it.** A test that varies on identical runs has a cause: shared state, test order, real time, unseeded randomness, a race, or the network. Find it and fix it. Do not use a skip, an expected-failure marker, a sleep, or a retry. If you cannot find the cause, delete the test and record which behavior now has no test.
- **Name a test by what it asserts**: `config_raises_when_bucket_missing`, not `test_config_1`.
- **Do not game a test.** Add no special case that exists only to make a test pass. If a test is wrong, say so.

## Reference files

Read the pack for the active language and skip the other.

- **`references/python.md`**: pytest, markers and lanes, fixtures, the Python edge-case list, and Hypothesis.
- **`references/rust.md`**: unit and integration test homes, real-infrastructure tests, Tokio time, the Rust edge-case list, proptest, and benchmarks.
