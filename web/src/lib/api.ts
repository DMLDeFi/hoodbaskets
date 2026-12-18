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

export interface UpdateContractsPayload {
  factory_address?: string
  oracle_address?: string
  vaults?: Record<string, string>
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

const API_BASE = (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_API_BASE?.replace(/\/$/, '') ?? ''

async function req<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${url}`, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    ...init,
  })
  const ct = res.headers.get('content-type') ?? ''
  if (!ct.includes('application/json')) {
    throw new Error('__STATIC_FALLBACK__')
  }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`)
  }
  return data as T
}

// --- Standalone static-host fallback (used when hosted on Vercel without Rust backend) ---
const EXPLORER = 'https://explorer.testnet.chain.robinhood.com'
const RPC_URL = 'https://rpc.testnet.chain.robinhood.com'

const fallbackTokens: TokenWithBalance[] = [
  { symbol: 'AMZN', name: 'Amazon • Robinhood Token', sector: 'Cloud & Commerce', address: '0x5884aD2f920c162CFBbACc88C9C51AA75eC09E02', decimals: 18, price_usd: 228.4, change_24h_pct: 2.15, accent_hex: '#f59e0b', explorer_url: `${EXPLORER}/token/0x5884aD2f920c162CFBbACc88C9C51AA75eC09E02`, is_settlement: false, wallet_balance: null },
  { symbol: 'TSLA', name: 'Tesla • Robinhood Token', sector: 'Autonomy & Energy', address: '0xC9f9c86933092BbbfFF3CCb4b105A4A94bf3Bd4E', decimals: 18, price_usd: 389.2, change_24h_pct: 4.3, accent_hex: '#ef4444', explorer_url: `${EXPLORER}/token/0xC9f9c86933092BbbfFF3CCb4b105A4A94bf3Bd4E`, is_settlement: false, wallet_balance: null },
  { symbol: 'AMD', name: 'AMD • Robinhood Token', sector: 'Semiconductors', address: '0x71178BAc73cBeb415514eB542a8995b82669778d', decimals: 18, price_usd: 162.85, change_24h_pct: 3.45, accent_hex: '#10b981', explorer_url: `${EXPLORER}/token/0x71178BAc73cBeb415514eB542a8995b82669778d`, is_settlement: false, wallet_balance: null },
  { symbol: 'PLTR', name: 'Palantir • Robinhood Token', sector: 'Enterprise AI', address: '0x1FBE1a0e43594b3455993B5dE5Fd0A7A266298d0', decimals: 18, price_usd: 78.6, change_24h_pct: 5.2, accent_hex: '#6366f1', explorer_url: `${EXPLORER}/token/0x1FBE1a0e43594b3455993B5dE5Fd0A7A266298d0`, is_settlement: false, wallet_balance: null },
  { symbol: 'NFLX', name: 'Netflix • Robinhood Token', sector: 'Digital Media', address: '0x3b8262A63d25f0477c4DDE23F83cfe22Cb768C93', decimals: 18, price_usd: 912.5, change_24h_pct: 1.4, accent_hex: '#ec4899', explorer_url: `${EXPLORER}/token/0x3b8262A63d25f0477c4DDE23F83cfe22Cb768C93`, is_settlement: false, wallet_balance: null },
  { symbol: 'SPY', name: 'SPDR S&P 500 ETF • Robinhood Token', sector: 'Broad Equity ETF', address: '0x8823b40A23387Df76E127744FFB38b26eB012A5c', decimals: 18, price_usd: 604.1, change_24h_pct: 0.92, accent_hex: '#0ea5e9', explorer_url: `${EXPLORER}/token/0x8823b40A23387Df76E127744FFB38b26eB012A5c`, is_settlement: false, wallet_balance: null },
  { symbol: 'WETH', name: 'Wrapped Ether', sector: 'Settlement / Gas', address: '0x33e4191705c386532ba27cBF171Db86919200B94', decimals: 18, price_usd: 3420.0, change_24h_pct: 1.85, accent_hex: '#8b5cf6', explorer_url: `${EXPLORER}/token/0x33e4191705c386532ba27cBF171Db86919200B94`, is_settlement: true, wallet_balance: null },
  { symbol: 'USDC', name: 'Testnet USD Coin', sector: 'Settlement Stable', address: '0xbf4479C07Dc6fdc6dAa764A0ccA06969e894275F', decimals: 18, price_usd: 1.0, change_24h_pct: 0.0, accent_hex: '#14b8a6', explorer_url: `${EXPLORER}/token/0xbf4479C07Dc6fdc6dAa764A0ccA06969e894275F`, is_settlement: true, wallet_balance: null },
]

