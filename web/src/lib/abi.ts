// Zero-dependency Solidity ABI encoder/decoder & Keccak-256 (Ethereum) for HoodBaskets.
// Pure TypeScript + BigInt — no ethers/viem bundle bloat.

const MASK64 = 0xffffffffffffffffn
const ZERO_WORD = '0'.repeat(64)

const KECCAK_RC: readonly bigint[] = [
  0x0000000000000001n, 0x0000000000008082n, 0x800000000000808an, 0x8000000080008000n,
  0x000000000000808bn, 0x0000000080000001n, 0x8000000080008081n, 0x8000000000008009n,
  0x000000000000008an, 0x0000000000000088n, 0x0000000080008009n, 0x000000008000000an,
  0x000000008000808bn, 0x800000000000008bn, 0x8000000000008089n, 0x8000000000008003n,
  0x8000000000008002n, 0x8000000000000080n, 0x000000000000800an, 0x800000008000000an,
  0x8000000080008081n, 0x8000000000008080n, 0x0000000080000001n, 0x8000000080008008n,
]

// Rotation offsets indexed by lane i = x + 5 * y
const KECCAK_ROT: readonly bigint[] = [
  0n, 1n, 62n, 28n, 27n,
  36n, 44n, 6n, 55n, 20n,
  3n, 10n, 43n, 25n, 39n,
  41n, 45n, 15n, 21n, 8n,
  18n, 2n, 61n, 56n, 14n,
]

// Pi permutation: destination lane index for source lane i = x + 5 * y -> y + 5 * ((2*x + 3*y) % 5)
const KECCAK_PI: readonly number[] = [
  0, 10, 20, 5, 15,
  16, 1, 11, 21, 6,
  7, 17, 2, 12, 22,
  23, 8, 18, 3, 13,
  14, 24, 9, 19, 4,
]

function rotl64(val: bigint, shift: bigint): bigint {
  if (shift === 0n) return val
  return ((val << shift) | (val >> (64n - shift))) & MASK64
}

function keccakF1600(state: bigint[]): void {
  const c = new Array<bigint>(5)
  const d = new Array<bigint>(5)
  const b = new Array<bigint>(25)

  for (let round = 0; round < 24; round++) {
    // Theta
    for (let x = 0; x < 5; x++) {
      c[x] = state[x] ^ state[x + 5] ^ state[x + 10] ^ state[x + 15] ^ state[x + 20]
    }
    for (let x = 0; x < 5; x++) {
      d[x] = c[(x + 4) % 5] ^ rotl64(c[(x + 1) % 5], 1n)
    }
    for (let i = 0; i < 25; i++) {
      state[i] ^= d[i % 5]
    }

    // Rho and Pi
    for (let i = 0; i < 25; i++) {
      b[KECCAK_PI[i]] = rotl64(state[i], KECCAK_ROT[i])
    }

    // Chi
    for (let y = 0; y < 25; y += 5) {
      for (let x = 0; x < 5; x++) {
        state[y + x] = b[y + x] ^ (~b[y + ((x + 1) % 5)] & b[y + ((x + 2) % 5)])
      }
    }

    // Iota
    state[0] ^= KECCAK_RC[round]
  }
}

/**
 * Computes Ethereum Keccak-256 (0x01 domain separator, NOT NIST SHA3-256 0x06).
 * Returns lowercase 0x-prefixed 64-hex-char digest.
 */
export function keccak256Hex(input: string | Uint8Array): string {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input
  const rateBytes = 136 // (1600 - 512) / 8
  const paddedLen = Math.ceil((bytes.length + 1) / rateBytes) * rateBytes
  const padded = new Uint8Array(paddedLen)
  padded.set(bytes)
  padded[bytes.length] = 0x01
  padded[paddedLen - 1] |= 0x80

  const state = new Array<bigint>(25).fill(0n)
  for (let offset = 0; offset < paddedLen; offset += rateBytes) {
    for (let lane = 0; lane < 17; lane++) {
      const base = offset + lane * 8
      let v = 0n
      for (let b = 0; b < 8; b++) {
        v |= BigInt(padded[base + b]) << BigInt(b * 8)
      }
      state[lane] ^= v
    }
    keccakF1600(state)
  }

  let out = '0x'
  for (let lane = 0; lane < 4; lane++) {
    let v = state[lane]
    for (let b = 0; b < 8; b++) {
      out += Number(v & 0xffn).toString(16).padStart(2, '0')
      v >>= 8n
    }
  }
  return out
}

const selectorCache = new Map<string, string>()

