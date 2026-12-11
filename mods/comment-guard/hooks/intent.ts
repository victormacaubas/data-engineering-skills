const COMMENT_WORD = /\b(?:doc ?)?comment(?:s|ed|ing)?\b/gi
const WORD = /[\w']+/g
const NEGATION_WINDOW = 3
const CONTEXT_WINDOW = 3

const NEGATIONS = new Set(['remove', 'delete', 'strip', 'drop', 'no', 'without', "don't", 'fewer', 'less'])
const NON_CODE_BEFORE = new Set(['pr', 'review', 'ticket', 'jira', 'slack'])
const NON_CODE_AFTER = new Set(['ticket', 'jira', 'slack'])
const HUMAN_ORIGINS = new Set(['composer', 'bridge'])

function words(text: string): string[] {
  return (text.toLowerCase().match(WORD) ?? [])
}

function isCanceled(text: string, start: number, end: number): boolean {
  const before = words(text.slice(0, start))
  const after = words(text.slice(end))
  return (
    before.slice(-NEGATION_WINDOW).some(word => NEGATIONS.has(word)) ||
    before.slice(-CONTEXT_WINDOW).some(word => NON_CODE_BEFORE.has(word)) ||
    after[0] === 'on' ||
    after.slice(0, CONTEXT_WINDOW).some(word => NON_CODE_AFTER.has(word))
  )
}

export function asksForComments(text: string): boolean {
  for (const match of text.matchAll(COMMENT_WORD)) {
    if (!isCanceled(text, match.index, match.index + match[0].length)) {
      return true
    }
  }
  return false
}

export function isHuman(origin: { kind: string } | undefined): boolean {
  return origin !== undefined && HUMAN_ORIGINS.has(origin.kind)
}

export function permitAfter(origin: { kind: string } | undefined, text: string, current: boolean): boolean {
  return isHuman(origin) ? asksForComments(text) : current
}
