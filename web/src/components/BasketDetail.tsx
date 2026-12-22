import type { CSSProperties } from 'react'
import { GlassCard, GlassSlideToConfirm } from '@/components/liquid-glass'
import { fmtPct, fmtUsd, shortAddr, type ActivityEvent, type BasketView } from '@/lib/api'
import { ExternalLinkIcon, ScaleIcon } from './Icons'
import { TokenLogo, TokenMarqueeRow } from './TokenLogo'

export interface BasketDetailProps {
  basket: BasketView
  activity: ActivityEvent[]
  onRebalance: (basketId: string) => Promise<void>
}

type ActivityEventWithChain = ActivityEvent & {
  onchain?: boolean
  explorer_tx_url?: string | null
  tx_verified?: boolean | null
}

const EXPLORER_TX_BASE = 'https://explorer.testnet.chain.robinhood.com/tx/'

const FADE_MASK = `url("data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 1" preserveAspectRatio="none"><linearGradient id="f"><stop offset="0" stop-opacity="0"/><stop offset=".12"/><stop offset=".88"/><stop offset="1" stop-opacity="0"/></linearGradient><rect width="100" height="1" fill="url(#f)"/></svg>',
)}")`

const fadeStyle: CSSProperties = {
  maskImage: FADE_MASK,
  WebkitMaskImage: FADE_MASK,
  maskSize: '100% 100%',
  WebkitMaskSize: '100% 100%',
  maskRepeat: 'no-repeat',
  WebkitMaskRepeat: 'no-repeat',
}

