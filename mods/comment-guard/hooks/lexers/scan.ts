import type { Comment, CommentKind } from './types'

export type Span = { start: number; end: number; kind: CommentKind }

const NEWLINE = 10
const SPACE = 32

export function endOfLine(source: string, from: number): number {
  const index = source.indexOf('\n', from)
  return index === -1 ? source.length : index
}

export function skipLinesUntil(
  source: string,
  from: number,
  isTerminator: (line: string) => boolean,
): number {
  let offset = from
  while (offset < source.length) {
    const end = endOfLine(source, offset)
    const line = source.slice(offset, end).replace(/\r$/, '')
    offset = end + 1
    if (isTerminator(line)) {
      break
    }
  }

  return Math.min(offset, source.length)
}

export function locate(
  source: string,
  spans: readonly Span[],
  options: { skipAttributes: boolean },
): Comment[] {
  if (spans.length === 0) {
    return []
  }

  const lines = source.split('\n')
  const lineStarts = lineStartOffsets(lines)
  const codeLines = linesWithCode(source, spans, lines.length)

  return spans.map(span => ({
    text: source.slice(span.start, span.end).trimEnd(),
    line: lineIndexOf(lineStarts, span.start) + 1,
    kind: span.kind,
    nextCode: nextCode(lines, codeLines, lineIndexOf(lineStarts, span.end - 1), options.skipAttributes),
  }))
}

function lineStartOffsets(lines: readonly string[]): number[] {
  const starts: number[] = []
  let offset = 0
  for (const line of lines) {
    starts.push(offset)
    offset += line.length + 1
  }

  return starts
}

function lineIndexOf(lineStarts: readonly number[], offset: number): number {
  let low = 0
  let high = lineStarts.length - 1
  while (low < high) {
    const middle = Math.ceil((low + high) / 2)
    if ((lineStarts[middle] ?? 0) <= offset) {
      low = middle
    } else {
      high = middle - 1
    }
  }

  return low
}

function linesWithCode(source: string, spans: readonly Span[], lineCount: number): boolean[] {
  const flags = new Array<boolean>(lineCount).fill(false)
  let line = 0
  let spanIndex = 0
  for (let offset = 0; offset < source.length; offset++) {
    const code = source.charCodeAt(offset)
    if (code === NEWLINE) {
      line++
      continue
    }

    while ((spans[spanIndex]?.end ?? Infinity) <= offset) {
      spanIndex++
    }

    const insideComment = (spans[spanIndex]?.start ?? Infinity) <= offset
    if (!insideComment && code > SPACE) {
      flags[line] = true
    }
  }

  return flags
}

function nextCode(
  lines: readonly string[],
  codeLines: readonly boolean[],
  afterLine: number,
  skipAttributes: boolean,
): string | undefined {
  for (let index = afterLine + 1; index < lines.length; index++) {
    const trimmed = (lines[index] ?? '').trim()
    if (trimmed === '') {
      return undefined
    }

    if (!codeLines[index]) {
      continue
    }

    if (skipAttributes && trimmed.startsWith('#[')) {
      continue
    }

    return trimmed
  }

  return undefined
}
