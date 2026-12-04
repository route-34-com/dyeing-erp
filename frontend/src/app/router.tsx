import { createBrowserRouter } from 'react-router'

import { Layout } from '@/app/layout'
import { BoardPage } from '@/features/board'
import { LotPage } from '@/features/lot'
import { MyWorkPage } from '@/features/my-work'
import { PickPage } from '@/features/pick'
import { ReportPage } from '@/features/report'
import { TargetsPage } from '@/features/targets'

export const router = createBrowserRouter([
  { path: '/', element: <PickPage /> },
  {
    element: <Layout />,
    children: [
      { path: '/my', element: <MyWorkPage /> },
      { path: '/people/:role', element: <MyWorkPage /> },
      { path: '/board', element: <BoardPage /> },
      { path: '/lots/:id', element: <LotPage /> },
      { path: '/report', element: <ReportPage /> },
      { path: '/targets', element: <TargetsPage /> },
    ],
  },
])
