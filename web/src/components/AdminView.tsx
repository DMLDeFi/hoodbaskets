import { useEffect, useMemo, useState } from 'react'
import { GlassButton } from '@/components/liquid-glass'
import { GlassInput } from '@/components/liquid-glass/glass-input'
import { isValidAddress } from '@/lib/abi'
import {
  fmtUsd,
  shortAddr,
  type AdminConfig,
  type BasketView,
  type ProtocolConfigResponse,
  type UpdateContractsPayload,
} from '@/lib/api'
import { ExternalLinkIcon, RefreshIcon, ShieldIcon } from './Icons'

interface AdminViewProps {
  admin: AdminConfig | null
  config: ProtocolConfigResponse | null
  baskets: BasketView[]
  onUpdateAdmin: (body: {
    paused?: boolean
    default_mint_fee_bps?: number
    default_redeem_fee_bps?: number
    default_rebalance_fee_bps?: number
    apply_to_all_baskets?: boolean
  }) => Promise<void>
  onUpdateContracts: (body: UpdateContractsPayload) => Promise<void>
  onRefreshConfig: () => Promise<void>
}

function StatusPill({ live }: { live: boolean }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
        live
          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
          : 'bg-black/6 text-neutral-600 dark:bg-white/10 dark:text-neutral-300'
      }`}
    >
      <span className={`size-1.5 rounded-full ${live ? 'bg-emerald-500' : 'bg-neutral-400'}`} />
      {live ? 'Live On-Chain' : 'Not Deployed Yet'}
    </span>
  )
}

export function AdminView({
  admin,
  config,
  baskets,
  onUpdateAdmin,
  onUpdateContracts,
  onRefreshConfig,
}: AdminViewProps) {
  const [mintBps, setMintBps] = useState(String(admin?.default_mint_fee_bps ?? 20))
  const [redeemBps, setRedeemBps] = useState(String(admin?.default_redeem_fee_bps ?? 20))
  const [rebBps, setRebBps] = useState(String(admin?.default_rebalance_fee_bps ?? 15))
  const [busy, setBusy] = useState(false)

  const [factoryDraft, setFactoryDraft] = useState(
    config?.factory_address ?? admin?.factory_address ?? '',
  )
  const [oracleDraft, setOracleDraft] = useState(
    config?.oracle_address ?? admin?.oracle_address ?? '',
  )
  const [vaultDrafts, setVaultDrafts] = useState<Record<string, string>>({})
  const [savingContracts, setSavingContracts] = useState(false)
  const [probing, setProbing] = useState(false)

  useEffect(() => {
    if (!admin) return
    setMintBps(String(admin.default_mint_fee_bps))
    setRedeemBps(String(admin.default_redeem_fee_bps))
    setRebBps(String(admin.default_rebalance_fee_bps))
  }, [
    admin?.default_mint_fee_bps,
    admin?.default_redeem_fee_bps,
    admin?.default_rebalance_fee_bps,
  ])

  const activeFactoryAddr = config?.factory_address ?? admin?.factory_address ?? ''
  const activeOracleAddr = config?.oracle_address ?? admin?.oracle_address ?? ''

  const activeVaultMap = useMemo(() => {
    const map: Record<string, string> = {}
    for (const b of baskets) {
      map[b.id] = config?.vaults?.[b.id] ?? b.vault_address
    }
    return map
  }, [baskets, config?.vaults])

  useEffect(() => {
    setFactoryDraft(activeFactoryAddr)
    setOracleDraft(activeOracleAddr)
    setVaultDrafts(activeVaultMap)
  }, [activeFactoryAddr, activeOracleAddr, activeVaultMap])

  const explorerBase = (
    config?.explorer_url ?? 'https://explorer.testnet.chain.robinhood.com'
  ).replace(/\/+$/, '')
  const chainId = config?.chain_id ?? 46630
  const networkName = config?.network_name ?? 'Robinhood Chain Testnet'

  const addressError = useMemo(() => {
    if (factoryDraft.trim() && !isValidAddress(factoryDraft)) {
      return 'BasketFactory address must be a valid 42-character 0x EVM address.'
    }
    if (oracleDraft.trim() && !isValidAddress(oracleDraft)) {
      return 'Oracle address must be a valid 42-character 0x EVM address.'
    }
    for (const b of baskets) {
      const val = (vaultDrafts[b.id] ?? '').trim()
      if (val && !isValidAddress(val)) {
        return `${b.symbol} vault address must be a valid 42-character 0x EVM address.`
      }
    }
    return null
  }, [factoryDraft, oracleDraft, vaultDrafts, baskets])

  const hasContractChanges = useMemo(() => {
    if (factoryDraft.trim().toLowerCase() !== activeFactoryAddr.toLowerCase()) return true
    if (oracleDraft.trim().toLowerCase() !== activeOracleAddr.toLowerCase()) return true
    for (const b of baskets) {
      const draft = (vaultDrafts[b.id] ?? '').trim().toLowerCase()
      const current = (activeVaultMap[b.id] ?? '').toLowerCase()
      if (draft !== current) return true
    }
    return false
  }, [factoryDraft, oracleDraft, vaultDrafts, activeFactoryAddr, activeOracleAddr, activeVaultMap, baskets])

  if (!admin) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-neutral-500">
        Loading protocol governance state…
      </div>
    )
  }

  const handleSaveFees = async (applyAll: boolean) => {
    setBusy(true)
    try {
      await onUpdateAdmin({
        default_mint_fee_bps: Number.parseInt(mintBps, 10) || 0,
        default_redeem_fee_bps: Number.parseInt(redeemBps, 10) || 0,
        default_rebalance_fee_bps: Number.parseInt(rebBps, 10) || 0,
        apply_to_all_baskets: applyAll,
      })
    } finally {
      setBusy(false)
    }
  }

  const handleTogglePause = async () => {
    setBusy(true)
    try {
      await onUpdateAdmin({ paused: !admin.paused })
    } finally {
      setBusy(false)
    }
  }

  const handleSaveContracts = async () => {
    if (addressError || !hasContractChanges) return
    setSavingContracts(true)
    try {
      const payload: UpdateContractsPayload = {}
      const trimmedFactory = factoryDraft.trim()
      if (
        trimmedFactory &&
        trimmedFactory.toLowerCase() !== activeFactoryAddr.toLowerCase()
      ) {
        payload.factory_address = trimmedFactory
      }
      const trimmedOracle = oracleDraft.trim()
      if (trimmedOracle && trimmedOracle.toLowerCase() !== activeOracleAddr.toLowerCase()) {
        payload.oracle_address = trimmedOracle
      }
      const vaultsPayload: Record<string, string> = {}
      for (const b of baskets) {
        const val = (vaultDrafts[b.id] ?? '').trim()
        const current = (activeVaultMap[b.id] ?? '').toLowerCase()
        if (val && isValidAddress(val) && val.toLowerCase() !== current) {
          vaultsPayload[b.id] = val
        }
      }
      if (Object.keys(vaultsPayload).length > 0) {
        payload.vaults = vaultsPayload
      }
      await onUpdateContracts(payload)
    } finally {
      setSavingContracts(false)
    }
  }

  const handleResetContractDrafts = () => {
    setFactoryDraft(activeFactoryAddr)
    setOracleDraft(activeOracleAddr)
    setVaultDrafts(activeVaultMap)
  }

  const handleProbeBytecode = async () => {
    setProbing(true)
    try {
      await onRefreshConfig()
    } finally {
      setProbing(false)
    }
  }

  return (
    <main className="min-h-0 overflow-auto p-4">
      <div className="mx-auto flex max-w-5xl flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-black/10 bg-white/80 p-4 dark:border-white/10 dark:bg-white/[0.03]">
          <div className="flex items-center gap-3">
            <span className="flex size-10 items-center justify-center rounded-xl bg-emerald-600/15 text-emerald-600 dark:text-emerald-400">
              <ShieldIcon className="size-5" />
            </span>
            <div>
              <h1 className="text-base font-semibold tracking-tight">Protocol Owner Console</h1>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Manage BasketFactory fee switches, deployed contracts registry, and emergency circuit breaker
              </p>
            </div>
          </div>

          <GlassButton
            size="lg"
            material="tinted"
            className={
              admin.paused
                ? 'bg-emerald-600 text-white'
                : 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-900'
            }
            disabled={busy}
            onClick={handleTogglePause}
          >
            {admin.paused ? 'Resume Factory' : 'Pause Factory'}
          </GlassButton>
        </div>

        {/* Treasury & Volume KPIs */}
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-2xl border border-black/10 bg-white/80 p-4 dark:border-white/10 dark:bg-white/[0.03]">
            <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
              Protocol Fee Treasury
            </p>
            <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">
              {fmtUsd(admin.protocol_fees_usd)}
            </p>
            <p className="mt-1 font-mono text-[11px] text-neutral-500 dark:text-neutral-400">
              Recipient {shortAddr(admin.fee_recipient)}
            </p>
          </div>
          <div className="rounded-2xl border border-black/10 bg-white/80 p-4 dark:border-white/10 dark:bg-white/[0.03]">
            <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
              Cumulative Basket Volume
            </p>
            <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">
              {fmtUsd(admin.total_volume_usd, true)}
            </p>
            <p className="mt-1 text-[11px] text-neutral-500 dark:text-neutral-400">
              Mints, redemptions & rebalances
            </p>
          </div>
          <div className="rounded-2xl border border-black/10 bg-white/80 p-4 dark:border-white/10 dark:bg-white/[0.03]">
            <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
              Rebalances Executed
            </p>
            <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">
              {admin.total_rebalances}
            </p>
            <p className="mt-1 text-[11px] text-neutral-500 dark:text-neutral-400">
              Status: {admin.paused ? 'PAUSED' : 'ACTIVE'}
              {config?.state_persistence_enabled ? ' · Disk State' : ' · In-Memory'}
            </p>
          </div>
        </div>

        {/* Deployed Contracts Registry */}
        <div className="rounded-2xl border border-black/10 bg-white/80 p-4 dark:border-white/10 dark:bg-white/[0.03]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-semibold">Deployed Contracts Registry</h2>
                <StatusPill live={Boolean(config?.onchain_ready)} />
              </div>
              <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                {networkName} (Chain ID {chainId}) · Paste deployed 0x addresses to enable live EIP-1193 signing
              </p>
            </div>

            <GlassButton
              size="md"
              aria-label="Re-probe on-chain contract bytecode"
              icon={<RefreshIcon />}
              iconPosition="start"
              disabled={probing}
              onClick={() => void handleProbeBytecode()}
            >
              {probing ? 'Probing…' : 'Probe Bytecode'}
            </GlassButton>
          </div>

          <div className="mt-4 space-y-3">
            {/* Core Protocol Contracts */}
            <div className="grid gap-3 md:grid-cols-2">
              <div className="flex flex-col gap-2 rounded-xl border border-black/8 bg-black/[0.02] p-3 dark:border-white/8 dark:bg-white/[0.02]">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="contract-factory"
                    className="text-xs font-semibold text-neutral-800 dark:text-neutral-200"
                  >
                    BasketFactory
                  </label>
                  <StatusPill live={Boolean(config?.factory_onchain)} />
                </div>
                <GlassInput
                  id="contract-factory"
                  size="md"
                  clearable={false}
                  value={factoryDraft}
                  onValueChange={setFactoryDraft}
                  placeholder="0x..."
                  className="w-full font-mono text-xs"
                />
                {activeFactoryAddr && (
                  <a
                    href={`${explorerBase}/address/${activeFactoryAddr}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 self-start font-mono text-[11px] text-neutral-600 underline decoration-neutral-400/60 underline-offset-2 transition-colors hover:text-emerald-600 dark:text-neutral-300 dark:decoration-neutral-500/60 dark:hover:text-emerald-400"
                  >
                    Blockscout · {shortAddr(activeFactoryAddr)}
                    <ExternalLinkIcon className="size-3" />
                  </a>
                )}
              </div>

              <div className="flex flex-col gap-2 rounded-xl border border-black/8 bg-black/[0.02] p-3 dark:border-white/8 dark:bg-white/[0.02]">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="contract-oracle"
                    className="text-xs font-semibold text-neutral-800 dark:text-neutral-200"
                  >
                    {chainId === 4663 ? 'ChainlinkPriceOracle' : 'MockPriceOracle / ChainlinkOracle'}
                  </label>
                  <StatusPill live={Boolean(config?.oracle_onchain)} />
                </div>
                <GlassInput
                  id="contract-oracle"
                  size="md"
                  clearable={false}
                  value={oracleDraft}
                  onValueChange={setOracleDraft}
                  placeholder="0x..."
                  className="w-full font-mono text-xs"
                />
                {activeOracleAddr && (
                  <a
                    href={`${explorerBase}/address/${activeOracleAddr}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 self-start font-mono text-[11px] text-neutral-600 underline decoration-neutral-400/60 underline-offset-2 transition-colors hover:text-emerald-600 dark:text-neutral-300 dark:decoration-neutral-500/60 dark:hover:text-emerald-400"
                  >
                    Blockscout · {shortAddr(activeOracleAddr)}
                    <ExternalLinkIcon className="size-3" />
                  </a>
                )}
              </div>
            </div>

            {/* Per-Vault Registry */}
            <div className="space-y-2">
              <p className="text-xs font-semibold text-neutral-600 dark:text-neutral-300">
                Index Vault Contracts ({baskets.length})
              </p>
              <div className="grid gap-2.5 md:grid-cols-2">
                {baskets.map((basket) => {
                  const savedAddr = activeVaultMap[basket.id] ?? basket.vault_address
                  const live = Boolean(config?.vaults_onchain?.[basket.id])
                  return (
                    <div
                      key={basket.id}
                      className="flex flex-col gap-2 rounded-xl border border-black/8 bg-black/[0.02] p-3 dark:border-white/8 dark:bg-white/[0.02]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <label
                          htmlFor={`contract-vault-${basket.id}`}
                          className="truncate text-xs font-semibold text-neutral-800 dark:text-neutral-200"
                        >
                          {basket.symbol}{' '}
                          <span className="font-normal text-neutral-500 dark:text-neutral-400">
                            · {basket.name}
                          </span>
                        </label>
                        <StatusPill live={live} />
                      </div>
                      <GlassInput
                        id={`contract-vault-${basket.id}`}
                        size="md"
                        clearable={false}
                        value={vaultDrafts[basket.id] ?? savedAddr}
                        onValueChange={(v) =>
                          setVaultDrafts((prev) => ({ ...prev, [basket.id]: v }))
                        }
                        placeholder="0x..."
                        className="w-full font-mono text-xs"
                      />
                      <a
                        href={`${explorerBase}/address/${savedAddr}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 self-start font-mono text-[11px] text-neutral-600 underline decoration-neutral-400/60 underline-offset-2 transition-colors hover:text-emerald-600 dark:text-neutral-300 dark:decoration-neutral-500/60 dark:hover:text-emerald-400"
                      >
                        Blockscout · {shortAddr(savedAddr)}
                        <ExternalLinkIcon className="size-3" />
                      </a>
                    </div>
                  )
                })}
              </div>
            </div>

            {addressError && (
              <p
                role="alert"
                className="rounded-xl border border-rose-500/25 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-700 dark:text-rose-300"
              >
                {addressError}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <GlassButton
                size="md"
                material="tinted"
                className="bg-emerald-600 text-white"
                disabled={savingContracts || Boolean(addressError) || !hasContractChanges}
                onClick={() => void handleSaveContracts()}
              >
                {savingContracts ? 'Saving & Probing…' : 'Save Contract Addresses'}
              </GlassButton>
              <GlassButton
                size="md"
                disabled={savingContracts || !hasContractChanges}
                onClick={handleResetContractDrafts}
              >
                Reset Drafts
              </GlassButton>
            </div>
          </div>
        </div>

        {/* Fee Switches — 48px row (lg) */}
        <div className="rounded-2xl border border-black/10 bg-white/80 p-4 dark:border-white/10 dark:bg-white/[0.03]">
          <h2 className="text-sm font-semibold">Fee Schedule Parameters (Max 200 bps)</h2>
          <div className="mt-3 grid gap-4 sm:grid-cols-3">
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-neutral-600 dark:text-neutral-300">
                Mint Fee (bps)
              </label>
              <GlassInput
                size="lg"
                clearable={false}
                type="number"
                min="0"
                max="200"
                value={mintBps}
                onValueChange={setMintBps}
                end="bps"
                className="w-full"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-neutral-600 dark:text-neutral-300">
                Redeem Fee (bps)
              </label>
              <GlassInput
                size="lg"
                clearable={false}
                type="number"
                min="0"
                max="200"
                value={redeemBps}
                onValueChange={setRedeemBps}
                end="bps"
                className="w-full"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-neutral-600 dark:text-neutral-300">
                Rebalance Fee (bps)
              </label>
              <GlassInput
                size="lg"
                clearable={false}
                type="number"
                min="0"
                max="200"
                value={rebBps}
                onValueChange={setRebBps}
                end="bps"
                className="w-full"
              />
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <GlassButton
              size="lg"
              material="tinted"
              className="bg-emerald-600 text-white"
              disabled={busy}
              onClick={() => void handleSaveFees(true)}
            >
              Apply to All Vaults
            </GlassButton>
            <GlassButton
              size="lg"
              material="tinted"
              className="bg-neutral-900 text-white dark:bg-white dark:text-neutral-900"
              disabled={busy}
              onClick={() => void handleSaveFees(false)}
            >
              Update Factory Defaults Only
            </GlassButton>
          </div>
        </div>

        {/* Foundry Deploy Reference */}
        <div className="rounded-2xl border border-black/10 bg-white/80 p-4 text-xs dark:border-white/10 dark:bg-white/[0.03]">
          <h2 className="text-sm font-semibold">Foundry Deployment Commands (Testnet 46630 & Mainnet 4663)</h2>
          <pre className="mt-3 overflow-x-auto rounded-xl bg-neutral-950 p-3 font-mono text-[11px] leading-relaxed text-neutral-200">
{`# Robinhood Chain Testnet (Chain ID 46630)
forge script script/DeployTestnet.s.sol --rpc-url https://rpc.testnet.chain.robinhood.com --broadcast

# Robinhood Chain Mainnet (Chain ID 4663 · ChainlinkPriceOracle + USDG)
forge script script/DeployMainnet.s.sol --rpc-url https://rpc.chain.robinhood.com --broadcast`}
          </pre>
        </div>
      </div>
    </main>
  )
}
