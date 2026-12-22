import { fmtPct, fmtUsd, type BasketView, type CreateBasketPayload, type TokenWithBalance } from '@/lib/api'
import { CreateBasketDialog } from './CreateBasketDialog'

const ACTIVE_BAR_SHADES = [
  'bg-emerald-600 dark:bg-emerald-500',
  'bg-emerald-500/75 dark:bg-emerald-400/75',
  'bg-emerald-500/50 dark:bg-emerald-400/50',
  'bg-emerald-500/35 dark:bg-emerald-400/35',
  'bg-emerald-500/20 dark:bg-emerald-400/20',
]

const NEUTRAL_BAR_SHADES = [
  'bg-neutral-800 dark:bg-neutral-200',
  'bg-neutral-600 dark:bg-neutral-400',
  'bg-neutral-400 dark:bg-neutral-500',
  'bg-neutral-300 dark:bg-neutral-600',
  'bg-neutral-200 dark:bg-neutral-700',
]

export interface BasketSidebarProps {
  baskets: BasketView[]
  selectedId: string
  onSelect: (id: string) => void
  tokens: TokenWithBalance[]
  walletAddress?: string
  onCreateBasket: (payload: CreateBasketPayload) => Promise<void>
}

export function BasketSidebar({
  baskets,
  selectedId,
  onSelect,
  tokens,
  walletAddress,
  onCreateBasket,
}: BasketSidebarProps) {
  const totalTvl = baskets.reduce((acc, b) => acc + b.total_nav_usd, 0)

  return (
    <aside className="hood-panel flex min-h-0 flex-col gap-3 overflow-auto rounded-2xl border border-black/10 bg-white/80 p-4 shadow-none dark:border-white/10 dark:bg-white/[0.03]">
      <div className="flex items-baseline justify-between gap-2">
        <div>
          <h2 className="text-xs font-semibold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
            Index Vaults
          </h2>
          <p className="mt-0.5 text-lg font-semibold tracking-tight tabular-nums">
            {fmtUsd(totalTvl, true)}{' '}
            <span className="text-xs font-normal text-neutral-500 dark:text-neutral-400">TVL</span>
          </p>
        </div>
        <span className="shrink-0 rounded-full bg-black/5 px-2.5 py-0.5 text-xs font-medium text-neutral-600 tabular-nums dark:bg-white/10 dark:text-neutral-300">
          {baskets.length} vaults
        </span>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-auto pr-0.5">
        {baskets.map((basket) => {
          const active = basket.id === selectedId
          const pos = basket.change_24h_pct >= 0
          return (
            <button
              key={basket.id}
              type="button"
              aria-pressed={active}
              onClick={() => onSelect(basket.id)}
              className={`hood-panel group w-full cursor-pointer rounded-xl border p-3 text-left shadow-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                active
                  ? 'border-emerald-500/60 bg-emerald-500/[0.08] dark:border-emerald-400/50 dark:bg-emerald-500/[0.12]'
                  : 'border-black/8 bg-black/[0.015] hover:border-black/20 dark:border-white/8 dark:bg-white/[0.02] dark:hover:border-white/20'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold tracking-tight">{basket.symbol}</span>
                    {basket.needs_rebalance && (
                      <span className="rounded-md bg-black/8 px-1.5 py-0.5 text-[10px] font-semibold text-neutral-700 dark:bg-white/12 dark:text-neutral-200">
                        Drift {basket.max_drift_bps} bps
                      </span>
                    )}
                  </div>
                  <p className="truncate text-xs text-neutral-500 dark:text-neutral-400">{basket.name}</p>
                </div>
                <div className="shrink-0 text-right tabular-nums">
                  <p className="text-sm font-semibold">{fmtUsd(basket.nav_per_share)}</p>
                  <p
                    className={`text-xs font-medium ${
                      pos
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {fmtPct(basket.change_24h_pct)}
                  </p>
                </div>
              </div>

              <div className="mt-2.5 flex h-1.5 w-full gap-0.5 overflow-hidden rounded-full bg-black/5 dark:bg-white/10">
                {basket.constituents.map((c, idx) => (
                  <span
                    key={c.symbol}
                    className={
                      active
                        ? ACTIVE_BAR_SHADES[idx % ACTIVE_BAR_SHADES.length]
                        : NEUTRAL_BAR_SHADES[idx % NEUTRAL_BAR_SHADES.length]
                    }
                    style={{
                      width: `${(c.target_bps / 100).toFixed(1)}%`,
                    }}
                    title={`${c.symbol} ${(c.target_bps / 100).toFixed(0)}%`}
                  />
                ))}
              </div>

              <div className="mt-2 flex items-center justify-between text-[11px] text-neutral-500 tabular-nums dark:text-neutral-400">
                <span>TVL {fmtUsd(basket.total_nav_usd, true)}</span>
                <span>
                  {basket.user_shares > 0
                    ? `You: ${basket.user_shares.toFixed(2)} sh`
                    : `${basket.constituents.length} stocks`}
                </span>
              </div>
            </button>
          )
        })}
      </div>

      <div className="pt-1">
        <CreateBasketDialog
          tokens={tokens}
          walletAddress={walletAddress}
          onCreateBasket={onCreateBasket}
        />
      </div>
    </aside>
  )
}
