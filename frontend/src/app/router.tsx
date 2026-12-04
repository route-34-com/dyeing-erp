import { createBrowserRouter, Navigate } from 'react-router'

import { Layout } from '@/app/layout'
import { AuditPage } from '@/features/audit'
import { InvitePage, ResetPage } from '@/features/auth-links'
import { BoardPage } from '@/features/board'
import { DashboardPage } from '@/features/dashboard'
import { LotPage } from '@/features/lot'
import { MyWorkPage } from '@/features/my-work'
import { PickPage } from '@/features/pick'
import { ReportPage } from '@/features/report'
import { SettingsPage } from '@/features/settings'
import { UsersPage } from '@/features/users'

export const router = createBrowserRouter([
  { path: '/', element: <PickPage /> },
  { path: '/invite', element: <InvitePage /> },
  { path: '/reset', element: <ResetPage /> },
  {
    element: <Layout />,
    children: [
      { path: '/dashboard', element: <DashboardPage /> },
      { path: '/my', element: <MyWorkPage /> },
      { path: '/people/:role', element: <MyWorkPage /> },
      { path: '/board', element: <BoardPage /> },
      { path: '/lots/:id', element: <LotPage /> },
      { path: '/report', element: <ReportPage /> },
      { path: '/users', element: <UsersPage /> },
      { path: '/audit', element: <AuditPage /> },
      { path: '/settings', element: <SettingsPage /> },
      { path: '/targets', element: <Navigate to="/settings" replace /> },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
])
