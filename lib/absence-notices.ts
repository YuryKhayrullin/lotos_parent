export const certificateByteLimit = 3 * 1024 * 1024
export const absenceNoticeBodyLimit = 4 * Math.ceil(certificateByteLimit / 3) + 4096

export type AbsenceNotice = {
  id: string
  from: string
  to: string
  createdAt: string
  source?: 'portal' | 'email'
}

export type AbsenceNotices = { enabled: boolean; emailEnabled?: boolean; items: AbsenceNotice[] }
export type AbsenceEmailTicket = { to: string; subject: string; expiresAt: string }

export function encodeCertificate(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('Не удалось прочитать файл. Выберите его повторно.'))
    reader.onload = () => resolve(String(reader.result).split(',')[1] || '')
    reader.readAsDataURL(file)
  })
}
