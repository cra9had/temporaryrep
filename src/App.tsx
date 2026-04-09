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
    campaignName: 'Прогрев WhatsApp',
    selectedAccountIds: [],
    recipientsFilePath: '',
    markProcessedNumbers: true,
    spintaxTemplate:
      '{Здравствуйте|Добрый день|Привет}! {Подготовил|Собрал|Оставил} для вас {несколько вариантов|новое предложение|короткую информацию}. {Если интересно, отвечу подробнее|Если актуально, пришлю детали следующим сообщением|Если удобно, могу отправить подробности}.',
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
    mixRuEnLetters: true,
    ensureUniqueMessages: true,
    draftStatus: 'Пока переносим UI и состояние. Боевой запуск следующим этапом.',
  }
}

function createWarmupDraft(): WarmupDraftState {
  return {
    campaignName: 'Прогрев WhatsApp',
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
    draftStatus: 'Короткие сообщения для прогрева генерируются автоматически. Боевой запуск перенесём следующим шагом.',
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
    'linear-gradient(135deg, #5c7abf, #88b1e8)',
    'linear-gradient(135deg, #5f9877, #8bc79f)',
    'linear-gradient(135deg, #88649f, #c69fe0)',
    'linear-gradient(135deg, #8e7363, #ccb09d)'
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
      setErrorMessage(error instanceof Error ? error.message : 'Не удалось загрузить dashboard.')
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
      setComposerStatus('Сначала выбери аккаунт и чат.')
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
    setComposerStatus('Отправляем сообщение...')

    try {
      const result: SendMessageResult = await getDesktopBridge().sendMessage({
        accountId: selectedAccount.id,
        chatJid: selectedChat.id,
        text,
      })

      if (result.status !== 'sent') {
        const reason =
          result.error ??
          (result.skippedReason ? `Отправка пропущена: ${result.skippedReason}` : 'Сообщение не отправлено.')
        throw new Error(reason)
      }

      setComposerText('')
      setComposerStatus('Сообщение отправлено.')
      await refresh()
    } catch (error) {
      setComposerStatus(error instanceof Error ? error.message : 'Не удалось отправить сообщение.')
    } finally {
      setComposerBusy(false)
    }
  }

  const runNumberCheck = async () => {
    if (!selectedAccount) {
      setCheckerStatus('Сначала выбери аккаунт слева.')
      return
    }

    if (selectedAccount.source !== 'v2-runtime') {
      setCheckerStatus('Для этого аккаунта проверка недоступна.')
      return
    }

    const numbers = checkerInput
      .split(/[\n,;]+/g)
      .map((value) => value.trim())
      .filter(Boolean)

    if (numbers.length === 0) {
      setCheckerStatus('Добавь хотя бы один номер для проверки.')
      return
    }

    setCheckerBusy(true)
    setCheckerStatus('Проверяем номера...')

    try {
      const result = await getDesktopBridge().runNumberCheck({
        accountId: selectedAccount.id,
        numbers,
      })

      setCheckerResult(result)

      if (result.status === 'ok') {
        const foundCount = result.results.filter((item) => item.exists).length
        setCheckerStatus(`Проверка завершена. Найдено: ${foundCount} из ${result.count}.`)
      } else if (result.status === 'skipped') {
        setCheckerStatus(
          result.skippedReason ? `Проверка пропущена: ${result.skippedReason}` : 'Проверка была пропущена.',
        )
      } else {
        setCheckerStatus(result.error ?? 'Проверка завершилась с ошибкой.')
      }
    } catch (error) {
      setCheckerStatus(error instanceof Error ? error.message : 'Не удалось выполнить проверку.')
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
              error instanceof Error ? error.message : 'Не удалось обновить состояние подключения.',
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
        dark: '#111111',
        light: '#ffffff'
      },
      width: 320
    })
      .then((svg) => {
        if (!cancelled) {
          setPairingQrMarkup(svg)
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setPairingError(error instanceof Error ? error.message : 'Не удалось отрисовать QR.')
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
  const activeTabDescription =
    snapshot?.tabs.find((tab) => tab.id === activeTab)?.description ?? ''
  const accountAvatarText = selectedAccount ? initialsForAccount(selectedAccount.displayName) : 'WA'
  const accountAvatarColor = selectedAccount
    ? avatarGradientForAccount(selectedAccount.id)
    : 'linear-gradient(135deg, #dbe8df, #bfd3c3)'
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
  const selectedBroadcastAccountsLabel =
    selectedBroadcastAccounts.length === 0
      ? 'Не выбраны'
      : selectedBroadcastAccounts.length <= 2
        ? selectedBroadcastAccounts.map((account) => account.displayName).join(', ')
        : `${selectedBroadcastAccounts
            .slice(0, 2)
            .map((account) => account.displayName)
            .join(', ')}, и ещё ${selectedBroadcastAccounts.length - 2}`;
  const selectedWarmupAccountsLabel =
    selectedWarmupAccounts.length === 0
      ? 'Не выбраны'
      : selectedWarmupAccounts.length <= 2
        ? selectedWarmupAccounts.map((account) => account.displayName).join(', ')
        : `${selectedWarmupAccounts
            .slice(0, 2)
            .map((account) => account.displayName)
            .join(', ')}, и ещё ${selectedWarmupAccounts.length - 2}`;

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
        <div className="scene-glow scene-glow-left" />
        <div className="scene-glow scene-glow-right" />
        <div className="scene-glow scene-glow-bottom" />

        <div className="app-frame">
          <div className="desktop-shell">
            <aside className="accounts-sidebar surface">
              <div className="sidebar-brand">
                <p className="eyebrow">WhatsappRust</p>
                <div className="sidebar-headline">
                  <h1 className="sidebar-title">Аккаунты</h1>
                  <span className="count-pill soft">{totalAccounts}</span>
                </div>
                <p className="sidebar-note">Подключенные аккаунты и их статус.</p>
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

                    <div className="account-meta">
                      <span className={`mini-status ${toneClassForStatus(account.status)}`} />
                    </div>
                  </button>
                ))}
              </div>

              <div className="accounts-actions">
                <button className="add-account-button" onClick={openAddAccount}>
                  <span>Добавить аккаунт</span>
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

            <header className="top-status-bar surface">
              <div className="top-status-copy">
                <div className="top-status-identity">
                  <div className="avatar large topbar-avatar" style={{ background: accountAvatarColor }}>
                    {accountAvatarText}
                  </div>
                  <div>
                    <p className="eyebrow">Текущий аккаунт</p>
                    <h2 className="top-status-title">
                      {selectedAccount?.displayName ?? 'Аккаунт не выбран'}
                    </h2>
                    <p className="top-status-subtitle">{selectedAccount?.phone ?? ''}</p>
                  </div>
                </div>
              </div>

              <div className="top-status-side">
                <div className="top-status-summary">
                  <div className="top-status-summary-item">
                    <span className="top-status-summary-label">Состояние</span>
                    <strong className="top-status-summary-value">
                      {connectedAccounts > 0 ? 'Подключено' : 'Неактивно'}
                    </strong>
                  </div>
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
                  {selectedAccount ? (
                    <button
                      className="secondary-button"
                      disabled={!isManageableAccount(selectedAccount)}
                      onClick={() =>
                        void getDesktopBridge().ensureAccount(selectedAccount.id).then(() => refresh())
                      }
                    >
                      Поднять сессию
                    </button>
                  ) : null}
                </div>

                <p className="top-status-note">
                  {connectedAccounts > 0
                    ? `Подключено аккаунтов: ${connectedAccounts}`
                    : 'Активных сессий нет'}
                </p>
                <p className="top-status-note">{activeTabDescription}</p>
              </div>
            </header>

            <nav className="workspace-switch surface">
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

            {activeTab === 'accounts' ? (
              <section className="accounts-main-panel surface">
                {errorMessage ? (
                  <div className="settings-card">
                    <div className="settings-card-head">
                      <h3>Не удалось загрузить данные</h3>
                      <p>{errorMessage}</p>
                    </div>
                  </div>
                ) : null}

                <div className="settings-card">
                  <div className="settings-card-head">
                    <h3>v2: аккаунты, QR и relink</h3>
                    <p>
                      Это первый перенесённый модуль нового стека. Он уже работает через Node core и
                      `packages/wa-gateway`.
                    </p>
                  </div>

                  <div className="settings-grid two-columns">
                    <div className="value-card">
                      <span>Desktop</span>
                      <strong>{snapshot?.summary.desktop ?? 'Electron + React'}</strong>
                    </div>
                    <div className="value-card">
                      <span>Gateway</span>
                      <strong>{snapshot?.summary.gateway ?? 'Baileys workspace package'}</strong>
                    </div>
                  </div>
                </div>

                <div className="settings-card">
                  <div className="settings-card-head">
                    <h3>Выбранный аккаунт</h3>
                    <p>
                      Здесь будет рабочая зона сессии для нового Node-стека. Пока оставил только
                      базовые действия.
                    </p>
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
                      <div className="summary-row">
                        <span>Источник</span>
                        <strong>{selectedAccount.source}</strong>
                      </div>
                    </div>
                  ) : (
                    <p className="summary-note">Пока аккаунтов нет. Начни с кнопки «Добавить аккаунт».</p>
                  )}
                </div>
              </section>
      ) : null}

            {activeTab === 'dialogs' ? (
              <>
                <section className="chat-list-panel surface">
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
                          placeholder="Найти чат"
                          onChange={(event) => setChatSearchQuery(event.target.value)}
                        />
                      </label>

                      <div className="chat-list">
                        {visibleChats.length === 0 ? (
                          <div className="search-empty">По этому запросу ничего не найдено.</div>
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
                      <p>Нет выбранного аккаунта</p>
                    </div>
                  )}
                </section>

                <section className="chat-view-panel surface">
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
                            !selectedAccount
                              ? 'Сначала выбери аккаунт'
                              : !selectedChat
                                ? 'Сначала выбери чат'
                                : !canSendInSelectedChat
                                  ? 'В этот чат отправка недоступна'
                                  : 'Введите сообщение'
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
                          {composerBusy ? 'Отправляем...' : 'Отправить'}
                        </button>
                      </div>

                      {composerStatus ? (
                        <p className="composer-status">{composerStatus}</p>
                      ) : !canSendInSelectedChat ? (
                        <p className="composer-status">В служебные и пустые чаты отправка отключена.</p>
                      ) : null}
                    </>
                  ) : (
                    <div className="empty-state">
                      <p>Нет выбранного чата</p>
                    </div>
                  )}
                </section>
              </>
            ) : null}

            {activeTab === 'broadcast' ? (
              <section className="accounts-main-panel surface">
                <div className="broadcast-panel">
                  <section className="settings-card broadcast-intro-card">
                    <h2 className="section-title">Рассылка</h2>
                    <p className="section-subtitle">
                      Выбери аккаунты, файл с номерами, задай текст и темп отправки. Следующим этапом сюда
                      переедет и боевой запуск.
                    </p>
                    {broadcastDraft.draftStatus ? (
                      <p className="broadcast-draft-status">{broadcastDraft.draftStatus}</p>
                    ) : null}
                  </section>

                  <section className="settings-card">
                    <div className="settings-card-head">
                      <h3>1. Аккаунты отправки</h3>
                      <p>Отметь аккаунты, которые будут использоваться в этой рассылке.</p>
                    </div>

                    <div className="settings-grid two-columns">
                      <label className="field-block span-two">
                        <span className="field-label">Название рассылки</span>
                        <input
                          className="settings-input"
                          type="text"
                          value={broadcastDraft.campaignName}
                          placeholder="Например: Прогрев новых чатов"
                          onChange={(event) => updateBroadcastDraft('campaignName', event.target.value)}
                        />
                      </label>
                    </div>

                    <p className="broadcast-selected-note">Сейчас выбрано: {selectedBroadcastAccountsLabel}</p>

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
                        <p>Нет подключённых аккаунтов. Сначала добавь хотя бы один аккаунт слева.</p>
                      </div>
                    )}
                  </section>

                  <section className="settings-card">
                    <div className="settings-card-head">
                      <h3>2. Файл с номерами</h3>
                      <p>TXT-файл, из которого будут браться номера для отправки.</p>
                    </div>

                    <div className="settings-grid two-columns">
                      <label className="field-block span-two">
                        <span className="field-label">Путь к TXT-файлу с номерами</span>
                        <input
                          className="settings-input"
                          type="text"
                          value={broadcastDraft.recipientsFilePath}
                          placeholder="/Users/.../numbers.txt"
                          onChange={(event) => updateBroadcastDraft('recipientsFilePath', event.target.value)}
                        />
                      </label>

                      <label className="checkbox-row checked span-two">
                        <input
                          className="checkbox-input"
                          type="checkbox"
                          checked={broadcastDraft.markProcessedNumbers}
                          onChange={() =>
                            updateBroadcastDraft('markProcessedNumbers', !broadcastDraft.markProcessedNumbers)
                          }
                        />
                        <div className="checkbox-copy">
                          <strong className="checkbox-title">Помечать номер в TXT</strong>
                          <span className="checkbox-description">
                            После успешной отправки номер будет отмечен как обработанный.
                          </span>
                        </div>
                      </label>
                    </div>
                  </section>

                  <section className="settings-card">
                    <div className="settings-card-head">
                      <h3>3. Текст и рандомизация</h3>
                      <p>Шаблон сообщения и параметры вариативности текста.</p>
                    </div>

                    <div className="settings-grid two-columns">
                      <label className="field-block">
                        <span className="field-label">Минимум слов в сообщении</span>
                        <input
                          className="settings-input"
                          type="text"
                          value={broadcastDraft.minimumWords}
                          placeholder="8"
                          onChange={(event) => updateBroadcastDraft('minimumWords', event.target.value)}
                        />
                      </label>

                      <label className="field-block">
                        <span className="field-label">Сообщений на один номер</span>
                        <input
                          className="settings-input"
                          type="text"
                          value={broadcastDraft.messagesPerNumber}
                          placeholder="1"
                          onChange={(event) => updateBroadcastDraft('messagesPerNumber', event.target.value)}
                        />
                      </label>

                      <label className="field-block span-two">
                        <span className="field-label">Шаблон / спинтакс</span>
                        <textarea
                          className="settings-textarea"
                          value={broadcastDraft.spintaxTemplate}
                          placeholder="Напиши здесь текст сообщения или шаблон со спинтаксом"
                          onChange={(event) => updateBroadcastDraft('spintaxTemplate', event.target.value)}
                        />
                      </label>
                    </div>

                    <div className="checkbox-list compact-checkbox-list">
                      {[
                        ['randomFullMessages', 'Полные рандомные предложения', 'Генерировать полноценные варианты, а не короткие фразы.'],
                        ['useSpintax', 'Использовать спинтакс', 'Подставлять разные слова и фразы из шаблона.'],
                        ['mixRuEnLetters', 'Смешивать похожие русские и английские буквы', 'Небольшая вариативность написания для разных сообщений.'],
                        ['ensureUniqueMessages', 'Делать каждое сообщение уникальным', 'Не повторять одинаковый текст между отправками.'],
                      ].map(([key, title, description]) => {
                        const typedKey = key as
                          | 'randomFullMessages'
                          | 'useSpintax'
                          | 'mixRuEnLetters'
                          | 'ensureUniqueMessages'
                        const checked = broadcastDraft[typedKey]

                        return (
                          <label key={key} className={checked ? 'checkbox-row checked' : 'checkbox-row'}>
                            <input
                              className="checkbox-input"
                              type="checkbox"
                              checked={checked}
                              onChange={() => updateBroadcastDraft(typedKey, !checked)}
                            />
                            <div className="checkbox-copy">
                              <strong className="checkbox-title">{title}</strong>
                              <span className="checkbox-description">{description}</span>
                            </div>
                          </label>
                        )
                      })}
                    </div>
                  </section>

                  <section className="settings-card">
                    <div className="settings-card-head">
                      <h3>4. Темп отправки</h3>
                      <p>Имитация набора и задержки между сообщениями задаются диапазонами.</p>
                    </div>

                    <div className="settings-grid three-columns">
                      <label className="field-block">
                        <span className="field-label">Набор текста от, сек</span>
                        <input
                          className="settings-input"
                          type="text"
                          value={broadcastDraft.typingMinSec}
                          onChange={(event) => updateBroadcastDraft('typingMinSec', event.target.value)}
                        />
                      </label>
                      <label className="field-block">
                        <span className="field-label">Набор текста до, сек</span>
                        <input
                          className="settings-input"
                          type="text"
                          value={broadcastDraft.typingMaxSec}
                          onChange={(event) => updateBroadcastDraft('typingMaxSec', event.target.value)}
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
                  </section>

                  <section className="settings-card">
                    <div className="settings-card-head">
                      <h3>5. Запуск</h3>
                      <p>Здесь останутся запуск, пауза, продолжение и текущее состояние рассылки.</p>
                    </div>

                    <div className="summary-stack compact-summary">
                      <div className="summary-row">
                        <span>Аккаунты</span>
                        <strong>{selectedBroadcastAccounts.length}</strong>
                      </div>
                      <div className="summary-row">
                        <span>Номера</span>
                        <strong>{shortPath(broadcastDraft.recipientsFilePath)}</strong>
                      </div>
                      <div className="summary-row">
                        <span>Текст</span>
                        <strong>{broadcastDraft.spintaxTemplate.trim() ? 'Заполнен' : 'Не заполнен'}</strong>
                      </div>
                      <div className="summary-row">
                        <span>Сообщений на номер</span>
                        <strong>{broadcastDraft.messagesPerNumber}</strong>
                      </div>
                    </div>

                    <div className="broadcast-run-controls">
                      <button
                        className="primary-run-button"
                        type="button"
                        onClick={() =>
                          updateBroadcastDraft(
                            'draftStatus',
                            'Запуск ещё переносится в v2. На этом этапе готов уже сам экран и состояние формы.',
                          )
                        }
                      >
                        Старт
                      </button>

                      <div className="broadcast-run-secondary-actions">
                        <button className="secondary-button" type="button" disabled>
                          Пауза
                        </button>
                        <button className="secondary-button" type="button" disabled>
                          Продолжить запуск
                        </button>
                        <button className="danger-button" type="button" disabled>
                          Стоп
                        </button>
                      </div>
                    </div>
                  </section>
                </div>
              </section>
            ) : null}

            {activeTab === 'warmup' ? (
              <section className="accounts-main-panel surface">
                <div className="broadcast-panel">
                  <section className="settings-card broadcast-intro-card">
                    <h2 className="section-title">Прогрев</h2>
                    <p className="section-subtitle">
                      Короткие рандомные сообщения для мягкого прогрева WhatsApp-аккаунтов.
                    </p>
                    {warmupDraft.draftStatus ? (
                      <p className="broadcast-draft-status">{warmupDraft.draftStatus}</p>
                    ) : null}
                  </section>

                  <section className="settings-card">
                    <div className="settings-card-head">
                      <h3>1. Аккаунты прогрева</h3>
                      <p>Отметь аккаунты, которые будут отправлять короткие сообщения для прогрева.</p>
                    </div>

                    <div className="settings-grid two-columns">
                      <label className="field-block span-two">
                        <span className="field-label">Название запуска</span>
                        <input
                          className="settings-input"
                          type="text"
                          value={warmupDraft.campaignName}
                          onChange={(event) => updateWarmupDraft('campaignName', event.target.value)}
                        />
                      </label>
                    </div>

                    <p className="broadcast-selected-note">Сейчас выбрано: {selectedWarmupAccountsLabel}</p>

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
                        <p>Нет подключённых аккаунтов. Сначала добавь хотя бы один аккаунт слева.</p>
                      </div>
                    )}
                  </section>

                  <section className="settings-card">
                    <div className="settings-card-head">
                      <h3>2. Файл с номерами</h3>
                      <p>TXT-файл с номерами, по которым будут идти короткие прогревочные сообщения.</p>
                    </div>

                    <div className="settings-grid two-columns">
                      <label className="field-block span-two">
                        <span className="field-label">Путь к TXT-файлу с номерами</span>
                        <input
                          className="settings-input"
                          type="text"
                          value={warmupDraft.recipientsFilePath}
                          placeholder="/Users/.../numbers.txt"
                          onChange={(event) => updateWarmupDraft('recipientsFilePath', event.target.value)}
                        />
                      </label>

                      <label className="checkbox-row checked span-two">
                        <input
                          className="checkbox-input"
                          type="checkbox"
                          checked={warmupDraft.markProcessedNumbers}
                          onChange={() =>
                            updateWarmupDraft('markProcessedNumbers', !warmupDraft.markProcessedNumbers)
                          }
                        />
                        <div className="checkbox-copy">
                          <strong className="checkbox-title">Помечать номер в TXT</strong>
                          <span className="checkbox-description">
                            После успешной отправки номер будет отмечен как обработанный.
                          </span>
                        </div>
                      </label>
                    </div>
                  </section>

                  <section className="settings-card">
                    <div className="settings-card-head">
                      <h3>3. Темп прогрева</h3>
                      <p>Сообщения для прогрева короткие, поэтому диапазоны обычно мягче, чем у рассылки.</p>
                    </div>

                    <div className="settings-grid three-columns">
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
                        <span className="field-label">Набор текста от, сек</span>
                        <input
                          className="settings-input"
                          type="text"
                          value={warmupDraft.typingMinSec}
                          onChange={(event) => updateWarmupDraft('typingMinSec', event.target.value)}
                        />
                      </label>
                      <label className="field-block">
                        <span className="field-label">Набор текста до, сек</span>
                        <input
                          className="settings-input"
                          type="text"
                          value={warmupDraft.typingMaxSec}
                          onChange={(event) => updateWarmupDraft('typingMaxSec', event.target.value)}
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
                        <span className="field-label">Повторы при ошибке</span>
                        <input
                          className="settings-input"
                          type="text"
                          value={warmupDraft.retryAttempts}
                          onChange={(event) => updateWarmupDraft('retryAttempts', event.target.value)}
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
                  </section>

                  <section className="settings-card">
                    <div className="settings-card-head">
                      <h3>4. Запуск</h3>
                      <p>Этот блок уже повторяет структуру v1, а сам движок запуска перенесём следующим шагом.</p>
                    </div>

                    <div className="summary-stack compact-summary">
                      <div className="summary-row">
                        <span>Аккаунты</span>
                        <strong>{selectedWarmupAccounts.length}</strong>
                      </div>
                      <div className="summary-row">
                        <span>Номера</span>
                        <strong>{shortPath(warmupDraft.recipientsFilePath)}</strong>
                      </div>
                      <div className="summary-row">
                        <span>Сообщений на номер</span>
                        <strong>{warmupDraft.messagesPerNumber}</strong>
                      </div>
                    </div>

                    <div className="broadcast-run-controls">
                      <button
                        className="primary-run-button"
                        type="button"
                        onClick={() =>
                          updateWarmupDraft(
                            'draftStatus',
                            'Боевой запуск прогрева ещё переносится в v2. На этом этапе уже готов экран и состояние.',
                          )
                        }
                      >
                        Старт
                      </button>

                      <div className="broadcast-run-secondary-actions">
                        <button className="secondary-button" type="button" disabled>
                          Пауза
                        </button>
                        <button className="secondary-button" type="button" disabled>
                          Продолжить запуск
                        </button>
                        <button className="danger-button" type="button" disabled>
                          Стоп
                        </button>
                      </div>
                    </div>
                  </section>
                </div>
              </section>
            ) : null}

            {activeTab === 'checker' ? (
              <section className="accounts-main-panel surface">
                {selectedAccount ? (
                  <div className="settings-grid two-columns checker-grid">
                    <div className="settings-card">
                      <div className="section-header">
                        <div>
                          <h3 className="section-title">Чекер номеров</h3>
                          <p className="section-subtitle">
                            Проверка через аккаунт {selectedAccount.displayName}
                          </p>
                        </div>
                        <span className="count-pill soft">{selectedAccount.phone}</span>
                      </div>

                      <textarea
                        className="composer-input checker-input"
                        value={checkerInput}
                        placeholder="Каждый номер с новой строки или через запятую"
                        disabled={checkerBusy || selectedAccount.source !== 'v2-runtime'}
                        onChange={(event) => setCheckerInput(event.target.value)}
                      />

                      <div className="checker-actions">
                        <button
                          className="add-account-button"
                          disabled={checkerBusy || selectedAccount.source !== 'v2-runtime'}
                          onClick={() => void runNumberCheck()}
                        >
                          {checkerBusy ? 'Проверяем...' : 'Проверить номера'}
                        </button>
                      </div>

                      {checkerStatus ? <p className="composer-status">{checkerStatus}</p> : null}
                    </div>

                    <div className="settings-card">
                      <div className="section-header">
                        <div>
                          <h3 className="section-title">Результаты</h3>
                          <p className="section-subtitle">Последняя проверка выбранного аккаунта</p>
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
                                      : 'Не найден в WhatsApp'}
                                  </p>
                                </div>
                                <span className={item.exists ? 'count-pill' : 'count-pill soft'}>
                                  {item.exists ? 'Есть' : 'Нет'}
                                </span>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <div className="search-empty">Для этой проверки пока нет результатов.</div>
                        )
                      ) : (
                        <div className="search-empty">Результаты проверки появятся здесь.</div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="settings-card">
                    <div className="settings-card-head">
                      <h3>Нет выбранного аккаунта</h3>
                      <p>Сначала выбери аккаунт слева, и затем можно будет запускать проверку.</p>
                    </div>
                  </div>
                )}
              </section>
            ) : null}

            {activeTab === 'history' ? (
              <PlaceholderPanel
                title="История запусков пока не перенесена"
                body="Когда будут готовы рассылка и прогрев, сюда переедут run history и детали запусков."
              />
            ) : null}
          </div>
        </div>
      </div>

      {pairingMode ? (
        <div className="modal-backdrop">
          <section className="add-account-modal surface">
            <div className="modal-header">
              <div>
                <p className="eyebrow">Подключение</p>
                <h2 className="modal-title">
                  {pairingMode.kind === 'add' ? 'Добавить аккаунт' : 'Перепривязать аккаунт'}
                </h2>
                <p className="modal-subtitle">
                  {pairingMode.kind === 'add'
                    ? 'Новый аккаунт будет подключён через QR.'
                    : `Аккаунт ${pairingMode.account.displayName} будет перепривязан через новый QR.`}
                </p>
              </div>

              <button className="refresh-button" onClick={closePairing}>
                Закрыть
              </button>
            </div>

            <div className="modal-body">
              <div className="qr-stage">
                {pairingQrImageUrl ? (
                  <div className="qr-frame">
                    <img className="qr-image" src={pairingQrImageUrl} alt="QR код WhatsApp" />
                  </div>
                ) : pairingQrMarkup ? (
                  <div
                    className="qr-frame"
                    dangerouslySetInnerHTML={{
                      __html: pairingQrMarkup
                    }}
                  />
                ) : (
                  <div className="qr-placeholder">
                    <div className="qr-spinner" />
                    <p className="qr-placeholder-title">
                      {pairingSnapshot?.statusText ?? (pairingBusy ? 'Подготавливаем подключение' : 'Ждём QR')}
                    </p>
                    <p className="qr-placeholder-copy">Код подключения появится автоматически.</p>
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
                    <h3>Прокси</h3>
                    <p>Необязательно. Если укажешь прокси здесь, он будет использоваться уже при подключении.</p>
                  </div>

                  <input
                    className="settings-input"
                    type="text"
                    placeholder="http://user:pass@host:port или socks5://host:port"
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
                    <span>с</span>
                  </div>
                  <div className="timer-progress-track">
                    <div className="timer-progress-fill" style={{ width: `${progressWidth}%` }} />
                  </div>
                  <p className="timer-caption">Код обновляется автоматически.</p>
                </div>

                <div className="modal-notes">
                  <p className="modal-note-title">
                    {pairingMode.kind === 'add' ? 'Подключаем новый аккаунт' : 'Перепривязываем существующий аккаунт'}
                  </p>
                  <p className="modal-note-text">
                    {pairingMode.kind === 'add'
                      ? 'После успешного сканирования аккаунт должен появиться слева сразу, без рестарта.'
                      : 'После успешного сканирования аккаунт вернётся в общий список и останется выбранным.'}
                  </p>
                  {pairingSnapshot?.connection === 'close' && !pairingSnapshot.qrPayload ? (
                    <p className="qr-placeholder-copy error">
                      {pairingSnapshot.statusText}
                      {pairingSnapshot.lastDisconnectStatusCode
                        ? ` (код ${pairingSnapshot.lastDisconnectStatusCode})`
                        : ''}
                    </p>
                  ) : null}
                  {pairingError ? <p className="qr-placeholder-copy error">{pairingError}</p> : null}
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
                    Проверить сейчас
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
