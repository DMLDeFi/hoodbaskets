# HoodBaskets Smart Contracts — Deployment & Verification Guide

Self-contained Foundry (`solc 0.8.24`, zero external submodule dependencies) deployment, Blockscout verification, and `cast` smoke-test runbook for **Robinhood Chain Testnet (Chain ID `46630`)** and **Robinhood Chain Mainnet (Chain ID `4663`)**.

---

## 1. Prerequisites & Local Test Suite

Install Foundry (`forge`, `cast`):

```bash
curl -L https://foundry.paradigm.xyz | bash
foundryup
```

Build and run the full standalone test suite from `hoodbaskets/contracts` (no `forge install` required):

```bash
cd hoodbaskets/contracts
forge build
forge test -vvv
```

Tests in `test/HoodBaskets.t.sol` cover:
- `MockPriceOracle` price setting, round data, ownership, and access control
- `ChainlinkPriceOracle` 8-decimal / 6-decimal / 18-decimal normalization, staleness revert (`StalePrice`), custom per-asset staleness, non-positive price revert, incomplete round revert, and unset feed revert
- `BasketFactory` allowlist enforcement, pause switch, `updateOracle` / `updateOracleForAllBaskets`, and `transferOwnership`
- `BasketVault` 6-decimal USDC & 18-decimal USDG mint scaling, pro-rata settlement & underlying redemptions, slippage protection (`SlippageExceeded`), drift-based rebalancing + cooldown, pause switch, and ownership/oracle governance

---

## 2. Robinhood Chain Testnet (`46630`)

| Parameter | Value |
| --- | --- |
| Network Name | Robinhood Chain Testnet |
| Chain ID | `46630` (`0xb626`) |
| RPC URL | `https://rpc.testnet.chain.robinhood.com` |
| Block Explorer | `https://explorer.testnet.chain.robinhood.com` |
| Faucet | `https://faucet.testnet.chain.robinhood.com` |
| Oracle | `MockPriceOracle` |
| Settlement Token | `USDC` (`0xbf4479C07Dc6fdc6dAa764A0ccA06969e894275F`) |

### Verified Testnet Token Addresses (`46630`)

| Ticker | Address |
| --- | --- |
| `AMZN` | `0x5884aD2f920c162CFBbACc88C9C51AA75eC09E02` |
| `TSLA` | `0xC9f9c86933092BbbfFF3CCb4b105A4A94bf3Bd4E` |
| `AMD` | `0x71178BAc73cBeb415514eB542a8995b82669778d` |
| `PLTR` | `0x1FBE1a0e43594b3455993B5dE5Fd0A7A266298d0` |
| `NFLX` | `0x3b8262A63d25f0477c4DDE23F83cfe22Cb768C93` |
| `SPY` | `0x8823b40A23387Df76E127744FFB38b26eB012A5c` |
| `USDC` | `0xbf4479C07Dc6fdc6dAa764A0ccA06969e894275F` |

### 2.1 Deploy to Testnet (`46630`)

Dry-run simulation first (no transactions broadcast):

```bash
export PRIVATE_KEY=0xYOUR_TESTNET_PRIVATE_KEY
export FEE_RECIPIENT=0xYOUR_TREASURY_ADDRESS # optional; defaults to deployer

forge script script/DeployTestnet.s.sol:DeployTestnet \
  --rpc-url robinhood_testnet \
  -vvvv
```

Broadcast & verify on Blockscout:

```bash
forge script script/DeployTestnet.s.sol:DeployTestnet \
  --rpc-url robinhood_testnet \
  --broadcast \
  --verify \
  --verifier blockscout \
  --verifier-url https://explorer.testnet.chain.robinhood.com/api/ \
  -vvvv
```

Save the returned addresses from the script output (`oracle`, `factory`, `vaultAi`, `vaultTech`, `vaultCore`):

