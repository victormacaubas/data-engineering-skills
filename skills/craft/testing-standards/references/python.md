# Python testing pack

Read this pack when the tests are Python. The checked-in test configuration (`pyproject.toml`, `conftest.py`, `pytest.ini`) wins over this file.

## Runner and fixtures

- Use `pytest`, with small, deterministic fixtures. Block the network in unit tests with `pytest-socket` (or equivalent).
- Inject the dependency and fake it: `def test_runner(fake_s3: FakeS3) -> None: ...` is cleaner and more durable than `@patch("boto3.client")`.
- Keep a fixture inline unless more than one test uses it. Put shared fixtures and fakes in `conftest.py`.
- Name a test by what it asserts: `test_config_raises_when_bucket_missing`, not `test_config_1`.

## Layers and lanes

- Business logic (transforms, validators, config parsing) gets unit tests.
- An I/O boundary gets a test against a fake or a local emulator (`moto`, a Docker container).
- A test that touches a system with a credential (a real AWS account, Snowflake, a customer database) gets the `@pytest.mark.integration` marker. Write it and run it only when the user asks.
- A test that depends on thread timing or load gets the `@pytest.mark.stress` marker.
- The default run excludes both lanes: `addopts` carries `-m 'not integration and not stress'`, and `--strict-markers` turns a mistyped marker into an error. Run a lane on purpose: `uv run pytest -m integration` only when the user asks and credentials exist, and `uv run pytest -m stress` for the timing lane.

## Edge cases

Consider each of these, and test the ones that are part of the scenario's behavior: empty input, an all-null column, duplicate keys, unexpected dtypes, retry exhaustion, a partial batch failure, and a config without a required key.

## Property-based tests

- Write a property-based test when the code obeys a law for every input: a round-trip (`parse(serialize(record)) == record`), an invariant (sorted output is ordered and holds the same items), idempotency (`normalize(normalize(x)) == normalize(x)`), or equivalence with a simpler implementation. Code with no such law gets no property-based test.
- Keep the explicit edge-case tests as well. A named case documents intent, and a generated input does not.
- Use Hypothesis only when the project declares it. When it does not, write example-based tests and recommend Hypothesis to the user.
- Make the default run repeatable in the root `conftest.py`:

```python
from hypothesis import settings

settings.register_profile("repeatable", derandomize=True)
settings.register_profile("search", derandomize=False, max_examples=1000)
settings.load_profile("repeatable")
```

`derandomize=True` seeds generation from each test function, so every default run tests the same inputs until the test, Hypothesis, or Python changes. A gate that draws new inputs on each run can fail with no code change. Outside the gate, run `uv run pytest --hypothesis-profile=search` to look for new failing inputs, and add each one it finds to the test as an `@example` so the default run keeps it.

## Flaky tests

Do not use a `skip` or `xfail` marker, a `sleep`, or a rerun plugin to make a test pass. Retries of transient errors in production code are a different subject and are not affected.
