import {
  GlassBadge,
  GlassButton,
  GlassButtonGroup,
  GlassButtonGroupItem,
  GlassButtonGroupSeparator,
  GlassTabs,
} from '@/components/liquid-glass'
import { shortAddr, type HealthResponse } from '@/lib/api'
import type { WalletState } from '@/lib/wallet'
import { BoltIcon, LayersIcon, MoonIcon, RefreshIcon, SunIcon, WalletIcon } from './Icons'

export type NavTab = 'baskets' | 'tokens' | 'factory' | 'admin'

export interface HeaderBarProps {
  tab: NavTab
  onTabChange: (tab: NavTab) => void
  onOpenOnboarding?: () => void
  health: HealthResponse | null
  wallet: WalletState | null
  dark: boolean
  onToggleTheme: () => void
  onRefresh: () => void
  onQuickTick: () => void
  onConnectWallet: () => void
}

export function HeaderBar({
  tab,
  onTabChange,
  onOpenOnboarding,
  health,
  wallet,
  dark,
  onToggleTheme,
  onRefresh,
  onQuickTick,
  onConnectWallet,
}: HeaderBarProps) {
  const telemetry = health?.telemetry
  const blockLabel = telemetry?.block_number
    ? `#${telemetry.block_number.toLocaleString('en-US')}`
    : 'syncing…'

  return (
    <header className="flex w-full flex-wrap items-center justify-between gap-x-3 gap-y-2.5 border-b border-black/10 bg-white/85 px-3 py-2.5 backdrop-blur-md sm:px-4 dark:border-white/10 dark:bg-[#0d1017]/85">
      <div className="flex min-w-0 max-w-full shrink-0 items-center">
        <button
          type="button"
          onClick={onOpenOnboarding}
          aria-label="Return to HoodBaskets overview"
          title="Return to HoodBaskets overview"
          className="flex min-w-0 max-w-full cursor-pointer items-center gap-2.5 rounded-xl py-0.5 text-left outline-none transition-opacity duration-300 ease-in hover:opacity-85 focus-visible:ring-2 focus-visible:ring-emerald-500"
        >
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
                  telemetry?.rpc_online ? 'bg-emerald-600' : 'bg-amber-600'
                }`}
              >
                {telemetry?.rpc_online ? 'Live' : 'Sync'}
              </GlassBadge>
            </div>
            <p className="mt-0.5 truncate text-[11px] font-medium text-neutral-500 tabular-nums dark:text-neutral-400">
              Robinhood Testnet · 46630 · {blockLabel}
              {telemetry ? ` · ${telemetry.rpc_latency_ms}ms` : ''}
            </p>
          </div>
        </button>
      </div>

      <GlassTabs
        aria-label="Workspace sections"
        size="md"
        className="max-w-full"
        value={tab}
        onValueChange={(v) => onTabChange(v as NavTab)}
        options={[
          { value: 'baskets', label: 'Baskets' },
          { value: 'tokens', label: 'Tokens' },
          { value: 'factory', label: 'Factory' },
          { value: 'admin', label: 'Admin' },
        ]}
      />

      <div className="flex max-w-full flex-wrap items-center gap-2.5 sm:gap-3">
        <GlassButtonGroup aria-label="Chain controls" size="md">
          <GlassButtonGroupItem aria-label="Refresh chain telemetry" onClick={onRefresh}>
            <RefreshIcon />
          </GlassButtonGroupItem>
          <GlassButtonGroupItem aria-label="Simulate oracle market tick" onClick={onQuickTick}>
            <BoltIcon />
          </GlassButtonGroupItem>
          <GlassButtonGroupSeparator />
          <GlassButtonGroupItem
            aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
            onClick={onToggleTheme}
          >
            {dark ? <SunIcon /> : <MoonIcon />}
          </GlassButtonGroupItem>
        </GlassButtonGroup>

        <GlassButton
          size="md"
          material="tinted"
          aria-label={wallet ? `Connected wallet ${shortAddr(wallet.address)}` : 'Connect wallet'}
          className="bg-emerald-600 text-white shadow-none"
          icon={<WalletIcon />}
          iconPosition="start"
          onClick={onConnectWallet}
        >
          {wallet
            ? `${shortAddr(wallet.address)}${wallet.mode === 'demo' ? ' · Demo' : ''}`
            : 'Connect'}
        </GlassButton>
      </div>
    </header>
  )
}