```bash
export RPC_URL=https://rpc.testnet.chain.robinhood.com
export DEPLOYER=$(cast wallet address --private-key $PRIVATE_KEY)
export ORACLE=0x...
export FACTORY=0x...
export VAULT_HAI=0x...
export VAULT_HTECH=0x...
export VAULT_HCORE=0x...
export USDC=0xbf4479C07Dc6fdc6dAa764A0ccA06969e894275F
export AMD=0x71178BAc73cBeb415514eB542a8995b82669778d
export PLTR=0x1FBE1a0e43594b3455993B5dE5Fd0A7A266298d0
export TSLA=0xC9f9c86933092BbbfFF3CCb4b105A4A94bf3Bd4E
```

### 2.2 Manual Blockscout Verification (`46630`)

If automatic verification is skipped or needs to be re-run individually:

```bash
# Verify MockPriceOracle
forge verify-contract $ORACLE src/MockPriceOracle.sol:MockPriceOracle \
  --chain-id 46630 \
  --verifier blockscout \
  --verifier-url https://explorer.testnet.chain.robinhood.com/api/ \
  --constructor-args $(cast abi-encode "constructor(address)" $DEPLOYER)

# Verify BasketFactory
forge verify-contract $FACTORY src/BasketFactory.sol:BasketFactory \
  --chain-id 46630 \
  --verifier blockscout \
  --verifier-url https://explorer.testnet.chain.robinhood.com/api/ \
  --constructor-args $(cast abi-encode "constructor(address,address,address,address)" $DEPLOYER ${FEE_RECIPIENT:-$DEPLOYER} $ORACLE $USDC)

# Verify H-AI BasketVault
forge verify-contract $VAULT_HAI src/BasketVault.sol:BasketVault \
  --chain-id 46630 \
  --verifier blockscout \
  --verifier-url https://explorer.testnet.chain.robinhood.com/api/ \
  --constructor-args $(cast abi-encode \
    "constructor(string,string,address,address,address,address,address[],uint16[],uint16,uint16,uint16,uint16)" \
    "AI & Compute Leaders" "H-AI" $DEPLOYER ${FEE_RECIPIENT:-$DEPLOYER} $ORACLE $USDC \
    "[$AMD,$PLTR,$TSLA]" "[3500,3500,3000]" 25 25 15 150)
```

### 2.3 `cast` Smoke Tests on Testnet (`46630`)

```bash
# 1. Check oracle prices (18-dec USD)
cast call $ORACLE "getPriceE18(address)(uint256)" $AMD --rpc-url $RPC_URL
cast call $ORACLE "getPriceE18(address)(uint256)" $TSLA --rpc-url $RPC_URL

# 2. Check BasketFactory registry
cast call $FACTORY "basketCount()(uint256)" --rpc-url $RPC_URL
cast call $FACTORY "getAllBaskets()(address[])" --rpc-url $RPC_URL
cast call $FACTORY "approvedTokens(address)(bool)" $AMD --rpc-url $RPC_URL

# 3. Inspect H-AI BasketVault state
cast call $VAULT_HAI "name()(string)" --rpc-url $RPC_URL
cast call $VAULT_HAI "symbol()(string)" --rpc-url $RPC_URL
cast call $VAULT_HAI "navPerShareE18()(uint256)" --rpc-url $RPC_URL
cast call $VAULT_HAI "totalNavE18()(uint256)" --rpc-url $RPC_URL
cast call $VAULT_HAI "currentWeightsBps()(uint16[],uint256)" --rpc-url $RPC_URL

# 4. Approve 100 USDC (6 decimals = 100_000_000) and mint H-AI shares with 1% slippage guard
cast send $USDC "approve(address,uint256)" $VAULT_HAI 100000000 \
  --rpc-url $RPC_URL --private-key $PRIVATE_KEY

cast send $VAULT_HAI "mintWithSettlement(uint256,address,uint256)" \
  100000000 $DEPLOYER 987500000000000000 \
  --rpc-url $RPC_URL --private-key $PRIVATE_KEY

# 5. Check minted share balance and redeem with minUsdOut slippage protection ($98.00 = 98e18)
SHARES=$(cast call $VAULT_HAI "balanceOf(address)(uint256)" $DEPLOYER --rpc-url $RPC_URL)
echo "Minted shares: $SHARES"

cast send $VAULT_HAI "redeem(uint256,address,uint256)" \
  $SHARES $DEPLOYER 98000000000000000000 \
  --rpc-url $RPC_URL --private-key $PRIVATE_KEY
```

