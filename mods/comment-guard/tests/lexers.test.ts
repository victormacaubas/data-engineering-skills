import { expect, test } from 'claude-code/testing'
import { lex as lexHcl } from '../hooks/lexers/hcl'
import { lex as lexPython } from '../hooks/lexers/python'
import { lex as lexRust } from '../hooks/lexers/rust'
import { lex as lexShell } from '../hooks/lexers/shell'

const lines = (...rows: string[]) => rows.join('\n')

const located = (comments: ReadonlyArray<{ text: string; line: number; kind: string }>) =>
  comments.map(({ text, line, kind }) => ({ text, line, kind }))

const texts = (comments: ReadonlyArray<{ text: string }>) => comments.map(({ text }) => text)

test('a hash inside a Python string is not a comment', () => {
  expect(texts(lexPython('url = "http://host/#anchor"  # real'))).toEqual(['# real'])
})

test('a Python triple-quoted string hides a line that starts with a hash', () => {
  const source = lines('s = """', '# not a comment', '"""', '# real')

  expect(located(lexPython(source))).toEqual([{ text: '# real', line: 4, kind: 'line' }])
})

test('a Python function docstring is not a comment', () => {
  const source = lines('def batch_size() -> int:', '    """Return the batch size."""', '    return 10  # real')

  expect(texts(lexPython(source))).toEqual(['# real'])
})

test('a Python string with any case of a valid prefix hides a hash', () => {
  const prefixes = [
    'r', 'R', 'u', 'U', 'b', 'B', 'f', 'F',
    'br', 'bR', 'Br', 'BR', 'rb', 'rB', 'Rb', 'RB',
    'fr', 'fR', 'Fr', 'FR', 'rf', 'rF', 'Rf', 'RF',
  ]
  const outcomes = prefixes.map(prefix => [prefix, texts(lexPython(`x = ${prefix}"#a"  # real`))])

  expect(outcomes).toEqual(prefixes.map(prefix => [prefix, ['# real']]))
})

test('Python single, double, and triple quotes hide a hash, and an escaped quote does not end the string', () => {
  const cases = [
    "x = '#a'  # real",
    'x = "#a"  # real',
    'x = """#a"""  # real',
    "x = '''#a'''  # real",
    'x = "a\\"#b"  # real',
  ]

  expect(cases.map(source => [source, texts(lexPython(source))])).toEqual(
    cases.map(source => [source, ['# real']]),
  )
})

test('a Python comment after code has its trailing spaces removed and reports the next code line', () => {
  expect(lexPython(lines('x = 1  # c   ', 'y = 2'))).toEqual([
    { text: '# c', line: 1, kind: 'line', nextCode: 'y = 2' },
  ])
})

test('Rust /// and //! lines are doc comments, and //// is a line comment', () => {
  expect(located(lexRust(lines('// a', '//// b', '/// c', '//! d')))).toEqual([
    { text: '// a', line: 1, kind: 'line' },
    { text: '//// b', line: 2, kind: 'line' },
    { text: '/// c', line: 3, kind: 'doc' },
    { text: '//! d', line: 4, kind: 'doc' },
  ])
})

test('Rust /** */ and /*! */ blocks are doc comments, and /**/ is a block comment', () => {
  expect(located(lexRust(lines('/** doc */', '/**/', '/*! inner */')))).toEqual([
    { text: '/** doc */', line: 1, kind: 'doc' },
    { text: '/**/', line: 2, kind: 'block' },
    { text: '/*! inner */', line: 3, kind: 'doc' },
  ])
})

test('a nested Rust block comment is one block comment through its outer close', () => {
  expect(located(lexRust('/* outer /* inner */ still outer */'))).toEqual([
    { text: '/* outer /* inner */ still outer */', line: 1, kind: 'block' },
  ])
})

test('Rust string escapes keep a string open past an escaped quote and close after an escaped backslash', () => {
  const cases = [String.raw`let s = "a \" // not"; // real`, String.raw`let s = "\\"; // real`]

  expect(cases.map(source => [source, texts(lexRust(source))])).toEqual(
    cases.map(source => [source, ['// real']]),
  )
})

test('a Rust raw string closes only at its own count of hashes, for any count', () => {
  const cases = [
    String.raw`let s = r"// not a comment"; // real`,
    String.raw`let s = r#"// not a comment"#; // real`,
    String.raw`let s = r##"// not a comment "# still inside"##; // real`,
    String.raw`let s = r###"// not a comment "## still inside"###; // real`,
  ]

  expect(cases.map(source => [source, texts(lexRust(source))])).toEqual(
    cases.map(source => [source, ['// real']]),
  )
})

test('Rust byte strings and raw byte strings hide comment markers', () => {
  const cases = [
    String.raw`let b = b"// not a comment"; // real`,
    String.raw`let b = br#"// not a comment"#; // real`,
  ]

  expect(cases.map(source => [source, texts(lexRust(source))])).toEqual(
    cases.map(source => [source, ['// real']]),
  )
})

test('a Rust single quote opens a char literal only when a closing quote follows, and is a lifetime otherwise', () => {
  const cases = [
    String.raw`let c = 'a'; // real`,
    String.raw`let q = '"'; let e = '\''; // real`,
    String.raw`let d = '/'; // real`,
    String.raw`fn first<'a>(s: &'a str) -> &'a str { s } // real`,
  ]

  expect(cases.map(source => [source, texts(lexRust(source))])).toEqual(
    cases.map(source => [source, ['// real']]),
  )
})

