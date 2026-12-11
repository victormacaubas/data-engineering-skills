import { endOfLine, locate, type Span } from './scan'
import type { Comment } from './types'

export function lex(source: string): Comment[] {
  const spans: Span[] = []
  let index = 0
  while (index < source.length) {
    const char = source.charAt(index)
    if (char === '#') {
      const end = endOfLine(source, index)
      spans.push({ start: index, end, kind: 'line' })
      index = end
    } else if (char === '"' || char === "'") {
      index = stringEnd(source, index)
    } else {
      index++
    }
  }

  return locate(source, spans, { skipAttributes: false })
}

function stringEnd(source: string, start: number): number {
  const quote = source.charAt(start)
  const triple = source.startsWith(quote.repeat(3), start)
  const delimiter = triple ? quote.repeat(3) : quote
  let index = start + delimiter.length
  while (index < source.length) {
    if (source.charAt(index) === '\\') {
      index += 2
    } else if (source.startsWith(delimiter, index)) {
      return index + delimiter.length
    } else if (!triple && source.charAt(index) === '\n') {
      return index
    } else {
      index++
    }
  }

  return source.length
}
