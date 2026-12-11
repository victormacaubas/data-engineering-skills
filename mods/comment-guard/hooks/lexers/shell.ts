import { endOfLine, locate, skipLinesUntil, type Span } from './scan'
import type { Comment } from './types'

const HEREDOC = /<<(-?)[ \t]*(?:'([^'\n]*)'|"([^"\n]*)"|\\?([A-Za-z_][A-Za-z0-9_]*))/y
const WORD_BOUNDARIES = new Set([' ', '\t', '\n', '\r', '|', '&', ';', '(', ')', '<', '>'])

type PendingHeredoc = { word: string; stripTabs: boolean }

export function lex(source: string): Comment[] {
  const spans: Span[] = []
  const pending: PendingHeredoc[] = []
  let index = 0
  while (index < source.length) {
    const char = source.charAt(index)
    const next = source.charAt(index + 1)
    if (char === '\\') {
      index += 2
    } else if (char === '#' && startsWord(source, index)) {
      const end = endOfLine(source, index)
      spans.push({ start: index, end, kind: 'line' })
      index = end
    } else if (char === "'") {
      index = singleQuotedEnd(source, index)
    } else if (char === '"') {
      index = escapedEnd(source, index + 1, '"')
    } else if (char === '$' && next === "'") {
      index = escapedEnd(source, index + 2, "'")
    } else if (char === '<' && next === '<') {
      index = heredocStart(source, index, pending)
    } else if (char === '\n' && pending.length > 0) {
      index = skipBodies(source, index + 1, pending)
      pending.length = 0
    } else {
      index++
    }
  }

  return locate(source, spans, { skipAttributes: false })
}

function startsWord(source: string, index: number): boolean {
  return index === 0 || WORD_BOUNDARIES.has(source.charAt(index - 1))
}

function singleQuotedEnd(source: string, start: number): number {
  const close = source.indexOf("'", start + 1)
  return close === -1 ? source.length : close + 1
}

function escapedEnd(source: string, from: number, quote: string): number {
  let index = from
  while (index < source.length) {
    const char = source.charAt(index)
    if (char === '\\') {
      index += 2
    } else if (char === quote) {
      return index + 1
    } else {
      index++
    }
  }

  return source.length
}

function heredocStart(source: string, start: number, pending: PendingHeredoc[]): number {
  if (source.charAt(start + 2) === '<') {
    return start + 3
  }

  HEREDOC.lastIndex = start
  const match = HEREDOC.exec(source)
  const word = match === null ? undefined : (match[2] ?? match[3] ?? match[4])
  if (match === null || !word) {
    return start + 2
  }

  pending.push({ word, stripTabs: match[1] === '-' })
  return start + match[0].length
}

function skipBodies(source: string, from: number, pending: readonly PendingHeredoc[]): number {
  let offset = from
  for (const { word, stripTabs } of pending) {
    offset = skipLinesUntil(source, offset, line => (stripTabs ? line.replace(/^\t+/, '') : line) === word)
  }

  return offset
}
