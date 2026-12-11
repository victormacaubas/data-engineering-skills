import { lex as lexHcl } from './lexers/hcl'
import { lex as lexPython } from './lexers/python'
import { lex as lexRust } from './lexers/rust'
import { lex as lexShell } from './lexers/shell'
import type { Comment } from './lexers/types'

export type Language = 'python' | 'rust' | 'shell' | 'hcl'

type EditInput = { old_string: string; new_string: string; replace_all?: boolean }
type WriteInput = { content: string }

const EXTENSIONS: ReadonlyArray<readonly [string, Language]> = [
  ['.py', 'python'],
  ['.rs', 'rust'],
  ['.sh', 'shell'],
  ['.tf', 'hcl'],
]

const LEXERS: Record<Language, (source: string) => Comment[]> = {
  python: lexPython,
  rust: lexRust,
  shell: lexShell,
  hcl: lexHcl,
}

type Directive = { pattern: RegExp; form: string }

const DIRECTIVES: Record<Language, readonly Directive[]> = {
  python: [
    { pattern: /^#\s*noqa:\s*[A-Za-z]+\d*/, form: '# noqa: <code>' },
    { pattern: /^#\s*type:\s*ignore\[[^\]\s][^\]]*\]/, form: '# type: ignore[<code>]' },
    { pattern: /^#\s*pyright:\s*ignore\[[^\]\s][^\]]*\]/, form: '# pyright: ignore[<rule>]' },
    { pattern: /^#\s*pylint:\s*disable=\s*[\w-]+/, form: '# pylint: disable=<rule>' },
    { pattern: /^#\s*fmt:\s*(?:off|on)\s*$/, form: '# fmt: off, # fmt: on' },
    { pattern: /^#\s*pragma:\s*no cover\b/, form: '# pragma: no cover' },
  ],
  rust: [],
  shell: [{ pattern: /^#\s*shellcheck\s+disable=\S+/, form: '# shellcheck disable=<code>' }],
  hcl: [
    { pattern: /^(?:#|\/\/)\s*tflint-ignore:\s*\S+/, form: '# tflint-ignore: <rule>' },
    { pattern: /^(?:#|\/\/)\s*checkov:skip=\S+/, form: '# checkov:skip=<id>' },
    { pattern: /^(?:#|\/\/)\s*trivy:ignore:\S+/, form: '# trivy:ignore:<id>' },
  ],
}

const RUST_FORMS = [
  'a // SAFETY: block directly above unsafe',
  'a doc comment directly above unsafe fn or unsafe trait',
  "other /// and //! doc comments only with [package.metadata.comment-guard] doc-comments = true in the crate's Cargo.toml",
]

const SHEBANG_LANGUAGES: ReadonlySet<Language> = new Set(['python', 'shell'])
const SAFETY_HEADER = /^\/\/\s*SAFETY:/
const UNSAFE = /\bunsafe\b/
const UNSAFE_ITEM = /\bunsafe\s+(?:extern\s+(?:"[^"]*"\s+)?)?(?:fn|trait)\b/

export function languageOf(path: string): Language | undefined {
  return EXTENSIONS.find(([extension]) => path.endsWith(extension))?.[1]
}

export function allowedForms(language: Language): string {
  const forms = ['TODO']
  if (SHEBANG_LANGUAGES.has(language)) {
    forms.push('a #! line 1')
  }

  const directives = DIRECTIVES[language].map(directive => directive.form)
  if (directives.length > 0) {
    forms.push(`a tool directive that names its rule (${directives.join(', ')})`)
  }

  if (language === 'rust') {
    forms.push(...RUST_FORMS)
  }

  return `${forms.join(', ')}.`
}

export function afterContent(before: string, input: EditInput | WriteInput): string | undefined {
  if ('content' in input) {
    return input.content
  }

  const { old_string: oldString, new_string: newString, replace_all: replaceAll } = input
  if (oldString === '') {
    return before === '' ? newString : undefined
  }

  const parts = before.split(oldString)
  const occurrences = parts.length - 1
  if (occurrences === 0 || (occurrences > 1 && replaceAll !== true)) {
    return undefined
  }

  return parts.join(newString)
}

export function violations(
  language: Language,
  before: string,
  after: string,
  options: { docComments: boolean },
): Comment[] {
  const lex = LEXERS[language]
  const afterComments = lex(after)

  return addedComments(lex(before), afterComments).filter(
    comment => !isAllowed(language, comment, afterComments, options),
  )
}

function keyOf(comment: Comment): string {
  return comment.text.replace(/\s+/g, ' ').trim()
}

function countByKey(comments: readonly Comment[]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const comment of comments) {
    const key = keyOf(comment)
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }

  return counts
}

function addedComments(before: readonly Comment[], after: readonly Comment[]): Comment[] {
  const beforeCounts = countByKey(before)
  const afterCounts = countByKey(after)
  const seen = new Map<string, number>()

  return after.filter(comment => {
    const key = keyOf(comment)
    const position = seen.get(key) ?? 0
    seen.set(key, position + 1)
    const total = afterCounts.get(key) ?? 0
    const added = Math.max(0, total - (beforeCounts.get(key) ?? 0))

    return position >= total - added
  })
}

function isAllowed(
  language: Language,
  comment: Comment,
  all: readonly Comment[],
  options: { docComments: boolean },
): boolean {
  if (comment.text.includes('TODO')) {
    return true
  }

  if (comment.line === 1 && comment.text.startsWith('#!') && SHEBANG_LANGUAGES.has(language)) {
    return true
  }

  if (DIRECTIVES[language].some(({ pattern }) => pattern.test(comment.text))) {
    return true
  }

  if (language !== 'rust') {
    return false
  }

  if (comment.kind === 'doc') {
    return options.docComments || UNSAFE_ITEM.test(comment.nextCode ?? '')
  }

  return comment.kind === 'line' && isSafetyBlock(comment, all)
}

function isSafetyBlock(comment: Comment, all: readonly Comment[]): boolean {
  if (!UNSAFE.test(comment.nextCode ?? '')) {
    return false
  }

  for (let index = all.indexOf(comment); index >= 0; index--) {
    const current = all[index]
    if (current === undefined || current.kind !== 'line') {
      return false
    }

    if (SAFETY_HEADER.test(current.text)) {
      return true
    }

    const previous = all[index - 1]
    if (previous === undefined || previous.line !== current.line - 1 || previous.nextCode !== comment.nextCode) {
      return false
    }
  }

  return false
}
