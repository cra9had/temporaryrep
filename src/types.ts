export type ConnectionStatus = 'connected' | 'checking' | 'inactive'

export type WorkspaceTabId = 'accounts' | 'dialogs' | 'broadcast' | 'warmup' | 'history' | 'checker'

export interface WorkspaceTab {
  id: WorkspaceTabId
  label: string
  description: string
}

export interface ChatMessage {
  id: string
  author?: string
  text: string
  timeLabel: string
  fromMe: boolean
}

export interface ChatSummary {
  id: string
  title: string
  metaLabel: string
  preview: string
  timeLabel: string
  lastMessageAtMs: number
  unreadCount: number
  avatarText: string
  avatarColor: string
  messages: ChatMessage[]
}

export interface AccountSummary {
  id: string
  displayName: string
  phone: string
  avatarText: string
  avatarColor: string
  status: ConnectionStatus
  source: 'v2-runtime'
  updatedAt?: string
  unreadTotal: number
  chats: ChatSummary[]
}

export interface AppBootstrapSummary {
  stack: string
  desktop: string
  gateway: string
  storage: string
  desktopStrategy: 'web'
  notes: string[]
}

export interface PairingOptions {
  proxyUrl?: string
}

export interface PairingSessionLaunch {
  slotId: string
  logPath: string
}

export interface PairingSnapshot {
  slotId: string
  connection: string
  stage: string
  statusText: string
  lastDisconnectStatusCode?: number
  qrPayload: string | null
  qrPngPath?: string | null
  qrPngDataUrl?: string | null
  qrSequence: number
  qrGeneratedAtMs: number | null
  qrExpiresAtMs: number | null
  qrExpiresInMs: number
}

export interface GatewayLaunchReport {
  startedNewProcess: boolean
  logPath: string
}

export interface SendMessageRequest {
  accountId: string
  chatJid: string
  text: string
}

export interface SendMessageResult {
  status: 'sent' | 'failed' | 'skipped'
  commandId: string
  accountId: string
  chatJid?: string
  text?: string
  messageId?: string
  remoteJid?: string
  error?: string
  skippedReason?: string
}

export interface NumberCheckRequest {
  accountId: string
  numbers: string[]
}

export interface NumberCheckItemResult {
  input: string
  digits: string
  queriedJid: string
  exists: boolean
  resultJid?: string | null
  lid?: string | null
}

export interface NumberCheckResult {
  status: 'ok' | 'failed' | 'skipped'
  commandId: string
  accountId: string
  processedAt: string
  count: number
  results: NumberCheckItemResult[]
  error?: string
  skippedReason?: string
}

export interface DashboardCounts {
  total: number
  connected: number
  checking: number
  inactive: number
}

export interface DashboardSnapshot {
  summary: AppBootstrapSummary
  tabs: WorkspaceTab[]
  counts: DashboardCounts
  accounts: AccountSummary[]
}

export interface DesktopBridge {
  ping(): Promise<string>
  getDashboardSnapshot(): Promise<DashboardSnapshot>
  refreshDashboard(): Promise<DashboardSnapshot>
  startPairing(options?: PairingOptions): Promise<PairingSessionLaunch>
  getPairingSnapshot(slotId: string): Promise<PairingSnapshot | null>
  startRelink(accountId: string, options?: PairingOptions): Promise<PairingSessionLaunch>
  ensureAccount(accountId: string): Promise<GatewayLaunchReport>
  sendMessage(request: SendMessageRequest): Promise<SendMessageResult>
  runNumberCheck(request: NumberCheckRequest): Promise<NumberCheckResult>
}