export function BasketDetail({ basket, activity, onRebalance }: BasketDetailProps) {
  const pos = basket.change_24h_pct >= 0
  const recent = activity.slice(0, 6)

  return (
    <section className="flex min-h-0 min-w-0 flex-col gap-3 overflow-auto pr-0.5">
      {/* Hero stage: moving tradable asset ribbons behind centered header + two compact GlassCard live tiles */}
      <div className="hood-panel relative shrink-0 overflow-hidden rounded-2xl border border-black/10 bg-neutral-100/90 px-4 py-6 shadow-none sm:px-5 dark:border-white/10 dark:bg-[#141418]">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 flex flex-col justify-center gap-3 overflow-hidden"
          style={fadeStyle}
        >
          <TokenMarqueeRow shift={0} seconds={38} />
          <TokenMarqueeRow shift={3} seconds={46} reverse />
        </div>

        <div className="relative z-10 flex flex-col items-center gap-4 text-center">
          <div className="w-full max-w-lg rounded-2xl border border-black/8 bg-white/85 p-4 shadow-none backdrop-blur-md dark:border-white/10 dark:bg-black/60">
            <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5">
              <span className="text-xs font-semibold tracking-wider text-emerald-700 uppercase dark:text-emerald-300">
                {basket.symbol} Vault
              </span>
              <span className="text-xs text-neutral-500 dark:text-neutral-400">
                · {shortAddr(basket.vault_address)}
              </span>
            </div>
            <h1 className="mt-1 text-xl font-semibold tracking-tight">{basket.name}</h1>
            <p className="mt-1 text-xs leading-relaxed text-neutral-600 dark:text-neutral-300">
              {basket.description}
            </p>
          </div>

          <div className="grid w-full max-w-md grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4">
            <GlassCard live className="flex flex-col justify-between p-4 text-left">
              <div>
                <p className="text-[11px] font-semibold tracking-wide uppercase opacity-75">
                  Share NAV
                </p>
                <p className="mt-1 text-3xl font-semibold tracking-tight tabular-nums">
                  {fmtUsd(basket.nav_per_share)}
                </p>
              </div>
              <div className="mt-3 flex items-center justify-between gap-3 text-xs font-medium tabular-nums">
                <span className={pos ? 'text-emerald-600 dark:text-emerald-300' : 'text-rose-500'}>
                  {fmtPct(basket.change_24h_pct)} 24h
                </span>
                <span className="opacity-70">{basket.total_shares.toFixed(1)} sh</span>
              </div>
            </GlassCard>

            <GlassCard live className="flex flex-col justify-between p-4 text-left">
              <div>
                <p className="text-[11px] font-semibold tracking-wide uppercase opacity-75">
                  Vault TVL
                </p>
                <p className="mt-1 text-3xl font-semibold tracking-tight tabular-nums">
                  {fmtUsd(basket.total_nav_usd, true)}
                </p>
              </div>
              <div className="mt-3 flex items-center justify-between gap-3 text-xs font-medium tabular-nums">
                <span>Drift {basket.max_drift_bps} bps</span>
                <span className="opacity-70">
                  Fee {basket.mint_fee_bps}/{basket.redeem_fee_bps} bps
                </span>
              </div>
            </GlassCard>
          </div>
        </div>
      </div>

      {/* Constituents & Live Allocation Table (plain panel) */}
      <div className="hood-panel shrink-0 rounded-2xl border border-black/10 bg-white/80 p-4 shadow-none dark:border-white/10 dark:bg-white/[0.03]">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold">Underlying Stock Tokens</h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Verified Robinhood Chain Testnet (46630) ERC-20 tokens & live oracle weights
            </p>
          </div>
          <span className="text-xs font-medium text-neutral-500 tabular-nums dark:text-neutral-400">
            Rebalance threshold: {basket.threshold_bps} bps
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-black/8 text-[11px] font-semibold tracking-wider text-neutral-500 uppercase dark:border-white/10 dark:text-neutral-400">
                <th className="py-2 pr-3">Token</th>
                <th className="py-2 px-2 text-right">Oracle Price</th>
                <th className="py-2 px-2 text-right">Target</th>
                <th className="py-2 px-2 text-right">Current</th>
                <th className="py-2 px-2 text-right">Drift</th>
                <th className="py-2 px-2 text-right">Vault Holding</th>
                <th className="py-2 pl-2 text-right">Contract</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/6 dark:divide-white/8">
              {basket.constituents.map((c) => {
                const driftAbs = Math.abs(c.drift_bps)
                const driftWarn = driftAbs >= basket.threshold_bps
                return (
                  <tr
                    key={c.symbol}
                    className="transition-colors duration-300 ease-in hover:bg-black/[0.02] dark:hover:bg-white/[0.02]"
                  >
                    <td className="py-2.5 pr-3">
                      <div className="flex items-center gap-2.5">
                        <TokenLogo symbol={c.symbol} className="size-6" />
                        <div>
                          <p className="font-semibold text-neutral-900 dark:text-neutral-100">
                            {c.symbol}
                          </p>
                          <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                            {c.name.replace(' • Robinhood Token', '')}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 px-2 text-right tabular-nums">
                      <p className="font-medium">{fmtUsd(c.price_usd)}</p>
                      <p
                        className={`text-[11px] ${
                          c.change_24h_pct >= 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {fmtPct(c.change_24h_pct)}
                      </p>
                    </td>
                    <td className="py-2.5 px-2 text-right font-medium tabular-nums">
                      {(c.target_bps / 100).toFixed(1)}%
                    </td>
                    <td className="py-2.5 px-2 text-right font-medium tabular-nums">
                      {(c.current_bps / 100).toFixed(1)}%
                    </td>
                    <td className="py-2.5 px-2 text-right tabular-nums">
                      <span
                        className={`inline-block rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${
                          driftWarn
                            ? 'border border-black/15 bg-black/8 text-neutral-900 dark:border-white/20 dark:bg-white/12 dark:text-white'
                            : 'bg-black/5 text-neutral-600 dark:bg-white/10 dark:text-neutral-300'
                        }`}
                      >
                        {c.drift_bps > 0 ? `+${c.drift_bps}` : c.drift_bps} bps
                      </span>
                    </td>
                    <td className="py-2.5 px-2 text-right tabular-nums">
                      <p className="font-medium">{c.quantity.toFixed(2)}</p>
                      <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                        {fmtUsd(c.value_usd, true)}
                      </p>
                    </td>
                    <td className="py-2.5 pl-2 text-right">
                      <a
                        href={c.explorer_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-mono text-[11px] text-neutral-600 underline decoration-neutral-400/60 underline-offset-2 transition-colors hover:text-emerald-600 dark:text-neutral-300 dark:decoration-neutral-500/60 dark:hover:text-emerald-400"
                      >
                        {shortAddr(c.address)}
                        <ExternalLinkIcon className="size-3" />
                      </a>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Oracle Rebalance Engine + Slide-to-Confirm */}
      <div className="hood-panel shrink-0 rounded-2xl border border-black/10 bg-white/80 p-4 shadow-none dark:border-white/10 dark:bg-white/[0.03]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ScaleIcon className="size-4 text-emerald-600 dark:text-emerald-400" />
            <h2 className="text-sm font-semibold">Oracle Rebalance Engine</h2>
          </div>
          <span
            className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
              basket.needs_rebalance
                ? 'bg-black/8 text-neutral-800 dark:bg-white/12 dark:text-neutral-100'
                : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
            }`}
          >
            {basket.needs_rebalance
              ? `Actionable · ${basket.max_drift_bps} bps max drift`
              : `Balanced · ${basket.max_drift_bps} bps max drift`}
          </span>
        </div>

        {basket.rebalance_legs.length > 0 ? (
          <div className="mt-3 grid gap-2 sm:grid-cols-3">
            {basket.rebalance_legs.map((leg) => (
              <div
                key={leg.symbol}
                className="flex items-center justify-between rounded-xl border border-black/8 bg-black/[0.02] px-3 py-2 text-xs dark:border-white/8 dark:bg-white/[0.02]"
              >
                <div>
                  <span
                    className={`font-semibold ${
                      leg.action === 'BUY'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {leg.action}
                  </span>{' '}
                  <span className="font-semibold">{leg.symbol}</span>
                  <p className="text-[11px] text-neutral-500 tabular-nums dark:text-neutral-400">
                    {leg.delta_tokens.toFixed(3)} tok
                  </p>
                </div>
                <span className="font-semibold tabular-nums">{fmtUsd(leg.delta_usd)}</span>
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-2 text-xs text-neutral-500 dark:text-neutral-400">
            Vault weights match target allocations. Trigger a market move from the toolbar or Tokens tab to test drift rebalancing.
          </p>
        )}

        <div className="hood-rebalance-slider mt-4 rounded-full border border-black/10 bg-neutral-100/90 p-1 dark:border-white/15 dark:bg-[#141418]">
          <GlassSlideToConfirm
            size="md"
            fillClassName="bg-emerald-600 text-white dark:bg-emerald-600 dark:text-white"
            pendingLabel="Rebalancing"
            successLabel="Rebalanced"
            errorLabel="Failed, slide to retry"
            resetAfter={2400}
            disabled={basket.rebalance_legs.length === 0}
            onConfirm={() => onRebalance(basket.id)}
          >
            {`Slide to rebalance ${basket.symbol} (${basket.rebalance_fee_bps} bps fee)`}
          </GlassSlideToConfirm>
        </div>
      </div>

      {/* Recent Protocol Activity */}
      <div className="hood-panel shrink-0 rounded-2xl border border-black/10 bg-white/80 p-4 shadow-none dark:border-white/10 dark:bg-white/[0.03]">
        <h2 className="text-sm font-semibold">Recent Protocol Activity</h2>
        <div className="mt-2.5 divide-y divide-black/6 dark:divide-white/8">
          {recent.length === 0 ? (
            <p className="py-3 text-xs text-neutral-500 dark:text-neutral-400">
              No vault activity yet. Mint shares or trigger a rebalance to record events.
            </p>
          ) : (
            recent.map((rawEvt) => {
              const evt = rawEvt as ActivityEventWithChain
              const txUrl =
                evt.explorer_tx_url ??
                (evt.onchain && evt.tx_hash ? `${EXPLORER_TX_BASE}${evt.tx_hash}` : null)
              const isOnchain = Boolean(evt.onchain || txUrl)

              return (
                <div key={evt.id} className="flex items-center justify-between gap-3 py-2 text-xs">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded bg-black/5 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide dark:bg-white/10">
                        {evt.kind}
                      </span>
                      {isOnchain && (
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                            evt.tx_verified === false
                              ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                              : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          }`}
                        >
                          {evt.tx_verified === false ? 'Reverted' : 'On-Chain'}
                        </span>
                      )}
                      <span className="truncate font-medium">{evt.summary}</span>
                    </div>
                    <p className="mt-0.5 flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-neutral-500 dark:text-neutral-400">
                      <span>{shortAddr(evt.wallet)}</span>
                      <span aria-hidden>·</span>
                      {txUrl ? (
                        <a
                          href={txUrl}
                          target="_blank"
                          rel="noreferrer"
                          aria-label={`View transaction ${shortAddr(evt.tx_hash)} on Robinhood Blockscout explorer`}
                          className="inline-flex items-center gap-1 text-neutral-600 underline decoration-neutral-400/60 underline-offset-2 transition-colors hover:text-emerald-600 dark:text-neutral-300 dark:decoration-neutral-500/60 dark:hover:text-emerald-400"
                        >
                          tx {shortAddr(evt.tx_hash)}
                          <ExternalLinkIcon className="size-3" />
                        </a>
                      ) : (
                        <span>tx {shortAddr(evt.tx_hash)}</span>
                      )}
                    </p>
                  </div>
                  <div className="shrink-0 text-right tabular-nums">
                    <p className="font-semibold">{fmtUsd(evt.usd_value)}</p>
                    {evt.fee_usd > 0 && (
                      <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                        fee {fmtUsd(evt.fee_usd)}
                      </p>
                    )}
                  </div>
                </div>
              )
            })
          )}
        </div>
      </div>
    </section>
  )
}
