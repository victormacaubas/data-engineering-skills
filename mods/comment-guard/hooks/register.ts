import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import { docCommentsAllowed } from './cargo'
import { afterContent, allowedForms, languageOf, violations } from './comments'
import type { Language } from './comments'
import { permitAfter } from './intent'
import type { Comment } from './lexers/types'

const PLUGIN = 'comment-guard'
const MAX_FILE_BYTES = 1_048_576
const FAIL_OPEN_TOAST_MS = 6000
const GUARDED_TOOLS = /^(Edit|Write)$/

type Mode = 'off' | 'observe' | 'enforce'
type Input = Record<string, unknown>
type Target = { language: Language; absolute: string; shown: string }

const allowComments = atom({ plugin: 'comment-guard', key: 'allowComments' } as const, false)
const failOpenShown = atom({ plugin: 'comment-guard', key: 'failOpenShown' } as const, false)

const stringField = (input: Input, key: string): string | undefined => {
  const value = input[key]

  return typeof value === 'string' ? value : undefined
}

const absolutePath = (cwd: string, path: string): string =>
  path.startsWith('/') ? path : `${cwd.replace(/\/$/, '')}/${path}`

const relativePath = (cwd: string, path: string): string => {
  const prefix = `${cwd.replace(/\/$/, '')}/`

  return path.startsWith(prefix) ? path.slice(prefix.length) : path
}

const byteLength = (text: string): number => new TextEncoder().encode(text).length

function denyReason(target: Target, found: readonly Comment[]): string {
  const count = found.length
  const lines = found.map(comment => `  line ${comment.line}: ${comment.text}`)

  return [
    `${PLUGIN}: blocked ${count} new comment${count === 1 ? '' : 's'} in ${target.shown}.`,
    ...lines,
    `Remove it, or put the reason in a name. Allowed: ${allowedForms(target.language)}`,
  ].join('\n')
}

function observeLine(target: Target, found: readonly [Comment, ...Comment[]]): string {
  const more = found.length - 1
  const suffix = more > 0 ? ` (+${more} more)` : ''

  return `${PLUGIN}: ${target.absolute}: ${found[0].text}${suffix}; enforce mode would deny it`
}

async function targetOf($: EngineInterface, input: Input): Promise<Target | undefined> {
  const filePath = stringField(input, 'file_path')
  const language = filePath === undefined ? undefined : languageOf(filePath)
  if (filePath === undefined || language === undefined) {
    return undefined
  }
  const cwd = await $.session.cwd()
  const absolute = absolutePath(cwd, filePath)

  return { language, absolute, shown: relativePath(cwd, absolute) }
}

async function contentBefore($: EngineInterface, absolute: string): Promise<string | undefined> {
  if (!(await $.fs.exists(absolute))) {
    return ''
  }
  const before = await $.fs.read(absolute, { length: MAX_FILE_BYTES + 1 })

  return byteLength(before) > MAX_FILE_BYTES ? undefined : before
}

function contentAfter(tool: string, input: Input, before: string): string | undefined {
  if (tool === 'Write') {
    const content = stringField(input, 'content')

    return content === undefined || content.length > MAX_FILE_BYTES ? undefined : afterContent(before, { content })
  }
  const oldString = stringField(input, 'old_string')
  const newString = stringField(input, 'new_string')
  if (oldString === undefined || newString === undefined) {
    return undefined
  }

  return afterContent(before, { old_string: oldString, new_string: newString, replace_all: input.replace_all === true })
}

async function docCommentsFor($: EngineInterface, target: Target): Promise<boolean> {
  if (target.language !== 'rust') {
    return false
  }

  return docCommentsAllowed(target.absolute, {
    exists: path => $.fs.exists(path),
    read: path => $.fs.read(path),
  })
}

export const register: Register = (on, options) => {
  const mode = options.mode as Mode

  on('prompt.submit', async ($, e, next) => {
    await update($, allowComments, current => permitAfter(e.origin, e.text, current))

    return next(e)
  })

  on('tool.call', { tool: GUARDED_TOOLS }, async ($, e, next) => {
    if (mode === 'off') {
      return next(e)
    }
    const input = e as Input
    const target = await targetOf($, input)
    if (target === undefined || (await read($, allowComments))) {
      return next(e)
    }
    const before = await contentBefore($, target.absolute)
    const after = before === undefined ? undefined : contentAfter(e.tool, input, before)
    if (before === undefined || after === undefined) {
      return next(e)
    }
    const found = violations(target.language, before, after, { docComments: await docCommentsFor($, target) })
    const [first, ...rest] = found
    if (first === undefined) {
      return next(e)
    }
    if (mode === 'enforce') {
      return { deny: denyReason(target, found) }
    }
    $.ui.log(observeLine(target, [first, ...rest]), { to: 'transcript' })

    return next(e)
  }).catch(async ($, e, next) => {
    if (!(await read($, failOpenShown))) {
      await update($, failOpenShown, () => true)
      $.ui.toast(`${PLUGIN}: a check failed, so the edit was not checked`, {
        timeoutMs: FAIL_OPEN_TOAST_MS,
      })
    }

    return next(e)
  })
}
