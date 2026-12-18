import {
  BASKET_CREATED_TOPIC,
  decodeAddress,
  decodeAddressFromTopic,
  decodeUint256,
  encodeErc20Allowance,
  encodeErc20Approve,
  encodeErc20Decimals,
  encodeVaultSettlementToken,
  isValidAddress,
} from './abi'

export interface ChainConfig {
  chainIdHex: string
  chainIdDec: number
  chainName: string
  rpcUrl: string
  explorerUrl: string
  nativeCurrency: {
    name: string
    symbol: string
    decimals: number
  }
}

export const ROBINHOOD_TESTNET: ChainConfig = {
  chainIdHex: '0xb626',
  chainIdDec: 46630,
  chainName: 'Robinhood Chain Testnet',
  rpcUrl: 'https://rpc.testnet.chain.robinhood.com',
  explorerUrl: 'https://explorer.testnet.chain.robinhood.com',
  nativeCurrency: {
    name: 'Ether',
    symbol: 'ETH',
    decimals: 18,
  },
}

export const ROBINHOOD_MAINNET: ChainConfig = {
  chainIdHex: '0x1237',
  chainIdDec: 4663,
  chainName: 'Robinhood Chain',
  rpcUrl: 'https://rpc.chain.robinhood.com',
  explorerUrl: 'https://explorer.chain.robinhood.com',
  nativeCurrency: {
    name: 'Ether',
    symbol: 'ETH',
    decimals: 18,
  },
}

export const SUPPORTED_CHAINS: Record<number, ChainConfig> = {
  [ROBINHOOD_TESTNET.chainIdDec]: ROBINHOOD_TESTNET,
  [ROBINHOOD_MAINNET.chainIdDec]: ROBINHOOD_MAINNET,
}

export function getChainConfig(chainId = ROBINHOOD_TESTNET.chainIdDec): ChainConfig {
  return SUPPORTED_CHAINS[chainId] ?? ROBINHOOD_TESTNET
}

export function isSupportedRobinhoodChain(chainId: number): boolean {
  return chainId === ROBINHOOD_TESTNET.chainIdDec || chainId === ROBINHOOD_MAINNET.chainIdDec
}

export const DEMO_WALLET = '0x71c0000000000000000000000000000000009a4e'

export interface WalletState {
  address: string
  mode: 'injected' | 'demo'
  chainId: number
  onRobinhoodTestnet: boolean
}

export interface TxLog {
  address: string
  topics: string[]
  data: string
}

export interface TxReceipt {
  transactionHash: string
  blockNumber: string | null
  status: string | null
  contractAddress?: string | null
  logs?: TxLog[]
}

interface Eip1193Provider {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>
  on?: (event: string, listener: (...args: unknown[]) => void) => void
  removeListener?: (event: string, listener: (...args: unknown[]) => void) => void
}

function getProvider(): Eip1193Provider | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as { ethereum?: Eip1193Provider }
  return w.ethereum ?? null
}

export function hasInjectedWallet(): boolean {
  return getProvider() !== null
}

function parseChainId(chainHexOrNum: unknown): number {
  if (typeof chainHexOrNum === 'number' && Number.isFinite(chainHexOrNum)) {
    return chainHexOrNum
  }
  if (typeof chainHexOrNum === 'string') {
    const parsed = chainHexOrNum.startsWith('0x')
      ? Number.parseInt(chainHexOrNum, 16)
      : Number.parseInt(chainHexOrNum, 10)
    if (Number.isFinite(parsed)) return parsed
  }
  return ROBINHOOD_TESTNET.chainIdDec
}

export function formatWalletError(err: unknown): string {
  const e = err as { code?: number; message?: string; data?: { message?: string } } | null
  if (e?.code === 4001) return 'Transaction or connection rejected in wallet'
  if (e?.code === -32002) return 'Wallet request already pending — check your extension'
  const detail = e?.data?.message || e?.message
  if (detail) return detail
  return 'Wallet request failed'
}

export async function switchToRobinhoodChain(
  targetChainId: number = ROBINHOOD_TESTNET.chainIdDec,
): Promise<number> {
  const eth = getProvider()
  if (!eth) {
    throw new Error('No injected EVM wallet found')
  }
  const chain = getChainConfig(targetChainId)
  const currentHex = (await eth.request({ method: 'eth_chainId' })) as string
  if (currentHex.toLowerCase() === chain.chainIdHex.toLowerCase()) {
    return chain.chainIdDec
  }

  try {
    await eth.request({
      method: 'wallet_switchEthereumChain',
      params: [{ chainId: chain.chainIdHex }],
    })
    return chain.chainIdDec
  } catch (err) {
    const code = (err as { code?: number })?.code
    if (code === 4902) {
      await eth.request({
        method: 'wallet_addEthereumChain',
        params: [
          {
            chainId: chain.chainIdHex,
            chainName: chain.chainName,
            nativeCurrency: chain.nativeCurrency,
            rpcUrls: [chain.rpcUrl],
            blockExplorerUrls: [chain.explorerUrl],
          },
        ],
      })
      return chain.chainIdDec
    }
    throw new Error(formatWalletError(err))
  }
}

