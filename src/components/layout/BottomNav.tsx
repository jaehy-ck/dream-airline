import { useLocation, useNavigate } from 'react-router'
import { Icon } from '@/components/ui/Icon'
import { ROUTES } from '@/constants/routes'
import type { Screen } from '@/features/auth/types'

function screenFromPath(pathname: string): Screen {
  if (pathname.startsWith(ROUTES.booking)) return 'booking'
  if (pathname.startsWith(ROUTES.profile)) return 'profile'
  if (pathname.startsWith(ROUTES.game)) return 'game'
  return 'home'
}

export function BottomNav() {
  const location = useLocation()
  const navigate = useNavigate()
  const screen = screenFromPath(location.pathname)

  function go(nextScreen: 'home' | 'game' | 'profile') {
    const path = nextScreen === 'profile' ? ROUTES.profile : nextScreen === 'game' ? ROUTES.game : ROUTES.root
    if (path === location.pathname) return
    window.scrollTo(0, 0)
    void navigate(path)
  }

  return (
    <nav aria-label="주 메뉴" className="bottom-nav">
      <button
        aria-current={screen === 'home' ? 'page' : undefined}
        className={
          screen === 'home' ? 'bottom-nav__item is-active' : 'bottom-nav__item'
        }
        onClick={() => go('home')}
        type="button"
      >
        <Icon name="home" />
        <span>홈</span>
      </button>
      <button
        aria-current={screen === 'game' ? 'page' : undefined}
        className={
          screen === 'game' ? 'bottom-nav__item is-active' : 'bottom-nav__item'
        }
        onClick={() => go('game')}
        type="button"
      >
        <Icon name="game" />
        <span>게임</span>
      </button>
      <button
        aria-current={screen === 'profile' ? 'page' : undefined}
        className={
          screen === 'profile'
            ? 'bottom-nav__item is-active'
            : 'bottom-nav__item'
        }
        onClick={() => go('profile')}
        type="button"
      >
        <Icon name="user" />
        <span>프로필</span>
      </button>
    </nav>
  )
}
