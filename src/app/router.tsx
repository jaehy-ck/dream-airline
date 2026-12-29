import { createBrowserRouter, Navigate } from 'react-router'
import { AppLayout } from '@/components/layout/AppLayout'
import { ROUTES } from '@/constants/routes'
import { AdminCabinPage } from '@/pages/AdminCabinPage'
import { AdminFlightsPage } from '@/pages/AdminFlightsPage'
import { BookingPage } from '@/pages/BookingPage'
import { CabinOrderPage } from '@/pages/CabinOrderPage'
import { CrewRequestPage } from '@/pages/CrewRequestPage'
import { GamePage } from '@/pages/GamePage'
import { GameRankingPage } from '@/pages/GameRankingPage'
import { HomePage } from '@/pages/HomePage'
import { LoginPage } from '@/pages/LoginPage'
import { ProfilePage } from '@/pages/ProfilePage'

export const router = createBrowserRouter([
  {
    path: ROUTES.login,
    element: <LoginPage />,
  },
  {
    path: ROUTES.root,
    element: <AppLayout />,
    children: [
      {
        index: true,
        element: <HomePage />,
      },
      {
        path: 'booking',
        element: <BookingPage />,
      },
      {
        path: 'profile',
        element: <ProfilePage />,
      },
      {
        path: 'admin/flights',
        element: <AdminFlightsPage />,
      },
      {
        path: 'admin/cabin',
        element: <AdminCabinPage />,
      },
      {
        path: 'cabin/order',
        element: <CabinOrderPage />,
      },
      {
        path: 'cabin/crew',
        element: <CrewRequestPage />,
      },
      {
        path: 'game',
        element: <GamePage />,
      },
      {
        path: 'game/ranking',
        element: <GameRankingPage />,
      },
    ],
  },
  {
    path: '*',
    element: <Navigate to={ROUTES.root} replace />,
  },
])
