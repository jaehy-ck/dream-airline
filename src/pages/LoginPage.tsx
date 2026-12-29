import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Navigate } from 'react-router'
import loginFlight from '@/assets/login-flight.webp'
import { Icon } from '@/components/ui/Icon'
import { Wordmark } from '@/components/ui/Wordmark'
import { ROUTES } from '@/constants/routes'
import { beginLogin, signupMember, verifyAdmin, verifyMember } from '@/features/auth/api'
import { BirthYearField } from '@/features/auth/components/BirthYearField'
import { PasswordField } from '@/features/auth/components/PasswordField'
import type { AuthIdentity } from '@/features/auth/types'
import { useAuth } from '@/features/auth/useAuth'
import {
  normalizeName,
  normalizeStudentId,
  validateBirthYear,
  validateName,
  validateNewPassword,
  validateStudentId,
} from '@/features/auth/validation'

const loginFields = [
  { id: 'studentId', label: '학번', hint: '학번 5자리 (예: 20233)', maxLength: 5, icon: 'ticket' },
  { id: 'name', label: '이름', hint: '이름을 입력해 주세요', maxLength: 40, icon: 'user' },
] as const

type LoginStep = 'form' | 'signup-confirm' | 'signup-birth' | 'member-password' | 'admin-password'

export function LoginPage() {
  const { member, completeLogin, hasLoggedOut } = useAuth()
  const [photoFailed, setPhotoFailed] = useState(false)
  const [error, setError] = useState('')
  const [step, setStep] = useState<LoginStep>('form')
  const [pending, setPending] = useState(false)
  const [identity, setIdentity] = useState<AuthIdentity | null>(null)
  const [birthYear, setBirthYear] = useState('')
  const [password, setPassword] = useState('')
  const firstField = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (hasLoggedOut) firstField.current?.focus()
  }, [hasLoggedOut])

  if (member) {
    return <Navigate to={member.role === 'admin' ? ROUTES.adminFlights : member.draft ? ROUTES.booking : ROUTES.root} replace />
  }

  function resetAuthUi() {
    setError('')
    setBirthYear('')
    setPassword('')
    setPending(false)
  }

  async function submitCredentials(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const studentId = normalizeStudentId(String(fields.get('studentId') ?? ''))
    const name = normalizeName(String(fields.get('name') ?? ''))
    const studentError = validateStudentId(studentId)
    if (studentError) {
      setError(studentError)
      firstField.current?.focus()
      return
    }
    const nameError = validateName(name)
    if (nameError) {
      setError(nameError)
      event.currentTarget.querySelector<HTMLInputElement>('#name')?.focus()
      return
    }

    setPending(true)
    setError('')
    const result = await beginLogin(studentId, name)
    setPending(false)

    if (!result.ok) {
      setError(result.message)
      return
    }
    if (result.code === 'logged_in') {
      completeLogin(result.member)
      return
    }

    setIdentity({ studentId, name })
    if (result.code === 'not_found') setStep('signup-confirm')
    if (result.code === 'password_required') setStep('member-password')
    if (result.code === 'admin_required') setStep('admin-password')
  }

  async function completeSignup() {
    if (!identity) return
    const birthError = validateBirthYear(birthYear)
    if (birthError) {
      setError(birthError)
      return
    }
    const passwordError = validateNewPassword(password)
    if (passwordError) {
      setError(passwordError)
      return
    }
    setPending(true)
    setError('')
    const result = await signupMember(identity.studentId, identity.name, birthYear, password)
    setPending(false)
    if (!result.ok) {
      setError(result.message)
      return
    }
    if (result.code === 'logged_in') completeLogin(result.member)
  }

  async function completePassword() {
    if (!identity) return
    if (!password) {
      setError('비밀번호를 입력해 주세요.')
      return
    }
    setPending(true)
    setError('')
    const verify = step === 'admin-password' ? verifyAdmin : verifyMember
    const result = await verify(identity.studentId, identity.name, password)
    setPending(false)
    if (!result.ok) {
      setError(result.message)
      return
    }
    if (result.code === 'logged_in') completeLogin(result.member)
  }

  return (
    <main className="relative isolate grid min-h-svh grid-rows-[1fr_auto_1fr] gap-y-4 bg-[#17284a] pt-[calc(clamp(1rem,3vh,2rem)+env(safe-area-inset-top))] pr-[max(clamp(1rem,4vw,3rem),env(safe-area-inset-right))] pb-[calc(clamp(1rem,3vh,2rem)+env(safe-area-inset-bottom))] pl-[max(clamp(1rem,4vw,3rem),env(safe-area-inset-left))] text-white">
      {photoFailed ? (
        <div aria-hidden="true" className="absolute inset-0 -z-20 bg-[radial-gradient(ellipse_at_12%_45%,#e8a277_0%,#6f7293_38%,#17284a_76%)]">
          <div className="absolute top-[16%] right-[12%] rotate-45 text-white"><Icon name="plane" size={56} /></div>
        </div>
      ) : (
        <img alt="" className="absolute inset-0 -z-20 h-full w-full object-cover object-[65%_36%] md:object-[center_34%]" onError={() => setPhotoFailed(true)} src={loginFlight} />
      )}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-[linear-gradient(180deg,rgba(8,17,38,.83)_0%,rgba(8,17,38,.12)_35%,rgba(8,17,38,.22)_60%,rgba(8,17,38,.88)_100%)]" />
      <header className="flex items-center justify-between gap-3 self-start">
        <div aria-label="Dream Airline" className="flex items-center gap-3">
          <Wordmark initials light />
          <span className="font-mono text-sm font-medium tracking-[.16em]">DREAM AIRLINE</span>
        </div>
        <span className="hidden font-mono text-xs tracking-[.18em] sm:inline">THE AVIATION CLUB</span>
      </header>

      <section aria-labelledby="login-title" className="w-full min-w-0 max-w-md justify-self-center rounded-lg border border-white/80 bg-[#f4f3ef] p-5 text-[#10172a] shadow-[0_1.5rem_4rem_rgba(8,17,38,.36)] sm:p-8">
        {step === 'form' && (
          <>
            <div className="mb-3 flex items-center gap-2 font-mono text-xs font-medium tracking-[.17em] text-[#1836b2] sm:mb-4">
              <span aria-hidden="true" className="h-2 w-2 rounded-full bg-[#1836d2]" /> MEMBER CHECK-IN
            </div>
            <h1 id="login-title" className="break-keep text-[clamp(1.85rem,5vw,2.65rem)] leading-[1.12] font-bold tracking-[-.065em]">여정의 시작,<br />드림 에어라인</h1>
            <p className="mt-2 break-keep text-sm leading-relaxed text-[#4f5667]">학번과 이름으로 로그인하고 여정을 이어가세요.</p>

            <form className="mt-5 grid gap-3 sm:mt-6 sm:gap-4" onSubmit={(event) => { void submitCredentials(event) }}>
              {loginFields.map((field) => (
                <div key={field.id}>
                  <label className="mb-2 block text-sm font-semibold" htmlFor={field.id}>{field.label}</label>
                  <div className="relative text-[#4f5667]">
                    <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-4 flex items-center"><Icon name={field.icon} size={18} /></span>
                    <input
                      autoComplete={field.id === 'name' ? 'name' : 'off'}
                      className="h-13 w-full rounded-sm border border-[#8a91a1] bg-white pr-4 pl-12 text-base text-[#10172a] outline-offset-2 placeholder:text-[#626979] focus-visible:outline-2 focus-visible:outline-[#1836d2]"
                      defaultValue={field.id === 'studentId' ? identity?.studentId : identity?.name}
                      enterKeyHint={field.id === 'studentId' ? 'next' : 'go'}
                      id={field.id}
                      inputMode={field.id === 'studentId' ? 'numeric' : 'text'}
                      maxLength={field.maxLength}
                      name={field.id}
                      onChange={() => { if (error) setError('') }}
                      placeholder={field.hint}
                      ref={field.id === 'studentId' ? firstField : undefined}
                      required
                      type="text"
                    />
                  </div>
                </div>
              ))}
              {error && <p role="alert" className="break-keep text-sm text-[#a02924]">{error}</p>}
              <button className="mt-1 flex min-h-14 items-center justify-between rounded-sm bg-[#1836d2] px-4 text-base font-semibold text-white hover:bg-[#1028a8] disabled:opacity-50" disabled={pending} type="submit">
                {pending ? '확인 중' : '로그인'} <Icon name="arrow" />
              </button>
            </form>
            <p className="mt-4 border-t border-[#d6d6d0] pt-3 text-sm leading-relaxed break-keep text-[#4f5667]">
              처음이라면 회원가입 안내 후 출생연도와 비밀번호를 등록합니다. 일반 회원 권한으로만 가입됩니다.
            </p>
          </>
        )}

        {step === 'signup-confirm' && (
          <>
            <div className="mb-3 flex items-center gap-2 font-mono text-xs font-medium tracking-[.17em] text-[#1836b2] sm:mb-4">
              <span aria-hidden="true" className="h-2 w-2 rounded-full bg-[#1836d2]" /> NEW MEMBER
            </div>
            <h1 id="login-title" className="break-keep text-[clamp(1.85rem,5vw,2.65rem)] leading-[1.12] font-bold tracking-[-.065em]">회원가입 안내</h1>
            <p className="mt-2 break-keep text-sm leading-relaxed text-[#4f5667]">
              등록된 회원 정보가 없습니다. 입력한 학번과 이름으로 신규 회원가입을 진행하시겠습니까?
            </p>
            <div className="auth-actions">
              <button onClick={() => { resetAuthUi(); setStep('form') }} type="button">취소</button>
              <button onClick={() => { resetAuthUi(); setStep('signup-birth') }} type="button">회원가입</button>
            </div>
          </>
        )}

        {step === 'signup-birth' && (
          <>
            <div className="mb-3 flex items-center gap-2 font-mono text-xs font-medium tracking-[.17em] text-[#1836b2] sm:mb-4">
              <span aria-hidden="true" className="h-2 w-2 rounded-full bg-[#1836d2]" /> MEMBER SIGN-UP
            </div>
            <h1 id="login-title" className="break-keep text-[clamp(1.85rem,5vw,2.65rem)] leading-[1.12] font-bold tracking-[-.065em]">회원 정보 입력</h1>
            <p className="mt-2 break-keep text-sm leading-relaxed text-[#4f5667]">
              출생연도를 선택하고, 로그인할 때 쓸 비밀번호를 정해 주세요.
            </p>
            <form className="mt-5 grid gap-3" onSubmit={(event) => { event.preventDefault(); void completeSignup() }}>
              <BirthYearField
                error={birthYear ? '' : error}
                id="signup-birth"
                onChange={(value) => { setBirthYear(value); if (error) setError('') }}
                value={birthYear}
              />
              <PasswordField
                autoComplete="new-password"
                error={birthYear ? error : ''}
                hint="생일로 입력해 주세요. (예: 3월 15일 → 0315)"
                id="signup-password"
                label="비밀번호를 설정하세요"
                onChange={(value) => { setPassword(value); if (error) setError('') }}
                value={password}
              />
              <button className="mt-1 flex min-h-14 items-center justify-between rounded-sm bg-[#1836d2] px-4 text-base font-semibold text-white hover:bg-[#1028a8] disabled:opacity-50" disabled={pending} type="submit">
                {pending ? '가입 중' : '회원가입 완료'} <Icon name="arrow" />
              </button>
              <button className="min-h-12 rounded-sm border border-[#8a91a1] text-sm font-semibold" onClick={() => { resetAuthUi(); setStep('signup-confirm') }} type="button">
                이전
              </button>
            </form>
          </>
        )}

        {(step === 'member-password' || step === 'admin-password') && (
          <>
            <div className="mb-3 flex items-center gap-2 font-mono text-xs font-medium tracking-[.17em] text-[#1836b2] sm:mb-4">
              <span aria-hidden="true" className="h-2 w-2 rounded-full bg-[#1836d2]" /> {step === 'admin-password' ? 'ADMIN CHECK' : 'MEMBER CHECK'}
            </div>
            <h1 id="login-title" className="break-keep text-[clamp(1.85rem,5vw,2.65rem)] leading-[1.12] font-bold tracking-[-.065em]">{step === 'admin-password' ? '관리자 인증' : '비밀번호 확인'}</h1>
            <p className="mt-2 break-keep text-sm leading-relaxed text-[#4f5667]">
              {step === 'admin-password' ? '관리자 계정입니다. 등록된 비밀번호를 입력해 주세요.' : '가입할 때 설정한 비밀번호를 입력해 주세요.'}
            </p>
            <form className="mt-5 grid gap-3" onSubmit={(event) => { event.preventDefault(); void completePassword() }}>
              <PasswordField
                autoComplete="current-password"
                autoFocus
                error={error}
                id="login-password"
                label="비밀번호"
                onChange={(value) => { setPassword(value); if (error) setError('') }}
                value={password}
              />
              <button className="mt-1 flex min-h-14 items-center justify-between rounded-sm bg-[#1836d2] px-4 text-base font-semibold text-white hover:bg-[#1028a8] disabled:opacity-50" disabled={pending} type="submit">
                {pending ? '확인 중' : '확인'} <Icon name="arrow" />
              </button>
              <button className="min-h-12 rounded-sm border border-[#8a91a1] text-sm font-semibold" onClick={() => { resetAuthUi(); setIdentity(null); setStep('form') }} type="button">
                취소
              </button>
            </form>
          </>
        )}
      </section>
      <footer className="flex items-center justify-center gap-2 self-end text-sm font-medium sm:justify-start">
        <Icon name="plane" size={16} />
        <span lang="en">The sky is just the start.</span>
      </footer>
    </main>
  )
}
