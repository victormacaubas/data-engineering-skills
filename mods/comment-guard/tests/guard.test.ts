import { expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On } from 'claude-code'

const CWD = '/repo'
const RAN = { result: 'ran' }
const TRANSCRIPT_COMMENT_GUARD = 'transcript: comment-guard:'
const FILLER_LINE = 'value = 1\n'
const OVER_ONE_MEGABYTE = FILLER_LINE.repeat(104_858)
const CORE_MANIFEST = '[package]\nname = "core"\nversion = "0.1.0"\n\n[package.metadata.comment-guard]\ndoc-comments = true\n'
const ENGINE_MANIFEST = '[package]\nname = "engine"\nversion = "0.1.0"\n'

type Setup = {
  files?: Record<string, string>
  fileSystemFails?: boolean
}

function harness($: Engine, on: On, setup: Setup = {}) {
  const files = new Map(Object.entries(setup.files ?? {}))
  const logs: string[] = []
  const toasts: string[] = []
  let innerCalls = 0

  on('session.cwd', () => ({ value: CWD }))
  on('fs.exists', (_$, e) => {
    if (setup.fileSystemFails) {
      throw new Error('file system unavailable')
    }

    return { value: files.has(e.path) }
  })
  on('fs.read', (_$, e) => {
    if (setup.fileSystemFails) {
      throw new Error('file system unavailable')
    }
    const content = files.get(e.path)
    if (content === undefined) {
      throw new Error(`no such file: ${e.path}`)
    }

    return { value: content }
  })
  on('ui.log', (_$, e) => {
    logs.push(`${e.to}: ${e.text}`)

    return { value: undefined }
  })
  on('ui.toast', (_$, e) => {
    toasts.push(e.text)

    return { value: undefined }
  })
  on('tool.call', () => {
    innerCalls += 1

    return RAN
  })

  return { logs, toasts, innerCalls: () => innerCalls }
}

const edit = (
  $: Engine,
  file_path: string,
  old_string: string,
  new_string: string,
  agentId?: string,
) => $.tool.call({ tool: 'Edit', file_path, old_string, new_string, ...(agentId === undefined ? {} : { agentId }) })

const write = ($: Engine, file_path: string, content: string) =>
  $.tool.call({ tool: 'Write', file_path, content })

function reasonOf(result: unknown): string {
  expect(result).toEqual({ deny: expect.any(String) })

  return (result as { deny: string }).deny
}

test('a Write that adds a heading to a Markdown file proceeds unchanged', async ($, on) => {
  harness($, on)

  expect(await write($, `${CWD}/docs/notes.md`, '# heading\n\nSee the runbook.\n')).toEqual(RAN)
})

test('an Edit that adds a comment to a SQL file proceeds unchanged', async ($, on) => {
  harness($, on, { files: { [`${CWD}/models/orders.sql`]: 'select 1 as id\n' } })

  expect(
    await edit($, `${CWD}/models/orders.sql`, 'select 1 as id', 'select 1 as id\n-- business rule'),
  ).toEqual(RAN)
})

test('an Edit that adds a comment to a TOML file proceeds unchanged', async ($, on) => {
  harness($, on, { files: { [`${CWD}/config/settings.toml`]: 'name = "orders"\n' } })

  expect(
    await edit($, `${CWD}/config/settings.toml`, 'name = "orders"', 'name = "orders"\n# owner note'),
  ).toEqual(RAN)
})

test('a NotebookEdit call proceeds unchanged', async ($, on) => {
  harness($, on)

  expect(
    await $.tool.call({
      tool: 'NotebookEdit',
      notebook_path: `${CWD}/analysis/orders.ipynb`,
      new_source: '# business rule\nrows = 10',
    }),
  ).toEqual(RAN)
})

test('a Bash call that appends a comment to a Python file proceeds unchanged', async ($, on) => {
  harness($, on)

  expect(
    await $.tool.call({ tool: 'Bash', command: `echo "# set the value" >> ${CWD}/src/a.py` }),
  ).toEqual(RAN)
})

test('an implementer subagent Edit that adds a disallowed comment is checked as the main session is', async ($, on) => {
  harness($, on, { files: { [`${CWD}/src/load.py`]: 'def load():\n    return 1\n' } })

  const mainSession = await edit(
    $,
    `${CWD}/src/load.py`,
    '    return 1',
    '    # retry because of timeouts\n    return 1',
  )
  const subagent = await edit(
    $,
    `${CWD}/src/load.py`,
    '    return 1',
    '    # retry because of timeouts\n    return 1',
    'a-impl',
  )

  expect(subagent).toEqual(mainSession)
  expect(reasonOf(subagent)).toContain('line 2: # retry because of timeouts')
})

test('a Write whose content is over 1 MB proceeds unchanged', async ($, on) => {
  harness($, on)

  expect(await write($, `${CWD}/src/big.py`, `# set the value\n${OVER_ONE_MEGABYTE}`)).toEqual(RAN)
})

