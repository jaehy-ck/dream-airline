export const AUTH_ERROR_MESSAGES = {
  not_configured: '데이터베이스가 연결되지 않았습니다. 환경 설정을 확인해 주세요.',
  network: '네트워크 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.',
  db: '데이터베이스에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.',
  invalid_student: '없는 학번입니다. 1~3학년, 1~12반, 1~35번만 가능합니다.',
  invalid_name: '이름을 입력해 주세요.',
  invalid_birth: '출생연도를 선택해 주세요.',
  name_mismatch: '이 학번에 저장된 이름과 일치하지 않습니다. 처음 사용한 이름을 입력해 주세요.',
  duplicate: '이미 가입된 학번입니다. 기존 이름과 함께 로그인해 주세요.',
  weak_password: '비밀번호를 4자 이상 입력해 주세요.',
  invalid_password: '비밀번호를 입력해 주세요.',
  password_mismatch: '비밀번호가 일치하지 않습니다.',
  rate_limited: '인증 시도가 너무 많습니다. 10분 후 다시 시도해 주세요.',
  signed_out: '로그인이 만료되었습니다. 다시 로그인해 주세요.',
  forbidden: '요청을 처리할 수 없습니다.',
} as const

export type AuthErrorCode = keyof typeof AUTH_ERROR_MESSAGES

export function authErrorMessage(code: string | null | undefined) {
  if (code && code in AUTH_ERROR_MESSAGES) {
    return AUTH_ERROR_MESSAGES[code as AuthErrorCode]
  }
  return AUTH_ERROR_MESSAGES.db
}

export function isNetworkError(error: unknown) {
  if (error instanceof TypeError) return true
  if (error && typeof error === 'object' && 'message' in error) {
    const message = String(error.message).toLowerCase()
    return message.includes('fetch') || message.includes('network') || message.includes('failed to fetch')
  }
  return false
}