/** Returns the 4-byte Solidity function selector (`0x` + 8 lowercase hex chars). */
export function functionSelector(signature: string): string {
  const cached = selectorCache.get(signature)
  if (cached) return cached
  const sel = keccak256Hex(signature).slice(0, 10)
  selectorCache.set(signature, sel)
  return sel
}

/** Returns the 32-byte Solidity event topic0 (`0x` + 64 lowercase hex chars). */
export function eventTopic(signature: string): string {
  return keccak256Hex(signature)
}

export function isValidAddress(value: string): boolean {
  return /^0x[0-9a-fA-F]{40}$/.test(value.trim())
}

export function isValidTxHash(value: string): boolean {
  return /^0x[0-9a-fA-F]{64}$/.test(value.trim())
}

export function normalizeAddress(address: string): string {
  const trimmed = address.trim()
  if (!isValidAddress(trimmed)) {
    throw new Error(`Invalid EVM address: ${address}`)
  }
  return trimmed.toLowerCase()
}

function encodeAddressWord(address: string): string {
  return normalizeAddress(address).slice(2).padStart(64, '0')
}

function encodeUintWord(value: bigint | number, maxBits = 256): string {
  const n = typeof value === 'bigint' ? value : BigInt(Math.trunc(value))
  if (n < 0n) {
    throw new Error(`Unsigned integer cannot be negative: ${n.toString()}`)
  }
  const max = (1n << BigInt(maxBits)) - 1n
  if (n > max) {
    throw new Error(`Value ${n.toString()} overflows uint${maxBits}`)
  }
  return n.toString(16).padStart(64, '0')
}

function encodeBoolWord(value: boolean): string {
  return value ? '0'.repeat(63) + '1' : ZERO_WORD
}

function encodeBytesTail(bytes: Uint8Array): string {
  const lenWord = encodeUintWord(BigInt(bytes.length))
  if (bytes.length === 0) return lenWord
  let hex = ''
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0')
  }
  const remainder = bytes.length % 32
  if (remainder !== 0) {
    hex += '00'.repeat(32 - remainder)
  }
  return lenWord + hex
}

function encodeStringTail(value: string): string {
  return encodeBytesTail(new TextEncoder().encode(value))
}

function encodeAddressArrayTail(addresses: readonly string[]): string {
  let out = encodeUintWord(BigInt(addresses.length))
  for (const addr of addresses) {
    out += encodeAddressWord(addr)
  }
  return out
}

function encodeUintArrayTail(values: readonly (number | bigint)[], maxBits: number): string {
  let out = encodeUintWord(BigInt(values.length))
  for (const v of values) {
    out += encodeUintWord(v, maxBits)
  }
  return out
}

export type AbiParam =
  | { type: 'address'; value: string }
  | { type: 'uint256'; value: bigint | number }
  | { type: 'uint16'; value: number | bigint }
  | { type: 'uint8'; value: number | bigint }
  | { type: 'bool'; value: boolean }
  | { type: 'string'; value: string }
  | { type: 'bytes'; value: Uint8Array }
  | { type: 'address[]'; value: readonly string[] }
  | { type: 'uint16[]'; value: readonly (number | bigint)[] }
  | { type: 'uint256[]'; value: readonly (bigint | number)[] }

/** Encodes ABI parameters following Solidity ABI head/tail rules (no leading 0x). */
export function encodeParameters(params: readonly AbiParam[]): string {
  const headBytes = params.length * 32
  const heads: string[] = []
  const tails: string[] = []
  let tailOffsetBytes = headBytes

  for (const param of params) {
    switch (param.type) {
      case 'address':
        heads.push(encodeAddressWord(param.value))
        break
      case 'uint256':
        heads.push(encodeUintWord(param.value, 256))
        break
      case 'uint16':
        heads.push(encodeUintWord(param.value, 16))
        break
      case 'uint8':
        heads.push(encodeUintWord(param.value, 8))
        break
      case 'bool':
        heads.push(encodeBoolWord(param.value))
        break
      case 'string': {
        heads.push(encodeUintWord(BigInt(tailOffsetBytes)))
        const tail = encodeStringTail(param.value)
        tails.push(tail)
        tailOffsetBytes += tail.length / 2
        break
      }
      case 'bytes': {
        heads.push(encodeUintWord(BigInt(tailOffsetBytes)))
        const tail = encodeBytesTail(param.value)
        tails.push(tail)
        tailOffsetBytes += tail.length / 2
        break
      }
      case 'address[]': {
        heads.push(encodeUintWord(BigInt(tailOffsetBytes)))
        const tail = encodeAddressArrayTail(param.value)
        tails.push(tail)
        tailOffsetBytes += tail.length / 2
        break
      }
      case 'uint16[]': {
        heads.push(encodeUintWord(BigInt(tailOffsetBytes)))
        const tail = encodeUintArrayTail(param.value, 16)
        tails.push(tail)
        tailOffsetBytes += tail.length / 2
        break
      }
      case 'uint256[]': {
        heads.push(encodeUintWord(BigInt(tailOffsetBytes)))
        const tail = encodeUintArrayTail(param.value, 256)
        tails.push(tail)
        tailOffsetBytes += tail.length / 2
        break
      }
    }
  }

  return heads.join('') + tails.join('')
}