test('an Edit of a file over 1 MB proceeds unchanged', async ($, on) => {
  harness($, on, { files: { [`${CWD}/src/big.py`]: `${OVER_ONE_MEGABYTE}total = 0\n` } })

  expect(await edit($, `${CWD}/src/big.py`, 'total = 0', 'total = 0  # set the total')).toEqual(RAN)
})

test('a Write that keeps an existing comment in a file proceeds unchanged', async ($, on) => {
  harness($, on, { files: { [`${CWD}/src/a.py`]: '# legacy note\nx = 1\n' } })

  expect(await write($, `${CWD}/src/a.py`, '# legacy note\nx = 2\n')).toEqual(RAN)
})

test('a Write that creates a Python file with a disallowed comment is denied', async ($, on) => {
  harness($, on)

  const result = await write($, `${CWD}/src/client.py`, 'import boto3\n# set up the client\nclient = boto3.client("s3")\n')

  expect(reasonOf(result)).toContain('line 2: # set up the client')
})

test('an edit that adds a disallowed comment is denied when no mode is set', async ($, on) => {
  harness($, on, { files: { [`${CWD}/src/a.py`]: 'x = 1\n' } })

  const result = await edit($, `${CWD}/src/a.py`, 'x = 1', 'x = 1  # set the value')

  expect(reasonOf(result)).toContain('comment-guard: blocked')
})

test(
  'an edit that adds a disallowed comment proceeds in observe mode and one transcript line names the file and the comment',
  { options: { mode: 'observe' } },
  async ($, on) => {
    const h = harness($, on, { files: { [`${CWD}/src/a.py`]: 'x = 1\n' } })

    expect(await edit($, `${CWD}/src/a.py`, 'x = 1', 'x = 1  # set the value')).toEqual(RAN)

    const lines = h.logs.filter(line => line.startsWith(TRANSCRIPT_COMMENT_GUARD))
    expect(lines).toHaveLength(1)
    expect(lines[0]).toContain(`${CWD}/src/a.py`)
    expect(lines[0]).toContain('# set the value')
  },
)

test(
  'an edit that adds a disallowed comment proceeds in off mode and nothing is logged',
  { options: { mode: 'off' } },
  async ($, on) => {
    const h = harness($, on, { files: { [`${CWD}/src/a.py`]: 'x = 1\n' } })

    expect(await edit($, `${CWD}/src/a.py`, 'x = 1', 'x = 1  # set the value')).toEqual(RAN)
    expect(h.logs.filter(line => line.includes('comment-guard'))).toEqual([])
  },
)

test('a denied edit names the line, the comment text, and the allowed forms, and the tool does not run', async ($, on) => {
  const h = harness($, on, { files: { [`${CWD}/loaders/batch.py`]: 'def load_batch(items):\n    return items\n' } })

  const result = await edit(
    $,
    `${CWD}/loaders/batch.py`,
    '    return items',
    '    # Try the load again, because Snowflake can time out\n    return items',
  )

  const reason = reasonOf(result)
  expect(reason).toContain('comment-guard: blocked')
  expect(reason).toContain('line 2: # Try the load again, because Snowflake can time out')
  expect(reason).toContain('Allowed')
  expect(h.innerCalls()).toBe(0)
})

test('a call whose file-system check throws proceeds, and one toast shows for the session', async ($, on) => {
  const h = harness($, on, {
    files: { [`${CWD}/src/a.py`]: 'x = 1\n' },
    fileSystemFails: true,
  })

  expect(await edit($, `${CWD}/src/a.py`, 'x = 1', 'x = 1  # set the value')).toEqual(RAN)
  expect(await edit($, `${CWD}/src/a.py`, 'x = 1', 'x = 1  # set the value')).toEqual(RAN)

  expect(h.toasts.filter(text => text.startsWith('comment-guard:'))).toHaveLength(1)
})

test('a doc comment in a crate whose Cargo.toml has the marker proceeds unchanged', async ($, on) => {
  harness($, on, {
    files: {
      [`${CWD}/crates/core/Cargo.toml`]: CORE_MANIFEST,
      [`${CWD}/crates/core/src/state.rs`]: 'pub fn version() -> u32 {\n    1\n}\n',
    },
  })

  expect(
    await edit(
      $,
      `${CWD}/crates/core/src/state.rs`,
      'pub fn version() -> u32 {',
      '/// Fails when the version changed.\npub fn version() -> u32 {',
    ),
  ).toEqual(RAN)
})

test('a doc comment in a crate whose Cargo.toml lacks the marker is denied', async ($, on) => {
  harness($, on, {
    files: {
      [`${CWD}/crates/engine/Cargo.toml`]: ENGINE_MANIFEST,
      [`${CWD}/crates/engine/src/flow.rs`]: 'pub fn run() {}\n',
    },
  })

  const result = await edit(
    $,
    `${CWD}/crates/engine/src/flow.rs`,
    'pub fn run() {}',
    '/// Runs the flow.\npub fn run() {}',
  )

  expect(reasonOf(result)).toContain('line 1: /// Runs the flow.')
})
