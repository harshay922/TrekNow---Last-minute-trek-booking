import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter } from 'react-router-dom'
import './index.css'
import App from './App.tsx'
import { queryClient } from './lib/queryClient'

// Browser wallet extensions reject Clerk's optional Web3 probe with EIP-1193 code 4001; not an app error.
window.addEventListener("unhandledrejection", (e) => {
  const r = e.reason as { code?: number; message?: string } | undefined;
  if (r && r.code === 4001 && /wallet|account/i.test(r.message ?? "")) e.preventDefault();
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
)
