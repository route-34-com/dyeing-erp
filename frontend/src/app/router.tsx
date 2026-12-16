import { createBrowserRouter, Navigate } from 'react-router'

import { Layout } from '@/app/layout'
import { AuditPage } from '@/features/audit'
import { InvitePage, ResetPage } from '@/features/auth-links'
import { BoardPage } from '@/features/board'
import { ChallanPage } from '@/features/challan'
import { DashboardPage } from '@/features/dashboard'
import { GreyPage } from '@/features/grey'
import { LabsPage } from '@/features/labs'
import { ListsPage } from '@/features/lists'
import { LotPage } from '@/features/lot'
import { MyWorkPage } from '@/features/my-work'
import { OrdersPage } from '@/features/orders'
import { PickPage } from '@/features/pick'
import { PrintCardPage } from '@/features/print-card'
import { ShadeCardPage } from '@/features/shade-card'
import { ProductionPage } from '@/features/production'
import { RecipesPage } from '@/features/recipes'
import { ReportPage } from '@/features/report'
import { SettingsPage } from '@/features/settings'
import { UsersPage } from '@/features/users'

export const router = createBrowserRouter([
  { path: '/', element: <PickPage /> },
  { path: '/invite', element: <InvitePage /> },
  { path: '/reset', element: <ResetPage /> },
  { path: '/lots/:id/print', element: <PrintCardPage /> },
  { path: '/lots/:id/challan', element: <ChallanPage /> },
  { path: '/labs/:id/print', element: <ShadeCardPage /> },
  {
    element: <Layout />,
    children: [
      { path: '/dashboard', element: <DashboardPage /> },
      { path: '/my', element: <MyWorkPage /> },
      { path: '/people/:role', element: <MyWorkPage /> },
      { path: '/board', element: <BoardPage /> },
      { path: '/lots/:id', element: <LotPage /> },
      { path: '/orders', element: <OrdersPage /> },
      { path: '/grey', element: <GreyPage /> },
      { path: '/labs', element: <LabsPage /> },
      { path: '/recipes', element: <RecipesPage /> },
      { path: '/lists', element: <ListsPage /> },
      { path: '/production', element: <ProductionPage /> },
      { path: '/report', element: <ReportPage /> },
      { path: '/users', element: <UsersPage /> },
      { path: '/audit', element: <AuditPage /> },
      { path: '/settings', element: <SettingsPage /> },
      { path: '/targets', element: <Navigate to="/settings" replace /> },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
])
