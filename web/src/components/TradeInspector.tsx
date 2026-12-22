import { useMemo, useState } from 'react'
import {
  GlassActionButton,
  GlassButtonGroup,
  GlassButtonGroupItem,
  GlassTabs,
} from '@/components/liquid-glass'
import { GlassInput } from '@/components/liquid-glass/glass-input'
import { GlassSelect } from '@/components/liquid-glass/glass-select'
import { fmtUsd, type BasketView } from '@/lib/api'

interface TradeInspectorProps {
  basket: BasketView
  paused: boolean
  chainId?: number
  executionMode?: 'onchain' | 'simulation'
  onMint: (
    basketId: string,
    usdAmount: number,
    settlementAsset: string,
    slippageBps: number,
  ) => Promise<void>
  onRedeem: (
    basketId: string,
    shares: number,
    settlementAsset: string,
    slippageBps: number,
  ) => Promise<void>
}

const SETTLEMENT_OPTIONS = [
  { value: 'USDC', label: 'USDC · Testnet Stable' },
  { value: 'USDG', label: 'USDG · Global Dollar' },
  { value: 'WETH', label: 'WETH · Wrapped ETH' },
]

const SLIPPAGE_OPTIONS = [
  { bps: 50, label: '0.5%' },
  { bps: 100, label: '1.0%' },
  { bps: 200, label: '2.0%' },
] as const

