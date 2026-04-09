import { useEffect, useMemo, useRef, useState } from 'react'
import QRCode from 'qrcode'

import type {
  AccountSummary,
  DashboardSnapshot,
  NumberCheckResult,
  PairingOptions,
  PairingSessionLaunch,
  PairingSnapshot,
  SendMessageResult,
  WorkspaceTabId
} from './types'

const tabTitles: Record<WorkspaceTabId, string> = {
  accounts: 'Аккаунты',
  dialogs: 'Диалоги',
  broadcast: 'Рассылка',
  warmup: 'Прогрев',
  checker: 'Чекер',
  history: 'История'
}

type PairingMode =
  | { kind: 'add' }
  | { kind: 'relink'; account: AccountSummary }

type BroadcastDraftState = {
  campaignName: string
  selectedAccountIds: string[]
  recipientsFilePath: string
  markProcessedNumbers: boolean
  spintaxTemplate: string
  messagesPerNumber: string
  minimumWords: string
  typingMinSec: string
  typingMaxSec: string
  intervalMinSec: string
  intervalMaxSec: string
  retryAttempts: string
  stopAfterErrors: string
  randomFullMessages: boolean
  useSpintax: boolean
  mixRuEnLetters: boolean
  ensureUniqueMessages: boolean
  draftStatus: string | null
  showAdvanced: boolean
}

type WarmupDraftState = {
  campaignName: string
  selectedAccountIds: string[]
  recipientsFilePath: string
  markProcessedNumbers: boolean
  messagesPerNumber: string
  typingMinSec: string
  typingMaxSec: string
  intervalMinSec: string
  intervalMaxSec: string
  retryAttempts: string
  stopAfterErrors: string
  draftStatus: string | null
  showAdvanced: boolean
}

function createBroadcastDraft(): BroadcastDraftState {
  return {
    campaignName: '',
    selectedAccountIds: [],
    recipientsFilePath: '',
    markProcessedNumbers: true,
    spintaxTemplate: '',
    messagesPerNumber: '1',
    minimumWords: '8',
    typingMinSec: '5',
    typingMaxSec: '10',
    intervalMinSec: '20',
    intervalMaxSec: '45',
    retryAttempts: '1',
    stopAfterErrors: '5',
    randomFullMessages: true,
    useSpintax: true,
    mixRuEnLetters: false,
    ensureUniqueMessages: true,
    draftStatus: null,
    showAdvanced: false,
  }
}

function createWarmupDraft(): WarmupDraftState {
  return {
    campaignName: '',
    selectedAccountIds: [],
    recipientsFilePath: '',
    markProcessedNumbers: true,
    messagesPerNumber: '1',
    typingMinSec: '3',
    typingMaxSec: '6',
    intervalMinSec: '15',
    intervalMaxSec: '35',
    retryAttempts: '1',
    stopAfterErrors: '5',
    draftStatus: null,
    showAdvanced: false,
  }
}

function toneClassForStatus(status: AccountSummary['status']) {
  switch (status) {
    case 'connected':
      return 'status-ok'
    case 'checking':
      return 'status-warn'
    default:
      return 'status-cooldown'
  }
}

function labelForStatus(status: AccountSummary['status']) {
  switch (status) {
    case 'connected':
      return 'Подключен'
    case 'checking':
      return 'Подключаем'
    default:
      return 'Неактивен'
  }
}

function isManageableAccount(account: AccountSummary) {
  return account.source === 'v2-runtime'
}

function initialsForAccount(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((chunk) => chunk[0]?.toUpperCase() ?? '')
    .join('') || 'WA'
}

function avatarGradientForAccount(accountId: string) {
  const gradients = [
    'linear-gradient(135deg, #3b82f6, #60a5fa)',
    'linear-gradient(135deg, #10b981, #34d399)',
    'linear-gradient(135deg, #8b5cf6, #a78bfa)',
    'linear-gradient(135deg, #f59e0b, #fbbf24)'
  ]

  const value = [...accountId].reduce((sum, char) => sum + char.charCodeAt(0), 0)
  return gradients[value % gradients.length]
}

function shortPath(input: string) {
  const trimmed = input.trim()
  if (!trimmed) {
    return 'Не выбран'
  }

  const normalized = trimmed.replace(/\\/g, '/')
  const chunks = normalized.split('/').filter(Boolean)
  return chunks.at(-1) ?? trimmed
}

function PlaceholderPanel(props: { title: string; body: string }) {
  return (
    <section className="accounts-main-panel surface">
      <div className="settings-card">
        <div className="settings-card-head">
          <h3>{props.title}</h3>
          <p>{props.body}</p>
        </div>
      </div>
    </section>
  )
}

function getDesktopBridge() {
  const bridge = window.whatsapprustV2
  if (!bridge) {
    throw new Error('Mock bridge не инициализирован.')
  }

  return bridge
}