const fallbackConfig: ProtocolConfigResponse = {
  chain_id: 46630,
  network_name: 'Robinhood Chain Testnet',
  rpc_url: RPC_URL,
  explorer_url: EXPLORER,
  factory_address: '0x298084A13900541495bF0d62af8bF4097559E8ab',
  oracle_address: '0xCB00E965E24ea3Dd4BB9A235cA4A1A15f9589481',
  vaults: {
    'h-ai': '0xba78B4514D57d8F8CBbDa992114bbf0c4a6b1c8C',
    'h-tech': '0xAB4039f8f671a721AF88C38E8CF78Ef10066Ee20',
    'h-core': '0xeb4409D32A8Ab360250677bbc09Fff7c2C53a14B',
  },
  onchain_ready: true,
  factory_onchain: true,
  oracle_onchain: true,
  vaults_onchain: { 'h-ai': true, 'h-tech': true, 'h-core': true },
  state_persistence_enabled: false,
}

const fallbackAdmin: AdminConfig = {
  factory_address: fallbackConfig.factory_address,
  oracle_address: fallbackConfig.oracle_address,
  owner_address: '0x0E4E000000000000000000000000000000004663',
  fee_recipient: '0x78EA000000000000000000000000000000004663',
  paused: false,
  default_mint_fee_bps: 20,
  default_redeem_fee_bps: 20,
  default_rebalance_fee_bps: 15,
  protocol_fees_usd: 1482.65,
  total_volume_usd: 742900,
  total_rebalances: 19,
}

const makeConstituent = (sym: string, target_bps: number, current_bps: number, tvl: number): ConstituentView => {
  const t = fallbackTokens.find((x) => x.symbol === sym) ?? fallbackTokens[0]
  const val = (tvl * current_bps) / 10000
  return {
    symbol: t.symbol,
    name: t.name,
    address: t.address,
    explorer_url: t.explorer_url,
    accent_hex: t.accent_hex,
    price_usd: t.price_usd,
    change_24h_pct: t.change_24h_pct,
    quantity: val / t.price_usd,
    value_usd: val,
    target_bps,
    current_bps,
    drift_bps: current_bps - target_bps,
  }
}

const fallbackBaskets: BasketView[] = [
  {
    id: 'h-ai',
    name: 'AI & Compute Leaders',
    symbol: 'H-AI',
    description: 'Concentrated exposure to AI compute, enterprise intelligence, and autonomous mobility tokens.',
    vault_address: fallbackConfig.vaults['h-ai'],
    explorer_url: `${EXPLORER}/address/${fallbackConfig.vaults['h-ai']}`,
    mint_fee_bps: 25,
    redeem_fee_bps: 25,
    rebalance_fee_bps: 15,
    threshold_bps: 150,
    total_shares: 1250,
    total_nav_usd: 125000,
    nav_per_share: 100,
    change_24h_pct: 4.32,
    max_drift_bps: 360,
    needs_rebalance: true,
    user_shares: 25,
    user_value_usd: 2500,
    constituents: [
      makeConstituent('AMD', 3500, 3280, 125000),
      makeConstituent('PLTR', 3500, 3860, 125000),
      makeConstituent('TSLA', 3000, 2860, 125000),
    ],
    rebalance_legs: [
      { symbol: 'AMD', action: 'BUY', delta_usd: 2750, delta_tokens: 16.88 },
      { symbol: 'PLTR', action: 'SELL', delta_usd: 4500, delta_tokens: 57.25 },
      { symbol: 'TSLA', action: 'BUY', delta_usd: 1750, delta_tokens: 4.49 },
    ],
  },
  {
    id: 'h-tech',
    name: 'Mega-Cap Growth',
    symbol: 'H-TECH',
    description: 'Weighted basket across leading consumer cloud, streaming, and silicon Stock Tokens.',
    vault_address: fallbackConfig.vaults['h-tech'],
    explorer_url: `${EXPLORER}/address/${fallbackConfig.vaults['h-tech']}`,
    mint_fee_bps: 20,
    redeem_fee_bps: 20,
    rebalance_fee_bps: 15,
    threshold_bps: 150,
    total_shares: 2400,
    total_nav_usd: 240000,
    nav_per_share: 100,
    change_24h_pct: 2.69,
    max_drift_bps: 50,
    needs_rebalance: false,
    user_shares: 0,
    user_value_usd: 0,
    constituents: [
      makeConstituent('AMZN', 3500, 3520, 240000),
      makeConstituent('NFLX', 2500, 2480, 240000),
      makeConstituent('TSLA', 2500, 2550, 240000),
      makeConstituent('AMD', 1500, 1450, 240000),
    ],
    rebalance_legs: [],
  },
  {
    id: 'h-core',
    name: 'US Equity Core',
    symbol: 'H-CORE',
    description: 'Balanced S&P 500 anchor tilted toward high-velocity US growth Stock Tokens.',
    vault_address: fallbackConfig.vaults['h-core'],
    explorer_url: `${EXPLORER}/address/${fallbackConfig.vaults['h-core']}`,
    mint_fee_bps: 15,
    redeem_fee_bps: 15,
    rebalance_fee_bps: 10,
    threshold_bps: 100,
    total_shares: 4100,
    total_nav_usd: 410000,
    nav_per_share: 100,
    change_24h_pct: 2.1,
    max_drift_bps: 20,
    needs_rebalance: false,
    user_shares: 42.5,
    user_value_usd: 4250,
    constituents: [
      makeConstituent('SPY', 5500, 5480, 410000),
      makeConstituent('AMZN', 2000, 2010, 410000),
      makeConstituent('TSLA', 1500, 1510, 410000),
      makeConstituent('PLTR', 1000, 1000, 410000),
    ],
    rebalance_legs: [],
  },
]

