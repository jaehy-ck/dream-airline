export function PasswordField({
  id,
  label,
  hint,
  value,
  error,
  autoFocus = false,
  autoComplete,
  onChange,
}: {
  id: string
  label: string
  hint?: string
  value: string
  error: string
  autoFocus?: boolean
  autoComplete: 'current-password' | 'new-password'
  onChange: (value: string) => void
}) {
  return (
    <div>
      <label className="block text-sm font-semibold" htmlFor={id}>{label}</label>
      {hint && <p className="mt-1 break-keep text-sm text-[#4f5667]" id={`${id}-hint`}>{hint}</p>}
      <input
        aria-describedby={hint ? `${id}-hint` : undefined}
        autoComplete={autoComplete}
        autoFocus={autoFocus}
        className="mt-2 h-13 w-full rounded-sm border border-[#8a91a1] bg-white px-4 text-base text-[#10172a] outline-offset-2 focus-visible:outline-2 focus-visible:outline-[#1836d2]"
        id={id}
        maxLength={72}
        onChange={(event) => onChange(event.target.value)}
        type="password"
        value={value}
      />
      {error && <p role="alert" className="mt-2 break-keep text-sm text-[#a02924]">{error}</p>}
    </div>
  )
}
