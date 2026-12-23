import type { CSSProperties, MouseEvent } from 'react'
import { flushSync } from 'react-dom'
import { GlassBadge, GlassButton, GlassCard } from '@/components/liquid-glass'
import { sweepFrom, sweepPage } from '@/components/liquid-glass/glass-sweep'
import { fmtPct, fmtUsd, shortAddr, type BasketView, type HealthResponse } from '@/lib/api'
import { ROBINHOOD_TESTNET, type WalletState } from '@/lib/wallet'
import type { NavTab } from './HeaderBar'
import {
  ExternalLinkIcon,
  LayersIcon,
  MoonIcon,
  ScaleIcon,
  ShieldIcon,
  SunIcon,
  WalletIcon,
} from './Icons'
import { TokenMarqueeRow } from './TokenLogo'
import { DisclaimerFooter, ProjectCaPill } from './DisclaimerFooter'
import { RoadmapSection } from './RoadmapSection'

export interface OnboardingViewProps {
  baskets: BasketView[]
  selectedId: string
  onSelectBasket: (id: string) => void
  health: HealthResponse | null
  wallet: WalletState | null
  dark: boolean
  onToggleTheme: () => void
  onConnectWallet: () => Promise<void>
  onEnterApp: (basketId?: string, nextTab?: NavTab) => void
}

const FADE_MASK = `url("data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 1" preserveAspectRatio="none"><linearGradient id="f"><stop offset="0" stop-opacity="0"/><stop offset=".12"/><stop offset=".88"/><stop offset="1" stop-opacity="0"/></linearGradient><rect width="100" height="1" fill="url(#f)"/></svg>',
)}")`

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

const fadeStyle: CSSProperties = {
  maskImage: FADE_MASK,
  WebkitMaskImage: FADE_MASK,
  maskSize: '100% 100%',
  WebkitMaskSize: '100% 100%',
  maskRepeat: 'no-repeat',
  WebkitMaskRepeat: 'no-repeat',
}

