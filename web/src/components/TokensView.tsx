import { GlassButton } from '@/components/liquid-glass'
import { fmtPct, fmtUsd, shortAddr, type TokenWithBalance } from '@/lib/api'
import { DEMO_WALLET } from '@/lib/wallet'
import { BoltIcon, ExternalLinkIcon, WalletIcon } from './Icons'
import { TokenLogo } from './TokenLogo'

export interface TokensViewProps {
  tokens: TokenWithBalance[]
  ethBalance: number | null
  walletAddress?: string
  walletMode?: 'injected' | 'demo'
  onSimulateOracle: (body: { preset?: string; ticker?: string; pct_change?: number }) => Promise<void>
}

const FAUCET_URL = 'https://faucet.testnet.chain.robinhood.com'

export function TokensView({
  tokens,
  ethBalance,
  walletAddress,
  walletMode,
  onSimulateOracle,
}: TokensViewProps) {
  const equities = tokens.filter((t) => !t.is_settlement)
  const settlements = tokens.filter((t) => t.is_settlement)

  const isDemoWallet =
    walletMode === 'demo' ||
    (Boolean(walletAddress) && walletAddress!.toLowerCase() === DEMO_WALLET.toLowerCase())

  const allRpcBalancesZero =
    (ethBalance === null || ethBalance === 0) &&
    tokens.every((t) => t.wallet_balance === null || t.wallet_balance === 0)

  const showFaucetBanner = isDemoWallet || allRpcBalancesZero

  return (
    <main className="min-h-0 overflow-auto p-3 sm:p-4">
      <div className="mx-auto flex max-w-6xl flex-col gap-4">
        {/* Oracle Market Shock Simulator */}
        <div className="hood-panel flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-black/10 bg-white/80 p-4 shadow-none dark:border-white/10 dark:bg-white/[0.03]">
          <div>
            <div className="flex items-center gap-2">
              <BoltIcon className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <h1 className="text-base font-semibold tracking-tight">
                Robinhood Chain Stock Tokens & Oracle Feed
              </h1>
            </div>
            <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
              Live verified ERC-20 contracts on Testnet 46630. Trigger a price move to observe vault NAV & rebalance drift.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
            <GlassButton
              size="md"
              aria-label="Simulate AI Rally +7%"
              className="shadow-none"
              onClick={() => void onSimulateOracle({ preset: 'ai_rally' })}
            >
              AI Rally +7%
            </GlassButton>
            <GlassButton
              size="md"
              aria-label="Simulate Tech Dip -5%"
              className="shadow-none"
              onClick={() => void onSimulateOracle({ preset: 'tech_dip' })}
            >
              Tech Dip -5%
            </GlassButton>
            <GlassButton
              size="md"
              aria-label="Simulate Random Oracle Tick"
              className="shadow-none"
              onClick={() => void onSimulateOracle({ preset: 'random_tick' })}
            >
              Random Tick
            </GlassButton>
          </div>
        </div>

        {/* Testnet Faucet Banner (shown for Demo wallet or zero RPC balances) */}
        {showFaucetBanner && (
          <div className="hood-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-black/10 bg-white/80 px-4 py-3.5 shadow-none dark:border-white/10 dark:bg-white/[0.03]">
            <div className="flex min-w-0 items-start gap-2.5">
              <WalletIcon className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <div className="min-w-0 text-xs leading-relaxed">
                <p className="font-semibold text-neutral-900 dark:text-neutral-100">
                  {isDemoWallet
                    ? 'Demo Wallet active — claim free Testnet ETH & Stock Tokens for live on-chain testing'
                    : 'Zero on-chain balances detected on Robinhood Chain Testnet (46630)'}
                </p>
                <p className="mt-0.5 text-neutral-600 dark:text-neutral-400">
                  Use the official Robinhood Chain Testnet Faucet to request free gas ETH and Stock Tokens (AMZN, TSLA, AMD, PLTR, NFLX, SPY) to test live EIP-1193 vault transactions.
                </p>
              </div>
            </div>
            <a
              href={FAUCET_URL}
              target="_blank"
              rel="noreferrer"
              aria-label="Open Robinhood Chain Testnet Faucet"
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-emerald-600 px-4 text-xs font-semibold text-white transition-colors duration-300 ease-in hover:bg-emerald-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
            >
              Open Testnet Faucet
              <ExternalLinkIcon className="size-3.5" />
            </a>
          </div>
        )}

        {/* Stock Token Grid */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {equities.map((t) => {
            const pos = t.change_24h_pct >= 0
            return (
              <div
                key={t.symbol}
                className="hood-panel flex flex-col justify-between gap-3 rounded-2xl border border-black/10 bg-white/80 p-4 shadow-none hover:border-black/20 dark:border-white/10 dark:bg-white/[0.03] dark:hover:border-white/20"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <TokenLogo symbol={t.symbol} className="size-7" />
                    <div>
                      <p className="text-sm font-semibold">{t.symbol}</p>
                      <p className="text-xs text-neutral-500 dark:text-neutral-400">{t.sector}</p>
                    </div>
                  </div>
                  <div className="text-right tabular-nums">
                    <p className="text-base font-semibold">{fmtUsd(t.price_usd)}</p>
                    <p
                      className={`text-xs font-medium ${
                        pos
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {fmtPct(t.change_24h_pct)}
                    </p>
                  </div>
                </div>

                <div className="space-y-1.5 border-t border-black/8 pt-2.5 text-xs dark:border-white/8">
                  <div className="flex items-center justify-between">
                    <span className="text-neutral-500 dark:text-neutral-400">Contract</span>
                    <a
                      href={t.explorer_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-mono text-[11px] text-neutral-600 underline decoration-neutral-400/60 underline-offset-2 transition-colors hover:text-emerald-600 dark:text-neutral-300 dark:decoration-neutral-500/60 dark:hover:text-emerald-400"
                    >
                      {shortAddr(t.address)}
                      <ExternalLinkIcon className="size-3" />
                    </a>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-neutral-500 dark:text-neutral-400">
                      {walletAddress ? 'RPC Wallet Balance' : 'Decimals'}
                    </span>
                    <span className="font-medium tabular-nums">
                      {t.wallet_balance !== null
                        ? `${t.wallet_balance.toFixed(4)} ${t.symbol}`
                        : `${t.decimals}`}
                    </span>
                  </div>
                </div>
              </div>
            )
          })}
        </div>

        {/* Settlement & Gas Assets */}
        <div className="hood-panel rounded-2xl border border-black/10 bg-white/80 p-4 shadow-none dark:border-white/10 dark:bg-white/[0.03]">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">Settlement & Gas Assets</h2>
            {ethBalance !== null && (
              <span className="text-xs font-medium text-neutral-600 tabular-nums dark:text-neutral-300">
                Native Testnet ETH: {ethBalance.toFixed(4)} ETH
              </span>
            )}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {settlements.map((t) => (
              <div
                key={t.symbol}
                className="flex items-center justify-between gap-2 rounded-xl border border-black/8 bg-black/[0.02] px-3.5 py-2.5 text-xs dark:border-white/8 dark:bg-white/[0.02]"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <TokenLogo symbol={t.symbol} className="size-6" />
                  <div className="min-w-0">
                    <p className="truncate font-semibold">
                      {t.symbol}{' '}
                      <span className="font-normal text-neutral-500 dark:text-neutral-400">
                        · {t.name}
                      </span>
                    </p>
                    <a
                      href={t.explorer_url}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-0.5 inline-flex items-center gap-1 font-mono text-[11px] text-neutral-600 underline decoration-neutral-400/60 underline-offset-2 transition-colors hover:text-emerald-600 dark:text-neutral-300 dark:decoration-neutral-500/60 dark:hover:text-emerald-400"
                    >
                      {shortAddr(t.address)}
                      <ExternalLinkIcon className="size-3" />
                    </a>
                  </div>
                </div>
                <div className="shrink-0 text-right tabular-nums">
                  <p className="font-semibold">{fmtUsd(t.price_usd)}</p>
                  {t.wallet_balance !== null && (
                    <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                      Bal: {t.wallet_balance.toFixed(4)}
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </main>
  )
}