export async function switchToRobinhoodTestnet(): Promise<number> {
  return switchToRobinhoodChain(ROBINHOOD_TESTNET.chainIdDec)
}

export async function connectWallet(
  targetChainId: number = ROBINHOOD_TESTNET.chainIdDec,
): Promise<WalletState> {
  const eth = getProvider()
  if (!eth) {
    return {
      address: DEMO_WALLET,
      mode: 'demo',
      chainId: targetChainId,
      onRobinhoodTestnet: targetChainId === ROBINHOOD_TESTNET.chainIdDec,
    }
  }

  let accounts: string[]
  try {
    accounts = (await eth.request({ method: 'eth_requestAccounts' })) as string[]
  } catch (err) {
    throw new Error(formatWalletError(err))
  }

  if (!accounts || accounts.length === 0) {
    throw new Error('No account returned by wallet')
  }

  let chainId = parseChainId(await eth.request({ method: 'eth_chainId' }))
  if (chainId !== targetChainId) {
    try {
      chainId = await switchToRobinhoodChain(targetChainId)
    } catch {
      // Keep connected on current chain so user can still switch explicitly later
      chainId = parseChainId(await eth.request({ method: 'eth_chainId' }))
    }
  }

  return {
    address: accounts[0],
    mode: 'injected',
    chainId,
    onRobinhoodTestnet: chainId === ROBINHOOD_TESTNET.chainIdDec,
  }
}

/**
 * Disconnects the app session from the wallet and best-effort revokes EIP-2255 permissions
 * when supported by the provider. Always resolves safely.
 */
export async function disconnectWallet(): Promise<void> {
  const eth = getProvider()
  if (!eth) return
  try {
    await eth.request({
      method: 'wallet_revokePermissions',
      params: [{ eth_accounts: {} }],
    })
  } catch {
    // Most wallets do not support wallet_revokePermissions; local state reset is sufficient.
  }
}

export interface WalletEventHandlers {
  onAccountsChanged?: (accounts: string[]) => void
  onChainChanged?: (chainId: number) => void
}

/**
 * Subscribes cleanly to EIP-1193 `accountsChanged` and `chainChanged` events.
 * Returns an unsubscribe cleanup callback.
 */
export function subscribeWalletEvents(handlers: WalletEventHandlers): () => void {
  const eth = getProvider()
  if (!eth?.on) {
    return () => {}
  }

  const handleAccounts = (raw: unknown) => {
    const accounts = Array.isArray(raw) ? raw.filter((a): a is string => typeof a === 'string') : []
    handlers.onAccountsChanged?.(accounts)
  }

  const handleChain = (raw: unknown) => {
    handlers.onChainChanged?.(parseChainId(raw))
  }

  eth.on('accountsChanged', handleAccounts)
  eth.on('chainChanged', handleChain)

  return () => {
    eth.removeListener?.('accountsChanged', handleAccounts)
    eth.removeListener?.('chainChanged', handleChain)
  }
}

/** Executes a read-only `eth_call` through the injected provider (or falls back to RPC). */
export async function ethCall(
  to: string,
  data: string,
  options?: { from?: string; rpcUrl?: string },
): Promise<string> {
  const callObj: Record<string, string> = { to, data }
  if (options?.from && isValidAddress(options.from)) {
    callObj.from = options.from
  }

  const eth = getProvider()
  if (eth) {
    const res = await eth.request({
      method: 'eth_call',
      params: [callObj, 'latest'],
    })
    return typeof res === 'string' ? res : '0x'
  }

  const rpcUrl = options?.rpcUrl ?? ROBINHOOD_TESTNET.rpcUrl
  const response = await fetch(rpcUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'eth_call',
      params: [callObj, 'latest'],
    }),
  })
  const payload = (await response.json()) as { result?: string; error?: { message?: string } }
  if (payload.error) {
    throw new Error(payload.error.message || 'eth_call failed')
  }
  return payload.result ?? '0x'
}

/** Reads ERC-20 `allowance(owner, spender)` via `eth_call`. */
export async function readErc20Allowance(
  tokenAddress: string,
  owner: string,
  spender: string,
  rpcUrl?: string,
): Promise<bigint> {
  const data = encodeErc20Allowance(owner, spender)
  const raw = await ethCall(tokenAddress, data, { from: owner, rpcUrl })
  return decodeUint256(raw)
}

/**
 * Reads a deployed BasketVault's on-chain `settlementToken()` address and its ERC-20 `decimals()`,
 * falling back gracefully to the provided defaults if unavailable.
 */