const fallbackActivity: ActivityEvent[] = [
  {
    id: 'evt-1',
    kind: 'MINT',
    basket_id: 'h-ai',
    basket_symbol: 'H-AI',
    wallet: '0x71c0000000000000000000000000000000009a4e',
    summary: 'Minted 25.00 H-AI shares via USDC',
    usd_value: 2500,
    fee_usd: 6.25,
    tx_hash: '0x4f91a2c8e0b3d7a1c4f69a2d1800000000000000000000000000000000000001',
    onchain: false,
    timestamp: Math.floor(Date.now() / 1000) - 1800,
  },
]

async function fetchLiveRpcBlock(): Promise<{ block: number; latency: number; online: boolean }> {
  const t0 = performance.now()
  try {
    const r = await fetch(RPC_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_blockNumber', params: [] }),
    })
    const j = (await r.json()) as { result?: string }
    const block = j.result ? Number.parseInt(j.result, 16) : 0
    return { block, latency: Math.round(performance.now() - t0), online: block > 0 }
  } catch {
    return { block: 0, latency: 0, online: false }
  }
}

async function withFallback<T>(fn: () => Promise<T>, fb: () => Promise<T> | T): Promise<T> {
  try {
    return await fn()
  } catch (err) {
    if (err instanceof Error && err.message === '__STATIC_FALLBACK__') {
      return await fb()
    }
    throw err
  }
}

