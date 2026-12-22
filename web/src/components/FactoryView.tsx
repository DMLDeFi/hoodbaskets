import { useMemo, useState } from 'react'
import { GlassButton, GlassButtonGroup, GlassButtonGroupItem } from '@/components/liquid-glass'
import { GlassInput } from '@/components/liquid-glass/glass-input'
import type { CreateBasketPayload, TokenWithBalance } from '@/lib/api'
import { LayersIcon } from './Icons'
import { TokenLogo } from './TokenLogo'

export interface FactoryViewProps {
  tokens: TokenWithBalance[]
  walletAddress?: string
  onCreateBasket: (payload: CreateBasketPayload) => Promise<void>
}

const FLAT_INPUT_OPTICS = { shadow: 0 } as const

export function FactoryView({ tokens, walletAddress, onCreateBasket }: FactoryViewProps) {
  const equities = useMemo(() => tokens.filter((t) => !t.is_settlement), [tokens])
  const [name, setName] = useState('US Innovation Tilt')
  const [symbol, setSymbol] = useState('H-INNO')
  const [description, setDescription] = useState(
    'Custom weighted Stock Token index deployed via HoodBaskets Factory.',
  )
  const [seedUsd, setSeedUsd] = useState('25000')
  const [mintFee, setMintFee] = useState('20')
  const [redeemFee, setRedeemFee] = useState('20')
  const [rebFee, setRebFee] = useState('15')
  const [weights, setWeights] = useState<Record<string, number>>({
    TSLA: 3500,
    PLTR: 3000,
    AMD: 2000,
    AMZN: 1500,
  })
  const [lastCalldata, setLastCalldata] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const totalBps = Object.values(weights).reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0)
  const activeEntries = Object.entries(weights).filter(([, bps]) => bps > 0)
  const isValid =
    name.trim().length >= 3 &&
    symbol.trim().length >= 2 &&
    totalBps === 10_000 &&
    activeEntries.length >= 2 &&
    activeEntries.length <= 6

  const applyPreset = (preset: 'ai' | 'tech' | 'equal') => {
    if (preset === 'ai') {
      setName('AI Compute Trio')
      setSymbol('H-AIC')
      setWeights({ AMD: 4000, PLTR: 3500, AMZN: 2500 })
    } else if (preset === 'tech') {
      setName('Big Tech Quartet')
      setSymbol('H-BIG4')
      setWeights({ AMZN: 3000, TSLA: 3000, NFLX: 2000, AMD: 2000 })
    } else {
      setName('Equal Weight 5')
      setSymbol('H-EQ5')
      setWeights({ SPY: 2000, AMZN: 2000, TSLA: 2000, AMD: 2000, PLTR: 2000 })
    }
  }

  const liveCalldata = useMemo(() => {
    const addrBySym = Object.fromEntries(equities.map((t) => [t.symbol, t.address]))
    const addrs = activeEntries.map(([s]) => addrBySym[s] ?? '0x0')
    const bpsList = activeEntries.map(([, b]) => b)
    return `BasketFactory.createBasket("${name || 'Custom'}", "${(symbol || 'H-X').toUpperCase()}", [${addrs.join(', ')}], [${bpsList.join(', ')}], ${mintFee || 20}, ${redeemFee || 20}, ${rebFee || 15}, 150)`
  }, [equities, activeEntries, name, symbol, mintFee, redeemFee, rebFee])

  const handleSubmit = async () => {
    if (!isValid) return
    setBusy(true)
    try {
      await onCreateBasket({
        name: name.trim(),
        symbol: symbol.trim().toUpperCase(),
        description: description.trim(),
        targets: activeEntries.map(([s, b]) => ({ symbol: s, target_bps: b })),
        mint_fee_bps: Number.parseInt(mintFee, 10) || 20,
        redeem_fee_bps: Number.parseInt(redeemFee, 10) || 20,
        rebalance_fee_bps: Number.parseInt(rebFee, 10) || 15,
        threshold_bps: 150,
        initial_seed_usd: Number.parseFloat(seedUsd) || 25_000,
        creator_wallet: walletAddress,
      })
      setLastCalldata(liveCalldata)
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="min-h-0 overflow-auto p-3 sm:p-4">
      <div className="mx-auto grid max-w-6xl gap-4 lg:grid-cols-[1.2fr_1fr]">
        {/* Left: Basket Configuration */}
        <div className="hood-panel flex min-w-0 flex-col gap-4 rounded-2xl border border-black/10 bg-white/80 p-4 shadow-none sm:p-5 dark:border-white/10 dark:bg-white/[0.03] [&_[data-glass-host]]:shadow-none">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <LayersIcon className="size-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <div>
                <h1 className="text-base font-semibold tracking-tight">BasketFactory Studio</h1>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  Permissionlessly launch a new ERC-20 Stock Token index vault
                </p>
              </div>
            </div>

            <GlassButtonGroup aria-label="Preset allocations" size="sm">
              <GlassButtonGroupItem onClick={() => applyPreset('ai')}>AI Trio</GlassButtonGroupItem>
              <GlassButtonGroupItem onClick={() => applyPreset('tech')}>Big Tech</GlassButtonGroupItem>
              <GlassButtonGroupItem onClick={() => applyPreset('equal')}>Equal 5</GlassButtonGroupItem>
            </GlassButtonGroup>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label
                htmlFor="factory-vault-name"
                className="mb-1.5 block text-xs font-medium text-neutral-600 dark:text-neutral-300"
              >
                Vault Name
              </label>
              <GlassInput
                id="factory-vault-name"
                size="lg"
                value={name}
                onValueChange={setName}
                placeholder="e.g. Semiconductor Leaders"
                optics={FLAT_INPUT_OPTICS}
                className="w-full shadow-none"
              />
            </div>
            <div>
              <label
                htmlFor="factory-vault-symbol"
                className="mb-1.5 block text-xs font-medium text-neutral-600 dark:text-neutral-300"
              >
                Ticker Symbol
              </label>
              <GlassInput
                id="factory-vault-symbol"
                size="lg"
                value={symbol}
                onValueChange={setSymbol}
                placeholder="H-SEMI"
                optics={FLAT_INPUT_OPTICS}
                className="w-full shadow-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="factory-vault-description"
              className="mb-1.5 block text-xs font-medium text-neutral-600 dark:text-neutral-300"
            >
              Strategy Description
            </label>
            <GlassInput
              id="factory-vault-description"
              size="lg"
              value={description}
              onValueChange={setDescription}
              placeholder="Describe the Stock Token index thesis..."
              optics={FLAT_INPUT_OPTICS}
              className="w-full shadow-none"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <div>
              <label
                htmlFor="factory-seed-tvl"
                className="mb-1.5 block text-xs font-medium text-neutral-600 dark:text-neutral-300"
              >
                Seed TVL
              </label>
              <GlassInput
                id="factory-seed-tvl"
                size="lg"
                clearable={false}
                type="number"
                value={seedUsd}
                onValueChange={setSeedUsd}
                start="$"
                optics={FLAT_INPUT_OPTICS}
                className="w-full shadow-none"
              />
            </div>
            <div>
              <label
                htmlFor="factory-mint-fee"
                className="mb-1.5 block text-xs font-medium text-neutral-600 dark:text-neutral-300"
              >
                Mint Fee
              </label>
              <GlassInput
                id="factory-mint-fee"
                size="lg"
                clearable={false}
                type="number"
                value={mintFee}
                onValueChange={setMintFee}
                end="bps"
                optics={FLAT_INPUT_OPTICS}
                className="w-full shadow-none"
              />
            </div>
            <div>
              <label
                htmlFor="factory-redeem-fee"
                className="mb-1.5 block text-xs font-medium text-neutral-600 dark:text-neutral-300"
              >
                Redeem Fee
              </label>
              <GlassInput
                id="factory-redeem-fee"
                size="lg"
                clearable={false}
                type="number"
                value={redeemFee}
                onValueChange={setRedeemFee}
                end="bps"
                optics={FLAT_INPUT_OPTICS}
                className="w-full shadow-none"
              />
            </div>
            <div>
              <label
                htmlFor="factory-rebalance-fee"
                className="mb-1.5 block text-xs font-medium text-neutral-600 dark:text-neutral-300"
              >
                Rebalance
              </label>
              <GlassInput
                id="factory-rebalance-fee"
                size="lg"
                clearable={false}
                type="number"
                value={rebFee}
                onValueChange={setRebFee}
                end="bps"
                optics={FLAT_INPUT_OPTICS}
                className="w-full shadow-none"
              />
            </div>
          </div>

          <div className="pt-1">
            <GlassButton
              size="lg"
              material="tinted"
              aria-label={`Deploy ${symbol.toUpperCase() || 'Basket'} Vault`}
              className="w-full bg-emerald-600 text-white shadow-none"
              disabled={!isValid || busy}
              onClick={handleSubmit}
            >
              {busy ? 'Deploying Basket Vault…' : `Deploy ${symbol.toUpperCase() || 'Basket'} Vault`}
            </GlassButton>
          </div>
        </div>

        {/* Right: Weights + Solidity Calldata Preview */}
        <div className="flex min-w-0 flex-col gap-4">
          <div className="hood-panel rounded-2xl border border-black/10 bg-white/80 p-4 shadow-none sm:p-5 dark:border-white/10 dark:bg-white/[0.03]">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">Constituent Weights</h2>
              <span
                className={`text-xs font-semibold tabular-nums ${
                  totalBps === 10_000
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-neutral-500 dark:text-neutral-400'
                }`}
              >
                {totalBps.toLocaleString()} / 10,000 bps
              </span>
            </div>

            <div className="space-y-2">
              {equities.map((t) => {
                const bps = weights[t.symbol] ?? 0
                return (
                  <div
                    key={t.symbol}
                    className="flex items-center justify-between gap-2 rounded-xl border border-black/8 bg-black/[0.02] px-3 py-2 text-xs shadow-none transition-colors duration-300 ease-in hover:border-black/15 dark:border-white/8 dark:bg-white/[0.02] dark:hover:border-white/15"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <TokenLogo symbol={t.symbol} className="size-5" />
                      <span className="font-semibold">{t.symbol}</span>
                      <span className="truncate text-neutral-500 dark:text-neutral-400">
                        ${t.price_usd.toFixed(2)}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <input
                        type="number"
                        aria-label={`${t.symbol} target weight in basis points`}
                        min="0"
                        max="10000"
                        step="500"
                        value={bps}
                        onChange={(e) => {
                          const v = Math.max(0, Math.min(10_000, Number.parseInt(e.target.value, 10) || 0))
                          setWeights((prev) => ({ ...prev, [t.symbol]: v }))
                        }}
                        className="w-20 rounded-lg border border-black/15 bg-white px-2.5 py-1 text-right font-mono text-xs shadow-none outline-none transition-colors duration-300 ease-in focus:border-emerald-500 sm:w-24 dark:border-white/15 dark:bg-black/40 dark:focus:border-emerald-400"
                      />
                      <span className="w-10 text-right font-medium text-neutral-500 tabular-nums sm:w-12 dark:text-neutral-400">
                        {(bps / 100).toFixed(0)}%
                      </span>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          <div className="hood-panel rounded-2xl border border-black/10 bg-white/80 p-4 text-xs shadow-none dark:border-white/10 dark:bg-white/[0.03]">
            <h2 className="text-sm font-semibold">Solidity Factory Calldata Preview</h2>
            <p className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
              Maps directly to <code className="font-mono">BasketFactory.createBasket(...)</code> on Chain 46630
            </p>
            <pre className="mt-2.5 overflow-x-auto rounded-xl bg-neutral-950 p-3 font-mono text-[11px] leading-relaxed break-all whitespace-pre-wrap text-neutral-200 sm:break-words">
              {lastCalldata ?? liveCalldata}
            </pre>
          </div>
        </div>
      </div>
    </main>
  )
}
