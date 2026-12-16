const identifier = /^[A-Za-z0-9_-]{1,100}$/

function safeIdentifier(value: string | undefined) {
  return typeof value === 'string' && identifier.test(value)
}

export function isAllowedCheckoutPath(paths: readonly string[]) {
  return paths.length === 3 && paths[0] === 'children' && safeIdentifier(paths[1]) && paths[2] === 'checkout'
}

export function isAbsenceNoticesPath(paths: readonly string[]) {
  return (
    paths.length === 3 &&
    paths[0] === 'children' &&
    safeIdentifier(paths[1]) &&
    paths[2] === 'absence-notices'
  )
}

export function certificateMethod(paths: readonly string[]) {
  if (paths[0] !== 'children' || !safeIdentifier(paths[1])) return null
  if (paths.length === 4 && paths[2] === 'absence-notices' && paths[3] === 'email-ticket') return 'POST'
  if (paths[2] !== 'documents') return null
  if (paths.length === 3) return 'GET, POST'
  if (paths.length !== 5 || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(paths[3])) return null
  if (paths[4] === 'download') return 'GET'
  return ['dates', 'remove'].includes(paths[4]) ? 'POST' : null
}

export function isAllowedParentGetPath(paths: readonly string[]) {
  if (
    isAllowedCheckoutPath(paths) ||
    isAbsenceNoticesPath(paths) ||
    certificateMethod(paths)?.startsWith('GET')
  )
    return true
  if (paths[0] === 'booking' && paths[1] === 'v2') {
    if (paths.length === 3 && ['catalog', 'availability'].includes(paths[2])) return true
    return paths.length === 5 && paths[2] === 'branches' && safeIdentifier(paths[3]) && paths[4] === 'lessons'
  }
  if (paths.length === 2 && paths[0] === 'booking' && paths[1] === 'catalog') return true
  if (
    paths.length === 4 &&
    paths[0] === 'booking' &&
    paths[1] === 'branches' &&
    safeIdentifier(paths[2]) &&
    paths[3] === 'lessons'
  )
    return true
  if (paths.length === 1 && ['children', 'bootstrap'].includes(paths[0])) return true
  return (
    paths.length === 3 &&
    paths[0] === 'children' &&
    safeIdentifier(paths[1]) &&
    ['overview', 'payments', 'schedule', 'attendance'].includes(paths[2])
  )
}

export function releaseIdentifier(values: Record<string, string | undefined> = process.env) {
  const value = values.LOTOS_RELEASE_SHA || values.VERCEL_GIT_COMMIT_SHA || values.NEXT_PUBLIC_BUILD_SHA || ''
  return /^[0-9a-f]{7,40}$/i.test(value) ? value.slice(0, 12).toLowerCase() : 'local'
}