### 2.4 Register Deployed Testnet Contracts in HoodBaskets Server

Either set environment variables on the Rust server:

```bash
HOODBASKETS_FACTORY_ADDRESS=$FACTORY
HOODBASKETS_ORACLE_ADDRESS=$ORACLE
HOODBASKETS_VAULT_HAI=$VAULT_HAI
HOODBASKETS_VAULT_HTECH=$VAULT_HTECH
HOODBASKETS_VAULT_HCORE=$VAULT_HCORE
```

Or update live via the Admin API / Admin UI:

```bash
curl -X POST http://127.0.0.1:8787/api/admin/contracts \
  -H "Content-Type: application/json" \
  -d "{
    \"factory_address\": \"$FACTORY\",
    \"oracle_address\": \"$ORACLE\",
    \"vaults\": {
      \"h-ai\": \"$VAULT_HAI\",
      \"h-tech\": \"$VAULT_HTECH\",
      \"h-core\": \"$VAULT_HCORE\"
    }
  }"
```

---

## 3. Robinhood Chain Mainnet (`4663`)

| Parameter | Value |
| --- | --- |
| Network Name | Robinhood Chain |
| Chain ID | `4663` (`0x1237`) |
| RPC URL | `https://rpc.mainnet.chain.robinhood.com` |
| Block Explorer | `https://robinhoodchain.blockscout.com` |
| Oracle | `ChainlinkPriceOracle` (wraps per-asset Chainlink `AggregatorV3Interface` feeds) |
| Settlement Token | `USDG` (Paxos Global Dollar; decimals detected dynamically via `decimals()`) |

### 3.1 Configure Verified Mainnet Addresses

Export the verified Mainnet USDG, Stock Token, Chainlink USD Feed, and Multisig Owner addresses before broadcasting:

```bash
export ROBINHOOD_MAINNET_RPC_URL=https://rpc.mainnet.chain.robinhood.com
export PRIVATE_KEY=0xYOUR_DEPLOYER_KEY         # or omit and use --account / --ledger + --sender
export OWNER_ADDRESS=0xYOUR_MULTISIG_SAFE      # final owner of Oracle, Factory, and all Vaults
export FEE_RECIPIENT=0xYOUR_TREASURY_SAFE      # protocol fee recipient
export ORACLE_MAX_STALENESS=3600               # 1 hour max feed age in seconds

export USDG_ADDRESS=0x...

export TOKEN_AMZN=0x...
export TOKEN_TSLA=0x...
export TOKEN_AMD=0x...
export TOKEN_PLTR=0x...
export TOKEN_NFLX=0x...
export TOKEN_SPY=0x...

export FEED_AMZN_USD=0x...
export FEED_TSLA_USD=0x...
export FEED_AMD_USD=0x...
export FEED_PLTR_USD=0x...
export FEED_NFLX_USD=0x...
export FEED_SPY_USD=0x...
```

### 3.2 Dry-Run & Broadcast to Mainnet (`4663`)

Always simulate against live Mainnet state first (verifies every Chainlink feed implements `decimals() <= 36` and confirms Chain ID `4663`):

```bash
forge script script/DeployMainnet.s.sol:DeployMainnet \
  --rpc-url robinhood_mainnet \
  -vvvv
```

Broadcast and verify on Robinhood Chain Blockscout:

```bash
forge script script/DeployMainnet.s.sol:DeployMainnet \
  --rpc-url robinhood_mainnet \
  --broadcast \
  --verify \
  --verifier blockscout \
  --verifier-url https://robinhoodchain.blockscout.com/api/ \
  -vvvv
```

### 3.3 Manual Blockscout Verification (`4663`)

