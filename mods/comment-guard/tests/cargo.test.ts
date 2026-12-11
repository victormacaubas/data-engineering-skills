import { expect, test } from 'claude-code/testing'
import { docCommentsAllowed, hasDocCommentMarker, manifestCandidates } from '../hooks/cargo'

test('manifest candidates run from the directory of the file up to the root, nearest first', () => {
  expect(manifestCandidates('/work/repo/crates/core/src/state.rs')).toEqual([
    '/work/repo/crates/core/src/Cargo.toml',
    '/work/repo/crates/core/Cargo.toml',
    '/work/repo/crates/Cargo.toml',
    '/work/repo/Cargo.toml',
    '/work/Cargo.toml',
    '/Cargo.toml',
  ])
})

test('manifest candidates for a file outside any crate still end at the root manifest', () => {
  expect(manifestCandidates('/scratch/file.rs')).toEqual(['/scratch/Cargo.toml', '/Cargo.toml'])
})

test('a comment-guard table with doc-comments true is a product-crate marker', () => {
  const manifest = [
    '[package]',
    'name = "core"',
    'version = "0.1.0"',
    '',
    '[package.metadata.comment-guard]',
    'doc-comments = true',
    '',
    '[dependencies]',
    'serde = "1"',
    '',
  ].join('\n')

  expect(hasDocCommentMarker(manifest)).toBe(true)
})

test('a comment-guard table with doc-comments false is not a product-crate marker', () => {
  const manifest = '[package]\nname = "core"\n\n[package.metadata.comment-guard]\ndoc-comments = false\n'

  expect(hasDocCommentMarker(manifest)).toBe(false)
})

test('a comment-guard doc-comments true accepts spaces around the equals sign and a trailing comment', () => {
  const manifest = '[package.metadata.comment-guard]\ndoc-comments   =   true  # note\n'

  expect(hasDocCommentMarker(manifest)).toBe(true)
})

test('only a comment-guard table with doc-comments true is a marker', () => {
  const cases: [string, string][] = [
    [
      'dotted key at the top of the manifest',
      'package.metadata.comment-guard.doc-comments = true\n[package]\nname = "core"\n',
    ],
    ['inline table', '[package.metadata]\ncomment-guard = { doc-comments = true }\n'],
    ['key under another metadata table', '[package.metadata.other-tool]\ndoc-comments = true\n'],
    ['key directly under the package table', '[package]\nname = "core"\ndoc-comments = true\n'],
    [
      'key after the next table header',
      '[package.metadata.comment-guard]\n[package.metadata.other-tool]\ndoc-comments = true\n',
    ],
    ['manifest without the marker', '[package]\nname = "engine"\n'],
  ]

  expect(cases.map(([label, manifest]) => [label, hasDocCommentMarker(manifest)])).toEqual(
    cases.map(([label]) => [label, false]),
  )
})

const filesFrom = (manifests: Record<string, string>) => ({
  exists: async (path: string) => path in manifests,
  read: async (path: string) => manifests[path] ?? '',
})

test('the nearest Cargo.toml decides, and a marker higher up does not count', async () => {
  const marker = '[package.metadata.comment-guard]\ndoc-comments = true\n'
  const files = filesFrom({
    '/work/repo/crates/engine/Cargo.toml': '[package]\nname = "engine"\n',
    '/work/repo/Cargo.toml': marker,
  })

  expect(await docCommentsAllowed('/work/repo/crates/engine/src/flow.rs', files)).toBe(false)
  expect(await docCommentsAllowed('/work/repo/src/lib.rs', files)).toBe(true)
})

test('a file with no Cargo.toml above it does not permit doc comments', async () => {
  expect(await docCommentsAllowed('/tmp/scratch/a.rs', filesFrom({}))).toBe(false)
})
