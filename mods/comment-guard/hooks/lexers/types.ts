export type CommentKind = 'line' | 'block' | 'doc'

export type Comment = {
  text: string
  line: number
  kind: CommentKind
  nextCode: string | undefined
}
