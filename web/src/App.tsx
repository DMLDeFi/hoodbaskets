import { useCallback, useEffect, useRef, useState } from 'react'
import { setGlassTempo } from '@/components/liquid-glass'
import { GlassToaster, toast } from '@/components/liquid-glass/glass-toast'
import {
  encodeCreateBasket,
  encodeMintWithSettlement,
  encodeRedeem,
  encodeTriggerRebalance,
  isValidAddress,
  parseUnits,
} from '@/lib/abi'
import {
  api,
  shortAddr,
  type ActivityEvent,
  type AdminConfig,
  type BasketView,
  type CreateBasketPayload,
  type HealthResponse,
  type ProtocolConfigResponse,
  type TokenWithBalance,
  type UpdateContractsPayload,
} from '@/lib/api'
import {
  connectWallet,
  ensureErc20Allowance,
  extractCreatedVaultFromReceipt,
  readVaultSettlementConfig,
  ROBINHOOD_TESTNET,
  sendContractTx,
  subscribeWalletEvents,
  switchToRobinhoodChain,
  waitForTxReceipt,
  type WalletState,
} from '@/lib/wallet'
import { AdminView } from './components/AdminView'
import { DisclaimerFooter } from './components/DisclaimerFooter'
import { BasketDetail } from './components/BasketDetail'
import { BasketSidebar } from './components/BasketSidebar'
import { FactoryView } from './components/FactoryView'
import { HeaderBar, type NavTab } from './components/HeaderBar'
import { OnboardingView } from './components/OnboardingView'
import { RoadmapView } from './components/RoadmapSection'
import { TokensView } from './components/TokensView'
import { TradeInspector } from './components/TradeInspector'

const HEALTH_POLL_INTERVAL_MS = 12_000

function isRoadmapPath(): boolean {
  if (typeof window === 'undefined') return false
  const clean = window.location.pathname.replace(/\/+$/, '').toLowerCase()
  return clean === '/roadmap'
}

function isAbortError(err: unknown): boolean {
  return err instanceof DOMException && err.name === 'AbortError'
}

