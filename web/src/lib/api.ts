export interface ChainTelemetry {
  chain_id: number
  block_number: number
  gas_price_gwei: number
  rpc_latency_ms: number
  rpc_online: boolean
  rpc_url: string
  explorer_url: string
}

export interface HealthResponse {
  status: string
  uptime_secs: number
  telemetry: ChainTelemetry
  basket_count: number
  paused: boolean
}

export interface ProtocolConfigResponse {
  chain_id: number
  network_name: string
  rpc_url: string
  explorer_url: string
  factory_address: string
  oracle_address: string
  vaults: Record<string, string>
  onchain_ready: boolean
  factory_onchain: boolean
  oracle_onchain: boolean
  vaults_onchain: Record<string, boolean>
  state_persistence_enabled: boolean
}

export interface UpdateContractsPayload {
  factory_address?: string
  oracle_address?: string
  vaults?: Record<string, string>
}

export interface UpdateContractsResponse {
  config: ProtocolConfigResponse
  admin: AdminConfig
  baskets: BasketView[]
}

export interface TokenWithBalance {
  symbol: string
  name: string
  sector: string
  address: string
  decimals: number
  price_usd: number
  change_24h_pct: number
  accent_hex: string
  explorer_url: string
  is_settlement: boolean
  wallet_balance: number | null
}

export interface TokensResponse {
  eth_balance: number | null
  tokens: TokenWithBalance[]
}

export interface ConstituentView {
  symbol: string
  name: string
  address: string
  explorer_url: string
  accent_hex: string
  price_usd: number
  change_24h_pct: number
  quantity: number
  value_usd: number
  target_bps: number
  current_bps: number
  drift_bps: number
}

export interface RebalanceLeg {
  symbol: string
  action: 'BUY' | 'SELL' | string
  delta_usd: number
  delta_tokens: number
}

export interface BasketView {
  id: string
  name: string
  symbol: string
  description: string
  vault_address: string
  explorer_url: string
  mint_fee_bps: number
  redeem_fee_bps: number
  rebalance_fee_bps: number
  threshold_bps: number
  total_shares: number
  total_nav_usd: number
  nav_per_share: number
  change_24h_pct: number
  max_drift_bps: number
  needs_rebalance: boolean
  user_shares: number
  user_value_usd: number
  constituents: ConstituentView[]
  rebalance_legs: RebalanceLeg[]
}

export interface ActivityEvent {
  id: string
  kind: 'MINT' | 'REDEEM' | 'REBALANCE' | 'CREATE' | string
  basket_id: string
  basket_symbol: string
  wallet: string
  summary: string
  usd_value: number
  fee_usd: number
  tx_hash: string
  onchain?: boolean
  explorer_tx_url?: string | null
  tx_verified?: boolean | null
  block_number?: number | null
  timestamp: number
}

export interface AdminConfig {
  factory_address: string
  oracle_address: string
  owner_address: string
  fee_recipient: string
  paused: boolean
  default_mint_fee_bps: number
  default_redeem_fee_bps: number
  default_rebalance_fee_bps: number
  protocol_fees_usd: number
  total_volume_usd: number
  total_rebalances: number
}

export interface CreateBasketPayload {
  name: string
  symbol: string
  description: string
  targets: Array<{ symbol: string; target_bps: number }>
  mint_fee_bps?: number
  redeem_fee_bps?: number
  rebalance_fee_bps?: number
  threshold_bps?: number
  initial_seed_usd?: number
  creator_wallet?: string
  tx_hash?: string
  vault_address?: string
}

async function req<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    ...init,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`)
  }
  return data as T
}

export const api = {
  health: (refresh = false, signal?: AbortSignal) =>
    req<HealthResponse>(`/api/health${refresh ? '?refresh=true' : ''}`, { signal }),

  config: (refresh = false, signal?: AbortSignal) =>
    req<ProtocolConfigResponse>(`/api/config${refresh ? '?refresh=true' : ''}`, { signal }),

  tokens: (wallet?: string, signal?: AbortSignal) =>
    req<TokensResponse>(
      `/api/tokens${wallet ? `?wallet=${encodeURIComponent(wallet)}` : ''}`,
      { signal },
    ),

  baskets: (wallet?: string, signal?: AbortSignal) =>
    req<{ baskets: BasketView[] }>(
      `/api/baskets${wallet ? `?wallet=${encodeURIComponent(wallet)}` : ''}`,
      { signal },
    ),

  activity: (signal?: AbortSignal) => req<{ events: ActivityEvent[] }>('/api/activity', { signal }),

  admin: (signal?: AbortSignal) => req<AdminConfig>('/api/admin', { signal }),

  mint: (
    basketId: string,
    body: { usd_amount: number; settlement_asset: string; wallet?: string; tx_hash?: string },
  ) =>
    req<{
      basket: BasketView
      shares_minted: number
      fee_usd: number
      net_usd: number
      event: ActivityEvent
    }>(`/api/baskets/${encodeURIComponent(basketId)}/mint`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  redeem: (
    basketId: string,
    body: { shares: number; settlement_asset: string; wallet?: string; tx_hash?: string },
  ) =>
    req<{
      basket: BasketView
      shares_burned: number
      fee_usd: number
      net_usd: number
      event: ActivityEvent
    }>(`/api/baskets/${encodeURIComponent(basketId)}/redeem`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  rebalance: (basketId: string, wallet?: string, txHash?: string) =>
    req<{
      basket: BasketView
      rebalanced_notional_usd: number
      fee_usd: number
      legs_executed: number
      event: ActivityEvent
    }>(`/api/baskets/${encodeURIComponent(basketId)}/rebalance`, {
      method: 'POST',
      body: JSON.stringify({
        wallet,
        ...(txHash ? { tx_hash: txHash } : {}),
      }),
    }),

  createBasket: (payload: CreateBasketPayload) =>
    req<{ basket: BasketView; calldata_preview: string; event?: ActivityEvent }>('/api/baskets', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  simulateOracle: (body: { preset?: string; ticker?: string; pct_change?: number }) =>
    req<{ tokens: TokenWithBalance[]; baskets: BasketView[] }>('/api/oracle/simulate', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  updateAdminFees: (body: {
    paused?: boolean
    default_mint_fee_bps?: number
    default_redeem_fee_bps?: number
    default_rebalance_fee_bps?: number
    apply_to_all_baskets?: boolean
  }) =>
    req<{ admin: AdminConfig; baskets: BasketView[] }>('/api/admin/fees', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  updateAdminContracts: (body: UpdateContractsPayload) =>
    req<UpdateContractsResponse>('/api/admin/contracts', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
}

export function fmtUsd(v: number, compact = false): string {
  if (!Number.isFinite(v)) return '$0.00'
  if (compact && Math.abs(v) >= 1_000_000) {
    return `$${(v / 1_000_000).toFixed(2)}M`
  }
  if (compact && Math.abs(v) >= 1_000) {
    return `$${(v / 1_000).toFixed(1)}K`
  }
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: Math.abs(v) < 1 ? 4 : 2,
  }).format(v)
}

export function fmtPct(v: number): string {
  const sign = v > 0 ? '+' : ''
  return `${sign}${v.toFixed(2)}%`
}

export function shortAddr(addr: string): string {
  if (!addr || addr.length < 10) return addr
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`
}