test('Rust comment lines above an unsafe block report the unsafe line as their next code line', () => {
  expect(
    lexRust(lines('// SAFETY: the pointer is valid for len bytes', '// the length was checked above', 'unsafe { *ptr }')),
  ).toEqual([
    { text: '// SAFETY: the pointer is valid for len bytes', line: 1, kind: 'line', nextCode: 'unsafe { *ptr }' },
    { text: '// the length was checked above', line: 2, kind: 'line', nextCode: 'unsafe { *ptr }' },
  ])
})

test('a Rust attribute line is skipped when finding the next code line', () => {
  expect(lexRust(lines('// loop over the partitions', '#[inline]', 'fn next_partition() {}'))).toEqual([
    { text: '// loop over the partitions', line: 1, kind: 'line', nextCode: 'fn next_partition() {}' },
  ])
})

test('a blank line ends the search for the next code line, which is then undefined', () => {
  expect(lexRust(lines('// SAFETY: fine', '', 'unsafe { *ptr }'))).toEqual([
    { text: '// SAFETY: fine', line: 1, kind: 'line', nextCode: undefined },
  ])
})

test('a shell hash inside a word is not a comment, and a hash at the start of a word is', () => {
  expect([
    ['echo a#b # real', texts(lexShell('echo a#b # real'))],
    ['x=a#b # real', texts(lexShell('x=a#b # real'))],
    ['echo a #b', texts(lexShell('echo a #b'))],
  ]).toEqual([
    ['echo a#b # real', ['# real']],
    ['x=a#b # real', ['# real']],
    ['echo a #b', ['#b']],
  ])
})

test('shell $# and ${#name} are parameter expansions, not comments', () => {
  const cases = ['echo $# # real', 'echo ${#x} # real', 'echo "${#items[@]}" $#']

  expect(cases.map(source => [source, texts(lexShell(source))])).toEqual([
    ['echo $# # real', ['# real']],
    ['echo ${#x} # real', ['# real']],
    ['echo "${#items[@]}" $#', []],
  ])
})

test('a shell hash inside single quotes, double quotes, or $-quotes is not a comment', () => {
  const cases = [
    "echo '# not' # real",
    'echo "# not" # real',
    String.raw`echo "a\"# not" # real`,
    String.raw`echo $'a\'# not' # real`,
  ]

  expect(cases.map(source => [source, texts(lexShell(source))])).toEqual(
    cases.map(source => [source, ['# real']]),
  )
})

test("shell heredoc bodies are skipped to the end marker for <<WORD, <<-WORD, and <<'WORD'", () => {
  const expected = { text: '# after', line: 4, kind: 'line' }
  const cases = [
    lines('cat <<EOF', '# config line', 'EOF', '# after'),
    lines('cat <<-EOF', '\t# config line', '\tEOF', '# after'),
    lines("cat <<'EOF'", '# config line', 'EOF', '# after'),
  ]

  expect(cases.map(source => [source, located(lexShell(source))])).toEqual(
    cases.map(source => [source, [expected]]),
  )
})

test('HCL hash, double-slash, and slash-star comments are found in source order', () => {
  expect(located(lexHcl(lines('a = 1 # hash', 'b = 2 // slash', 'c = 3 /* block */')))).toEqual([
    { text: '# hash', line: 1, kind: 'line' },
    { text: '// slash', line: 2, kind: 'line' },
    { text: '/* block */', line: 3, kind: 'block' },
  ])
})

test('HCL hash and double slash inside strings, including interpolated strings, are not comments', () => {
  const cases = [
    'url = "https://${var.host}/#anchor"  # real',
    'a = "${lookup(var.m, "#x")}"  # real',
    'b = "x //${var.y}"  # real',
  ]

  expect(cases.map(source => [source, texts(lexHcl(source))])).toEqual(
    cases.map(source => [source, ['# real']]),
  )
})

test('HCL heredoc bodies are skipped to the end marker for <<EOT and <<-EOT', () => {
  const expected = { text: '# after', line: 4, kind: 'line' }
  const cases = [
    lines('config = <<EOT', '# inside', 'EOT', '# after'),
    lines('config = <<-EOT', '  # inside', '  EOT', '# after'),
  ]

  expect(cases.map(source => [source, located(lexHcl(source))])).toEqual(
    cases.map(source => [source, [expected]]),
  )
})

test('a shell # that starts a word after ;, &&, or | is a comment', () => {
  const cases = ['ls; # note', 'a && # note', 'a | # note']

  expect(cases.map(source => [source, texts(lexShell(source))])).toEqual(
    cases.map(source => [source, ['# note']]),
  )
})

test('a Python raw string keeps an escaped quote inside the string, so the hash after it is not a comment', () => {
  expect(texts(lexPython(String.raw`r"a\"b # x"`))).toEqual([])
})

test('a Rust byte char literal of a slash does not open a comment, and the next line comment is the only one', () => {
  expect(texts(lexRust(lines("let c = b'/';", '// real')))).toEqual(['// real'])
})

test('HCL heredoc bodies hide double-slash and slash-star markers', () => {
  expect(texts(lexHcl(lines('config = <<EOT', '// inside', '/* inside */', 'EOT')))).toEqual([])
})
