import type { DesktopBridge } from './types'

declare global {
  interface Window {
    whatsapprustV2: DesktopBridge
    whatsapprustV2Debug?: {
      preloadLoaded: boolean
      logFile: string
      startedAt: string
      availableMethods: string[]
    }
  }
}

export {}
