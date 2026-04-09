import type {
  AccountSummary,
  ChatMessage,
  DashboardSnapshot,
  DesktopBridge,
  GatewayLaunchReport,
  NumberCheckRequest,
  NumberCheckResult,
  PairingOptions,
  PairingSessionLaunch,
  PairingSnapshot,
  SendMessageRequest,
  SendMessageResult,
  WorkspaceTab,
} from './types'

type PairingSessionState = {
  slotId: string
  createdAtMs: number
  qrSequence: number
  expiresInMs: number
  qrPayload: string
  statusText: string
  connection: 'connecting' | 'open'
  accountId: string
  mode: 'add' | 'relink'
}

const WORKSPACE_TABS: WorkspaceTab[] = [
  { id: 'dialogs', label: 'Диалоги', description: 'Чаты и сообщения' },
  { id: 'broadcast', label: 'Рассылка', description: 'Массовые отправки' },
  { id: 'warmup', label: 'Прогрев', description: 'Прогрев аккаунтов' },
  { id: 'history', label: 'История', description: 'История запусков' },
  { id: 'checker', label: 'Чекер', description: 'Проверка номеров' },
]

const summary = {
  stack: 'Frontend-only demo',
  desktop: 'React + Vite',
  gateway: 'Mock bridge',
  storage: 'In-memory state',
  desktopStrategy: 'web' as const,
  notes: ['Design sandbox', 'No Electron', 'No WhatsApp backend'],
}

const now = Date.now()

function createMessage(id: string, text: string, fromMe: boolean, timeLabel: string, author?: string): ChatMessage {
  return { id, text, fromMe, timeLabel, author }
}

function initialAccounts(): AccountSummary[] {
  return [
    {
      id: 'acc-hayam',
      displayName: 'Хаям',
      phone: '+7 925 606 5585',
      avatarText: 'Х',
      avatarColor: 'linear-gradient(135deg, #5c7abf, #88b1e8)',
      status: 'connected',
      source: 'v2-runtime',
      unreadTotal: 2,
      updatedAt: new Date(now).toISOString(),
      chats: [
        {
          id: '66958739341@s.whatsapp.net',
          title: 'SPK Exchange',
          metaLabel: '+66 958 739 341',
          preview: 'WhatsappRust live chat bridge',
          timeLabel: '11:28',
          lastMessageAtMs: now - 1000 * 60 * 5,
          unreadCount: 1,
          avatarText: 'SP',
          avatarColor: 'linear-gradient(135deg, #5f9877, #8bc79f)',
          messages: [
            createMessage('m1', 'WhatsappRust live chat bridge', false, '11:28'),
            createMessage('m2', 'Принял, смотрю новый интерфейс.', true, '11:31'),
          ],
        },
        {
          id: 'self-chat@s.whatsapp.net',
          title: 'Сообщения себе',
          metaLabel: 'Личный чат',
          preview: 'Нужно ещё подчистить spacing в блоке запуска',
          timeLabel: '10:42',
          lastMessageAtMs: now - 1000 * 60 * 42,
          unreadCount: 0,
          avatarText: 'СС',
          avatarColor: 'linear-gradient(135deg, #8e7363, #ccb09d)',
          messages: [
            createMessage('m3', 'Нужно ещё подчистить spacing в блоке запуска', true, '10:42'),
          ],
        },
      ],
    },
    {
      id: 'acc-logistics',
      displayName: 'Логистика Экспресс',
      phone: '+66 910 176 008',
      avatarText: 'ЛЭ',
      avatarColor: 'linear-gradient(135deg, #88649f, #c69fe0)',
      status: 'checking',
      source: 'v2-runtime',
      unreadTotal: 0,
      updatedAt: new Date(now - 1000 * 60 * 3).toISOString(),
      chats: [
        {
          id: 'team@g.us',
          title: 'Команда',
          metaLabel: 'Группа · 3 сообщ.',
          preview: 'Сделайте дизайн чище и спокойнее',
          timeLabel: '09:15',
          lastMessageAtMs: now - 1000 * 60 * 90,
          unreadCount: 0,
          avatarText: 'КО',
          avatarColor: 'linear-gradient(135deg, #5c7abf, #88b1e8)',
          messages: [
            createMessage('m4', 'Сделайте дизайн чище и спокойнее', false, '09:15', 'Продакт'),
            createMessage('m5', 'Убираем лишние тени и шум.', true, '09:19'),
          ],
        },
      ],
    },
  ]
}

let accounts = initialAccounts()
const pairingSessions = new Map<string, PairingSessionState>()
let pairingCounter = 0
let sendCounter = 0

function getCounts() {
  return {
    total: accounts.length,
    connected: accounts.filter((account) => account.status === 'connected').length,
    checking: accounts.filter((account) => account.status === 'checking').length,
    inactive: accounts.filter((account) => account.status === 'inactive').length,
  }
}

function snapshot(): DashboardSnapshot {
  return {
    summary,
    tabs: WORKSPACE_TABS,
    counts: getCounts(),
    accounts: structuredClone(accounts),
  }
}

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function makePairingPayload(slotId: string, proxyUrl?: string) {
  return `whatsapp-mock:${slotId}:${proxyUrl ?? 'direct'}:${Date.now()}`
}

