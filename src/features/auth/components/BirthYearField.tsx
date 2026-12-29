import { BIRTH_YEARS } from '@/features/auth/validation'

export function BirthYearField({
  id,
  value,
  error,
  onChange,
}: {
  id: string
  value: string
  error: string
  onChange: (value: string) => void
}) {
  return (
    <fieldset aria-describedby={error ? `${id}-error` : undefined}>
      <legend className="mb-2 block text-sm font-semibold">출생연도</legend>
      <div className="grid grid-cols-2 gap-3">
        {BIRTH_YEARS.map((year) => (
          <label
            className="flex h-13 cursor-pointer items-center justify-center rounded-sm border border-[#8a91a1] bg-white text-base font-semibold text-[#10172a] outline-offset-2 has-checked:border-[#1836d2] has-checked:bg-[#1836d2] has-checked:text-white has-focus-visible:outline-2 has-focus-visible:outline-[#1836d2]"
            key={year}
          >
            <input
              checked={value === year}
              className="sr-only"
              name={id}
              onChange={() => onChange(year)}
              type="radio"
              value={year}
            />
            {year}년
          </label>
        ))}
      </div>
      {error && <p id={`${id}-error`} role="alert" className="mt-2 break-keep text-sm text-[#a02924]">{error}</p>}
    </fieldset>
  )
}
