import React from 'react'
import ReactDOM from 'react-dom/client'

import { App } from './App'
import { createMockBridge } from './mockBridge'
import './styles.css'

window.whatsapprustV2 = createMockBridge()
window.whatsapprustV2Debug = {
  preloadLoaded: true,
  logFile: 'mock://frontend-v0',
  startedAt: new Date().toISOString(),
  availableMethods: Object.keys(window.whatsapprustV2),
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
)