export const api = {
  health: (refresh = false, signal?: AbortSignal) =>
    withFallback(
      () => req<HealthResponse>(`/api/health${refresh ? '?refresh=true' : ''}`, { signal }),
      async () => {
        const rpc = await fetchLiveRpcBlock()
        return {
          status: 'ok',
          uptime_secs: 1,
          telemetry: {
            chain_id: 46630,
            block_number: rpc.block,
            gas_price_gwei: 0.02,
            rpc_latency_ms: rpc.latency,
            rpc_online: rpc.online,
            rpc_url: RPC_URL,
            explorer_url: EXPLORER,
          },
          basket_count: fallbackBaskets.length,
          paused: fallbackAdmin.paused,
        }
      },
    ),

  config: (refresh = false, signal?: AbortSignal) =>
    withFallback(
      () => req<ProtocolConfigResponse>(`/api/config${refresh ? '?refresh=true' : ''}`, { signal }),
      () => ({ ...fallbackConfig }),
    ),

  tokens: (wallet?: string, signal?: AbortSignal) =>
    withFallback(
      () => req<TokensResponse>(`/api/tokens${wallet ? `?wallet=${encodeURIComponent(wallet)}` : ''}`, { signal }),
      () => ({ eth_balance: wallet ? 0.5 : null, tokens: fallbackTokens }),
    ),

  baskets: (wallet?: string, signal?: AbortSignal) =>
    withFallback(
      () =>
        req<{ baskets: BasketView[] }>(
          `/api/baskets${wallet ? `?wallet=${encodeURIComponent(wallet)}` : ''}`,
          { signal },
        ),
      () => ({ baskets: fallbackBaskets }),
    ),

  activity: (signal?: AbortSignal) =>
    withFallback(
      () => req<{ events: ActivityEvent[] }>('/api/activity', { signal }),
      () => ({ events: fallbackActivity }),
    ),

  admin: (signal?: AbortSignal) =>
    withFallback(() => req<AdminConfig>('/api/admin', { signal }), () => ({ ...fallbackAdmin })),

  mint: (
    basketId: string,
    body: { usd_amount: number; settlement_asset: string; wallet?: string; tx_hash?: string },
  ) =>
    withFallback(
      () =>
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
      () => {
        const b = fallbackBaskets.find((x) => x.id === basketId) ?? fallbackBaskets[0]
        const fee_usd = (body.usd_amount * b.mint_fee_bps) / 10000
        const net_usd = body.usd_amount - fee_usd
        const shares_minted = net_usd / b.nav_per_share
        b.total_shares += shares_minted
        b.total_nav_usd += net_usd
        b.user_shares += shares_minted
        b.user_value_usd = b.user_shares * b.nav_per_share
        const event: ActivityEvent = {
          id: `evt-${Date.now()}`,
          kind: 'MINT',
          basket_id: b.id,
          basket_symbol: b.symbol,
          wallet: body.wallet ?? '0x71c0000000000000000000000000000000009a4e',
          summary: `Minted ${shares_minted.toFixed(4)} ${b.symbol} via ${body.settlement_asset}`,
          usd_value: body.usd_amount,
          fee_usd,
          tx_hash: body.tx_hash ?? `0x${Date.now().toString(16).padStart(64, '0')}`,
          onchain: Boolean(body.tx_hash),
          explorer_tx_url: body.tx_hash ? `${EXPLORER}/tx/${body.tx_hash}` : null,
          timestamp: Math.floor(Date.now() / 1000),
        }
        fallbackActivity.unshift(event)
        return { basket: { ...b }, shares_minted, fee_usd, net_usd, event }
      },
    ),

  redeem: (
    basketId: string,
    body: { shares: number; settlement_asset: string; wallet?: string; tx_hash?: string },
  ) =>
    withFallback(
      () =>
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
      () => {
        const b = fallbackBaskets.find((x) => x.id === basketId) ?? fallbackBaskets[0]
        const gross = body.shares * b.nav_per_share
        const fee_usd = (gross * b.redeem_fee_bps) / 10000
        const net_usd = gross - fee_usd
        b.total_shares = Math.max(1, b.total_shares - body.shares)
        b.total_nav_usd = Math.max(100, b.total_nav_usd - gross)
        b.user_shares = Math.max(0, b.user_shares - body.shares)
        b.user_value_usd = b.user_shares * b.nav_per_share
        const event: ActivityEvent = {
          id: `evt-${Date.now()}`,
          kind: 'REDEEM',
          basket_id: b.id,
          basket_symbol: b.symbol,
          wallet: body.wallet ?? '0x71c0000000000000000000000000000000009a4e',
          summary: `Redeemed ${body.shares.toFixed(4)} ${b.symbol} for ${body.settlement_asset}`,
          usd_value: net_usd,
          fee_usd,
          tx_hash: body.tx_hash ?? `0x${Date.now().toString(16).padStart(64, '0')}`,
          onchain: Boolean(body.tx_hash),
          explorer_tx_url: body.tx_hash ? `${EXPLORER}/tx/${body.tx_hash}` : null,
          timestamp: Math.floor(Date.now() / 1000),
        }
        fallbackActivity.unshift(event)
        return { basket: { ...b }, shares_burned: body.shares, fee_usd, net_usd, event }
      },
    ),

  rebalance: (basketId: string, wallet?: string, tx_hash?: string) =>
    withFallback(
      () =>
        req<{
          basket: BasketView
          rebalanced_notional_usd: number
          fee_usd: number
          legs_executed: number
          event: ActivityEvent
        }>(`/api/baskets/${encodeURIComponent(basketId)}/rebalance`, {
          method: 'POST',
          body: JSON.stringify({ wallet, tx_hash }),
        }),
      () => {
        const b = fallbackBaskets.find((x) => x.id === basketId) ?? fallbackBaskets[0]
        const legs = b.rebalance_legs.length
        b.max_drift_bps = 0
        b.needs_rebalance = false
        b.rebalance_legs = []
        b.constituents = b.constituents.map((c) => ({ ...c, current_bps: c.target_bps, drift_bps: 0 }))
        const event: ActivityEvent = {
          id: `evt-${Date.now()}`,
          kind: 'REBALANCE',
          basket_id: b.id,
          basket_symbol: b.symbol,
          wallet: wallet ?? '0x71c0000000000000000000000000000000009a4e',
          summary: `Rebalanced ${b.symbol} (${legs} legs)`,
          usd_value: 0,
          fee_usd: 0,
          tx_hash: tx_hash ?? `0x${Date.now().toString(16).padStart(64, '0')}`,
          onchain: Boolean(tx_hash),
          explorer_tx_url: tx_hash ? `${EXPLORER}/tx/${tx_hash}` : null,
          timestamp: Math.floor(Date.now() / 1000),
        }
        fallbackActivity.unshift(event)
        return { basket: { ...b }, rebalanced_notional_usd: 0, fee_usd: 0, legs_executed: legs, event }
      },
    ),

  createBasket: (payload: CreateBasketPayload) =>
    withFallback(
      () =>
        req<{ basket: BasketView; calldata_preview: string; event?: ActivityEvent }>('/api/baskets', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),
      () => {
        const seed = payload.initial_seed_usd ?? 25000
        const id = payload.symbol.toLowerCase()
        const vault = payload.vault_address ?? `0xB45E${Date.now().toString(16).padStart(36, '0')}`
        const basket: BasketView = {
          id,
          name: payload.name,
          symbol: payload.symbol.toUpperCase(),
          description: payload.description,
          vault_address: vault,
          explorer_url: `${EXPLORER}/address/${vault}`,
          mint_fee_bps: payload.mint_fee_bps ?? 20,
          redeem_fee_bps: payload.redeem_fee_bps ?? 20,
          rebalance_fee_bps: payload.rebalance_fee_bps ?? 15,
          threshold_bps: payload.threshold_bps ?? 150,
          total_shares: seed / 100,
          total_nav_usd: seed,
          nav_per_share: 100,
          change_24h_pct: 2.0,
          max_drift_bps: 0,
          needs_rebalance: false,
          user_shares: seed / 100,
          user_value_usd: seed,
          constituents: payload.targets.map((t) => makeConstituent(t.symbol, t.target_bps, t.target_bps, seed)),
          rebalance_legs: [],
        }
        fallbackBaskets.push(basket)
        return { basket, calldata_preview: `BasketFactory.createBasket("${payload.name}", "${payload.symbol}", ...)` }
      },
    ),

  simulateOracle: (body: { preset?: string; ticker?: string; pct_change?: number }) =>
    withFallback(
      () =>
        req<{ tokens: TokenWithBalance[]; baskets: BasketView[] }>('/api/oracle/simulate', {
          method: 'POST',
          body: JSON.stringify(body),
        }),
      () => {
        const pct = body.preset === 'tech_dip' ? -4.5 : 4.5
        for (const t of fallbackTokens) {
          if (!t.is_settlement) {
            t.price_usd *= 1 + pct / 100
            t.change_24h_pct += pct
          }
        }
        return { tokens: fallbackTokens, baskets: fallbackBaskets }
      },
    ),

  updateAdminFees: (body: {
    paused?: boolean
    default_mint_fee_bps?: number
    default_redeem_fee_bps?: number
    default_rebalance_fee_bps?: number
    apply_to_all_baskets?: boolean
  }) =>
    withFallback(
      () =>
        req<{ admin: AdminConfig; baskets: BasketView[] }>('/api/admin/fees', {
          method: 'POST',
          body: JSON.stringify(body),
        }),
      () => {
        if (body.paused !== undefined) fallbackAdmin.paused = body.paused
        if (body.default_mint_fee_bps !== undefined) fallbackAdmin.default_mint_fee_bps = body.default_mint_fee_bps
        if (body.default_redeem_fee_bps !== undefined) fallbackAdmin.default_redeem_fee_bps = body.default_redeem_fee_bps
        if (body.default_rebalance_fee_bps !== undefined) fallbackAdmin.default_rebalance_fee_bps = body.default_rebalance_fee_bps
        return { admin: { ...fallbackAdmin }, baskets: fallbackBaskets }
      },
    ),

  updateAdminContracts: (body: {
    factory_address?: string
    oracle_address?: string
    vaults?: Record<string, string>
  }) =>
    withFallback(
      () =>
        req<{ config: ProtocolConfigResponse; admin: AdminConfig; baskets: BasketView[] }>(
          '/api/admin/contracts',
          {
            method: 'POST',
            body: JSON.stringify(body),
          },
        ),
      () => {
        if (body.factory_address) fallbackConfig.factory_address = body.factory_address
        if (body.oracle_address) fallbackConfig.oracle_address = body.oracle_address
        if (body.vaults) fallbackConfig.vaults = { ...fallbackConfig.vaults, ...body.vaults }
        return { config: { ...fallbackConfig }, admin: { ...fallbackAdmin }, baskets: fallbackBaskets }
      },
    ),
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