export function OnboardingView({
  baskets,
  selectedId,
  onSelectBasket,
  health,
  wallet,
  dark,
  onToggleTheme,
  onConnectWallet,
  onEnterApp,
}: OnboardingViewProps) {
  const telemetry = health?.telemetry
  const totalTvl = baskets.reduce((sum, b) => sum + b.total_nav_usd, 0)
  const featured = baskets.find((b) => b.id === selectedId) ?? baskets[0] ?? null

  const enterWithSweep = (
    event: MouseEvent<HTMLElement>,
    basketId?: string,
    nextTab: NavTab = 'baskets',
  ) => {
    const target = event.currentTarget
    const played = sweepPage({
      ...sweepFrom(target, 'center'),
      from: 'center',
      colors: ['#065f46', '#10b981', '#6ee7b7', '#ecfdf5'],
      tune: { gather: 80, snap: 80, run: 500, letGo: 80 },
      work: Promise.resolve(),
      change: () => {
        flushSync(() => onEnterApp(basketId, nextTab))
      },
    })
    if (!played) {
      onEnterApp(basketId, nextTab)
    }
  }

  return (
    <div className="min-h-dvh overflow-y-auto bg-neutral-50 text-neutral-950 dark:bg-[#09090b] dark:text-neutral-50">
      {/* Top 40px (md) navigation bar */}
      <header className="sticky top-0 z-20 flex w-full flex-wrap items-center justify-between gap-x-3 gap-y-2.5 border-b border-black/10 bg-white/85 px-4 py-3 backdrop-blur-md sm:px-5 dark:border-white/10 dark:bg-[#0c0c0f]/85">
        <div className="flex min-w-0 max-w-full shrink-0 items-center gap-2.5 sm:gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-none">
            <LayersIcon className="size-4" />
          </span>
          <div className="min-w-0 leading-tight">
            <div className="flex items-center gap-3">
              <span className="shrink-0 whitespace-nowrap text-sm font-semibold tracking-tight">
                HoodBaskets
              </span>
              <GlassBadge
                className={`shrink-0 ${
                  telemetry?.rpc_online
                    ? 'bg-emerald-600'
                    : 'bg-neutral-600 dark:bg-neutral-700'
                }`}
              >
                {telemetry?.rpc_online ? 'Live' : 'Sync'}
              </GlassBadge>
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2.5 sm:gap-3">
          <GlassButton
            size="md"
            aria-label="View Roadmap"
            className="shadow-none"
            onClick={() =>
              document.getElementById('roadmap')?.scrollIntoView({ behavior: 'smooth' })
            }
          >
            Roadmap
          </GlassButton>
          <GlassButton
            size="md"
            className="w-10 !px-0 shadow-none"
            aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
            icon={dark ? <SunIcon /> : <MoonIcon />}
            onClick={onToggleTheme}
          />
          <GlassButton
            size="md"
            material="tinted"
            aria-label="Launch HoodBaskets App"
            className="bg-emerald-600 text-white shadow-none"
            onClick={(e) => enterWithSweep(e, featured?.id, 'baskets')}
          >
            Launch App
          </GlassButton>
        </div>
      </header>

      <main className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-7 sm:px-5 sm:py-8">
        {/* Hero Stage */}
        <section className="hood-panel relative isolate grid gap-6 overflow-hidden rounded-3xl border border-black/10 bg-white/80 p-6 shadow-none sm:p-8 lg:grid-cols-[1.15fr_0.95fr] lg:items-center dark:border-white/10 dark:bg-[#111114]">
          <div className="flex flex-col items-center space-y-5 text-center lg:items-start lg:text-left">
            <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
              Own diversified Stock Token baskets in one click.
            </h1>

            <p className="max-w-xl text-sm leading-relaxed text-neutral-600 dark:text-neutral-300">
              Deposit USDC, USDG, or underlying Robinhood Chain Stock Tokens into self-custodial
              vaults and mint composable ERC-20 index shares. Rebalance automatically with
              on-chain oracle feeds across 24/7 markets.
            </p>

            {/* 48px (lg) CTA row with >= 12px gap */}
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1 lg:justify-start">
              <GlassButton
                size="lg"
                material="tinted"
                aria-label={featured ? `Start with ${featured.symbol}` : 'Enter Vaults'}
                className="bg-emerald-600 text-white shadow-none"
                onClick={(e) => enterWithSweep(e, featured?.id, 'baskets')}
              >
                {featured ? `Start with ${featured.symbol}` : 'Enter Vaults'}
              </GlassButton>

              <GlassButton
                size="lg"
                aria-label={
                  wallet
                    ? `Wallet ready ${shortAddr(wallet.address)}`
                    : 'Connect wallet'
                }
                className="shadow-none"
                icon={<WalletIcon />}
                iconPosition="start"
                onClick={() => void onConnectWallet()}
              >
                {wallet
                  ? `Wallet Ready · ${shortAddr(wallet.address)}`
                  : 'Connect Wallet'}
              </GlassButton>
            </div>

            <div className="pt-1">
              <ProjectCaPill />
            </div>
          </div>

          {/* Live animated tradable asset ribbon behind 2 compact GlassCard live tiles */}
          <div className="relative flex min-h-60 items-center justify-center overflow-hidden rounded-2xl border border-black/10 bg-neutral-100/90 p-5 shadow-none dark:border-white/10 dark:bg-[#141418]">
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0 flex flex-col justify-center gap-3 overflow-hidden"
              style={fadeStyle}
            >
              <TokenMarqueeRow shift={0} seconds={38} />
              <TokenMarqueeRow shift={3} seconds={46} reverse />
            </div>

            <div className="relative z-10 grid w-full max-w-md grid-cols-1 gap-3.5 sm:grid-cols-2 sm:gap-4">
              <GlassCard live className="flex flex-col justify-between p-4">
                <div>
                  <p className="text-[11px] font-semibold tracking-wide uppercase opacity-75">
                    Protocol TVL
                  </p>
                  <p className="mt-1 text-3xl font-semibold tracking-tight tabular-nums">
                    {fmtUsd(totalTvl, true)}
                  </p>
                </div>
                <div className="mt-4 flex items-center justify-between text-xs font-medium opacity-80">
                  <span>{baskets.length} active vaults</span>
                  <span>24/7 On-Chain</span>
                </div>
              </GlassCard>

              <GlassCard live className="flex flex-col justify-between p-4">
                <div>
                  <p className="text-[11px] font-semibold tracking-wide uppercase opacity-75">
                    {featured ? `${featured.symbol} Share NAV` : 'Featured Vault'}
                  </p>
                  <p className="mt-1 text-3xl font-semibold tracking-tight tabular-nums">
                    {featured ? fmtUsd(featured.nav_per_share) : '$100.00'}
                  </p>
                </div>
                <div className="mt-4 flex items-center justify-between text-xs font-medium tabular-nums">
                  <span
                    className={
                      (featured?.change_24h_pct ?? 0) >= 0
                        ? 'text-emerald-600 dark:text-emerald-300'
                        : 'text-rose-500'
                    }
                  >
                    {featured ? `${fmtPct(featured.change_24h_pct)} 24h` : '+0.00%'}
                  </span>
                  <span className="opacity-75">
                    {featured ? `${featured.constituents.length} stocks` : 'ERC-20'}
                  </span>
                </div>
              </GlassCard>
            </div>
          </div>
        </section>

        {/* Guided 3-Step Onboarding */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="text-lg font-semibold tracking-tight">Get Started in 3 Steps</h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Everything runs on Robinhood Chain Testnet (Chain ID 46630) — try it with MetaMask or instant Demo Mode.
              </p>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            {/* Step 1: Wallet */}
            <div className="hood-panel flex flex-col justify-between gap-4 rounded-2xl border border-black/10 bg-white/80 p-5 shadow-none dark:border-white/10 dark:bg-white/[0.03]">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="rounded-full bg-black/6 px-2.5 py-0.5 text-[11px] font-semibold text-neutral-700 dark:bg-white/10 dark:text-neutral-300">
                    Step 1
                  </span>
                  <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                    {wallet ? 'Connected' : 'Optional'}
                  </span>
                </div>
                <h3 className="text-sm font-semibold">Connect Wallet or Demo Mode</h3>
                <p className="text-xs leading-relaxed text-neutral-500 dark:text-neutral-400">
                  {wallet
                    ? `Active address ${shortAddr(wallet.address)} (${wallet.mode === 'demo' ? 'Pre-seeded Demo Wallet' : `Chain ${wallet.chainId}`}).`
                    : 'Connect MetaMask / Rabby to auto-add Robinhood Chain Testnet, or attach the pre-seeded Demo Wallet in one click.'}
                </p>
              </div>
              <GlassButton
                size="md"
                aria-label={
                  wallet
                    ? `Wallet connected ${shortAddr(wallet.address)}`
                    : 'Connect wallet or enable Demo Mode'
                }
                className="w-full shadow-none"
                icon={<WalletIcon />}
                iconPosition="start"
                onClick={() => void onConnectWallet()}
              >
                {wallet ? shortAddr(wallet.address) : 'Connect / Demo Wallet'}
              </GlassButton>
            </div>

            {/* Step 2: Testnet Gas & Explorer */}
            <div className="hood-panel flex flex-col justify-between gap-4 rounded-2xl border border-black/10 bg-white/80 p-5 shadow-none dark:border-white/10 dark:bg-white/[0.03]">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="rounded-full bg-black/6 px-2.5 py-0.5 text-[11px] font-semibold text-neutral-700 dark:bg-white/10 dark:text-neutral-300">
                    Step 2
                  </span>
                  <span className="text-xs font-medium text-neutral-500 tabular-nums dark:text-neutral-400">
                    ~100 ms blocks
                  </span>
                </div>
                <h3 className="text-sm font-semibold">Claim Testnet ETH & Inspect Chain</h3>
                <p className="text-xs leading-relaxed text-neutral-500 dark:text-neutral-400">
                  Gas is paid in ETH on Arbitrum Orbit L2. Grab free testnet ETH from the faucet or verify Stock Token contracts on Blockscout.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs font-medium">
                <a
                  href="https://faucet.testnet.chain.robinhood.com"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full border border-black/10 bg-black/[0.03] px-3 py-2 transition-colors duration-300 ease-in hover:bg-black/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:border-white/10 dark:bg-white/[0.05] dark:hover:bg-white/[0.1]"
                >
                  Testnet Faucet
                  <ExternalLinkIcon className="size-3.5" />
                </a>
                <a
                  href={ROBINHOOD_TESTNET.explorerUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full border border-black/10 bg-black/[0.03] px-3 py-2 transition-colors duration-300 ease-in hover:bg-black/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:border-white/10 dark:bg-white/[0.05] dark:hover:bg-white/[0.1]"
                >
                  Explorer
                  <ExternalLinkIcon className="size-3.5" />
                </a>
              </div>
            </div>

            {/* Step 3: Pick or Launch a Basket */}
            <div className="hood-panel flex flex-col justify-between gap-4 rounded-2xl border border-black/10 bg-white/80 p-5 shadow-none dark:border-white/10 dark:bg-white/[0.03]">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="rounded-full bg-black/6 px-2.5 py-0.5 text-[11px] font-semibold text-neutral-700 dark:bg-white/10 dark:text-neutral-300">
                    Step 3
                  </span>
                  <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                    Selected: {featured?.symbol ?? 'H-AI'}
                  </span>
                </div>
                <h3 className="text-sm font-semibold">Mint, Rebalance, or Create</h3>
                <p className="text-xs leading-relaxed text-neutral-500 dark:text-neutral-400">
                  Pick a flagship index below to mint shares, or open the Factory Studio to launch your own weighted Stock Token basket.
                </p>
              </div>
              <div className="flex items-center gap-2.5">
                <GlassButton
                  size="md"
                  material="tinted"
                  aria-label={featured ? `Open ${featured.symbol} Vault` : 'Open Vault'}
                  className="flex-1 bg-emerald-600 text-white shadow-none"
                  onClick={(e) => enterWithSweep(e, featured?.id, 'baskets')}
                >
                  Open Vault
                </GlassButton>
                <GlassButton
                  size="md"
                  aria-label="Explore Factory"
                  className="shadow-none"
                  onClick={(e) => enterWithSweep(e, featured?.id, 'factory')}
                >
                  Factory
                </GlassButton>
              </div>
            </div>
          </div>
        </section>

        {/* Choose Your Starting Basket */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-semibold tracking-tight">Choose Your Starting Basket</h2>
            <span className="text-xs text-neutral-500 dark:text-neutral-400">
              Click any vault to select it before entering
            </span>
          </div>

          <div className="grid gap-3 md:grid-cols-3">
            {baskets.map((b) => {
              const active = b.id === featured?.id
              const pos = b.change_24h_pct >= 0
              return (
                <button
                  key={b.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onSelectBasket(b.id)}
                  className={`hood-panel flex cursor-pointer flex-col justify-between gap-3 rounded-2xl border p-4 text-left shadow-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                    active
                      ? 'border-emerald-500/70 bg-emerald-500/[0.08] dark:border-emerald-400/60 dark:bg-emerald-500/[0.12]'
                      : 'border-black/10 bg-white/80 hover:border-black/25 dark:border-white/10 dark:bg-white/[0.03] dark:hover:border-white/25'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold">{b.symbol}</span>
                        {active && (
                          <span className="rounded-md bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                            Selected
                          </span>
                        )}
                      </div>
                      <p className="text-xs font-medium text-neutral-600 dark:text-neutral-300">
                        {b.name}
                      </p>
                    </div>
                    <div className="shrink-0 text-right tabular-nums">
                      <p className="text-sm font-semibold">{fmtUsd(b.nav_per_share)}</p>
                      <p
                        className={`text-xs font-medium ${
                          pos
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {fmtPct(b.change_24h_pct)}
                      </p>
                    </div>
                  </div>

                  <p className="text-xs leading-relaxed text-neutral-500 dark:text-neutral-400">
                    {b.description}
                  </p>

                  <div>
                    <div className="flex h-2 w-full gap-0.5 overflow-hidden rounded-full bg-black/5 dark:bg-white/10">
                      {b.constituents.map((c, idx) => (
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
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[11px] text-neutral-500 tabular-nums dark:text-neutral-400">
                      <span>TVL {fmtUsd(b.total_nav_usd, true)}</span>
                      <span>
                        {b.constituents
                          .map((c) => `${c.symbol} ${Math.round(c.target_bps / 100)}%`)
                          .join(' · ')}
                      </span>
                    </div>
                  </div>
                </button>
              )
            })}
          </div>
        </section>

        {/* How HoodBaskets Works */}
        <section className="grid gap-3 pb-4 md:grid-cols-3">
          <div className="hood-panel group rounded-2xl border border-black/10 bg-white/80 p-4 shadow-none transition-all duration-300 ease-in hover:-translate-y-0.5 hover:border-black/25 dark:border-white/10 dark:bg-white/[0.03] dark:hover:border-white/25">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <LayersIcon className="size-4 text-emerald-600 transition-transform duration-300 ease-in group-hover:scale-110 dark:text-emerald-400" />
              <span>Single-Token Equity Exposure</span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-neutral-500 dark:text-neutral-400">
              Bundle AMZN, TSLA, AMD, PLTR, NFLX, and SPY Stock Tokens into one standard ERC-20 vault share you can hold or compose in DeFi.
            </p>
          </div>

          <div className="hood-panel group rounded-2xl border border-black/10 bg-white/80 p-4 shadow-none transition-all duration-300 ease-in hover:-translate-y-0.5 hover:border-black/25 dark:border-white/10 dark:bg-white/[0.03] dark:hover:border-white/25">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <ScaleIcon className="size-4 text-emerald-600 transition-transform duration-300 ease-in group-hover:scale-110 dark:text-emerald-400" />
              <span>Oracle-Driven Rebalancing</span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-neutral-500 dark:text-neutral-400">
              When price moves push a constituent past its drift threshold, anyone or any AI agent can rebalance back to target weights.
            </p>
          </div>

          <div className="hood-panel group rounded-2xl border border-black/10 bg-white/80 p-4 shadow-none transition-all duration-300 ease-in hover:-translate-y-0.5 hover:border-black/25 dark:border-white/10 dark:bg-white/[0.03] dark:hover:border-white/25">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <ShieldIcon className="size-4 text-emerald-600 transition-transform duration-300 ease-in group-hover:scale-110 dark:text-emerald-400" />
              <span>Owned Protocol & Fee Switches</span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-neutral-500 dark:text-neutral-400">
              Full <code className="font-mono text-[11px]">BasketFactory</code> ownership: configure mint, redeem, and rebalance fee parameters and collect treasury revenue on-chain.
            </p>
          </div>
        </section>

        <RoadmapSection />
      </main>
      <DisclaimerFooter />
    </div>
  )
}
