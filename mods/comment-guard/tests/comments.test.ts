import { expect, test } from 'claude-code/testing'
import { afterContent, allowedForms, languageOf, violations } from '../hooks/comments'

type Input = { old_string: string; new_string: string; replace_all?: boolean } | { content: string }

function applied(before: string, input: Input): string {
  const after = afterContent(before, input)
  if (after === undefined) {
    throw new Error('afterContent returned undefined for an input that should apply')
  }

  return after
}

function violationsOf(path: string, before: string, after: string, docComments = false) {
  const language = languageOf(path)
  if (language === undefined) {
    throw new Error(`${path} is not a checked file`)
  }

  return violations(language, before, after, { docComments })
}

function positions(found: ReturnType<typeof violations>): [number, string][] {
  return found.map((comment): [number, string] => [comment.line, comment.text])
}

test('a Write that keeps an existing comment adds no violation', () => {
  const before = '# legacy note\nvalue = 1\n'
  const after = applied(before, { content: '# legacy note\nvalue = 2\n' })

  expect(positions(violationsOf('src/a.py', before, after))).toEqual([])
})

test('an Edit that moves an existing comment adds no violation', () => {
  const before = '# legacy note\nvalue = 1\nother = 2\n'
  const after = applied(before, {
    old_string: '# legacy note\nvalue = 1\n',
    new_string: 'value = 1\n# legacy note\n',
  })

  expect(positions(violationsOf('src/a.py', before, after))).toEqual([])
})

test('a comment in a new file is a violation at its line', () => {
  const after = applied('', { content: '# set up the client\nclient = make()\n' })

  expect(positions(violationsOf('src/client.py', '', after))).toEqual([[1, '# set up the client']])
})

test('an Edit whose old_string is missing or occurs more than once gives no content', () => {
  const before = 'x = 1\ny = 1\n'
  const cases: [string, { old_string: string; new_string: string }][] = [
    ['old_string not in the file', { old_string: 'z = 9\n', new_string: 'z = 8\n' }],
    ['old_string twice without replace_all', { old_string: '= 1', new_string: '= 2' }],
  ]

  expect(cases.map(([label, input]) => [label, afterContent(before, input)])).toEqual(
    cases.map(([label]) => [label, undefined]),
  )
})

test('replace_all applies an Edit to every occurrence', () => {
  expect(afterContent('x = 1\ny = 1\n', { old_string: '= 1', new_string: '= 2', replace_all: true })).toEqual(
    'x = 2\ny = 2\n',
  )
})

test('each added occurrence of a repeated comment is a violation at the last lines', () => {
  const before = '# note\nx = 1\ny = 2\n'
  const after = applied(before, {
    old_string: 'x = 1\ny = 2\n',
    new_string: 'x = 1\n# note\ny = 2\n# note\n',
  })

  expect(positions(violationsOf('src/a.py', before, after))).toEqual([
    [3, '# note'],
    [5, '# note'],
  ])
})

test('a comment that contains TODO is allowed in every checked language', () => {
  const cases: [string, string][] = [
    ['src/a.py', '# TODO(boto3#1234): drop when fixed'],
    ['src/a.rs', '// TODO: remove after the upgrade'],
    ['scripts/run.sh', '# TODO fix the quoting'],
    ['infra/main.tf', '# TODO: pin the provider version'],
    ['src/a.py', 'value = 1  # handle the empty case, TODO later'],
  ]

  expect(cases.map(([path, line]) => [line, positions(violationsOf(path, '', `${line}\n`))])).toEqual(
    cases.map(([, line]) => [line, []]),
  )
})

test('a #! line 1 is allowed in a shell script and in a Python file', () => {
  const cases: [string, string][] = [
    ['scripts/run.sh', '#!/bin/sh\necho run\n'],
    ['tools/check.py', '#!/usr/bin/env python3\nprint(1)\n'],
  ]

  expect(cases.map(([path, content]) => [path, positions(violationsOf(path, '', content))])).toEqual(
    cases.map(([path]) => [path, []]),
  )
})

test('a #! line after line 1 is a violation in a shell script and in a Python file', () => {
  const cases: [string, string][] = [
    ['scripts/run.sh', 'set -eu\necho run\n#!/bin/sh\n'],
    ['tools/check.py', 'import os\nimport sys\n#!/usr/bin/env python3\n'],
  ]

  expect(cases.map(([path, content]) => [path, positions(violationsOf(path, '', content))])).toEqual([
    ['scripts/run.sh', [[3, '#!/bin/sh']]],
    ['tools/check.py', [[3, '#!/usr/bin/env python3']]],
  ])
})

test('a Python tool directive that names its rule is allowed', () => {
  const lines = [
    'import os  # noqa: F401',
    'x: int = f()  # type: ignore[arg-type]',
    'y = g()  # pyright: ignore[reportGeneralTypeIssues]',
    'def load():  # pylint: disable=too-many-locals',
    '# fmt: off',
    '# fmt: on',
    '# pragma: no cover',
  ]

  expect(lines.map(line => [line, positions(violationsOf('src/a.py', '', `${line}\n`))])).toEqual(
    lines.map(line => [line, []]),
  )
})

test('a bare Python suppression without a rule is a violation', () => {
  const cases: [string, string][] = [
    ['x = f()  # type: ignore', '# type: ignore'],
    ['import os  # noqa', '# noqa'],
  ]

  expect(cases.map(([line]) => [line, positions(violationsOf('src/a.py', '', `${line}\n`))])).toEqual(
    cases.map(([line, text]) => [line, [[1, text]]]),
  )
})

