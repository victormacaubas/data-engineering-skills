# Rust testing pack

Read this pack when the tests are Rust. The checked-in configuration (`Cargo.toml` features, `.config/nextest.toml`, the `[lints]` tables) wins over this file.

## Where tests live

- **Unit tests live next to the code**, in a `#[cfg(test)] mod tests { use super::*; ... }` block at the bottom of the module. They can reach a private function whose logic needs its own test (a parser, an encoding) when the public API cannot reach it cheaply.
- **Integration tests** live in `tests/` and use only the public API.
- Test the behavior through the public API of the crate or the seam, with one test per scenario.

## Fakes and real infrastructure

- A fake `Sink` that records batches and a fake `Clock` that you advance are better than a mocking framework, and better than patching.
- Unit tests make no network calls. Put a test that needs real infrastructure behind `#[ignore]` or a cargo feature, and say how to run it.
- A test that needs a system with a credential (a real cloud account, Snowflake, a customer database) is written and run only when the user asks. A local emulator in Docker needs no ask.

## Time

Use `#[tokio::test(start_paused = true)]` and `tokio::time::advance` (Tokio's `test-util` feature) instead of real sleeps.

## Edge cases

Consider each of these, and test the ones that are part of the behavior: empty input, one element, exactly at the batch limit, one past it, a full channel, a closed channel, a future dropped mid-flush, retry exhaustion, a partial batch failure, a malformed record, and a config without a required key. With spec-driven development, go through this list when you write the spec, not when you write the tests.

## Property-based tests

- Write one where a law holds for every input: a round-trip (`decode(encode(r)) == r`), an invariant (a batcher never emits more than `max_rows`), idempotency, or equivalence with a simple reference implementation.
- Use `proptest` only when the project declares it. When it does not, write example-based tests and recommend it to the user.
- A property test replaces the example tests it covers. Keep an example test only for a case a reader needs to see spelled out.

## Benchmarks

Code with a throughput or latency target gets benchmarks in `benches/` (Criterion, `harness = false`), run against release builds. A benchmark is not a test and does not replace one.

## Flaky tests and naming

- Do not add `#[ignore]`, a sleep, or a retry to make a flaky test pass. Do not configure nextest retries to hide one.
- Name a test by what it asserts: `flush_emits_partial_batch_when_max_age_elapses`, not `test_flush_2`.
