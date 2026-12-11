import { endOfLine, locate, skipLinesUntil, type Span } from './scan'
import type { Comment } from './types'

const HEREDOC = /<<-?([A-Za-z_][A-Za-z0-9_-]*)[ \t]*\r?\n/y

export function lex(source: string): Comment[] {
  const spans: Span[] = []
  let index = 0
  while (index < source.length) {
    const char = source.charAt(index)
    const next = source.charAt(index + 1)
    if (char === '#' || (char === '/' && next === '/')) {
      const end = endOfLine(source, index)
      spans.push({ start: index, end, kind: 'line' })
      index = end
    } else if (char === '/' && next === '*') {
      const close = source.indexOf('*/', index + 2)
      const end = close === -1 ? source.length : close + 2
      spans.push({ start: index, end, kind: 'block' })
      index = end
    } else if (char === '"') {
      index = stringEnd(source, index + 1)
    } else if (char === '<' && next === '<') {
      index = heredocEnd(source, index)
    } else {
      index++
    }
  }

  return locate(source, spans, { skipAttributes: false })
}

function heredocEnd(source: string, start: number): number {
  HEREDOC.lastIndex = start
  const match = HEREDOC.exec(source)
  if (match === null) {
    return start + 2
  }

  const word = match[1]
  return skipLinesUntil(source, start + match[0].length, line => line.trim() === word)
}

function stringEnd(source: string, from: number): number {
  let index = from
  while (index < source.length) {
    const char = source.charAt(index)
    const next = source.charAt(index + 1)
    if (char === '\\') {
      index += 2
    } else if (char === '"') {
      return index + 1
    } else if (char === '\n') {
      return index
    } else if ((char === '$' || char === '%') && next === char && source.charAt(index + 2) === '{') {
      index += 3
    } else if ((char === '$' || char === '%') && next === '{') {
      index = interpolationEnd(source, index + 2)
    } else {
      index++
    }
  }

  return source.length
}

function interpolationEnd(source: string, from: number): number {
  let depth = 1
  let index = from
  while (index < source.length) {
    const char = source.charAt(index)
    if (char === '"') {
      index = stringEnd(source, index + 1)
    } else if (char === '{') {
      depth++
      index++
    } else if (char === '}') {
      depth--
      index++
      if (depth === 0) {
        return index
      }
    } else {
      index++
    }
  }

  return source.length
}