/** Encodes a full Solidity function call (`0x` + 4-byte selector + ABI-encoded args). */
export function encodeFunctionData(signature: string, params: readonly AbiParam[] = []): string {
  return functionSelector(signature) + encodeParameters(params)
}

/** Safely converts a decimal string or number into scaled token base units (BigInt). */
export function parseUnits(amount: string | number, decimals: number): bigint {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 36) {
    throw new Error(`Unsupported token decimals: ${decimals}`)
  }
  const raw =
    typeof amount === 'number'
      ? Number.isFinite(amount)
        ? amount.toFixed(Math.min(decimals, 18))
        : ''
      : amount.trim()

  if (!raw || raw.startsWith('-')) {
    throw new Error(`Invalid positive decimal amount: ${amount}`)
  }
  const [wholeRaw, fracRaw = ''] = raw.split('.')
  const whole = wholeRaw.replace(/^0+(?=\d)/, '') || '0'
  if (!/^\d+$/.test(whole) || (fracRaw.length > 0 && !/^\d+$/.test(fracRaw))) {
    throw new Error(`Invalid decimal format: ${amount}`)
  }
  const frac = fracRaw.slice(0, decimals).padEnd(decimals, '0')
  const combined = (whole + frac).replace(/^0+(?=\d)/, '') || '0'
  return BigInt(combined)
}

/** Formats a scaled BigInt amount back to a decimal string. */
export function formatUnits(value: bigint, decimals: number): string {
  if (decimals === 0) return value.toString()
  const negative = value < 0n
  const abs = negative ? -value : value
  const base = 10n ** BigInt(decimals)
  const whole = abs / base
  const frac = (abs % base).toString().padStart(decimals, '0').replace(/0+$/, '')
  return `${negative ? '-' : ''}${whole.toString()}${frac ? `.${frac}` : ''}`
}

/** Decodes a 32-byte ABI uint256 hex return value (defaults to 0n for empty `0x`). */
export function decodeUint256(hex: string): bigint {
  const clean = hex.trim().replace(/^0x/i, '')
  if (!clean) return 0n
  const word = clean.length > 64 ? clean.slice(0, 64) : clean
  return BigInt('0x' + word)
}

/** Decodes a 32-byte ABI address return value (returns null if empty or zero). */
export function decodeAddress(hex: string): string | null {
  const clean = hex.trim().replace(/^0x/i, '')
  if (clean.length < 40) return null
  const word = clean.length >= 64 ? clean.slice(0, 64) : clean.padStart(64, '0')
  const addr = '0x' + word.slice(24).toLowerCase()
  if (addr === '0x0000000000000000000000000000000000000000') return null
  return addr
}

/** Extracts a 20-byte address from a 32-byte indexed EVM event topic. */
export function decodeAddressFromTopic(topic: string): string {
  const clean = topic.trim().replace(/^0x/i, '')
  if (clean.length !== 64) {
    throw new Error(`Invalid 32-byte event topic: ${topic}`)
  }
  return '0x' + clean.slice(24).toLowerCase()
}

export const MAX_UINT256 = (1n << 256n) - 1n

// ─── Canonical ERC-20 Encoders ───────────────────────────────────────────────

export const ERC20_APPROVE_SIG = 'approve(address,uint256)'
export const ERC20_ALLOWANCE_SIG = 'allowance(address,address)'
export const ERC20_BALANCE_OF_SIG = 'balanceOf(address)'
export const ERC20_DECIMALS_SIG = 'decimals()'

export const ERC20_SELECTORS = {
  approve: '0x095ea7b3',
  allowance: '0xdd62ed3e',
  balanceOf: '0x70a08231',
  decimals: '0x313ce567',
} as const

export function encodeErc20Approve(spender: string, amount: bigint): string {
  return encodeFunctionData(ERC20_APPROVE_SIG, [
    { type: 'address', value: spender },
    { type: 'uint256', value: amount },
  ])
}

export function encodeErc20Allowance(owner: string, spender: string): string {
  return encodeFunctionData(ERC20_ALLOWANCE_SIG, [
    { type: 'address', value: owner },
    { type: 'address', value: spender },
  ])
}

