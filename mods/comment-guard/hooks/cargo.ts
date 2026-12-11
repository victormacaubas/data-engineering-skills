const MANIFEST_NAME = 'Cargo.toml'
const MARKER_TABLE = /^\[\s*package\.metadata\.comment-guard\s*\]\s*(#.*)?$/
const MARKER_KEY = /^doc-comments\s*=\s*true\s*(#.*)?$/

export function manifestCandidates(filePath: string): string[] {
  const directories = filePath.split('/').slice(0, -1)
  const candidates: string[] = []
  for (let depth = directories.length; depth >= 1; depth--) {
    candidates.push(`${directories.slice(0, depth).join('/')}/${MANIFEST_NAME}`)
  }
  return candidates
}

export function hasDocCommentMarker(manifest: string): boolean {
  let inMarkerTable = false
  for (const rawLine of manifest.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (line.startsWith('[')) {
      inMarkerTable = MARKER_TABLE.test(line)
    } else if (inMarkerTable && MARKER_KEY.test(line)) {
      return true
    }
  }
  return false
}

type ManifestFiles = {
  exists: (path: string) => Promise<boolean>
  read: (path: string) => Promise<string>
}

export async function docCommentsAllowed(filePath: string, files: ManifestFiles): Promise<boolean> {
  for (const candidate of manifestCandidates(filePath)) {
    if (await files.exists(candidate)) {
      return hasDocCommentMarker(await files.read(candidate))
    }
  }
  return false
}
