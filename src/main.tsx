import { StrictMode } from 'react'
import { createRoot, hydrateRoot } from 'react-dom/client'
import { App } from './App'
import { consumeImportHash } from './snapshot'

const root = document.getElementById('root')!
const initialImport = consumeImportHash(location, history)
const app = (
  <StrictMode>
    <App initialImport={initialImport} />
  </StrictMode>
)

if (import.meta.env.DEV || initialImport) createRoot(root).render(app)
else hydrateRoot(root, app)
