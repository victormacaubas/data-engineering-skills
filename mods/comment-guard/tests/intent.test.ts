import { expect, test } from 'claude-code/testing'
import { asksForComments, isHuman, permitAfter } from '../hooks/intent'

test('a prompt that asks for code comments permits them', () => {
  const prompts = [
    'Add comments to the retry loop in load_batch',
    'Document the Sink trait with doc comments',
    'Comment out the S3 upload block while I test',
  ]

  expect(prompts.map(prompt => [prompt, asksForComments(prompt)])).toEqual(prompts.map(prompt => [prompt, true]))
})

test('a prompt that removes comments, discusses non-code comments, or asks for a docstring does not permit them', () => {
  const prompts = [
    'Remove the comments from batch.py',
    'Fix the bug, no comments please',
    'Address the review comments on PR #94',
    'Post a comment on DSE-123 when done',
    'Add a docstring to load_batch',
  ]

  expect(prompts.map(prompt => [prompt, asksForComments(prompt)])).toEqual(prompts.map(prompt => [prompt, false]))
})

test('a composer or bridge origin is a human prompt', () => {
  const origins = [{ kind: 'composer' }, { kind: 'bridge' }]

  expect(origins.map(origin => [origin.kind, isHuman(origin)])).toEqual(origins.map(origin => [origin.kind, true]))
})

test('a task notification, peer, plugin, sdk, unclassified, or missing origin is not a human prompt', () => {
  const cases: [string, { kind: string } | undefined][] = [
    ['task-notification', { kind: 'task-notification' }],
    ['peer', { kind: 'peer' }],
    ['plugin', { kind: 'plugin' }],
    ['sdk', { kind: 'sdk' }],
    ['unclassified', { kind: 'unclassified' }],
    ['undefined', undefined],
  ]

  expect(cases.map(([label, origin]) => [label, isHuman(origin)])).toEqual(cases.map(([label]) => [label, false]))
})

test('a human prompt sets the permit from its own text, whatever the permit was', () => {
  expect(permitAfter({ kind: 'composer' }, 'Add comments to the retry loop', false)).toBe(true)
  expect(permitAfter({ kind: 'bridge' }, 'Fix the off-by-one in load_batch', true)).toBe(false)
})

test('a prompt the user did not type keeps the permit as it was', () => {
  expect(permitAfter({ kind: 'task-notification' }, 'Add comments to the retry loop', false)).toBe(false)
  expect(permitAfter({ kind: 'peer' }, 'Fix the off-by-one in load_batch', true)).toBe(true)
  expect(permitAfter(undefined, 'Fix the off-by-one in load_batch', true)).toBe(true)
})
