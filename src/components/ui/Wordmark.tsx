import { Icon } from '@/components/ui/Icon'

export function Wordmark({
  light = false,
  initials = false,
}: {
  light?: boolean
  initials?: boolean
}) {
  return (
    <div
      className={`wordmark ${light ? 'wordmark--light' : ''} ${
        initials ? 'wordmark--initials' : ''
      }`}
      aria-label="Dream Airline"
    >
      <span className="wordmark__mark">
        {initials ? 'DA' : <Icon name="plane" size={15} />}
      </span>
      {!initials && <span>DREAM AIRLINE</span>}
    </div>
  )
}