export function encodeErc20BalanceOf(owner: string): string {
  return encodeFunctionData(ERC20_BALANCE_OF_SIG, [{ type: 'address', value: owner }])
}

export function encodeErc20Decimals(): string {
  return encodeFunctionData(ERC20_DECIMALS_SIG)
}

// ─── HoodBaskets Contract Encoders ───────────────────────────────────────────
// Verified byte-for-byte against contracts/src/{BasketVault.sol,BasketFactory.sol}.

export const VAULT_MINT_WITH_SETTLEMENT_SIG = 'mintWithSettlement(uint256,address,uint256)'
export const VAULT_MINT_WITH_UNDERLYING_SIG = 'mintWithUnderlying(uint256[],address,uint256)'
export const VAULT_REDEEM_SIG = 'redeem(uint256,address,uint256)'
export const VAULT_TRIGGER_REBALANCE_SIG = 'triggerRebalance()'
export const VAULT_SETTLEMENT_TOKEN_SIG = 'settlementToken()'
export const FACTORY_CREATE_BASKET_SIG =
  'createBasket(string,string,address[],uint16[],uint16,uint16,uint16,uint16)'
export const PROTOCOL_UPDATE_ORACLE_SIG = 'updateOracle(address)'
export const PROTOCOL_TRANSFER_OWNERSHIP_SIG = 'transferOwnership(address)'
export const FACTORY_BASKET_CREATED_EVENT = 'BasketCreated(address,string,string,address)'

export const HOODBASKETS_SELECTORS = {
  mintWithSettlement: '0xe21d00f2',
  mintWithUnderlying: '0x173be747',
  redeem: '0xd8780161',
  triggerRebalance: '0x5488a0b6',
  createBasket: '0xf1ea8582',
  updateOracle: '0x1cb44dfc',
  transferOwnership: '0xf2fde38b',
} as const

export const BASKET_CREATED_TOPIC = eventTopic(FACTORY_BASKET_CREATED_EVENT)

export function encodeMintWithSettlement(
  settlementIn: bigint,
  receiver: string,
  minSharesOut: bigint,
): string {
  return encodeFunctionData(VAULT_MINT_WITH_SETTLEMENT_SIG, [
    { type: 'uint256', value: settlementIn },
    { type: 'address', value: receiver },
    { type: 'uint256', value: minSharesOut },
  ])
}

export function encodeMintWithUnderlying(
  amountsIn: readonly bigint[],
  receiver: string,
  minSharesOut: bigint,
): string {
  return encodeFunctionData(VAULT_MINT_WITH_UNDERLYING_SIG, [
    { type: 'uint256[]', value: amountsIn },
    { type: 'address', value: receiver },
    { type: 'uint256', value: minSharesOut },
  ])
}

export function encodeRedeem(sharesIn: bigint, receiver: string, minUsdOut: bigint): string {
  return encodeFunctionData(VAULT_REDEEM_SIG, [
    { type: 'uint256', value: sharesIn },
    { type: 'address', value: receiver },
    { type: 'uint256', value: minUsdOut },
  ])
}

export function encodeTriggerRebalance(): string {
  return encodeFunctionData(VAULT_TRIGGER_REBALANCE_SIG)
}

export function encodeVaultSettlementToken(): string {
  return encodeFunctionData(VAULT_SETTLEMENT_TOKEN_SIG)
}

export function encodeUpdateOracle(newOracle: string): string {
  return encodeFunctionData(PROTOCOL_UPDATE_ORACLE_SIG, [{ type: 'address', value: newOracle }])
}

export function encodeTransferOwnership(newOwner: string): string {
  return encodeFunctionData(PROTOCOL_TRANSFER_OWNERSHIP_SIG, [{ type: 'address', value: newOwner }])
}

export function encodeCreateBasket(params: {
  name: string
  symbol: string
  constituents: readonly string[]
  targetWeightsBps: readonly number[]
  mintFeeBps: number
  redeemFeeBps: number
  rebalanceFeeBps: number
  thresholdBps: number
}): string {
  return encodeFunctionData(FACTORY_CREATE_BASKET_SIG, [
    { type: 'string', value: params.name },
    { type: 'string', value: params.symbol },
    { type: 'address[]', value: params.constituents },
    { type: 'uint16[]', value: params.targetWeightsBps },
    { type: 'uint16', value: params.mintFeeBps },
    { type: 'uint16', value: params.redeemFeeBps },
    { type: 'uint16', value: params.rebalanceFeeBps },
    { type: 'uint16', value: params.thresholdBps },
  ])
}