test('a Terraform or shell tool directive that names its rule is allowed', () => {
  const cases: [string, string][] = [
    ['infra/main.tf', '# tflint-ignore: terraform_unused_declarations'],
    ['infra/main.tf', '# checkov:skip=CKV_AWS_20'],
    ['infra/main.tf', '# trivy:ignore:AVD-AWS-0086'],
    ['scripts/run.sh', '# shellcheck disable=SC2086'],
  ]

  expect(cases.map(([path, line]) => [line, positions(violationsOf(path, '', `${line}\n`))])).toEqual(
    cases.map(([, line]) => [line, []]),
  )
})

test('a SAFETY comment block directly above an unsafe line is allowed', () => {
  const before = 'fn read(p: *const u8) -> u8 {\n    0\n}\n'
  const after = applied(before, {
    old_string: '    0\n',
    new_string: '    // SAFETY: the pointer is valid for one byte\n    // and it outlives this call\n    unsafe { *p }\n',
  })

  expect(positions(violations('rust', before, after, { docComments: false }))).toEqual([])
})

test('a SAFETY comment above a line without unsafe is a violation', () => {
  const before = 'fn read(p: *const u8) -> u8 {\n    0\n}\n'
  const after = applied(before, {
    old_string: '    0\n',
    new_string: '    // SAFETY: fine\n    let v = *p;\n    v\n',
  })

  expect(positions(violations('rust', before, after, { docComments: false }))).toEqual([[2, '// SAFETY: fine']])
})

test('a Rust doc comment above an item is allowed in a product crate', () => {
  const after = '/// Fails when the version changed.\npub fn check() {}\n'

  expect(positions(violations('rust', '', after, { docComments: true }))).toEqual([])
})

test('a Rust doc comment above an item is a violation outside a product crate', () => {
  const after = '/// Runs the flow.\npub fn run() {}\n'

  expect(positions(violations('rust', '', after, { docComments: false }))).toEqual([[1, '/// Runs the flow.']])
})

test('a /// # Safety block above an unsafe fn is allowed outside a product crate', () => {
  const after = [
    '/// # Safety',
    '/// `ptr` must come from `Box::into_raw`.',
    'pub unsafe fn from_raw(ptr: *mut u8) -> Box<u8> {',
    '    Box::from_raw(ptr)',
    '}',
  ].join('\n') + '\n'

  expect(positions(violations('rust', '', after, { docComments: false }))).toEqual([])
})

test('a plain // comment is a violation even in a product crate', () => {
  const after = '// loop over the partitions\nfor p in parts {}\n'

  expect(positions(violations('rust', '', after, { docComments: true }))).toEqual([
    [1, '// loop over the partitions'],
  ])
})

test('a Python docstring is not a violation', () => {
  const after = 'def load_batch(size):\n    """Return the batch size."""\n    return size\n'

  expect(positions(violationsOf('src/batch.py', '', after))).toEqual([])
})

test('a SAFETY comment block above an attribute line and then an unsafe line is allowed', () => {
  const before = 'fn read(p: *const u8) -> u8 {\n    0\n}\n'
  const after = applied(before, {
    old_string: '    0\n',
    new_string: '    // SAFETY: the pointer is valid for one byte\n    #[inline]\n    unsafe { *p }\n',
  })

  expect(positions(violations('rust', before, after, { docComments: false }))).toEqual([])
})

test('a blank line between a SAFETY comment block and unsafe makes the comment a violation', () => {
  const before = 'fn read(p: *const u8) -> u8 {\n    0\n}\n'
  const after = applied(before, {
    old_string: '    0\n',
    new_string: '    // SAFETY: the pointer is valid for one byte\n\n    unsafe { *p }\n',
  })

  expect(positions(violations('rust', before, after, { docComments: false }))).toEqual([
    [2, '// SAFETY: the pointer is valid for one byte'],
  ])
})

test('a /// # Safety block directly above an unsafe trait is allowed outside a product crate', () => {
  const after = ['/// # Safety', '/// Implementors keep the invariant.', 'pub unsafe trait Foo {}'].join('\n') + '\n'

  expect(positions(violations('rust', '', after, { docComments: false }))).toEqual([])
})

test('a blank line between a /// # Safety block and an unsafe fn makes the block a violation outside a product crate', () => {
  const after = [
    '/// # Safety',
    '/// `ptr` must come from `Box::into_raw`.',
    '',
    'pub unsafe fn from_raw(ptr: *mut u8) -> Box<u8> {',
    '    Box::from_raw(ptr)',
    '}',
  ].join('\n') + '\n'

  expect(positions(violations('rust', '', after, { docComments: false }))).toEqual([
    [1, '/// # Safety'],
    [2, '/// `ptr` must come from `Box::into_raw`.'],
  ])
})

test('the allowed forms in a deny reason come from the same list the check uses', () => {
  expect(allowedForms('python')).toContain('# noqa: <code>')
  expect(allowedForms('python')).toContain('a #! line 1')
  expect(allowedForms('shell')).toContain('# shellcheck disable=<code>')
  expect(allowedForms('hcl')).toContain('# trivy:ignore:<id>')
  expect(allowedForms('hcl')).not.toContain('#! line 1')
  expect(allowedForms('rust')).toContain('// SAFETY:')
  expect(allowedForms('rust')).toContain('doc-comments = true')
})
