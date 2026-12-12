export const documentKinds = {
  pool: 'Справка для бассейна',
  absence: 'Справка о пропуске',
  other: 'Другой документ для клуба',
} as const

export type DocumentKind = keyof typeof documentKinds
export type ChildDocument = {
  id: string
  kind: DocumentKind
  source: 'portal' | 'email'
  issuedOn: string | null
  validUntil: string | null
  createdAt: string
  sizeBytes: number
  extension: 'pdf' | 'png' | 'jpg' | 'jpeg'
  canEdit: boolean
}
export type ChildDocuments = { enabled: boolean; items: ChildDocument[]; nextCursor: string | null }

export function childDocumentsPath(childId: string) {
  return '/api/parent/children/' + encodeURIComponent(childId) + '/documents'
}
