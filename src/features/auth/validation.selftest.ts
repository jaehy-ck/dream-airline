import {
  normalizeName,
  normalizeStudentId,
  validateBirthYear,
  validateName,
  validateNewPassword,
  validateStudentId,
} from '@/features/auth/validation'

const cases: Array<[string, string | null, string | null]> = [
  ['empty student', validateStudentId(''), '학번을 입력해 주세요.'],
  ['letters student', validateStudentId('ab12'), '학번은 숫자 5자리로 입력해 주세요. (예: 20233)'],
  ['ok student', validateStudentId('20233'), null],
  ['grade 3 student', validateStudentId('30233'), null],
  ['grade 4 student', validateStudentId('40233'), '없는 학번입니다. 1~3학년, 1~12반, 1~35번만 가능합니다.'],
  ['empty name', validateName(''), '이름을 입력해 주세요.'],
  ['ok name', validateName('홍길동'), null],
  ['empty year', validateBirthYear(''), '출생연도를 선택해 주세요.'],
  ['other year', validateBirthYear('2007'), '출생연도를 선택해 주세요.'],
  ['2008', validateBirthYear('2008'), null],
  ['2009', validateBirthYear('2009'), null],
  ['empty password', validateNewPassword(''), '비밀번호를 설정해 주세요.'],
  ['short password', validateNewPassword('031'), '비밀번호를 4자 이상 입력해 주세요.'],
  ['ok password', validateNewPassword('0315'), null],
]

if (normalizeStudentId('  12  ') !== '12') throw new Error('student trim failed')
if (normalizeName('  홍  길동  ') !== '홍 길동') throw new Error('name normalize failed')

let allowed = 0
for (let id = 0; id < 100000; id += 1) {
  if (validateStudentId(String(id).padStart(5, '0')) === null) allowed += 1
}
// 3 grades x 12 classes x 35 numbers + the test ID
if (allowed !== 1261) throw new Error(`expected 1261 allowed IDs, got ${allowed}`)

for (const [label, actual, expected] of cases) {
  if (actual !== expected) {
    throw new Error(`${label}: expected ${expected}, got ${actual}`)
  }
}

console.log('auth validation self-test passed', cases.length)