export function App() {
  const [snapshot, setSnapshot] = useState<DashboardSnapshot | null>(null)
  const [activeTab, setActiveTab] = useState<WorkspaceTabId>('dialogs')
  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(null)
  const [selectedChatId, setSelectedChatId] = useState<string | null>(null)
  const [chatSearchQuery, setChatSearchQuery] = useState('')
  const [composerText, setComposerText] = useState('')
  const [composerBusy, setComposerBusy] = useState(false)
  const [composerStatus, setComposerStatus] = useState<string | null>(null)
  const [broadcastDraft, setBroadcastDraft] = useState<BroadcastDraftState>(() => createBroadcastDraft())
  const [warmupDraft, setWarmupDraft] = useState<WarmupDraftState>(() => createWarmupDraft())
  const [checkerInput, setCheckerInput] = useState('')
  const [checkerBusy, setCheckerBusy] = useState(false)
  const [checkerStatus, setCheckerStatus] = useState<string | null>(null)
  const [checkerResult, setCheckerResult] = useState<NumberCheckResult | null>(null)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const [pairingMode, setPairingMode] = useState<PairingMode | null>(null)
  const [pairingOptions, setPairingOptions] = useState<PairingOptions>({ proxyUrl: '' })
  const [pairingLaunch, setPairingLaunch] = useState<PairingSessionLaunch | null>(null)
  const [pairingSnapshot, setPairingSnapshot] = useState<PairingSnapshot | null>(null)
  const [pairingError, setPairingError] = useState<string | null>(null)
  const [pairingBusy, setPairingBusy] = useState(false)
  const [pairingQrMarkup, setPairingQrMarkup] = useState('')
  const selectedAccountIdRef = useRef<string | null>(null)
  const selectedChatIdRef = useRef<string | null>(null)
  const refreshInFlightRef = useRef(false)

  useEffect(() => {
    selectedAccountIdRef.current = selectedAccountId
  }, [selectedAccountId])

  useEffect(() => {
    selectedChatIdRef.current = selectedChatId
  }, [selectedChatId])

  const applySnapshot = (nextSnapshot: DashboardSnapshot) => {
    setSnapshot(nextSnapshot)

    const preferredAccountId = selectedAccountIdRef.current
    const resolvedAccount =
      nextSnapshot.accounts.find((account) => account.id === preferredAccountId) ??
      nextSnapshot.accounts[0] ??
      null

    const nextAccountId = resolvedAccount?.id ?? null
    setSelectedAccountId(nextAccountId)

    const preferredChatId = selectedChatIdRef.current
    const resolvedChat =
      resolvedAccount?.chats.find((chat) => chat.id === preferredChatId) ??
      resolvedAccount?.chats[0] ??
      null

    setSelectedChatId(resolvedChat?.id ?? null)
  }

  const refreshSnapshot = async (options?: { showBusy?: boolean }) => {
    if (refreshInFlightRef.current) {
      return
    }

    refreshInFlightRef.current = true
    const showBusy = options?.showBusy ?? false

    if (showBusy) {
      setIsRefreshing(true)
    }

    try {
      const bridge = getDesktopBridge()
      const nextSnapshot = await bridge.getDashboardSnapshot()
      applySnapshot(nextSnapshot)
      setErrorMessage(null)
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Не удалось загрузить данные.')
    } finally {
      refreshInFlightRef.current = false
      if (showBusy) {
        setIsRefreshing(false)
      }
    }
  }

  const readPairingSnapshot = async (slotId: string) => {
    const nextSnapshot = await getDesktopBridge().getPairingSnapshot(slotId)
    setPairingSnapshot(nextSnapshot)
    setPairingBusy(nextSnapshot?.connection !== 'open')
    return nextSnapshot
  }

  useEffect(() => {
    let cancelled = false

    const load = async () => {
      await refreshSnapshot()
      if (cancelled) {
        return
      }
    }

    void load()
    return () => {
      cancelled = true
    }
  }, [])

  const refresh = async () => {
    await refreshSnapshot({ showBusy: true })
  }

  const sendCurrentMessage = async () => {
    if (!selectedAccount || !selectedChat) {
      setComposerStatus('Сначала выберите аккаунт и чат.')
      return
    }

    if (!canSendInSelectedChat) {
      setComposerStatus('В этот чат отправка недоступна.')
      return
    }

    const text = composerText.trim()
    if (!text) {
      setComposerStatus('Введите текст сообщения.')
      return
    }

    setComposerBusy(true)
    setComposerStatus('Отправляем...')

    try {
      const result: SendMessageResult = await getDesktopBridge().sendMessage({
        accountId: selectedAccount.id,
        chatJid: selectedChat.id,
        text,
      })

      if (result.status !== 'sent') {
        const reason =
          result.error ??
          (result.skippedReason ? `Пропущено: ${result.skippedReason}` : 'Сообщение не отправлено.')
        throw new Error(reason)
      }

      setComposerText('')
      setComposerStatus('Отправлено')
      await refresh()
    } catch (error) {
      setComposerStatus(error instanceof Error ? error.message : 'Ошибка отправки.')
    } finally {
      setComposerBusy(false)
    }
  }

  const runNumberCheck = async () => {
    if (!selectedAccount) {
      setCheckerStatus('Сначала выберите аккаунт.')
      return
    }

    if (selectedAccount.source !== 'v2-runtime') {
      setCheckerStatus('Проверка недоступна для этого аккаунта.')
      return
    }

    const numbers = checkerInput
      .split(/[\n,;]+/g)
      .map((value) => value.trim())
      .filter(Boolean)

    if (numbers.length === 0) {
      setCheckerStatus('Введите номера для проверки.')
      return
    }

    setCheckerBusy(true)
    setCheckerStatus('Проверяем...')

    try {
      const result = await getDesktopBridge().runNumberCheck({
        accountId: selectedAccount.id,
        numbers,
      })

      setCheckerResult(result)

      if (result.status === 'ok') {
        const foundCount = result.results.filter((item) => item.exists).length
        setCheckerStatus(`Найдено: ${foundCount} из ${result.count}`)
      } else if (result.status === 'skipped') {
        setCheckerStatus(result.skippedReason ? `Пропущено: ${result.skippedReason}` : 'Проверка пропущена.')
      } else {
        setCheckerStatus(result.error ?? 'Ошибка проверки.')
      }
    } catch (error) {
      setCheckerStatus(error instanceof Error ? error.message : 'Ошибка проверки.')
    } finally {
      setCheckerBusy(false)
    }
  }

  const toggleBroadcastAccount = (accountId: string) => {
    setBroadcastDraft((current) => {
      const selectedAccountIds = current.selectedAccountIds.includes(accountId)
        ? current.selectedAccountIds.filter((item) => item !== accountId)
        : [...current.selectedAccountIds, accountId]

      return {
        ...current,
        selectedAccountIds,
      }
    })
  }

  const updateBroadcastDraft = <K extends keyof BroadcastDraftState>(
    key: K,
    value: BroadcastDraftState[K],
  ) => {
    setBroadcastDraft((current) => ({
      ...current,
      [key]: value,
    }))
  }

  const toggleWarmupAccount = (accountId: string) => {
    setWarmupDraft((current) => {
      const selectedAccountIds = current.selectedAccountIds.includes(accountId)
        ? current.selectedAccountIds.filter((item) => item !== accountId)
        : [...current.selectedAccountIds, accountId]

      return {
        ...current,
        selectedAccountIds,
      }
    })
  }

  const updateWarmupDraft = <K extends keyof WarmupDraftState>(
    key: K,
    value: WarmupDraftState[K],
  ) => {
    setWarmupDraft((current) => ({
      ...current,
      [key]: value,
    }))
  }

  const closePairing = () => {
    setPairingMode(null)
    setPairingOptions({ proxyUrl: '' })
    setPairingLaunch(null)
    setPairingSnapshot(null)
    setPairingError(null)
    setPairingBusy(false)
    setPairingQrMarkup('')
  }

  const openAddAccount = () => {
    setPairingMode({ kind: 'add' })
    setPairingOptions({ proxyUrl: '' })
    setPairingLaunch(null)
    setPairingSnapshot(null)
    setPairingError(null)
    setPairingBusy(false)
    setPairingQrMarkup('')
  }

  const openRelink = (account: AccountSummary) => {
    setPairingMode({ kind: 'relink', account })
    setPairingOptions({ proxyUrl: '' })
    setPairingLaunch(null)
    setPairingSnapshot(null)
    setPairingError(null)
    setPairingBusy(false)
    setPairingQrMarkup('')
  }

  useEffect(() => {
    if (!pairingMode || pairingLaunch || pairingBusy) {
      return
    }

    let cancelled = false

    const start = async () => {
      setPairingBusy(true)
      setPairingError(null)

      try {
        const launch =
          pairingMode.kind === 'add'
            ? await getDesktopBridge().startPairing(pairingOptions)
            : await getDesktopBridge().startRelink(pairingMode.account.id, pairingOptions)

        if (!cancelled) {
          setPairingLaunch(launch)
          await readPairingSnapshot(launch.slotId)
        }
      } catch (error) {
        if (!cancelled) {
          setPairingError(error instanceof Error ? error.message : 'Не удалось запустить подключение.')
          setPairingBusy(false)
        }
      }
    }

    void start()
    return () => {
      cancelled = true
    }
  }, [pairingMode, pairingLaunch, pairingBusy, pairingOptions])

  useEffect(() => {
    if (!pairingLaunch?.slotId) {
      return
    }

    let cancelled = false
    const timer = setInterval(() => {
      void (async () => {
        try {
          const nextSnapshot = await getDesktopBridge().getPairingSnapshot(pairingLaunch.slotId)
          if (cancelled) {
            return
          }

          setPairingSnapshot(nextSnapshot)
          setPairingBusy(nextSnapshot?.connection !== 'open')

          if (nextSnapshot?.connection === 'open') {
            await refresh()
            if (pairingMode?.kind === 'relink') {
              setSelectedAccountId(pairingMode.account.id)
            }
            setTimeout(() => {
              if (!cancelled) {
                closePairing()
              }
            }, 700)
          }
        } catch (error) {
          if (!cancelled) {
            setPairingError(
              error instanceof Error ? error.message : 'Ошибка подключения.',
            )
          }
        }
      })()
    }, 1000)

    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [pairingLaunch?.slotId, pairingMode])

  useEffect(() => {
    if (!pairingSnapshot?.qrPayload) {
      setPairingQrMarkup('')
      return
    }

    let cancelled = false

    void QRCode.toString(pairingSnapshot.qrPayload, {
      type: 'svg',
      errorCorrectionLevel: 'M',
      margin: 2,
      color: {
        dark: '#1f2937',
        light: '#ffffff'
      },
      width: 200
    })
      .then((svg) => {
        if (!cancelled) {
          setPairingQrMarkup(svg)
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setPairingError(error instanceof Error ? error.message : 'Ошибка QR.')
        }
      })

    return () => {
      cancelled = true
    }
  }, [pairingSnapshot?.qrPayload])

  const pairingQrImageUrl = useMemo(() => {
    if (!pairingSnapshot?.qrPngDataUrl) {
      return null
    }

    return pairingSnapshot.qrPngDataUrl
  }, [pairingSnapshot?.qrPngDataUrl])

  const selectedAccount =
    snapshot?.accounts.find((account) => account.id === selectedAccountId) ?? snapshot?.accounts[0] ?? null
  const normalizedChatSearchQuery = chatSearchQuery.trim().toLowerCase()
  const visibleChats = selectedAccount
    ? selectedAccount.chats.filter((chat) => {
        if (!normalizedChatSearchQuery) {
          return true
        }
        const haystack = `${chat.title} ${chat.preview} ${chat.metaLabel}`.toLowerCase()
        return haystack.includes(normalizedChatSearchQuery)
      })
    : []
  const selectedChat = visibleChats.find((chat) => chat.id === selectedChatId) ?? visibleChats[0] ?? null
  const canSendInSelectedChat = Boolean(
    selectedAccount &&
      selectedChat &&
      selectedAccount.source === 'v2-runtime' &&
      selectedChat.id.includes('@'),
  )

  const connectedAccounts = snapshot?.counts.connected ?? 0
  const totalAccounts = snapshot?.counts.total ?? 0
  const countdownSeconds =
    pairingSnapshot?.qrExpiresAtMs != null
      ? Math.max(0, Math.ceil((pairingSnapshot.qrExpiresAtMs - Date.now()) / 1000))
      : 0
  const progressWidth =
    pairingSnapshot?.qrExpiresInMs && countdownSeconds
      ? Math.max(
          0,
          Math.min(100, Math.round((countdownSeconds * 100) / Math.ceil(pairingSnapshot.qrExpiresInMs / 1000))),
        )
      : 0
  const checkerFoundCount = checkerResult?.results.filter((item) => item.exists).length ?? 0
  const checkerMissingCount = checkerResult?.results.filter((item) => !item.exists).length ?? 0
  const selectedBroadcastAccounts = (snapshot?.accounts ?? []).filter((account) =>
    broadcastDraft.selectedAccountIds.includes(account.id),
  )
  const selectedWarmupAccounts = (snapshot?.accounts ?? []).filter((account) =>
    warmupDraft.selectedAccountIds.includes(account.id),
  )

  useEffect(() => {
    if (!selectedAccount) {
      setSelectedChatId(null)
      return
    }

    const stillExists = selectedAccount.chats.some((chat) => chat.id === selectedChatId)
    if (!stillExists) {
      setSelectedChatId(selectedAccount.chats[0]?.id ?? null)
    }
  }, [selectedAccount?.id, selectedAccount?.chats, selectedChatId])

  useEffect(() => {
    setComposerStatus(null)
  }, [selectedAccount?.id, selectedChat?.id])

  useEffect(() => {
    setCheckerStatus(null)
    setCheckerResult(null)
  }, [selectedAccount?.id])

  useEffect(() => {
    if (!selectedAccount) {
      return
    }

    setBroadcastDraft((current) => {
      if (current.selectedAccountIds.length > 0) {
        return current
      }

      return {
        ...current,
        selectedAccountIds: [selectedAccount.id],
      }
    })
  }, [selectedAccount?.id])

  useEffect(() => {
    if (!selectedAccount) {
      return
    }

    setWarmupDraft((current) => {
      if (current.selectedAccountIds.length > 0) {
        return current
      }

      return {
        ...current,
        selectedAccountIds: [selectedAccount.id],
      }
    })
  }, [selectedAccount?.id])

  useEffect(() => {
    const timer = setInterval(() => {
      void refreshSnapshot()
    }, 2000)

    return () => {
      clearInterval(timer)
    }
  }, [])

  return (
    <div className="app-root">
      <div className="app-scene">
        <div className="app-frame">
          <div className="desktop-shell">
            {/* Sidebar */}
            <aside className="accounts-sidebar">
              <div className="sidebar-brand">
                <div className="sidebar-headline">
                  <h1 className="sidebar-title">Аккаунты</h1>
                  <span className="count-pill soft">{totalAccounts}</span>
                </div>
                <p className="sidebar-note">Подключенные аккаунты WhatsApp</p>
              </div>

              <div className="accounts-stack">
                {snapshot?.accounts.map((account) => (
                  <button
                    key={account.id}
                    className={account.id === selectedAccount?.id ? 'account-tile active' : 'account-tile'}
                    onClick={() => {
                      setSelectedAccountId(account.id)
                      setSelectedChatId(account.chats[0]?.id ?? null)
                    }}
                  >
                    <div
                      className="avatar"
                      style={{ background: avatarGradientForAccount(account.id) }}
                    >
                      {initialsForAccount(account.displayName)}
                    </div>

                    <div className="account-copy">
                      <strong className="account-title">{account.displayName}</strong>
                      <div className="account-secondary">
                        <span className="account-subtitle">{account.phone}</span>
                        <span className={`account-presence ${toneClassForStatus(account.status)}`}>
                          {labelForStatus(account.status)}
                        </span>
                      </div>
                    </div>
                  </button>
                ))}
              </div>

              <div className="accounts-actions">
                <button className="add-account-button" onClick={openAddAccount}>
                  Добавить аккаунт
                </button>

                {selectedAccount ? (
                  <button
                    className="secondary-button sidebar-secondary-button"
                    disabled={!isManageableAccount(selectedAccount)}
                    onClick={() => openRelink(selectedAccount)}
                  >
                    Перепривязать
                  </button>
                ) : null}
              </div>
            </aside>

            {/* Top Bar + Tabs */}
            <header className="top-status-bar">
              <div className="top-status-copy">
                <div className="top-status-identity">
                  <div>
                    <h2 className="top-status-title">
                      {selectedAccount?.displayName ?? 'Выберите аккаунт'}
                    </h2>
                    <p className="top-status-subtitle">{selectedAccount?.phone ?? ''}</p>
                  </div>
                </div>
              </div>

              <div className="top-status-side">
                <div className="top-status-summary">
                  <div className="top-status-summary-item">
                    <span className="top-status-summary-label">Активно</span>
                    <strong className="top-status-summary-value">{connectedAccounts}</strong>
                  </div>
                  <div className="top-status-summary-item">
                    <span className="top-status-summary-label">Всего</span>
                    <strong className="top-status-summary-value">{totalAccounts}</strong>
                  </div>
                </div>

                <div className="top-status-actions">
                  <button className="refresh-button" onClick={() => void refresh()} disabled={isRefreshing}>
                    {isRefreshing ? 'Обновляем...' : 'Обновить'}
                  </button>
                  {selectedAccount && isManageableAccount(selectedAccount) ? (
                    <button
                      className="secondary-button"
                      onClick={() =>
                        void getDesktopBridge().ensureAccount(selectedAccount.id).then(() => refresh())
                      }
                    >
                      Поднять сессию
                    </button>
                  ) : null}
                </div>
              </div>
            </header>

            <nav className="workspace-switch">
              {snapshot?.tabs.map((tab) => (
                <button
                  key={tab.id}
                  className={tab.id === activeTab ? 'workspace-tab active' : 'workspace-tab'}
                  onClick={() => setActiveTab(tab.id)}
                >
                  <span className="workspace-tab-title">{tabTitles[tab.id]}</span>
                </button>
              ))}
            </nav>

            {/* Accounts Tab */}
            {activeTab === 'accounts' ? (
              <section className="accounts-main-panel">
                {errorMessage ? (
                  <div className="settings-card">
                    <div className="settings-card-head">
                      <h3>Ошибка загрузки</h3>
                      <p>{errorMessage}</p>
                    </div>
                  </div>
                ) : null}

                <div className="settings-card">
                  <div className="settings-card-head">
                    <h3>Информация об аккаунте</h3>
                    <p>Основные данные выбранного аккаунта.</p>
                  </div>

                  {selectedAccount ? (
                    <div className="summary-stack">
                      <div className="summary-row">
                        <span>Имя</span>
                        <strong>{selectedAccount.displayName}</strong>
                      </div>
                      <div className="summary-row">
                        <span>Номер</span>
                        <strong>{selectedAccount.phone}</strong>
                      </div>
                      <div className="summary-row">
                        <span>Статус</span>
                        <strong>{labelForStatus(selectedAccount.status)}</strong>
                      </div>
                    </div>
                  ) : (
                    <p className="summary-note">Аккаунты не подключены. Добавьте аккаунт через кнопку в боковой панели.</p>
                  )}
                </div>
              </section>
            ) : null}

            {/* Dialogs Tab */}
            {activeTab === 'dialogs' ? (
              <>
                <section className="chat-list-panel">
                  {selectedAccount ? (
                    <>
                      <div className="section-header">
                        <div>
                          <h3 className="section-title">Чаты</h3>
                          <p className="section-subtitle">{selectedAccount.displayName}</p>
                        </div>
                        <span className="count-pill">{visibleChats.length}</span>
                      </div>

                      <label className="search-box">
                        <input
                          className="search-input"
                          type="text"
                          value={chatSearchQuery}
                          placeholder="Поиск чата..."
                          onChange={(event) => setChatSearchQuery(event.target.value)}
                        />
                      </label>

                      <div className="chat-list">
                        {visibleChats.length === 0 ? (
                          <div className="search-empty">Чаты не найдены</div>
                        ) : (
                          visibleChats.map((chat) => (
                            <button
                              key={chat.id}
                              className={chat.id === selectedChat?.id ? 'chat-row active' : 'chat-row'}
                              onClick={() => setSelectedChatId(chat.id)}
                            >
                              <div className="avatar" style={{ background: chat.avatarColor }}>
                                {chat.avatarText}
                              </div>

                              <div className="chat-copy">
                                <div className="chat-topline">
                                  <strong className="chat-title">{chat.title}</strong>
                                  <span className="chat-time">{chat.timeLabel}</span>
                                </div>
                                <p className="chat-meta">{chat.metaLabel}</p>
                                <p className="chat-preview">{chat.preview}</p>
                              </div>

                              <div className="chat-side">
                                {chat.unreadCount > 0 ? (
                                  <span className="count-pill">{chat.unreadCount}</span>
                                ) : null}
                              </div>
                            </button>
                          ))
                        )}
                      </div>
                    </>
                  ) : (
                    <div className="empty-state">
                      <p>Выберите аккаунт</p>
                    </div>
                  )}
                </section>

                <section className="chat-view-panel">
                  {selectedAccount && selectedChat ? (
                    <>
                      <div className="chat-header">
                        <div className="chat-header-main">
                          <div className="avatar large" style={{ background: selectedChat.avatarColor }}>
                            {selectedChat.avatarText}
                          </div>
                          <div>
                            <strong className="chat-header-title">{selectedChat.title}</strong>
                            <p className="chat-header-meta">{selectedChat.metaLabel}</p>
                          </div>
                        </div>

                        <div className="chat-header-side">
                          <span className="status-chip compact">
                            <span className="chip-label">Аккаунт</span>
                            <strong>{selectedAccount.displayName}</strong>
                          </span>
                        </div>
                      </div>

                      <div className="messages-scroll">
                        <div className="day-divider">
                          <span>Сегодня</span>
                        </div>

                        {selectedChat.messages.map((message) => (
                          <article
                            key={message.id}
                            className={message.fromMe ? 'message-row mine' : 'message-row'}
                          >
                            <div className={message.fromMe ? 'message-bubble mine' : 'message-bubble'}>
                              {message.author ? (
                                <p className="message-author">{message.author}</p>
                              ) : null}
                              <p className="message-text">{message.text}</p>
                              <span className="message-time">{message.timeLabel}</span>
                            </div>
                          </article>
                        ))}
                      </div>

                      <div className="composer">
                        <textarea
                          className="composer-input"
                          value={composerText}
                          placeholder={
                            !canSendInSelectedChat
                              ? 'В этот чат отправка недоступна'
                              : 'Введите сообщение...'
                          }
                          disabled={composerBusy || !canSendInSelectedChat}
                          onChange={(event) => setComposerText(event.target.value)}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter' && !event.shiftKey && canSendInSelectedChat) {
                              event.preventDefault()
                              void sendCurrentMessage()
                            }
                          }}
                        />
                        <button
                          className="add-account-button"
                          disabled={composerBusy || !canSendInSelectedChat || !composerText.trim()}
                          onClick={() => void sendCurrentMessage()}
                        >
                          {composerBusy ? 'Отправка...' : 'Отправить'}
                        </button>
                      </div>

                      {composerStatus ? (
                        <p className="composer-status">{composerStatus}</p>
                      ) : null}
                    </>
                  ) : (
                    <div className="empty-state">
                      <p>Выберите чат</p>
                    </div>
                  )}
                </section>
              </>
            ) : null}

            {/* Broadcast Tab - Simplified */}
            {activeTab === 'broadcast' ? (
              <section className="accounts-main-panel">
                <div className="broadcast-panel">
                  <section className="settings-card broadcast-intro-card">
                    <h2 className="section-title">Рассылка</h2>
                    <p className="section-subtitle">
                      Массовая отправка сообщений по списку номеров
                    </p>
                    {broadcastDraft.draftStatus ? (
                      <p className="broadcast-draft-status">{broadcastDraft.draftStatus}</p>
                    ) : null}
                  </section>

                  {/* Step 1: Account Selection */}
                  <section className="settings-card">
                    <div className="settings-card-head">
                      <h3>Аккаунты отправки</h3>
                      <p>Выберите аккаунты для рассылки</p>
                    </div>

                    {snapshot?.accounts.length ? (
                      <div className="checkbox-list">
                        {snapshot.accounts.map((account) => {
                          const checked = broadcastDraft.selectedAccountIds.includes(account.id)
                          return (
                            <label
                              key={account.id}
                              className={checked ? 'checkbox-row account-checkbox checked' : 'checkbox-row account-checkbox'}
                            >
                              <input
                                className="checkbox-input"
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleBroadcastAccount(account.id)}
                              />
                              <div className="avatar" style={{ background: avatarGradientForAccount(account.id) }}>
                                {initialsForAccount(account.displayName)}
                              </div>
                              <div className="checkbox-copy">
                                <strong className="checkbox-title">{account.displayName}</strong>
                                <span className="checkbox-description">{account.phone}</span>
                              </div>
                              <span className={`account-presence ${toneClassForStatus(account.status)}`}>
                                {labelForStatus(account.status)}
                              </span>
                            </label>
                          )
                        })}
                      </div>
                    ) : (
                      <div className="summary-note">
                        <p>Нет подключенных аккаунтов</p>
                      </div>
                    )}
                  </section>

                  {/* Step 2: Recipients */}
                  <section className="settings-card">
                    <div className="settings-card-head">
                      <h3>Получатели</h3>
                      <p>Файл со списком номеров</p>
                    </div>

                    <div className="field-block">
                      <span className="field-label">Путь к файлу</span>
                      <input
                        className="settings-input"
                        type="text"
                        value={broadcastDraft.recipientsFilePath}
                        placeholder="/path/to/numbers.txt"
                        onChange={(event) => updateBroadcastDraft('recipientsFilePath', event.target.value)}
                      />
                    </div>

                    <div className="checkbox-list">
                      <label className={broadcastDraft.markProcessedNumbers ? 'checkbox-row checked' : 'checkbox-row'}>
                        <input
                          className="checkbox-input"
                          type="checkbox"
                          checked={broadcastDraft.markProcessedNumbers}
                          onChange={() => updateBroadcastDraft('markProcessedNumbers', !broadcastDraft.markProcessedNumbers)}
                        />
                        <div className="checkbox-copy">
                          <strong className="checkbox-title">Помечать обработанные номера</strong>
                          <span className="checkbox-description">Номера будут отмечены после отправки</span>
                        </div>
                      </label>
                    </div>
                  </section>

                  {/* Step 3: Message */}
                  <section className="settings-card">
                    <div className="settings-card-head">
                      <h3>Текст сообщения</h3>
                      <p>Шаблон сообщения для рассылки</p>
                    </div>

                    <div className="field-block">
                      <textarea
                        className="settings-textarea"
                        value={broadcastDraft.spintaxTemplate}
                        placeholder="Введите текст сообщения. Можно использовать {вариант1|вариант2} для рандомизации."
                        onChange={(event) => updateBroadcastDraft('spintaxTemplate', event.target.value)}
                      />
                    </div>

                    <div className="checkbox-list">
                      <label className={broadcastDraft.useSpintax ? 'checkbox-row checked' : 'checkbox-row'}>
                        <input
                          className="checkbox-input"
                          type="checkbox"
                          checked={broadcastDraft.useSpintax}
                          onChange={() => updateBroadcastDraft('useSpintax', !broadcastDraft.useSpintax)}
                        />
                        <div className="checkbox-copy">
                          <strong className="checkbox-title">Использовать спинтакс</strong>
                          <span className="checkbox-description">Рандомизация текста через {"{"} {"}"}</span>
                        </div>
                      </label>
                      <label className={broadcastDraft.ensureUniqueMessages ? 'checkbox-row checked' : 'checkbox-row'}>
                        <input
                          className="checkbox-input"
                          type="checkbox"
                          checked={broadcastDraft.ensureUniqueMessages}
                          onChange={() => updateBroadcastDraft('ensureUniqueMessages', !broadcastDraft.ensureUniqueMessages)}
                        />
                        <div className="checkbox-copy">
                          <strong className="checkbox-title">Уникальные сообщения</strong>
                          <span className="checkbox-description">Каждое сообщение будет отличаться</span>
                        </div>
                      </label>
                    </div>
                  </section>

                  {/* Advanced Settings (Collapsible) */}
                  <section className="settings-card">
                    <button
                      className="secondary-button"
                      style={{ marginBottom: broadcastDraft.showAdvanced ? 16 : 0 }}
                      onClick={() => updateBroadcastDraft('showAdvanced', !broadcastDraft.showAdvanced)}
                    >
                      {broadcastDraft.showAdvanced ? 'Скрыть настройки' : 'Расширенные настройки'}
                    </button>

                    {broadcastDraft.showAdvanced ? (
                      <div className="settings-grid two-columns">
                        <label className="field-block">
                          <span className="field-label">Сообщений на номер</span>
                          <input
                            className="settings-input"
                            type="text"
                            value={broadcastDraft.messagesPerNumber}
                            onChange={(event) => updateBroadcastDraft('messagesPerNumber', event.target.value)}
                          />
                        </label>
                        <label className="field-block">
                          <span className="field-label">Мин. слов</span>
                          <input
                            className="settings-input"
                            type="text"
                            value={broadcastDraft.minimumWords}
                            onChange={(event) => updateBroadcastDraft('minimumWords', event.target.value)}
                          />
                        </label>
                        <label className="field-block">
                          <span className="field-label">Интервал от, сек</span>
                          <input
                            className="settings-input"
                            type="text"
                            value={broadcastDraft.intervalMinSec}
                            onChange={(event) => updateBroadcastDraft('intervalMinSec', event.target.value)}
                          />
                        </label>
                        <label className="field-block">
                          <span className="field-label">Интервал до, сек</span>
                          <input
                            className="settings-input"
                            type="text"
                            value={broadcastDraft.intervalMaxSec}
                            onChange={(event) => updateBroadcastDraft('intervalMaxSec', event.target.value)}
                          />
                        </label>
                        <label className="field-block">
                          <span className="field-label">Набор от, сек</span>
                          <input
                            className="settings-input"
                            type="text"
                            value={broadcastDraft.typingMinSec}
                            onChange={(event) => updateBroadcastDraft('typingMinSec', event.target.value)}
                          />
                        </label>
                        <label className="field-block">
                          <span className="field-label">Набор до, сек</span>
                          <input
                            className="settings-input"
                            type="text"
                            value={broadcastDraft.typingMaxSec}
                            onChange={(event) => updateBroadcastDraft('typingMaxSec', event.target.value)}
                          />
                        </label>
                        <label className="field-block">
                          <span className="field-label">Повторы при ошибке</span>
                          <input
                            className="settings-input"
                            type="text"
                            value={broadcastDraft.retryAttempts}
                            onChange={(event) => updateBroadcastDraft('retryAttempts', event.target.value)}
                          />
                        </label>
                        <label className="field-block">
                          <span className="field-label">Стоп после ошибок</span>
                          <input
                            className="settings-input"
                            type="text"
                            value={broadcastDraft.stopAfterErrors}
                            onChange={(event) => updateBroadcastDraft('stopAfterErrors', event.target.value)}
                          />
                        </label>
                      </div>
                    ) : null}
                  </section>

                  {/* Actions */}
                  <section className="settings-card">
                    <div className="settings-card-head">
                      <h3>Запуск рассылки</h3>
                      <p>Выбрано аккаунтов: {selectedBroadcastAccounts.length}, файл: {shortPath(broadcastDraft.recipientsFilePath)}</p>
                    </div>

                    <div className="broadcast-run-controls">
                      <button
                        className="primary-run-button"
                        type="button"
                        onClick={() => updateBroadcastDraft('draftStatus', 'Функция запуска находится в разработке.')}
                      >
                        Запустить рассылку
                      </button>

                      <div className="broadcast-run-secondary-actions">
                        <button className="secondary-button" type="button" disabled>
                          Пауза
                        </button>
                        <button className="danger-button" type="button" disabled>
                          Остановить
                        </button>
                      </div>
                    </div>
                  </section>
                </div>
              </section>
            ) : null}

            {/* Warmup Tab - Simplified */}
            {activeTab === 'warmup' ? (
              <section className="accounts-main-panel">
                <div className="broadcast-panel">
                  <section className="settings-card broadcast-intro-card">
                    <h2 className="section-title">Прогрев</h2>
                    <p className="section-subtitle">
                      Автоматический прогрев аккаунтов короткими сообщениями
                    </p>
                    {warmupDraft.draftStatus ? (
                      <p className="broadcast-draft-status">{warmupDraft.draftStatus}</p>
                    ) : null}
                  </section>

                  {/* Account Selection */}
                  <section className="settings-card">
                    <div className="settings-card-head">
                      <h3>Аккаунты для прогрева</h3>
                      <p>Выберите аккаунты</p>
                    </div>

                    {snapshot?.accounts.length ? (
                      <div className="checkbox-list">
                        {snapshot.accounts.map((account) => {
                          const checked = warmupDraft.selectedAccountIds.includes(account.id)
                          return (
                            <label
                              key={account.id}
                              className={checked ? 'checkbox-row account-checkbox checked' : 'checkbox-row account-checkbox'}
                            >
                              <input
                                className="checkbox-input"
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleWarmupAccount(account.id)}
                              />
                              <div className="avatar" style={{ background: avatarGradientForAccount(account.id) }}>
                                {initialsForAccount(account.displayName)}
                              </div>
                              <div className="checkbox-copy">
                                <strong className="checkbox-title">{account.displayName}</strong>
                                <span className="checkbox-description">{account.phone}</span>
                              </div>
                              <span className={`account-presence ${toneClassForStatus(account.status)}`}>
                                {labelForStatus(account.status)}
                              </span>
                            </label>
                          )
                        })}
                      </div>
                    ) : (
                      <div className="summary-note">
                        <p>Нет подключенных аккаунтов</p>
                      </div>
                    )}
                  </section>

                  {/* Recipients */}
                  <section className="settings-card">
                    <div className="settings-card-head">
                      <h3>Получатели</h3>
                      <p>Файл с номерами для прогрева</p>
                    </div>

                    <div className="field-block">
                      <span className="field-label">Путь к файлу</span>
                      <input
                        className="settings-input"
                        type="text"
                        value={warmupDraft.recipientsFilePath}
                        placeholder="/path/to/numbers.txt"
                        onChange={(event) => updateWarmupDraft('recipientsFilePath', event.target.value)}
                      />
                    </div>
                  </section>

                  {/* Advanced Settings */}
                  <section className="settings-card">
                    <button
                      className="secondary-button"
                      style={{ marginBottom: warmupDraft.showAdvanced ? 16 : 0 }}
                      onClick={() => updateWarmupDraft('showAdvanced', !warmupDraft.showAdvanced)}
                    >
                      {warmupDraft.showAdvanced ? 'Скрыть настройки' : 'Расширенные настройки'}
                    </button>

                    {warmupDraft.showAdvanced ? (
                      <div className="settings-grid two-columns">
                        <label className="field-block">
                          <span className="field-label">Сообщений на номер</span>
                          <input
                            className="settings-input"
                            type="text"
                            value={warmupDraft.messagesPerNumber}
                            onChange={(event) => updateWarmupDraft('messagesPerNumber', event.target.value)}
                          />
                        </label>
                        <label className="field-block">
                          <span className="field-label">Интервал от, сек</span>
                          <input
                            className="settings-input"
                            type="text"
                            value={warmupDraft.intervalMinSec}
                            onChange={(event) => updateWarmupDraft('intervalMinSec', event.target.value)}
                          />
                        </label>
                        <label className="field-block">
                          <span className="field-label">Интервал до, сек</span>
                          <input
                            className="settings-input"
                            type="text"
                            value={warmupDraft.intervalMaxSec}
                            onChange={(event) => updateWarmupDraft('intervalMaxSec', event.target.value)}
                          />
                        </label>
                        <label className="field-block">
                          <span className="field-label">Набор от, сек</span>
                          <input
                            className="settings-input"
                            type="text"
                            value={warmupDraft.typingMinSec}
                            onChange={(event) => updateWarmupDraft('typingMinSec', event.target.value)}
                          />
                        </label>
                        <label className="field-block">
                          <span className="field-label">Набор до, сек</span>
                          <input
                            className="settings-input"
                            type="text"
                            value={warmupDraft.typingMaxSec}
                            onChange={(event) => updateWarmupDraft('typingMaxSec', event.target.value)}
                          />
                        </label>
                        <label className="field-block">
                          <span className="field-label">Стоп после ошибок</span>
                          <input
                            className="settings-input"
                            type="text"
                            value={warmupDraft.stopAfterErrors}
                            onChange={(event) => updateWarmupDraft('stopAfterErrors', event.target.value)}
                          />
                        </label>
                      </div>
                    ) : null}
                  </section>

                  {/* Actions */}
                  <section className="settings-card">
                    <div className="settings-card-head">
                      <h3>Запуск прогрева</h3>
                      <p>Выбрано аккаунтов: {selectedWarmupAccounts.length}</p>
                    </div>

                    <div className="broadcast-run-controls">
                      <button
                        className="primary-run-button"
                        type="button"
                        onClick={() => updateWarmupDraft('draftStatus', 'Функция запуска находится в разработке.')}
                      >
                        Запустить прогрев
                      </button>

                      <div className="broadcast-run-secondary-actions">
                        <button className="secondary-button" type="button" disabled>
                          Пауза
                        </button>
                        <button className="danger-button" type="button" disabled>
                          Остановить
                        </button>
                      </div>
                    </div>
                  </section>
                </div>
              </section>
            ) : null}

            {/* Checker Tab */}
            {activeTab === 'checker' ? (
              <section className="accounts-main-panel">
                {selectedAccount ? (
                  <div className="checker-grid">
                    <div className="settings-card">
                      <div className="settings-card-head">
                        <h3>Проверка номеров</h3>
                        <p>Аккаунт: {selectedAccount.displayName}</p>
                      </div>

                      <textarea
                        className="settings-textarea checker-input"
                        value={checkerInput}
                        placeholder="Введите номера (каждый с новой строки или через запятую)"
                        disabled={checkerBusy || selectedAccount.source !== 'v2-runtime'}
                        onChange={(event) => setCheckerInput(event.target.value)}
                      />

                      <div className="checker-actions">
                        <button
                          className="add-account-button"
                          disabled={checkerBusy || selectedAccount.source !== 'v2-runtime'}
                          onClick={() => void runNumberCheck()}
                        >
                          {checkerBusy ? 'Проверяем...' : 'Проверить'}
                        </button>
                      </div>

                      {checkerStatus ? <p className="composer-status">{checkerStatus}</p> : null}
                    </div>

                    <div className="settings-card">
                      <div className="settings-card-head">
                        <h3>Результаты</h3>
                        <p>Последняя проверка</p>
                      </div>

                      <div className="settings-grid two-columns">
                        <div className="value-card">
                          <span>Найдено</span>
                          <strong>{checkerFoundCount}</strong>
                        </div>
                        <div className="value-card">
                          <span>Не найдено</span>
                          <strong>{checkerMissingCount}</strong>
                        </div>
                      </div>

                      {checkerResult ? (
                        checkerResult.results.length > 0 ? (
                          <div className="checker-results">
                            {checkerResult.results.map((item) => (
                              <div key={`${item.digits}:${item.queriedJid}`} className="checker-result-row">
                                <div className="checker-result-copy">
                                  <strong className="checker-result-number">{item.input}</strong>
                                  <p className="checker-result-meta">
                                    {item.exists
                                      ? item.resultJid
                                        ? `WhatsApp: ${item.resultJid}`
                                        : 'Есть в WhatsApp'
                                      : 'Не найден'}
                                  </p>
                                </div>
                                <span className={item.exists ? 'count-pill' : 'count-pill soft'}>
                                  {item.exists ? 'Есть' : 'Нет'}
                                </span>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <div className="search-empty">Нет результатов</div>
                        )
                      ) : (
                        <div className="search-empty">Результаты появятся здесь</div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="settings-card">
                    <div className="settings-card-head">
                      <h3>Выберите аккаунт</h3>
                      <p>Для проверки номеров необходимо выбрать аккаунт в боковой панели.</p>
                    </div>
                  </div>
                )}
              </section>
            ) : null}

            {/* History Tab */}
            {activeTab === 'history' ? (
              <PlaceholderPanel
                title="История запусков"
                body="Здесь будет отображаться история рассылок и прогревов."
              />
            ) : null}
          </div>
        </div>
      </div>

      {/* QR Modal */}
      {pairingMode ? (
        <div className="modal-backdrop" onClick={closePairing}>
          <section className="add-account-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h2 className="modal-title">
                  {pairingMode.kind === 'add' ? 'Добавить аккаунт' : 'Перепривязать аккаунт'}
                </h2>
                <p className="modal-subtitle">
                  {pairingMode.kind === 'add'
                    ? 'Отсканируйте QR-код в WhatsApp'
                    : `Аккаунт: ${pairingMode.account.displayName}`}
                </p>
              </div>

              <button className="secondary-button" onClick={closePairing}>
                Закрыть
              </button>
            </div>

            <div className="modal-body">
              <div className="qr-stage">
                {pairingQrImageUrl ? (
                  <div className="qr-frame">
                    <img className="qr-image" src={pairingQrImageUrl} alt="QR код" />
                  </div>
                ) : pairingQrMarkup ? (
                  <div
                    className="qr-frame"
                    dangerouslySetInnerHTML={{ __html: pairingQrMarkup }}
                  />
                ) : (
                  <div className="qr-placeholder">
                    <div className="qr-spinner" />
                    <p className="qr-placeholder-title">
                      {pairingSnapshot?.statusText ?? 'Подготовка...'}
                    </p>
                    <p className="qr-placeholder-copy">QR-код появится автоматически</p>
                  </div>
                )}

                <div className="qr-meta">
                  <div className="status-chip compact">
                    <span className="chip-label">Код</span>
                    <strong>#{Math.max(pairingSnapshot?.qrSequence ?? 1, 1)}</strong>
                  </div>
                  <div className="status-chip compact">
                    <span className="chip-label">Статус</span>
                    <strong>{pairingSnapshot?.statusText ?? 'Подготовка'}</strong>
                  </div>
                </div>
              </div>

              <div className="qr-side">
                <div className="settings-card">
                  <div className="settings-card-head">
                    <h3>Прокси (опционально)</h3>
                  </div>
                  <input
                    className="settings-input"
                    type="text"
                    placeholder="http://user:pass@host:port"
                    value={pairingOptions.proxyUrl ?? ''}
                    disabled={Boolean(pairingLaunch)}
                    onChange={(event) =>
                      setPairingOptions((current) => ({
                        ...current,
                        proxyUrl: event.target.value
                      }))
                    }
                  />
                </div>

                <div className="timer-card">
                  <p className="timer-label">Истекает через</p>
                  <div className="timer-value">
                    {countdownSeconds}
                    <span>сек</span>
                  </div>
                  <div className="timer-progress-track">
                    <div className="timer-progress-fill" style={{ width: `${progressWidth}%` }} />
                  </div>
                  <p className="timer-caption">QR обновляется автоматически</p>
                </div>

                <div className="modal-notes">
                  <p className="modal-note-title">Инструкция</p>
                  <p className="modal-note-text">
                    Откройте WhatsApp на телефоне, перейдите в настройки и выберите "Связанные устройства". Нажмите "Привязать устройство" и отсканируйте QR-код.
                  </p>
                  {pairingSnapshot?.connection === 'close' && !pairingSnapshot.qrPayload ? (
                    <p className="qr-placeholder-copy error" style={{ marginTop: 8 }}>
                      {pairingSnapshot.statusText}
                      {pairingSnapshot.lastDisconnectStatusCode
                        ? ` (код ${pairingSnapshot.lastDisconnectStatusCode})`
                        : ''}
                    </p>
                  ) : null}
                  {pairingError ? <p className="qr-placeholder-copy error" style={{ marginTop: 8 }}>{pairingError}</p> : null}
                </div>

                <div className="modal-actions">
                  <button
                    className="secondary-button"
                    onClick={() =>
                      pairingLaunch?.slotId
                        ? void readPairingSnapshot(pairingLaunch.slotId)
                        : undefined
                    }
                  >
                    Проверить статус
                  </button>
                </div>
              </div>
            </div>
          </section>
        </div>
      ) : null}
    </div>
  )
}
