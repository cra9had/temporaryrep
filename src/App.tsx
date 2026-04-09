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

const tabLabels: Record<WorkspaceTabId, string> = {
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
  }
}

function statusClass(status: AccountSummary['status']) {
  switch (status) {
    case 'connected': return 'status-ok'
    case 'checking': return 'status-warn'
    default: return 'status-cooldown'
  }
}

function statusLabel(status: AccountSummary['status']) {
  switch (status) {
    case 'connected': return 'Подключен'
    case 'checking': return 'Проверка'
    default: return 'Неактивен'
  }
}

function isManageableAccount(account: AccountSummary) {
  return account.source === 'v2-runtime'
}

function getInitials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((chunk) => chunk[0]?.toUpperCase() ?? '')
    .join('') || 'WA'
}

function getAvatarGradient(id: string) {
  const gradients = [
    'linear-gradient(135deg, #6366f1, #8b5cf6)',
    'linear-gradient(135deg, #14b8a6, #22d3ee)',
    'linear-gradient(135deg, #f59e0b, #fbbf24)',
    'linear-gradient(135deg, #ec4899, #f472b6)'
  ]
  const hash = [...id].reduce((sum, char) => sum + char.charCodeAt(0), 0)
  return gradients[hash % gradients.length]
}

function shortPath(input: string) {
  const trimmed = input.trim()
  if (!trimmed) return 'Не выбран'
  const normalized = trimmed.replace(/\\/g, '/')
  const chunks = normalized.split('/').filter(Boolean)
  return chunks.at(-1) ?? trimmed
}

function getDesktopBridge() {
  const bridge = window.whatsapprustV2
  if (!bridge) throw new Error('Bridge не инициализирован.')
  return bridge
}

// ===== COMPONENTS =====

function AccountItem({ 
  account, 
  isActive, 
  onClick 
}: { 
  account: AccountSummary
  isActive: boolean
  onClick: () => void 
}) {
  return (
    <button
      className={`account-tile ${isActive ? 'active' : ''}`}
      onClick={onClick}
    >
      <div className="avatar" style={{ background: getAvatarGradient(account.id) }}>
        {getInitials(account.displayName)}
      </div>
      <div className="account-copy">
        <strong className="account-title">{account.displayName}</strong>
        <div className="account-secondary">
          <span className="account-subtitle">{account.phone}</span>
          <span className={`account-presence ${statusClass(account.status)}`}>
            {statusLabel(account.status)}
          </span>
        </div>
      </div>
    </button>
  )
}

function EmptyState({ message }: { message: string }) {
  return (
    <div className="empty-state">
      <p>{message}</p>
    </div>
  )
}

function FormField({ 
  label, 
  children, 
  className = '' 
}: { 
  label: string
  children: React.ReactNode
  className?: string
}) {
  return (
    <label className={`field-block ${className}`}>
      <span className="field-label">{label}</span>
      {children}
    </label>
  )
}

function CheckboxField({
  checked,
  onChange,
  title,
  description,
  avatar
}: {
  checked: boolean
  onChange: () => void
  title: string
  description?: string
  avatar?: React.ReactNode
}) {
  return (
    <label className={`checkbox-row ${checked ? 'checked' : ''} ${avatar ? 'account-checkbox' : ''}`}>
      <input
        className="checkbox-input"
        type="checkbox"
        checked={checked}
        onChange={onChange}
      />
      {avatar}
      <div className="checkbox-copy">
        <strong className="checkbox-title">{title}</strong>
        {description && <span className="checkbox-description">{description}</span>}
      </div>
    </label>
  )
}

