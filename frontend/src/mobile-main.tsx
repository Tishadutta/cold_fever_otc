import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import MobileCustomerApp from './MobileCustomerApp'

if (window.location.pathname === '/') {
  window.history.replaceState({}, '', '/shop')
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MobileCustomerApp />
  </StrictMode>,
)