export function TradeInspector({
  basket,
  paused,
  chainId = 46630,
  executionMode = 'simulation',
  onMint,
  onRedeem,
}: TradeInspectorProps) {
  const [mode, setMode] = useState<'mint' | 'redeem'>('mint')
  const [settlement, setSettlement] = useState<string | null>('USDC')
  const [amountStr, setAmountStr] = useState('1000')
  const [slippageBps, setSlippageBps] = useState<number>(50)
  const [resetCounter, setResetCounter] = useState(0)

  const amount = Number.parseFloat(amountStr)
  const validAmount = Number.isFinite(amount) && amount > 0
  const isOnChain = executionMode === 'onchain'

  const quote = useMemo(() => {
    if (!validAmount) {
      return { feeUsd: 0, netUsd: 0, shares: 0, grossUsd: 0, minShares: 0, minNetUsd: 0 }
    }
    const slipFactor = Math.max(0, 1 - slippageBps / 10_000)
    if (mode === 'mint') {
      const feeUsd = (amount * basket.mint_fee_bps) / 10_000
      const netUsd = amount - feeUsd
      const shares = basket.nav_per_share > 0 ? netUsd / basket.nav_per_share : 0
      return {
        feeUsd,
        netUsd,
        shares,
        grossUsd: amount,
        minShares: shares * slipFactor,
        minNetUsd: netUsd * slipFactor,
      }
    }
    const grossUsd = amount * basket.nav_per_share
    const feeUsd = (grossUsd * basket.redeem_fee_bps) / 10_000
    const netUsd = grossUsd - feeUsd
    return {
      feeUsd,
      netUsd,
      shares: amount,
      grossUsd,
      minShares: amount,
      minNetUsd: netUsd * slipFactor,
    }
  }, [amount, validAmount, mode, basket, slippageBps])

  const validationError = useMemo(() => {
    if (paused) {
      return 'Factory is paused by protocol owner.'
    }
    if (amountStr.trim() === '') {
      return mode === 'mint'
        ? 'Enter a USD deposit amount to mint shares.'
        : `Enter ${basket.symbol} shares to redeem.`
    }
    if (!validAmount) {
      return 'Enter a valid amount greater than 0.'
    }
    if (mode === 'redeem') {
      if (basket.user_shares <= 0) {
        return `You hold 0 ${basket.symbol} shares. Mint shares first to redeem.`
      }
      if (amount > basket.user_shares + 1e-6) {
        return `Exceeds held balance (${basket.user_shares.toFixed(4)} ${basket.symbol}).`
      }
    }
    return null
  }, [paused, amountStr, validAmount, mode, amount, basket.user_shares, basket.symbol])

  const canSubmit = validationError === null

  const handleModeChange = (next: string) => {
    const m = next as 'mint' | 'redeem'
    setMode(m)
    setResetCounter((c) => c + 1)
    if (m === 'mint') {
      setAmountStr('1000')
    } else {
      setAmountStr(basket.user_shares > 0 ? (basket.user_shares * 0.5).toFixed(4) : '0')
    }
  }

  const handleExecute = async () => {
    if (!canSubmit) {
      throw new Error(validationError ?? 'Invalid order parameters')
    }
    const asset = settlement ?? 'USDC'
    if (mode === 'mint') {
      await onMint(basket.id, amount, asset, slippageBps)
    } else {
      await onRedeem(basket.id, amount, asset, slippageBps)
    }
    window.setTimeout(() => setResetCounter((c) => c + 1), 1600)
  }

  return (
    <aside className="flex min-h-0 flex-col justify-between gap-4 overflow-auto rounded-2xl border border-black/10 bg-white/80 p-4 dark:border-white/10 dark:bg-white/[0.03]">
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">Trade {basket.symbol}</h2>
            <span className="text-xs font-medium text-neutral-500 tabular-nums dark:text-neutral-400">
              NAV {fmtUsd(basket.nav_per_share)}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                isOnChain
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : 'bg-black/6 text-neutral-700 dark:bg-white/10 dark:text-neutral-300'
              }`}
            >
              <span
                className={`size-1.5 rounded-full ${isOnChain ? 'bg-emerald-500' : 'bg-neutral-400'}`}
              />
              {isOnChain ? `On-Chain · ${chainId}` : 'Testnet Simulator'}
            </span>
            <span className="text-[11px] text-neutral-500 tabular-nums dark:text-neutral-400">
              Slippage {(slippageBps / 100).toFixed(1)}%
            </span>
          </div>
        </div>

        <GlassTabs
          aria-label="Trade direction"
          size="md"
          value={mode}
          onValueChange={handleModeChange}
          options={[
            { value: 'mint', label: 'Mint Shares' },
            { value: 'redeem', label: 'Redeem' },
          ]}
        />

        <GlassSelect
          label={mode === 'mint' ? 'Deposit Asset' : 'Receive Asset'}
          placeholder="Select settlement token"
          className="w-full"
          value={settlement}
          onValueChange={setSettlement}
          options={SETTLEMENT_OPTIONS}
        />

        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between text-xs font-medium">
            <label htmlFor="trade-amount" className="text-neutral-700 dark:text-neutral-300">
              {mode === 'mint' ? 'Deposit Value (USD)' : `Shares to Burn (${basket.symbol})`}
            </label>
            <span className="text-neutral-500 tabular-nums dark:text-neutral-400">
              Held: {basket.user_shares.toFixed(2)} sh
            </span>
          </div>
          <GlassInput
            id="trade-amount"
            size="lg"
            type="number"
            min="0"
            step="any"
            value={amountStr}
            onValueChange={(v) => {
              setAmountStr(v)
              setResetCounter((c) => c + 1)
            }}
            start={mode === 'mint' ? '$' : basket.symbol}
            placeholder={mode === 'mint' ? '1000' : '5.00'}
            className="w-full"
          />

          <GlassButtonGroup aria-label="Quick amount presets" size="sm" className="w-full">
            {mode === 'mint' ? (
              <>
                {[100, 500, 1000, 5000].map((val) => (
                  <GlassButtonGroupItem
                    key={val}
                    className="flex-1"
                    onClick={() => {
                      setAmountStr(String(val))
                      setResetCounter((c) => c + 1)
                    }}
                  >
                    ${val >= 1000 ? `${val / 1000}K` : val}
                  </GlassButtonGroupItem>
                ))}
              </>
            ) : (
              <>
                {[0.25, 0.5, 0.75, 1].map((pct) => (
                  <GlassButtonGroupItem
                    key={pct}
                    className="flex-1"
                    disabled={basket.user_shares <= 0}
                    onClick={() => {
                      setAmountStr((basket.user_shares * pct).toFixed(4))
                      setResetCounter((c) => c + 1)
                    }}
                  >
                    {pct === 1 ? 'Max' : `${pct * 100}%`}
                  </GlassButtonGroupItem>
                ))}
              </>
            )}
          </GlassButtonGroup>
        </div>

        {/* Slippage Tolerance Selector */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-xs font-medium">
            <span className="text-neutral-700 dark:text-neutral-300">Slippage Tolerance</span>
            <span className="text-neutral-500 tabular-nums dark:text-neutral-400">
              {(slippageBps / 100).toFixed(1)}% ({slippageBps} bps)
            </span>
          </div>
          <GlassButtonGroup aria-label="Slippage tolerance" size="sm" className="w-full">
            {SLIPPAGE_OPTIONS.map((opt) => {
              const active = slippageBps === opt.bps
              return (
                <GlassButtonGroupItem
                  key={opt.bps}
                  aria-pressed={active}
                  className={
                    active ? 'flex-1 bg-emerald-600 text-white' : 'flex-1'
                  }
                  onClick={() => {
                    setSlippageBps(opt.bps)
                    setResetCounter((c) => c + 1)
                  }}
                >
                  {opt.label}
                </GlassButtonGroupItem>
              )
            })}
          </GlassButtonGroup>
        </div>

        <div className="space-y-2 rounded-xl border border-black/8 bg-black/[0.02] p-3 text-xs dark:border-white/8 dark:bg-white/[0.02]">
          <div className="flex items-center justify-between">
            <span className="text-neutral-500 dark:text-neutral-400">
              {mode === 'mint' ? 'Estimated Shares Out' : 'Estimated Net Payout'}
            </span>
            <span className="font-semibold tabular-nums">
              {mode === 'mint'
                ? `${quote.shares.toFixed(4)} ${basket.symbol}`
                : fmtUsd(quote.netUsd)}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-neutral-500 dark:text-neutral-400">
              {mode === 'mint' ? 'Min Shares Protected' : 'Min Payout Protected'}
            </span>
            <span className="font-medium tabular-nums text-emerald-700 dark:text-emerald-300">
              {mode === 'mint'
                ? `${quote.minShares.toFixed(4)} ${basket.symbol}`
                : fmtUsd(quote.minNetUsd)}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-neutral-500 dark:text-neutral-400">
              Protocol Fee ({mode === 'mint' ? basket.mint_fee_bps : basket.redeem_fee_bps} bps)
            </span>
            <span className="tabular-nums">{fmtUsd(quote.feeUsd)}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-neutral-500 dark:text-neutral-400">Your Position Value</span>
            <span className="font-medium tabular-nums">{fmtUsd(basket.user_value_usd)}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-neutral-500 dark:text-neutral-400">Execution Route</span>
            <span className="font-mono text-[11px]">
              {isOnChain ? `On-Chain · ${chainId}` : `Simulator · ${chainId}`}
            </span>
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-2">
        {validationError && (
          <p
            role="alert"
            className="rounded-xl border border-black/15 bg-black/[0.04] px-3 py-2 text-center text-xs font-medium text-neutral-700 dark:border-white/15 dark:bg-white/[0.06] dark:text-neutral-200"
          >
            {validationError}
          </p>
        )}
        <GlassActionButton
          resetKey={`${basket.id}-${mode}-${slippageBps}-${resetCounter}`}
          size="lg"
          material="tinted"
          aria-label={mode === 'mint' ? `Mint ${basket.symbol}` : `Redeem ${basket.symbol}`}
          className="w-full bg-emerald-600 text-white"
          disabled={!canSubmit}
          pendingLabel={
            isOnChain
              ? 'Signing Tx'
              : mode === 'mint'
                ? 'Minting'
                : 'Redeeming'
          }
          successLabel={mode === 'mint' ? 'Minted' : 'Redeemed'}
          errorLabel="Failed · Retry"
          onAction={handleExecute}
        >
          {mode === 'mint' ? `Mint ${basket.symbol}` : `Redeem ${basket.symbol}`}
        </GlassActionButton>
      </div>
    </aside>
  )
}
