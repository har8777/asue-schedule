import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './app/app'
import { watchForAppUpdates } from './app/app-update.browser'
import './index.css'

watchForAppUpdates()

// Հին տարբերակի API քեշը կարող էր պահել մուտք գործած օգտատիրոջ տվյալներ. ջնջվում է
try {
  if ('caches' in window) void caches.delete('public-api').catch(() => undefined)
} catch {
  // caches-ը անհասանելի է (օր.՝ գաղտնի ռեժիմ). ոչինչ անելու կարիք չկա
}

const rootElement = document.getElementById('root')
if (!rootElement) throw new Error('#root տարրը չի գտնվել')

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
