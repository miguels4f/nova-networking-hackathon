import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { PersonalizedApp } from './PersonalizedApp'
import './window.css'
import '../roleswitch.js'

// The demo branch: only the single phone UI, dynamically generated from the real person's
// Routes interview, call, feedback and (on the mentor's side) Routes' mentor interview.
// Never falls back to hardcoded María or Paquita profiles.
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PersonalizedApp />
  </StrictMode>,
)