function spawnPairingSession(mode: 'add' | 'relink', accountId?: string, options?: PairingOptions): PairingSessionLaunch {
  pairingCounter += 1
  const slotId = accountId ?? `pair-slot-mock-${pairingCounter}`
  const session: PairingSessionState = {
    slotId,
    createdAtMs: Date.now(),
    qrSequence: 1,
    expiresInMs: 60_000,
    qrPayload: makePairingPayload(slotId, options?.proxyUrl),
    statusText: 'QR готов к сканированию',
    connection: 'connecting',
    accountId: slotId,
    mode,
  }

  pairingSessions.set(slotId, session)

  setTimeout(() => {
    const current = pairingSessions.get(slotId)
    if (!current || current.connection === 'open') {
      return
    }

    current.connection = 'open'
    current.statusText = 'Аккаунт уже подключён'

    if (mode === 'add') {
      accounts = [
        {
          id: slotId,
          displayName: '+66 955 000 111',
          phone: '+66 955 000 111',
          avatarText: '66',
          avatarColor: 'linear-gradient(135deg, #5f9877, #8bc79f)',
          status: 'connected',
          source: 'v2-runtime',
          unreadTotal: 0,
          updatedAt: new Date().toISOString(),
          chats: [],
        },
        ...accounts,
      ]
    } else {
      accounts = accounts.map((account) =>
        account.id === slotId ? { ...account, status: 'connected', updatedAt: new Date().toISOString() } : account,
      )
    }
  }, 3500)

  return {
    slotId,
    logPath: `mock://${slotId}.log`,
  }
}

function findAccount(accountId: string) {
  return accounts.find((account) => account.id === accountId)
}

function updateAccount(accountId: string, updater: (account: AccountSummary) => AccountSummary) {
  accounts = accounts.map((account) => (account.id === accountId ? updater(account) : account))
}

function normalizeDigits(input: string) {
  return input.replace(/\D/g, '')
}

export function createMockBridge(): DesktopBridge {
  return {
    async ping() {
      return 'pong'
    },

    async getDashboardSnapshot() {
      return snapshot()
    },

    async refreshDashboard() {
      return snapshot()
    },

    async startPairing(options?: PairingOptions) {
      return spawnPairingSession('add', undefined, options)
    },

    async getPairingSnapshot(slotId: string) {
      const session = pairingSessions.get(slotId)
      if (!session) {
        return null
      }

      return {
        slotId: session.slotId,
        connection: session.connection,
        stage: session.connection === 'open' ? 'open' : 'qr_ready',
        statusText: session.statusText,
        qrPayload: session.qrPayload,
        qrPngPath: null,
        qrPngDataUrl: null,
        qrSequence: session.qrSequence,
        qrGeneratedAtMs: session.createdAtMs,
        qrExpiresAtMs: session.createdAtMs + session.expiresInMs,
        qrExpiresInMs: session.expiresInMs,
      }
    },

    async startRelink(accountId: string, options?: PairingOptions) {
      updateAccount(accountId, (account) => ({ ...account, status: 'checking', updatedAt: new Date().toISOString() }))
      return spawnPairingSession('relink', accountId, options)
    },

    async ensureAccount(accountId: string): Promise<GatewayLaunchReport> {
      updateAccount(accountId, (account) => ({ ...account, status: 'connected', updatedAt: new Date().toISOString() }))
      return {
        startedNewProcess: false,
        logPath: `mock://${accountId}.log`,
      }
    },

    async sendMessage(request: SendMessageRequest): Promise<SendMessageResult> {
      await delay(500)

      const account = findAccount(request.accountId)
      if (!account) {
        return {
          status: 'failed',
          commandId: `mock-send-${Date.now()}`,
          accountId: request.accountId,
          error: 'Аккаунт не найден.',
        }
      }

      if (!request.chatJid.includes('@')) {
        return {
          status: 'skipped',
          commandId: `mock-send-${Date.now()}`,
          accountId: request.accountId,
          skippedReason: 'service_chat',
        }
      }

      sendCounter += 1
      const messageId = `mock-message-${sendCounter}`
      const nowLabel = new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })

      updateAccount(request.accountId, (currentAccount) => ({
        ...currentAccount,
        chats: currentAccount.chats.map((chat) =>
          chat.id === request.chatJid
            ? {
                ...chat,
                preview: request.text,
                timeLabel: nowLabel,
                lastMessageAtMs: Date.now(),
                messages: [
                  ...chat.messages,
                  {
                    id: messageId,
                    text: request.text,
                    timeLabel: nowLabel,
                    fromMe: true,
                  },
                ],
              }
            : chat,
        ),
      }))

      return {
        status: 'sent',
        commandId: `mock-send-${sendCounter}`,
        accountId: request.accountId,
        chatJid: request.chatJid,
        text: request.text,
        messageId,
        remoteJid: request.chatJid,
      }
    },

    async runNumberCheck(request: NumberCheckRequest): Promise<NumberCheckResult> {
      await delay(900)

      const normalizedInputs = request.numbers
        .map((value) => value.trim())
        .filter(Boolean)

      const results = normalizedInputs.map((input) => {
        const digits = normalizeDigits(input)
        const exists = digits.length > 0 && Number(digits.at(-1) ?? '0') % 2 === 0
        return {
          input,
          digits,
          queriedJid: `${digits}@s.whatsapp.net`,
          exists,
          resultJid: exists ? `${digits}@s.whatsapp.net` : null,
          lid: null,
        }
      })

      return {
        status: 'ok',
        commandId: `mock-number-check-${Date.now()}`,
        accountId: request.accountId,
        processedAt: new Date().toISOString(),
        count: results.length,
        results,
      }
    },
  }
}