// ===== MAIN APP =====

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
      nextSnapshot.accounts.find((a) => a.id === preferredAccountId) ??
      nextSnapshot.accounts[0] ?? null
    const nextAccountId = resolvedAccount?.id ?? null
    setSelectedAccountId(nextAccountId)

    const preferredChatId = selectedChatIdRef.current
    const resolvedChat =
      resolvedAccount?.chats.find((c) => c.id === preferredChatId) ??
      resolvedAccount?.chats[0] ?? null
    setSelectedChatId(resolvedChat?.id ?? null)
  }

  const refreshSnapshot = async (options?: { showBusy?: boolean }) => {
    if (refreshInFlightRef.current) return
    refreshInFlightRef.current = true
    const showBusy = options?.showBusy ?? false
    if (showBusy) setIsRefreshing(true)

    try {
      const bridge = getDesktopBridge()
      const nextSnapshot = await bridge.getDashboardSnapshot()
      applySnapshot(nextSnapshot)
      setErrorMessage(null)
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Не удалось загрузить данные.')
    } finally {
      refreshInFlightRef.current = false
      if (showBusy) setIsRefreshing(false)
    }
  }

  const readPairingSnapshot = async (slotId: string) => {
    const next = await getDesktopBridge().getPairingSnapshot(slotId)
    setPairingSnapshot(next)
    setPairingBusy(next?.connection !== 'open')
    return next
  }

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      await refreshSnapshot()
      if (cancelled) return
    }
    void load()
    return () => { cancelled = true }
  }, [])

  const refresh = async () => {
    await refreshSnapshot({ showBusy: true })
  }

  const sendCurrentMessage = async () => {
    if (!selectedAccount || !selectedChat) {
      setComposerStatus('Выберите аккаунт и чат.')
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
        const reason = result.error ?? result.skippedReason ?? 'Не удалось отправить.'
        throw new Error(reason)
      }
      setComposerText('')
      setComposerStatus('Отправлено.')
      await refresh()
    } catch (error) {
      setComposerStatus(error instanceof Error ? error.message : 'Ошибка отправки.')
    } finally {
      setComposerBusy(false)
    }
  }

  const runNumberCheck = async () => {
    if (!selectedAccount) {
      setCheckerStatus('Выберите аккаунт.')
      return
    }
    if (selectedAccount.source !== 'v2-runtime') {
      setCheckerStatus('Для этого аккаунта проверка недоступна.')
      return
    }
    const numbers = checkerInput
      .split(/[\n,;]+/g)
      .map((v) => v.trim())
      .filter(Boolean)
    if (numbers.length === 0) {
      setCheckerStatus('Добавьте хотя бы один номер.')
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
        const found = result.results.filter((i) => i.exists).length
        setCheckerStatus(`Найдено: ${found} из ${result.count}`)
      } else if (result.status === 'skipped') {
        setCheckerStatus(result.skippedReason ?? 'Проверка пропущена.')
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
    setBroadcastDraft((curr) => ({
      ...curr,
      selectedAccountIds: curr.selectedAccountIds.includes(accountId)
        ? curr.selectedAccountIds.filter((id) => id !== accountId)
        : [...curr.selectedAccountIds, accountId],
    }))
  }

  const updateBroadcastDraft = <K extends keyof BroadcastDraftState>(
    key: K,
    value: BroadcastDraftState[K]
  ) => {
    setBroadcastDraft((curr) => ({ ...curr, [key]: value }))
  }

  const toggleWarmupAccount = (accountId: string) => {
    setWarmupDraft((curr) => ({
      ...curr,
      selectedAccountIds: curr.selectedAccountIds.includes(accountId)
        ? curr.selectedAccountIds.filter((id) => id !== accountId)
        : [...curr.selectedAccountIds, accountId],
    }))
  }

  const updateWarmupDraft = <K extends keyof WarmupDraftState>(
    key: K,
    value: WarmupDraftState[K]
  ) => {
    setWarmupDraft((curr) => ({ ...curr, [key]: value }))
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
    if (!pairingMode || pairingLaunch || pairingBusy) return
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
          setPairingError(error instanceof Error ? error.message : 'Ошибка подключения.')
          setPairingBusy(false)
        }
      }
    }

    void start()
    return () => { cancelled = true }
  }, [pairingMode, pairingLaunch, pairingBusy, pairingOptions])

  useEffect(() => {
    if (!pairingLaunch?.slotId) return
    let cancelled = false
    const timer = setInterval(() => {
      void (async () => {
        try {
          const next = await getDesktopBridge().getPairingSnapshot(pairingLaunch.slotId)
          if (cancelled) return
          setPairingSnapshot(next)
          setPairingBusy(next?.connection !== 'open')
          if (next?.connection === 'open') {
            await refresh()
            if (pairingMode?.kind === 'relink') {
              setSelectedAccountId(pairingMode.account.id)
            }
            setTimeout(() => {
              if (!cancelled) closePairing()
            }, 700)
          }
        } catch (error) {
          if (!cancelled) {
            setPairingError(error instanceof Error ? error.message : 'Ошибка обновления.')
          }
        }
      })()
    }, 1000)
    return () => { cancelled = true; clearInterval(timer) }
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
      color: { dark: '#1a1d21', light: '#ffffff' },
      width: 200
    }).then((svg) => {
      if (!cancelled) setPairingQrMarkup(svg)
    }).catch((error) => {
      if (!cancelled) setPairingError(error instanceof Error ? error.message : 'Ошибка QR.')
    })
    return () => { cancelled = true }
  }, [pairingSnapshot?.qrPayload])

  const pairingQrImageUrl = useMemo(() => {
    return pairingSnapshot?.qrPngDataUrl ?? null
  }, [pairingSnapshot?.qrPngDataUrl])

  // Derived state
  const selectedAccount = snapshot?.accounts.find((a) => a.id === selectedAccountId) ?? snapshot?.accounts[0] ?? null
  const normalizedSearch = chatSearchQuery.trim().toLowerCase()
  const visibleChats = selectedAccount
    ? selectedAccount.chats.filter((c) => {
        if (!normalizedSearch) return true
        const haystack = `${c.title} ${c.preview} ${c.metaLabel}`.toLowerCase()
        return haystack.includes(normalizedSearch)
      })
    : []
  const selectedChat = visibleChats.find((c) => c.id === selectedChatId) ?? visibleChats[0] ?? null
  const canSendInSelectedChat = Boolean(
    selectedAccount &&
    selectedChat &&
    selectedAccount.source === 'v2-runtime' &&
    selectedChat.id.includes('@')
  )

  const connectedAccounts = snapshot?.counts.connected ?? 0
  const totalAccounts = snapshot?.counts.total ?? 0
  const countdownSeconds = pairingSnapshot?.qrExpiresAtMs != null
    ? Math.max(0, Math.ceil((pairingSnapshot.qrExpiresAtMs - Date.now()) / 1000))
    : 0
  const progressWidth = pairingSnapshot?.qrExpiresInMs && countdownSeconds
    ? Math.max(0, Math.min(100, Math.round((countdownSeconds * 100) / Math.ceil(pairingSnapshot.qrExpiresInMs / 1000))))
    : 0

  const selectedBroadcastAccounts = (snapshot?.accounts ?? []).filter((a) =>
    broadcastDraft.selectedAccountIds.includes(a.id)
  )
  const selectedWarmupAccounts = (snapshot?.accounts ?? []).filter((a) =>
    warmupDraft.selectedAccountIds.includes(a.id)
  )

  const checkerFoundCount = checkerResult?.results.filter((i) => i.exists).length ?? 0
  const checkerMissingCount = checkerResult?.results.filter((i) => !i.exists).length ?? 0

  useEffect(() => {
    if (!selectedAccount) {
      setSelectedChatId(null)
      return
    }
    const stillExists = selectedAccount.chats.some((c) => c.id === selectedChatId)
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
    if (!selectedAccount) return
    setBroadcastDraft((curr) => {
      if (curr.selectedAccountIds.length > 0) return curr
      return { ...curr, selectedAccountIds: [selectedAccount.id] }
    })
  }, [selectedAccount?.id])

  useEffect(() => {
    if (!selectedAccount) return
    setWarmupDraft((curr) => {
      if (curr.selectedAccountIds.length > 0) return curr
      return { ...curr, selectedAccountIds: [selectedAccount.id] }
    })
  }, [selectedAccount?.id])

  useEffect(() => {
    const timer = setInterval(() => {
      void refreshSnapshot()
    }, 2000)
    return () => clearInterval(timer)
  }, [])

  return (
    <div className="app-root">
      <div className="app-scene">
        <div className="app-frame">
          <div className="desktop-shell">
            {/* Sidebar */}
            <aside className="accounts-sidebar">
              <div className="sidebar-brand">
                <p className="eyebrow">WhatsApp Manager</p>
                <div className="sidebar-headline">
                  <h1 className="sidebar-title">Аккаунты</h1>
                  <span className="count-pill">{totalAccounts}</span>
                </div>
              </div>

              <div className="accounts-stack">
                {snapshot?.accounts.map((account) => (
                  <AccountItem
                    key={account.id}
                    account={account}
                    isActive={account.id === selectedAccount?.id}
                    onClick={() => {
                      setSelectedAccountId(account.id)
                      setSelectedChatId(account.chats[0]?.id ?? null)
                    }}
                  />
                ))}
              </div>

              <div className="accounts-actions">
                <button className="add-account-button" onClick={openAddAccount}>
                  Добавить аккаунт
                </button>
                {selectedAccount && (
                  <button
                    className="secondary-button sidebar-secondary-button"
                    disabled={!isManageableAccount(selectedAccount)}
                    onClick={() => openRelink(selectedAccount)}
                  >
                    Перепривязать
                  </button>
                )}
              </div>
            </aside>

            {/* Top bar */}
            <header className="top-status-bar">
              <div className="top-status-copy">
                <div className="top-status-identity">
                  <div 
                    className="avatar" 
                    style={{ background: selectedAccount ? getAvatarGradient(selectedAccount.id) : '#e5e7eb' }}
                  >
                    {selectedAccount ? getInitials(selectedAccount.displayName) : '?'}
                  </div>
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
                  <button 
                    className="refresh-button" 
                    onClick={() => void refresh()} 
                    disabled={isRefreshing}
                  >
                    {isRefreshing ? 'Обновление...' : 'Обновить'}
                  </button>
                </div>
              </div>
            </header>

            {/* Navigation tabs */}
            <nav className="workspace-switch">
              {snapshot?.tabs.map((tab) => (
                <button
                  key={tab.id}
                  className={`workspace-tab ${tab.id === activeTab ? 'active' : ''}`}
                  onClick={() => setActiveTab(tab.id)}
                >
                  <span className="workspace-tab-title">{tabLabels[tab.id]}</span>
                </button>
              ))}
            </nav>

            {/* ===== ACCOUNTS TAB ===== */}
            {activeTab === 'accounts' && (
              <section className="accounts-main-panel">
                {errorMessage && (
                  <div className="settings-card">
                    <div className="settings-card-head">
                      <h3>Ошибка загрузки</h3>
                      <p>{errorMessage}</p>
                    </div>
                  </div>
                )}

                <div className="settings-card">
                  <div className="settings-card-head">
                    <h3>Информация об аккаунте</h3>
                    <p>Детали выбранного аккаунта и его статус подключения.</p>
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
                        <strong>{statusLabel(selectedAccount.status)}</strong>
                      </div>
                    </div>
                  ) : (
                    <EmptyState message="Выберите аккаунт из списка слева" />
                  )}
                </div>
              </section>
            )}

            {/* ===== DIALOGS TAB ===== */}
            {activeTab === 'dialogs' && (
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

                      <div className="search-box">
                        <input
                          className="search-input"
                          type="text"
                          value={chatSearchQuery}
                          placeholder="Поиск..."
                          onChange={(e) => setChatSearchQuery(e.target.value)}
                        />
                      </div>

                      <div className="chat-list">
                        {visibleChats.length === 0 ? (
                          <div className="search-empty">Ничего не найдено</div>
                        ) : (
                          visibleChats.map((chat) => (
                            <button
                              key={chat.id}
                              className={`chat-row ${chat.id === selectedChat?.id ? 'active' : ''}`}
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
                                <p className="chat-preview">{chat.preview}</p>
                              </div>
                              {chat.unreadCount > 0 && (
                                <div className="chat-side">
                                  <span className="count-pill">{chat.unreadCount}</span>
                                </div>
                              )}
                            </button>
                          ))
                        )}
                      </div>
                    </>
                  ) : (
                    <EmptyState message="Выберите аккаунт" />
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
                      </div>

                      <div className="messages-scroll">
                        <div className="day-divider">
                          <span>Сегодня</span>
                        </div>
                        {selectedChat.messages.map((message) => (
                          <article
                            key={message.id}
                            className={`message-row ${message.fromMe ? 'mine' : ''}`}
                          >
                            <div className={`message-bubble ${message.fromMe ? 'mine' : ''}`}>
                              {message.author && <p className="message-author">{message.author}</p>}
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
                          placeholder={canSendInSelectedChat ? 'Введите сообщение...' : 'Отправка недоступна'}
                          disabled={composerBusy || !canSendInSelectedChat}
                          onChange={(e) => setComposerText(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && !e.shiftKey && canSendInSelectedChat) {
                              e.preventDefault()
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
                      {composerStatus && <p className="composer-status">{composerStatus}</p>}
                    </>
                  ) : (
                    <EmptyState message="Выберите чат" />
                  )}
                </section>
              </>
            )}

            {/* ===== BROADCAST TAB ===== */}
            {activeTab === 'broadcast' && (
              <section className="accounts-main-panel">
                <div className="broadcast-panel">
                  <div className="broadcast-intro-card">
                    <h2 className="section-title">Рассылка</h2>
                    <p className="section-subtitle">
                      Массовая отправка сообщений по списку номеров
                    </p>
                    {broadcastDraft.draftStatus && (
                      <p className="broadcast-draft-status">{broadcastDraft.draftStatus}</p>
                    )}
                  </div>

                  {/* Step 1: Accounts */}
                  <div className="settings-card">
                    <div className="settings-card-head">
                      <h3>Аккаунты</h3>
                      <p>Выберите аккаунты для рассылки</p>
                    </div>

                    <FormField label="Название рассылки" className="span-two">
                      <input
                        className="settings-input"
                        type="text"
                        value={broadcastDraft.campaignName}
                        placeholder="Например: Акция декабрь"
                        onChange={(e) => updateBroadcastDraft('campaignName', e.target.value)}
                      />
                    </FormField>

                    {snapshot?.accounts.length ? (
                      <div className="checkbox-list">
                        {snapshot.accounts.map((account) => (
                          <CheckboxField
                            key={account.id}
                            checked={broadcastDraft.selectedAccountIds.includes(account.id)}
                            onChange={() => toggleBroadcastAccount(account.id)}
                            title={account.displayName}
                            description={account.phone}
                            avatar={
                              <div className="avatar" style={{ background: getAvatarGradient(account.id) }}>
                                {getInitials(account.displayName)}
                              </div>
                            }
                          />
                        ))}
                      </div>
                    ) : (
                      <div className="summary-note">Нет аккаунтов</div>
                    )}
                  </div>

                  {/* Step 2: Recipients */}
                  <div className="settings-card">
                    <div className="settings-card-head">
                      <h3>Получатели</h3>
                      <p>Файл с номерами телефонов</p>
                    </div>

                    <div className="settings-grid two-columns">
                      <FormField label="Путь к файлу" className="span-two">
                        <input
                          className="settings-input"
                          type="text"
                          value={broadcastDraft.recipientsFilePath}
                          placeholder="/path/to/numbers.txt"
                          onChange={(e) => updateBroadcastDraft('recipientsFilePath', e.target.value)}
                        />
                      </FormField>
                    </div>

                    <div className="checkbox-list">
                      <CheckboxField
                        checked={broadcastDraft.markProcessedNumbers}
                        onChange={() => updateBroadcastDraft('markProcessedNumbers', !broadcastDraft.markProcessedNumbers)}
                        title="Помечать обработанные"
                        description="Номера будут отмечены после отправки"
                      />
                    </div>
                  </div>

                  {/* Step 3: Message */}
                  <div className="settings-card">
                    <div className="settings-card-head">
                      <h3>Сообщение</h3>
                      <p>Текст и параметры рандомизации</p>
                    </div>

                    <div className="settings-grid two-columns">
                      <FormField label="Мин. слов">
                        <input
                          className="settings-input"
                          type="text"
                          value={broadcastDraft.minimumWords}
                          onChange={(e) => updateBroadcastDraft('minimumWords', e.target.value)}
                        />
                      </FormField>
                      <FormField label="Сообщений на номер">
                        <input
                          className="settings-input"
                          type="text"
                          value={broadcastDraft.messagesPerNumber}
                          onChange={(e) => updateBroadcastDraft('messagesPerNumber', e.target.value)}
                        />
                      </FormField>
                      <FormField label="Текст сообщения" className="span-two">
                        <textarea
                          className="settings-textarea"
                          value={broadcastDraft.spintaxTemplate}
                          placeholder="Введите текст или шаблон спинтакса..."
                          onChange={(e) => updateBroadcastDraft('spintaxTemplate', e.target.value)}
                        />
                      </FormField>
                    </div>

                    <div className="checkbox-list">
                      <CheckboxField
                        checked={broadcastDraft.useSpintax}
                        onChange={() => updateBroadcastDraft('useSpintax', !broadcastDraft.useSpintax)}
                        title="Спинтакс"
                        description="Использовать вариации {текст|текст}"
                      />
                      <CheckboxField
                        checked={broadcastDraft.ensureUniqueMessages}
                        onChange={() => updateBroadcastDraft('ensureUniqueMessages', !broadcastDraft.ensureUniqueMessages)}
                        title="Уникальные сообщения"
                        description="Каждое сообщение будет отличаться"
                      />
                    </div>
                  </div>

                  {/* Step 4: Timing */}
                  <div className="settings-card">
                    <div className="settings-card-head">
                      <h3>Темп отправки</h3>
                      <p>Задержки и интервалы между сообщениями</p>
                    </div>

                    <div className="settings-grid three-columns">
                      <FormField label="Набор от, сек">
                        <input
                          className="settings-input"
                          type="text"
                          value={broadcastDraft.typingMinSec}
                          onChange={(e) => updateBroadcastDraft('typingMinSec', e.target.value)}
                        />
                      </FormField>
                      <FormField label="Набор до, сек">
                        <input
                          className="settings-input"
                          type="text"
                          value={broadcastDraft.typingMaxSec}
                          onChange={(e) => updateBroadcastDraft('typingMaxSec', e.target.value)}
                        />
                      </FormField>
                      <FormField label="Интервал от, сек">
                        <input
                          className="settings-input"
                          type="text"
                          value={broadcastDraft.intervalMinSec}
                          onChange={(e) => updateBroadcastDraft('intervalMinSec', e.target.value)}
                        />
                      </FormField>
                      <FormField label="Интервал до, сек">
                        <input
                          className="settings-input"
                          type="text"
                          value={broadcastDraft.intervalMaxSec}
                          onChange={(e) => updateBroadcastDraft('intervalMaxSec', e.target.value)}
                        />
                      </FormField>
                      <FormField label="Повторы">
                        <input
                          className="settings-input"
                          type="text"
                          value={broadcastDraft.retryAttempts}
                          onChange={(e) => updateBroadcastDraft('retryAttempts', e.target.value)}
                        />
                      </FormField>
                      <FormField label="Стоп после ошибок">
                        <input
                          className="settings-input"
                          type="text"
                          value={broadcastDraft.stopAfterErrors}
                          onChange={(e) => updateBroadcastDraft('stopAfterErrors', e.target.value)}
                        />
                      </FormField>
                    </div>
                  </div>

                  {/* Step 5: Run */}
                  <div className="settings-card">
                    <div className="settings-card-head">
                      <h3>Запуск</h3>
                    </div>

                    <div className="summary-stack compact-summary">
                      <div className="summary-row">
                        <span>Аккаунты</span>
                        <strong>{selectedBroadcastAccounts.length}</strong>
                      </div>
                      <div className="summary-row">
                        <span>Файл</span>
                        <strong>{shortPath(broadcastDraft.recipientsFilePath)}</strong>
                      </div>
                      <div className="summary-row">
                        <span>Сообщений на номер</span>
                        <strong>{broadcastDraft.messagesPerNumber}</strong>
                      </div>
                    </div>

                    <div className="broadcast-run-controls">
                      <button
                        className="primary-run-button"
                        onClick={() => updateBroadcastDraft('draftStatus', 'Запуск рассылки в разработке')}
                      >
                        Запустить рассылку
                      </button>
                      <div className="broadcast-run-secondary-actions">
                        <button className="secondary-button" disabled>Пауза</button>
                        <button className="danger-button" disabled>Стоп</button>
                      </div>
                    </div>
                  </div>
                </div>
              </section>
            )}

            {/* ===== WARMUP TAB ===== */}
            {activeTab === 'warmup' && (
              <section className="accounts-main-panel">
                <div className="broadcast-panel">
                  <div className="broadcast-intro-card">
                    <h2 className="section-title">Прогрев</h2>
                    <p className="section-subtitle">
                      Короткие сообщения для мягкого прогрева аккаунтов
                    </p>
                    {warmupDraft.draftStatus && (
                      <p className="broadcast-draft-status">{warmupDraft.draftStatus}</p>
                    )}
                  </div>

                  <div className="settings-card">
                    <div className="settings-card-head">
                      <h3>Аккаунты</h3>
                      <p>Выберите аккаунты для прогрева</p>
                    </div>

                    <FormField label="Название">
                      <input
                        className="settings-input"
                        type="text"
                        value={warmupDraft.campaignName}
                        placeholder="Прогрев новых аккаунтов"
                        onChange={(e) => updateWarmupDraft('campaignName', e.target.value)}
                      />
                    </FormField>

                    {snapshot?.accounts.length ? (
                      <div className="checkbox-list">
                        {snapshot.accounts.map((account) => (
                          <CheckboxField
                            key={account.id}
                            checked={warmupDraft.selectedAccountIds.includes(account.id)}
                            onChange={() => toggleWarmupAccount(account.id)}
                            title={account.displayName}
                            description={account.phone}
                            avatar={
                              <div className="avatar" style={{ background: getAvatarGradient(account.id) }}>
                                {getInitials(account.displayName)}
                              </div>
                            }
                          />
                        ))}
                      </div>
                    ) : (
                      <div className="summary-note">Нет аккаунтов</div>
                    )}
                  </div>

                  <div className="settings-card">
                    <div className="settings-card-head">
                      <h3>Получатели</h3>
                    </div>

                    <FormField label="Файл с номерами">
                      <input
                        className="settings-input"
                        type="text"
                        value={warmupDraft.recipientsFilePath}
                        placeholder="/path/to/numbers.txt"
                        onChange={(e) => updateWarmupDraft('recipientsFilePath', e.target.value)}
                      />
                    </FormField>

                    <div className="checkbox-list">
                      <CheckboxField
                        checked={warmupDraft.markProcessedNumbers}
                        onChange={() => updateWarmupDraft('markProcessedNumbers', !warmupDraft.markProcessedNumbers)}
                        title="Помечать обработанные"
                      />
                    </div>
                  </div>

                  <div className="settings-card">
                    <div className="settings-card-head">
                      <h3>Настройки</h3>
                    </div>

                    <div className="settings-grid three-columns">
                      <FormField label="Сообщений">
                        <input
                          className="settings-input"
                          type="text"
                          value={warmupDraft.messagesPerNumber}
                          onChange={(e) => updateWarmupDraft('messagesPerNumber', e.target.value)}
                        />
                      </FormField>
                      <FormField label="Интервал от">
                        <input
                          className="settings-input"
                          type="text"
                          value={warmupDraft.intervalMinSec}
                          onChange={(e) => updateWarmupDraft('intervalMinSec', e.target.value)}
                        />
                      </FormField>
                      <FormField label="Интервал до">
                        <input
                          className="settings-input"
                          type="text"
                          value={warmupDraft.intervalMaxSec}
                          onChange={(e) => updateWarmupDraft('intervalMaxSec', e.target.value)}
                        />
                      </FormField>
                    </div>
                  </div>

                  <div className="settings-card">
                    <div className="summary-stack compact-summary">
                      <div className="summary-row">
                        <span>Аккаунты</span>
                        <strong>{selectedWarmupAccounts.length}</strong>
                      </div>
                      <div className="summary-row">
                        <span>Файл</span>
                        <strong>{shortPath(warmupDraft.recipientsFilePath)}</strong>
                      </div>
                    </div>

                    <div className="broadcast-run-controls">
                      <button
                        className="primary-run-button"
                        onClick={() => updateWarmupDraft('draftStatus', 'Запуск прогрева в разработке')}
                      >
                        Запустить прогрев
                      </button>
                      <div className="broadcast-run-secondary-actions">
                        <button className="secondary-button" disabled>Пауза</button>
                        <button className="danger-button" disabled>Стоп</button>
                      </div>
                    </div>
                  </div>
                </div>
              </section>
            )}

            {/* ===== CHECKER TAB ===== */}
            {activeTab === 'checker' && (
              <section className="accounts-main-panel">
                {selectedAccount ? (
                  <div className="checker-grid">
                    <div className="settings-card">
                      <div className="section-header">
                        <div>
                          <h3 className="section-title">Проверка номеров</h3>
                          <p className="section-subtitle">{selectedAccount.displayName}</p>
                        </div>
                      </div>

                      <textarea
                        className="composer-input checker-input"
                        value={checkerInput}
                        placeholder="Каждый номер с новой строки..."
                        disabled={checkerBusy || selectedAccount.source !== 'v2-runtime'}
                        onChange={(e) => setCheckerInput(e.target.value)}
                      />

                      <div className="checker-actions">
                        <button
                          className="primary-run-button"
                          disabled={checkerBusy || selectedAccount.source !== 'v2-runtime'}
                          onClick={() => void runNumberCheck()}
                        >
                          {checkerBusy ? 'Проверка...' : 'Проверить'}
                        </button>
                      </div>

                      {checkerStatus && <p className="composer-status">{checkerStatus}</p>}
                    </div>

                    <div className="settings-card">
                      <div className="section-header">
                        <div>
                          <h3 className="section-title">Результаты</h3>
                        </div>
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

                      {checkerResult?.results.length ? (
                        <div className="checker-results">
                          {checkerResult.results.map((item) => (
                            <div key={`${item.digits}:${item.queriedJid}`} className="checker-result-row">
                              <div className="checker-result-copy">
                                <strong className="checker-result-number">{item.input}</strong>
                                <p className="checker-result-meta">
                                  {item.exists ? 'WhatsApp' : 'Не найден'}
                                </p>
                              </div>
                              <span className={`count-pill ${item.exists ? '' : 'soft'}`}>
                                {item.exists ? 'Да' : 'Нет'}
                              </span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="search-empty">Результаты появятся здесь</div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="settings-card">
                    <EmptyState message="Выберите аккаунт для проверки" />
                  </div>
                )}
              </section>
            )}

            {/* ===== HISTORY TAB ===== */}
            {activeTab === 'history' && (
              <section className="accounts-main-panel">
                <div className="settings-card">
                  <div className="settings-card-head">
                    <h3>История запусков</h3>
                    <p>История рассылок и прогревов будет отображаться здесь.</p>
                  </div>
                  <EmptyState message="История пока пуста" />
                </div>
              </section>
            )}
          </div>
        </div>
      </div>

      {/* ===== PAIRING MODAL ===== */}
      {pairingMode && (
        <div className="modal-backdrop" onClick={closePairing}>
          <section className="add-account-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <p className="eyebrow">Подключение</p>
                <h2 className="modal-title">
                  {pairingMode.kind === 'add' ? 'Добавить аккаунт' : 'Перепривязать'}
                </h2>
                <p className="modal-subtitle">
                  {pairingMode.kind === 'add'
                    ? 'Сканируйте QR-код в WhatsApp'
                    : `Перепривязка ${pairingMode.account.displayName}`}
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
                    <img className="qr-image" src={pairingQrImageUrl} alt="QR" />
                  </div>
                ) : pairingQrMarkup ? (
                  <div className="qr-frame" dangerouslySetInnerHTML={{ __html: pairingQrMarkup }} />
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
                    <strong>{pairingSnapshot?.statusText ?? 'Ожидание'}</strong>
                  </div>
                </div>
              </div>

              <div className="qr-side">
                <div className="settings-card">
                  <div className="settings-card-head">
                    <h3>Прокси</h3>
                    <p>Необязательно</p>
                  </div>
                  <input
                    className="settings-input"
                    type="text"
                    placeholder="http://user:pass@host:port"
                    value={pairingOptions.proxyUrl ?? ''}
                    disabled={Boolean(pairingLaunch)}
                    onChange={(e) => setPairingOptions({ ...pairingOptions, proxyUrl: e.target.value })}
                  />
                </div>

                <div className="timer-card">
                  <p className="timer-label">Истекает через</p>
                  <div className="timer-value">
                    {countdownSeconds}
                    <span>с</span>
                  </div>
                  <div className="timer-progress-track">
                    <div className="timer-progress-fill" style={{ width: `${progressWidth}%` }} />
                  </div>
                  <p className="timer-caption">Обновляется автоматически</p>
                </div>

                <div className="modal-notes">
                  <p className="modal-note-title">Инструкция</p>
                  <p className="modal-note-text">
                    Откройте WhatsApp на телефоне, перейдите в Настройки и Связанные устройства, затем сканируйте QR-код.
                  </p>
                  {pairingError && <p className="qr-placeholder-copy error">{pairingError}</p>}
                </div>

                <div className="modal-actions">
                  <button
                    className="secondary-button"
                    onClick={() => pairingLaunch?.slotId && void readPairingSnapshot(pairingLaunch.slotId)}
                  >
                    Обновить статус
                  </button>
                </div>
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  )
}
