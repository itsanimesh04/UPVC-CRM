import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Toaster } from 'sonner'
import '@fontsource-variable/inter'
import './index.css'
import App from './App'

createRoot(document.getElementById('root')!).render(<StrictMode>
  <App />
  <Toaster position="bottom-center" duration={2200} />
</StrictMode>)
