import '@/index.css'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router'

import { router } from '@/app/router'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { applyPalette } from '@/lib/palette'

applyPalette()

const client = new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: true, staleTime: 3_000, gcTime: 30 * 60_000, retry: 1 } } })

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={client}>
      <TooltipProvider>
        <RouterProvider router={router} />
        <Toaster richColors position="top-right" duration={2500} />
      </TooltipProvider>
    </QueryClientProvider>
  </StrictMode>,
)
