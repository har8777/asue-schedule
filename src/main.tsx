import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './app/app'
import { watchForAppUpdates } from './app/app-update.browser'
import './index.css'

watchForAppUpdates()

const rootElement = document.getElementById('root')
if (!rootElement) throw new Error('#root տարրը չի գտնվել')

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