export async function readVaultSettlementConfig(
  vaultAddress: string,
  fallback: { address: string; decimals: number },
  rpcUrl?: string,
): Promise<{ address: string; decimals: number }> {
  let tokenAddress = fallback.address
  try {
    const rawToken = await ethCall(vaultAddress, encodeVaultSettlementToken(), { rpcUrl })
    const decoded = decodeAddress(rawToken)
    if (decoded && isValidAddress(decoded)) {
      tokenAddress = decoded
    }
  } catch {
    // Use fallback address
  }

  let decimals = fallback.decimals
  try {
    const rawDec = await ethCall(tokenAddress, encodeErc20Decimals(), { rpcUrl })
    const decodedDec = Number(decodeUint256(rawDec))
    if (Number.isInteger(decodedDec) && decodedDec > 0 && decodedDec <= 36) {
      decimals = decodedDec
    }
  } catch {
    // Use fallback decimals
  }

  return { address: tokenAddress, decimals }
}

/** Sends a contract transaction via EIP-1193 `eth_sendTransaction` and returns the tx hash. */
export async function sendContractTx(
  from: string,
  to: string,
  data: string,
  valueHex?: string,
): Promise<string> {
  const eth = getProvider()
  if (!eth) {
    throw new Error('No injected EVM wallet available to sign transaction')
  }
  const tx: Record<string, string> = { from, to, data }
  if (valueHex) {
    tx.value = valueHex
  }
  try {
    const txHash = (await eth.request({
      method: 'eth_sendTransaction',
      params: [tx],
    })) as string
    if (typeof txHash !== 'string' || !txHash.startsWith('0x')) {
      throw new Error('Wallet did not return a valid transaction hash')
    }
    return txHash
  } catch (err) {
    throw new Error(formatWalletError(err))
  }
}

async function fetchReceiptOnce(txHash: string, rpcUrl?: string): Promise<TxReceipt | null> {
  const eth = getProvider()
  if (eth) {
    try {
      const res = (await eth.request({
        method: 'eth_getTransactionReceipt',
        params: [txHash],
      })) as TxReceipt | null
      if (res) return res
    } catch {
      // Fallback to direct RPC query below
    }
  }

  if (rpcUrl) {
    try {
      const response = await fetch(rpcUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'eth_getTransactionReceipt',
          params: [txHash],
        }),
      })
      const payload = (await response.json()) as { result?: TxReceipt | null }
      return payload.result ?? null
    } catch {
      return null
    }
  }

  return null
}

/**
 * Polls `eth_getTransactionReceipt` until the transaction is confirmed on-chain.
 * Throws if the transaction reverts (`status === "0x0"`) or exceeds timeout.
 */
export async function waitForTxReceipt(
  txHash: string,
  options?: { timeoutMs?: number; pollIntervalMs?: number; rpcUrl?: string },
): Promise<TxReceipt> {
  const timeoutMs = options?.timeoutMs ?? 60_000
  const pollIntervalMs = options?.pollIntervalMs ?? 900
  const deadline = Date.now() + timeoutMs

  while (Date.now() < deadline) {
    const receipt = await fetchReceiptOnce(txHash, options?.rpcUrl)
    if (receipt) {
      if (receipt.status === '0x0' || receipt.status === '0x00') {
        throw new Error(`On-chain transaction reverted (${txHash.slice(0, 10)}…)`)
      }
      return receipt
    }
    await new Promise((resolve) => window.setTimeout(resolve, pollIntervalMs))
  }

  throw new Error(`Timed out waiting for transaction confirmation (${txHash.slice(0, 10)}…)`)
}

/**
 * Checks `allowance(from, spender)` via `eth_call` and only prompts `approve` if needed.
 * Returns `{ approved: true, txHash }` when an approval tx was mined, or `{ approved: false }` when allowance sufficed.
 */
export async function ensureErc20Allowance(params: {
  from: string
  tokenAddress: string
  spender: string
  requiredAmount: bigint
  approvalAmount?: bigint
  rpcUrl?: string
  onApprovalPending?: (txHash: string) => void
}): Promise<{ approved: boolean; txHash?: string }> {
  const current = await readErc20Allowance(
    params.tokenAddress,
    params.from,
    params.spender,
    params.rpcUrl,
  )
  if (current >= params.requiredAmount) {
    return { approved: false }
  }

  const amountToApprove = params.approvalAmount ?? params.requiredAmount
  const approveData = encodeErc20Approve(params.spender, amountToApprove)
  const txHash = await sendContractTx(params.from, params.tokenAddress, approveData)
  params.onApprovalPending?.(txHash)
  await waitForTxReceipt(txHash, { rpcUrl: params.rpcUrl })
  return { approved: true, txHash }
}

/**
 * Extracts the newly deployed vault address from a `BasketFactory.createBasket` receipt's
 * `BasketCreated(address indexed vault, ...)` event log, if present.
 */
export function extractCreatedVaultFromReceipt(receipt: TxReceipt): string | null {
  if (!receipt.logs) return null
  for (const log of receipt.logs) {
    if (
      log.topics.length >= 2 &&
      log.topics[0].toLowerCase() === BASKET_CREATED_TOPIC.toLowerCase()
    ) {
      try {
        return decodeAddressFromTopic(log.topics[1])
      } catch {
        // continue scanning logs
      }
    }
  }
  return null
}
