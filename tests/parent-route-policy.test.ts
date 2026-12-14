import assert from 'node:assert/strict'
import test from 'node:test'
import {
  certificateMethod,
  isAbsenceNoticesPath,
  isAllowedParentGetPath,
  releaseIdentifier,
} from '../lib/server/parent-route-policy'

test('public booking v2 read routes pass through the parent gateway', () => {
  assert.equal(isAllowedParentGetPath(['booking', 'v2', 'catalog']), true)
  assert.equal(isAllowedParentGetPath(['booking', 'v2', 'availability']), true)
  assert.equal(
    isAllowedParentGetPath(['booking', 'v2', 'branches', '983ace0e-a75d-4061-94c7-c54bb330aba3', 'lessons']),
    true,
  )
})

test('parent gateway rejects malformed and unknown read routes', () => {
  assert.equal(isAllowedParentGetPath(['booking', 'v2']), false)
  assert.equal(isAllowedParentGetPath(['booking', 'v2', 'catalog', 'extra']), false)
  assert.equal(isAllowedParentGetPath(['booking', 'v2', 'branches', '../private', 'lessons']), false)
  assert.equal(isAllowedParentGetPath(['booking', 'v2', 'branches', 'branch/id', 'lessons']), false)
  assert.equal(isAllowedParentGetPath(['booking', 'v2', 'diagnostics']), false)
})

test('only the exact child absence route can accept a certificate body', () => {
  const notice = ['children', 'child-1', 'absence-notices']
  assert.equal(isAbsenceNoticesPath(notice), true)
  assert.equal(isAllowedParentGetPath(notice), true)
  assert.equal(isAbsenceNoticesPath(['children', '../other', 'absence-notices']), false)
  assert.equal(isAbsenceNoticesPath([...notice, 'extra']), false)
  assert.equal(isAbsenceNoticesPath(['children', 'child-1', 'attendance']), false)
})

test('release identifier is bounded and never exposes arbitrary environment content', () => {
  assert.equal(releaseIdentifier({ VERCEL_GIT_COMMIT_SHA: 'A'.repeat(40) }), 'aaaaaaaaaaaa')
  assert.equal(releaseIdentifier({ NEXT_PUBLIC_BUILD_SHA: '1234567' }), '1234567')
  assert.equal(releaseIdentifier({ VERCEL_GIT_COMMIT_SHA: 'secret value' }), 'local')
})

test('certificate gateway allows only archive and ticket endpoints with exact methods', () => {
  const archive = ['children', 'child-1', 'documents']
  const document = [...archive, '1eaa6cc8-869f-4d7f-9f7d-8d85c6148165']
  assert.equal(certificateMethod(archive), 'GET, POST')
  assert.equal(certificateMethod([...document, 'download']), 'GET')
  assert.equal(certificateMethod([...document, 'remove']), 'POST')
  assert.equal(isAllowedParentGetPath([...document, 'dates']), false)
  assert.equal(certificateMethod([...archive, '../notice', 'download']), null)
  assert.equal(certificateMethod(['children', 'child-1', 'absence-notices', 'email-ticket']), 'POST')
})