export default function App() {
  const [showOnboarding, setShowOnboarding] = useState(() => !isRoadmapPath())
  const [tab, setTab] = useState<NavTab>(() => (isRoadmapPath() ? 'roadmap' : 'baskets'))
  const [dark, setDark] = useState(true)
  const [health, setHealth] = useState<HealthResponse | null>(null)
  const [config, setConfig] = useState<ProtocolConfigResponse | null>(null)
  const [baskets, setBaskets] = useState<BasketView[]>([])
  const [selectedId, setSelectedId] = useState('h-ai')
  const [tokens, setTokens] = useState<TokenWithBalance[]>([])
  const [ethBalance, setEthBalance] = useState<number | null>(null)
  const [activity, setActivity] = useState<ActivityEvent[]>([])
  const [admin, setAdmin] = useState<AdminConfig | null>(null)
  const [wallet, setWallet] = useState<WalletState | null>(null)

  const walletRef = useRef<WalletState | null>(null)
  walletRef.current = wallet

  const targetChainId = config?.chain_id ?? ROBINHOOD_TESTNET.chainIdDec
  const activeRpcUrl = config?.rpc_url ?? health?.telemetry.rpc_url ?? ROBINHOOD_TESTNET.rpcUrl

  useEffect(() => {
    setGlassTempo('quick')
  }, [])

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
  }, [dark])

  const loadAll = useCallback(
    async (refreshChain = false, addr?: string, signal?: AbortSignal) => {
      const activeAddr = addr !== undefined ? addr : walletRef.current?.address
      // 1. Fast local protocol state (<5 ms) — never block UI on external RPC
      const [b, tFast, act, adm] = await Promise.all([
        api.baskets(activeAddr, signal),
        api.tokens(undefined, signal),
        api.activity(signal),
        api.admin(signal),
      ])
      if (signal?.aborted) return
      setBaskets(b.baskets)
      setTokens(tFast.tokens)
      setActivity(act.events)
      setAdmin(adm)
      setSelectedId((prev) => {
        if (b.baskets.some((x) => x.id === prev) || b.baskets.length === 0) return prev
        return b.baskets[0].id
      })

      // 2. Background RPC telemetry, bytecode readiness & wallet balances (non-blocking)
      void api
        .health(refreshChain, signal)
        .then((h) => {
          if (!signal?.aborted) setHealth(h)
        })
        .catch(() => {})

      void api
        .config(refreshChain, signal)
        .then((cfg) => {
          if (!signal?.aborted) setConfig(cfg)
        })
        .catch(() => {})

      if (activeAddr) {
        void api
          .tokens(activeAddr, signal)
          .then((tBal) => {
            if (!signal?.aborted) {
              setTokens(tBal.tokens)
              setEthBalance(tBal.eth_balance)
            }
          })
          .catch(() => {})
      }
    },
    [],
  )

  // Initial load & optimized 12s background health polling (pauses when tab is hidden, clean AbortController cleanup)
  useEffect(() => {
    const initialController = new AbortController()
    void loadAll(false, undefined, initialController.signal).catch((err) => {
      if (!isAbortError(err)) {
        // Keep UI graceful if initial boot request fails transiently
      }
    })

    let pollController: AbortController | null = null

    const pollHealth = () => {
      if (document.hidden) return
      pollController?.abort()
      const next = new AbortController()
      pollController = next
      void api
        .health(false, next.signal)
        .then((h) => {
          if (!next.signal.aborted) setHealth(h)
        })
        .catch(() => {
          // Silently ignore aborted or transient background health polls
        })
    }

    const intervalId = window.setInterval(pollHealth, HEALTH_POLL_INTERVAL_MS)
    const onVisibilityChange = () => {
      if (!document.hidden) {
        pollHealth()
      } else {
        pollController?.abort()
        pollController = null
      }
    }
    document.addEventListener('visibilitychange', onVisibilityChange)

    return () => {
      initialController.abort()
      pollController?.abort()
      window.clearInterval(intervalId)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [loadAll])

  // Subscribe cleanly to EIP-1193 accountsChanged & chainChanged events
  useEffect(() => {
    return subscribeWalletEvents({
      onAccountsChanged: (accounts) => {
        const current = walletRef.current
        if (!current || current.mode !== 'injected') return
        if (accounts.length === 0) {
          setWallet(null)
          void loadAll(false, '')
          toast('Wallet disconnected', {
            description: 'Switched back to read-only & simulator session.',
          })
          return
        }
        const nextAddr = accounts[0]
        if (nextAddr.toLowerCase() !== current.address.toLowerCase()) {
          setWallet({ ...current, address: nextAddr })
          void loadAll(true, nextAddr)
          toast('Wallet account switched', { description: shortAddr(nextAddr) })
        }
      },
      onChainChanged: (nextChainId) => {
        const current = walletRef.current
        if (!current || current.mode !== 'injected') return
        setWallet({
          ...current,
          chainId: nextChainId,
          onRobinhoodTestnet: nextChainId === ROBINHOOD_TESTNET.chainIdDec,
        })
        if (nextChainId !== targetChainId) {
          toast('Wrong network selected', {
            description: `Wallet switched to Chain ${nextChainId}. Expected Robinhood Chain ${targetChainId}.`,
          })
        } else {
          toast.success(`Switched to Chain ${nextChainId}`)
        }
        void loadAll(true, current.address)
      },
    })
  }, [loadAll, targetChainId])

  const selectedBasket = baskets.find((b) => b.id === selectedId) ?? baskets[0] ?? null

  const isVaultOnChain = (basketId: string): boolean =>
    Boolean(
      wallet?.mode === 'injected' &&
        config?.onchain_ready &&
        config.vaults_onchain?.[basketId],
    )

  const isFactoryOnChain = Boolean(
    wallet?.mode === 'injected' && config?.onchain_ready && config.factory_onchain,
  )

  const ensureExpectedChain = async (activeWallet: WalletState): Promise<WalletState> => {
    if (activeWallet.mode !== 'injected' || activeWallet.chainId === targetChainId) {
      return activeWallet
    }
    const switched = await switchToRobinhoodChain(targetChainId)
    const nextWallet: WalletState = {
      ...activeWallet,
      chainId: switched,
      onRobinhoodTestnet: switched === ROBINHOOD_TESTNET.chainIdDec,
    }
    setWallet(nextWallet)
    return nextWallet
  }

  const handleConnect = async () => {
    try {
      const current = walletRef.current
      if (current?.mode === 'injected' && current.chainId !== targetChainId) {
        const switched = await switchToRobinhoodChain(targetChainId)
        const updated: WalletState = {
          ...current,
          chainId: switched,
          onRobinhoodTestnet: switched === ROBINHOOD_TESTNET.chainIdDec,
        }
        setWallet(updated)
        void loadAll(true, updated.address)
        toast.success(`Switched to Chain ${switched}`, {
          description: `${shortAddr(updated.address)} ready for on-chain signing`,
        })
        return
      }

      const next = await connectWallet(targetChainId)
      setWallet(next)
      void loadAll(true, next.address)
      toast.success(
        next.mode === 'demo' ? 'Demo wallet attached' : 'Wallet connected',
        { description: `${shortAddr(next.address)} on Chain ${next.chainId}` },
      )
    } catch (err) {
      toast.error('Wallet connection failed', {
        description: err instanceof Error ? err.message : 'Unable to connect',
      })
    }
  }

  const handleMint = async (
    basketId: string,
    usdAmount: number,
    settlementAsset: string,
    slippageBps = 50,
  ) => {
    try {
      const targetBasket = baskets.find((b) => b.id === basketId)
      const activeWallet = walletRef.current
      let onchainTxHash: string | undefined

      if (activeWallet?.mode === 'injected' && isVaultOnChain(basketId) && targetBasket) {
        const readyWallet = await ensureExpectedChain(activeWallet)
        const vaultAddr = config?.vaults?.[basketId] || targetBasket.vault_address
        if (!isValidAddress(vaultAddr)) {
          throw new Error(`Invalid vault address configured for ${targetBasket.symbol}`)
        }

        const settlementToken =
          tokens.find((t) => t.symbol.toUpperCase() === settlementAsset.toUpperCase()) ??
          tokens.find((t) => t.is_settlement)
        if (!settlementToken || !isValidAddress(settlementToken.address)) {
          throw new Error(`Settlement token ${settlementAsset} address unavailable`)
        }

        // Resolve the vault's actual configured on-chain settlementToken() & decimals()
        // so ERC-20 approve & mintWithSettlement scale match the deployed contract byte-for-byte.
        const onchainSettlement = await readVaultSettlementConfig(
          vaultAddr,
          { address: settlementToken.address, decimals: settlementToken.decimals },
          activeRpcUrl,
        )
        const matchedToken =
          tokens.find(
            (t) => t.address.toLowerCase() === onchainSettlement.address.toLowerCase(),
          ) ?? settlementToken
        const settlementIn = parseUnits(usdAmount, onchainSettlement.decimals)
        if (settlementIn <= 0n) {
          throw new Error('Deposit amount rounds to 0 base units')
        }

        const feeUsd = (usdAmount * targetBasket.mint_fee_bps) / 10_000
        const netUsd = Math.max(0, usdAmount - feeUsd)
        const expectedShares =
          targetBasket.nav_per_share > 0 ? netUsd / targetBasket.nav_per_share : 0
        const minShares = Math.max(0, expectedShares * (1 - slippageBps / 10_000))
        const minSharesOut = parseUnits(minShares, 18)

        await ensureErc20Allowance({
          from: readyWallet.address,
          tokenAddress: onchainSettlement.address,
          spender: vaultAddr,
          requiredAmount: settlementIn,
          rpcUrl: activeRpcUrl,
          onApprovalPending: (approvalHash) => {
            toast(`Approving ${matchedToken.symbol} spend…`, {
              description: `Tx ${shortAddr(approvalHash)} confirming on Chain ${targetChainId}`,
            })
          },
        })

        const calldata = encodeMintWithSettlement(settlementIn, readyWallet.address, minSharesOut)
        onchainTxHash = await sendContractTx(readyWallet.address, vaultAddr, calldata)
        toast(`Mint submitted on Chain ${targetChainId}`, {
          description: `Waiting for receipt ${shortAddr(onchainTxHash)}…`,
        })
        await waitForTxReceipt(onchainTxHash, { rpcUrl: activeRpcUrl })
      }

      const res = await api.mint(basketId, {
        usd_amount: usdAmount,
        settlement_asset: settlementAsset,
        wallet: walletRef.current?.address,
        ...(onchainTxHash ? { tx_hash: onchainTxHash } : {}),
      })
      toast.success(`Minted ${res.shares_minted.toFixed(4)} ${res.basket.symbol}`, {
        description: onchainTxHash
          ? `On-Chain · ${shortAddr(onchainTxHash)} · Net $${res.net_usd.toFixed(2)}`
          : `Testnet Simulator · Net $${res.net_usd.toFixed(2)} · Fee $${res.fee_usd.toFixed(2)}`,
      })
      await loadAll(false)
    } catch (err) {
      toast.error('Mint failed', {
        description: err instanceof Error ? err.message : 'Unable to execute mint',
      })
      throw err
    }
  }

  const handleRedeem = async (
    basketId: string,
    shares: number,
    settlementAsset: string,
    slippageBps = 50,
  ) => {
    try {
      const targetBasket = baskets.find((b) => b.id === basketId)
      const activeWallet = walletRef.current
      let onchainTxHash: string | undefined

      if (activeWallet?.mode === 'injected' && isVaultOnChain(basketId) && targetBasket) {
        const readyWallet = await ensureExpectedChain(activeWallet)
        const vaultAddr = config?.vaults?.[basketId] || targetBasket.vault_address
        if (!isValidAddress(vaultAddr)) {
          throw new Error(`Invalid vault address configured for ${targetBasket.symbol}`)
        }

        const sharesIn = parseUnits(shares, 18)
        if (sharesIn <= 0n) {
          throw new Error('Redeem share amount rounds to 0 base units')
        }

        const grossUsd = shares * targetBasket.nav_per_share
        const feeUsd = (grossUsd * targetBasket.redeem_fee_bps) / 10_000
        const netUsd = Math.max(0, grossUsd - feeUsd)
        const minUsd = Math.max(0, netUsd * (1 - slippageBps / 10_000))
        const minUsdOut = parseUnits(minUsd, 18)

        const calldata = encodeRedeem(sharesIn, readyWallet.address, minUsdOut)
        onchainTxHash = await sendContractTx(readyWallet.address, vaultAddr, calldata)
        toast(`Redeem submitted on Chain ${targetChainId}`, {
          description: `Waiting for receipt ${shortAddr(onchainTxHash)}…`,
        })
        await waitForTxReceipt(onchainTxHash, { rpcUrl: activeRpcUrl })
      }

      const res = await api.redeem(basketId, {
        shares,
        settlement_asset: settlementAsset,
        wallet: walletRef.current?.address,
        ...(onchainTxHash ? { tx_hash: onchainTxHash } : {}),
      })
      toast.success(`Redeemed ${res.shares_burned.toFixed(4)} ${res.basket.symbol}`, {
        description: onchainTxHash
          ? `On-Chain · ${shortAddr(onchainTxHash)} · Payout $${res.net_usd.toFixed(2)}`
          : `Testnet Simulator · Payout $${res.net_usd.toFixed(2)} ${settlementAsset}`,
      })
      await loadAll(false)
    } catch (err) {
      toast.error('Redeem failed', {
        description: err instanceof Error ? err.message : 'Unable to execute redeem',
      })
      throw err
    }
  }

  const handleRebalance = async (basketId: string) => {
    try {
      const targetBasket = baskets.find((b) => b.id === basketId)
      const activeWallet = walletRef.current
      let onchainTxHash: string | undefined

      if (activeWallet?.mode === 'injected' && isVaultOnChain(basketId) && targetBasket) {
        const readyWallet = await ensureExpectedChain(activeWallet)
        const vaultAddr = config?.vaults?.[basketId] || targetBasket.vault_address
        if (!isValidAddress(vaultAddr)) {
          throw new Error(`Invalid vault address configured for ${targetBasket.symbol}`)
        }

        const calldata = encodeTriggerRebalance()
        onchainTxHash = await sendContractTx(readyWallet.address, vaultAddr, calldata)
        toast(`Rebalance submitted on Chain ${targetChainId}`, {
          description: `Waiting for receipt ${shortAddr(onchainTxHash)}…`,
        })
        await waitForTxReceipt(onchainTxHash, { rpcUrl: activeRpcUrl })
      }

      const res = await api.rebalance(basketId, walletRef.current?.address, onchainTxHash)
      toast.success(`Rebalanced ${res.basket.symbol}`, {
        description: onchainTxHash
          ? `On-Chain · ${shortAddr(onchainTxHash)} · Drift now ${res.basket.max_drift_bps} bps`
          : `Testnet Simulator · ${res.legs_executed} legs · Drift ${res.basket.max_drift_bps} bps`,
      })
      await loadAll(false)
    } catch (err) {
      toast.error('Rebalance failed', {
        description: err instanceof Error ? err.message : 'Unable to rebalance vault',
      })
      throw err
    }
  }

  const handleCreateBasket = async (payload: CreateBasketPayload) => {
    try {
      const activeWallet = walletRef.current
      let onchainTxHash: string | undefined
      let deployedVaultAddress: string | undefined

      if (activeWallet?.mode === 'injected' && isFactoryOnChain && config?.factory_address) {
        const readyWallet = await ensureExpectedChain(activeWallet)
        const tokenBySymbol = new Map(tokens.map((t) => [t.symbol.toUpperCase(), t]))
        const constituents: string[] = []
        const targetWeightsBps: number[] = []
        for (const item of payload.targets) {
          const tok = tokenBySymbol.get(item.symbol.toUpperCase())
          if (!tok || !isValidAddress(tok.address)) {
            throw new Error(`Missing on-chain address for stock token ${item.symbol}`)
          }
          constituents.push(tok.address)
          targetWeightsBps.push(item.target_bps)
        }

        const calldata = encodeCreateBasket({
          name: payload.name,
          symbol: payload.symbol,
          constituents,
          targetWeightsBps,
          mintFeeBps: payload.mint_fee_bps ?? admin?.default_mint_fee_bps ?? 20,
          redeemFeeBps: payload.redeem_fee_bps ?? admin?.default_redeem_fee_bps ?? 20,
          rebalanceFeeBps: payload.rebalance_fee_bps ?? admin?.default_rebalance_fee_bps ?? 15,
          thresholdBps: payload.threshold_bps ?? 150,
        })

        onchainTxHash = await sendContractTx(readyWallet.address, config.factory_address, calldata)
        toast(`Deploying ${payload.symbol} on Chain ${targetChainId}`, {
          description: `Waiting for receipt ${shortAddr(onchainTxHash)}…`,
        })
        const receipt = await waitForTxReceipt(onchainTxHash, { rpcUrl: activeRpcUrl })
        deployedVaultAddress = extractCreatedVaultFromReceipt(receipt) ?? undefined
      }

      const res = await api.createBasket({
        ...payload,
        creator_wallet: walletRef.current?.address ?? payload.creator_wallet,
        ...(onchainTxHash ? { tx_hash: onchainTxHash } : {}),
        ...(deployedVaultAddress ? { vault_address: deployedVaultAddress } : {}),
      })
      setSelectedId(res.basket.id)
      setTab('baskets')
      toast.success(`Deployed ${res.basket.symbol}`, {
        description: onchainTxHash
          ? `On-Chain · Vault ${shortAddr(res.basket.vault_address)}`
          : `Testnet Simulator · Vault ${shortAddr(res.basket.vault_address)}`,
      })
      await loadAll(false)
    } catch (err) {
      toast.error('Basket deployment failed', {
        description: err instanceof Error ? err.message : 'Unable to create basket',
      })
      throw err
    }
  }

  const handleSimulateOracle = async (body: {
    preset?: string
    ticker?: string
    pct_change?: number
  }) => {
    try {
      await api.simulateOracle(body)
      await loadAll(false)
      toast('Oracle prices updated', {
        description: 'Vault NAVs and allocation drifts recalculated.',
      })
    } catch (err) {
      toast.error('Oracle update failed', {
        description: err instanceof Error ? err.message : 'Unable to update oracle',
      })
    }
  }

  const handleUpdateAdmin = async (body: {
    paused?: boolean
    default_mint_fee_bps?: number
    default_redeem_fee_bps?: number
    default_rebalance_fee_bps?: number
    apply_to_all_baskets?: boolean
  }) => {
    try {
      await api.updateAdminFees(body)
      await loadAll(false)
      toast.success('Governance parameters saved')
    } catch (err) {
      toast.error('Governance update failed', {
        description: err instanceof Error ? err.message : 'Unable to save governance settings',
      })
      throw err
    }
  }

  const handleUpdateContracts = async (body: UpdateContractsPayload) => {
    try {
      const res = await api.updateAdminContracts(body)
      setConfig(res.config)
      setAdmin(res.admin)
      setBaskets(res.baskets)
      toast.success('Contract registry updated', {
        description: res.config.onchain_ready
          ? `Live bytecode verified on Chain ${res.config.chain_id}`
          : 'Saved — awaiting on-chain bytecode deployment',
      })
      await loadAll(false)
    } catch (err) {
      toast.error('Contract registry update failed', {
        description: err instanceof Error ? err.message : 'Unable to update contracts',
      })
      throw err
    }
  }

  const handleRefreshConfig = async () => {
    try {
      const nextConfig = await api.config(true)
      setConfig(nextConfig)
      toast('Bytecode probe complete', {
        description: nextConfig.onchain_ready
          ? `Live on-chain contracts detected on Chain ${nextConfig.chain_id}`
          : 'No live contract bytecode detected yet — running Testnet Simulator',
      })
    } catch (err) {
      toast.error('Bytecode probe failed', {
        description: err instanceof Error ? err.message : 'Unable to query /api/config',
      })
    }
  }

  const handleTabChange = (nextTab: NavTab) => {
    setTab(nextTab)
    if (typeof window !== 'undefined') {
      const target = nextTab === 'roadmap' ? '/roadmap' : '/'
      if (window.location.pathname !== target) {
        window.history.replaceState(null, '', target)
      }
    }
  }

  const handleOpenOnboarding = () => {
    setShowOnboarding(true)
    if (typeof window !== 'undefined' && window.location.pathname !== '/') {
      window.history.replaceState(null, '', '/')
    }
  }

  const handleEnterApp = (basketId?: string, nextTab: NavTab = 'baskets') => {
    if (basketId) {
      setSelectedId(basketId)
    }
    handleTabChange(nextTab)
    setShowOnboarding(false)
  }

  if (showOnboarding) {
    return (
      <>
        <OnboardingView
          baskets={baskets}
          selectedId={selectedBasket?.id ?? selectedId}
          onSelectBasket={setSelectedId}
          health={health}
          wallet={wallet}
          dark={dark}
          onToggleTheme={() => setDark((d) => !d)}
          onConnectWallet={handleConnect}
          onEnterApp={handleEnterApp}
        />
        <GlassToaster title="HoodBaskets" side="bottom" align="end" />
      </>
    )
  }

  return (
    <div className="grid min-h-dvh grid-rows-[auto_minmax(0,1fr)_auto] bg-neutral-50 text-neutral-950 lg:h-dvh dark:bg-[#09090b] dark:text-neutral-50">
      <HeaderBar
        tab={tab}
        onTabChange={handleTabChange}
        onOpenOnboarding={handleOpenOnboarding}
        health={health}
        wallet={wallet}
        dark={dark}
        onToggleTheme={() => setDark((d) => !d)}
        onRefresh={() => {
          void loadAll(true).then(() => toast('Synced Robinhood Testnet RPC'))
        }}
        onQuickTick={() => void handleSimulateOracle({ preset: 'random_tick' })}
        onConnectWallet={() => void handleConnect()}
      />

      {tab === 'baskets' && (
        <main className="grid grid-cols-1 gap-3 p-3 lg:min-h-0 lg:grid-cols-[290px_minmax(0,1fr)_340px]">
          <BasketSidebar
            baskets={baskets}
            selectedId={selectedBasket?.id ?? ''}
            onSelect={setSelectedId}
            tokens={tokens}
            walletAddress={wallet?.address}
            onCreateBasket={handleCreateBasket}
          />
          {selectedBasket ? (
            <BasketDetail
              basket={selectedBasket}
              activity={activity}
              onRebalance={handleRebalance}
            />
          ) : (
            <div className="flex items-center justify-center rounded-2xl border border-black/10 p-8 text-sm text-neutral-500 dark:border-white/10">
              Loading HoodBaskets vaults…
            </div>
          )}
          {selectedBasket ? (
            <TradeInspector
              basket={selectedBasket}
              paused={admin?.paused ?? false}
              chainId={targetChainId}
              executionMode={isVaultOnChain(selectedBasket.id) ? 'onchain' : 'simulation'}
              onMint={handleMint}
              onRedeem={handleRedeem}
            />
          ) : (
            <div />
          )}
        </main>
      )}

      {tab === 'tokens' && (
        <TokensView
          tokens={tokens}
          ethBalance={ethBalance}
          walletAddress={wallet?.address}
          onSimulateOracle={handleSimulateOracle}
        />
      )}

      {tab === 'factory' && (
        <FactoryView
          tokens={tokens}
          walletAddress={wallet?.address}
          onCreateBasket={handleCreateBasket}
        />
      )}

      {tab === 'roadmap' && <RoadmapView />}

      {tab === 'admin' && (
        <AdminView
          admin={admin}
          config={config}
          baskets={baskets}
          onUpdateAdmin={handleUpdateAdmin}
          onUpdateContracts={handleUpdateContracts}
          onRefreshConfig={handleRefreshConfig}
        />
      )}

      <DisclaimerFooter compact />

      <GlassToaster title="HoodBaskets" side="bottom" align="end" />
    </div>
  )
}
