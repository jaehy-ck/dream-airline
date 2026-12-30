export function normalizeStudentId(value: string) {
  return value.normalize('NFKC').trim()
}

export function normalizeName(value: string) {
  return value.normalize('NFC').trim().replace(/\s+/g, ' ')
}

const TEST_STUDENT_ID = '00001'
// Grade 1-3, class 01-12, number 01-35. The database enforces the same rule.
const STUDENT_ID_PATTERN = /^[123](0[1-9]|1[0-2])(0[1-9]|[12]\d|3[0-5])$/

export function validateStudentId(studentId: string) {
  if (!studentId) return '학번을 입력해 주세요.'
  if (!/^\d{5}$/.test(studentId)) return '학번은 숫자 5자리로 입력해 주세요. (예: 20233)'
  if (studentId !== TEST_STUDENT_ID && !STUDENT_ID_PATTERN.test(studentId)) {
    return '없는 학번입니다. 1~3학년, 1~12반, 1~35번만 가능합니다.'
  }
  return null
}

export function validateName(name: string) {
  if (!name) return '이름을 입력해 주세요.'
  if (name.length > 40) return '이름은 40자 이하로 입력해 주세요.'
  return null
}

export const BIRTH_YEARS = ['2008', '2009'] as const

export function validateBirthYear(value: string) {
  if (!BIRTH_YEARS.some((year) => year === value)) return '출생연도를 선택해 주세요.'
  return null
}

export function validateNewPassword(value: string) {
  if (!value) return '비밀번호를 설정해 주세요.'
  if (value.length < 4) return '비밀번호를 4자 이상 입력해 주세요.'
  return null
}
