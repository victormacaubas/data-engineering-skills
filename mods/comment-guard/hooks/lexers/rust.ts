import { endOfLine, locate, type Span } from './scan'
import type { Comment } from './types'

const RAW_STRING = /(?:b|c)?r(#*)"/y
const DOC_LINE = /\/\/(?:!|\/(?!\/))/y
const DOC_BLOCK = /\/\*(?:!|\*(?![*/]))/y
const IDENTIFIER_CHAR = /[A-Za-z0-9_]/
const MAX_ESCAPED_CHAR_LENGTH = 12

export function lex(source: string): Comment[] {
  const spans: Span[] = []
  let index = 0
  while (index < source.length) {
    const char = source.charAt(index)
    const next = source.charAt(index + 1)
    if (char === '/' && next === '/') {
      const end = endOfLine(source, index)
      spans.push({ start: index, end, kind: matchesAt(DOC_LINE, source, index) ? 'doc' : 'line' })
      index = end
    } else if (char === '/' && next === '*') {
      const end = blockCommentEnd(source, index)
      spans.push({ start: index, end, kind: matchesAt(DOC_BLOCK, source, index) ? 'doc' : 'block' })
      index = end
    } else if (char === '"') {
      index = stringEnd(source, index + 1)
    } else if (char === "'") {
      index = charLiteralEnd(source, index)
    } else if ((char === 'r' || char === 'b' || char === 'c') && !IDENTIFIER_CHAR.test(source.charAt(index - 1))) {
      index = rawStringEnd(source, index) ?? index + 1
    } else {
      index++
    }
  }

  return locate(source, spans, { skipAttributes: true })
}

function matchesAt(pattern: RegExp, source: string, index: number): boolean {
  pattern.lastIndex = index
  return pattern.test(source)
}

function blockCommentEnd(source: string, start: number): number {
  let depth = 1
  let index = start + 2
  while (index < source.length) {
    if (source.startsWith('/*', index)) {
      depth++
      index += 2
    } else if (source.startsWith('*/', index)) {
      depth--
      index += 2
      if (depth === 0) {
        return index
      }
    } else {
      index++
    }
  }

  return source.length
}

function stringEnd(source: string, from: number): number {
  let index = from
  while (index < source.length) {
    const char = source.charAt(index)
    if (char === '\\') {
      index += 2
    } else if (char === '"') {
      return index + 1
    } else {
      index++
    }
  }

  return source.length
}

function rawStringEnd(source: string, start: number): number | undefined {
  RAW_STRING.lastIndex = start
  const match = RAW_STRING.exec(source)
  if (match === null) {
    return undefined
  }

  const closing = `"${match[1] ?? ''}`
  const close = source.indexOf(closing, start + match[0].length)
  return close === -1 ? source.length : close + closing.length
}

function charLiteralEnd(source: string, start: number): number {
  const first = source.charAt(start + 1)
  if (first === '\\') {
    const close = source.indexOf("'", start + 3)
    return close !== -1 && close - start <= MAX_ESCAPED_CHAR_LENGTH ? close + 1 : start + 1
  }

  if (first === '' || first === '\n') {
    return start + 1
  }

  const width = (source.codePointAt(start + 1) ?? 0) > 0xffff ? 2 : 1
  return source.charAt(start + 1 + width) === "'" ? start + width + 2 : start + 1
}