```bash
export DEPLOYER=$(cast wallet address --private-key $PRIVATE_KEY)

# Verify ChainlinkPriceOracle
forge verify-contract $ORACLE src/ChainlinkPriceOracle.sol:ChainlinkPriceOracle \
  --chain-id 4663 \
  --verifier blockscout \
  --verifier-url https://robinhoodchain.blockscout.com/api/ \
  --constructor-args $(cast abi-encode "constructor(address,uint256)" $DEPLOYER ${ORACLE_MAX_STALENESS:-3600})

# Verify BasketFactory
forge verify-contract $FACTORY src/BasketFactory.sol:BasketFactory \
  --chain-id 4663 \
  --verifier blockscout \
  --verifier-url https://robinhoodchain.blockscout.com/api/ \
  --constructor-args $(cast abi-encode "constructor(address,address,address,address)" $DEPLOYER $FEE_RECIPIENT $ORACLE $USDG_ADDRESS)
```

### 3.4 Post-Deploy Mainnet Smoke Checks (`4663`)

```bash
export MAINNET_RPC=https://rpc.mainnet.chain.robinhood.com

# 1. Confirm ChainlinkPriceOracle returns live, non-stale 18-decimal USD prices
cast call $ORACLE "decimals()(uint8)" --rpc-url $MAINNET_RPC
cast call $ORACLE "maxStaleness()(uint256)" --rpc-url $MAINNET_RPC
cast call $ORACLE "getPriceE18(address)(uint256)" $TOKEN_AMZN --rpc-url $MAINNET_RPC
cast call $ORACLE "getPriceE18(address)(uint256)" $TOKEN_TSLA --rpc-url $MAINNET_RPC
cast call $ORACLE "getPriceE18(address)(uint256)" $TOKEN_SPY --rpc-url $MAINNET_RPC

# 2. Confirm ownership handoff to multisig across Oracle, Factory, and all Vaults
cast call $ORACLE "owner()(address)" --rpc-url $MAINNET_RPC
cast call $FACTORY "owner()(address)" --rpc-url $MAINNET_RPC
cast call $VAULT_HAI "owner()(address)" --rpc-url $MAINNET_RPC
cast call $VAULT_HTECH "owner()(address)" --rpc-url $MAINNET_RPC
cast call $VAULT_HCORE "owner()(address)" --rpc-url $MAINNET_RPC

# 3. Confirm USDG settlement configuration and unpaused state
cast call $FACTORY "settlementToken()(address)" --rpc-url $MAINNET_RPC
cast call $FACTORY "paused()(bool)" --rpc-url $MAINNET_RPC
cast call $VAULT_HAI "paused()(bool)" --rpc-url $MAINNET_RPC
cast call $VAULT_HAI "navPerShareE18()(uint256)" --rpc-url $MAINNET_RPC
```

---

## 4. ABI Function Selectors Quick Reference

| Contract | Signature | 4-Byte Selector |
| --- | --- | --- |
| `BasketVault` | `mintWithSettlement(uint256,address,uint256)` | `0xe21d00f2` |
| `BasketVault` | `mintWithUnderlying(uint256[],address,uint256)` | `0x173be747` |
| `BasketVault` | `redeem(uint256,address,uint256)` | `0xd8780161` |
| `BasketVault` | `triggerRebalance()` | `0x5488a0b6` |
| `BasketVault` | `updateOracle(address)` | `0x1cb44dfc` |
| `BasketVault` | `transferOwnership(address)` | `0xf2fde38b` |
| `BasketFactory` | `createBasket(string,string,address[],uint16[],uint16,uint16,uint16,uint16)` | `0xf1ea8582` |
| `BasketFactory` | `updateOracle(address)` | `0x1cb44dfc` |
| `BasketFactory` | `transferOwnership(address)` | `0xf2fde38b` |
| `IERC20` | `approve(address,uint256)` | `0x095ea7b3` |
| `IERC20` | `allowance(address,address)` | `0xdd62ed3e` |
| `IERC20` | `balanceOf(address)` | `0x70a08231` |
| `IERC20` | `decimals()` | `0x313ce567` |
