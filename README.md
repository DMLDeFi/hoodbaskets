# HoodBaskets — Robinhood Chain Stock Token Index Protocol

Fast, single-binary Rust (`axum`) protocol server + **Liquid Glass UI** (React 19 + Tailwind CSS v4 + WebGL2) + Solidity (`^0.8.24`) smart contracts targeting **Robinhood Chain Testnet** (Chain ID `46630`) and **Mainnet** (Chain ID `4663`).

## Architecture

- **`server/`** — Lightweight Rust (`axum` + `reqwest` + `tokio`) backend:
  - Live JSON-RPC client (`src/rpc.rs`) polling `eth_chainId`, `eth_blockNumber`, `eth_gasPrice`, parallel ERC-20 `balanceOf`, cached contract bytecode detection (`eth_getCode`), and optional transaction receipt verification (`eth_getTransactionReceipt`).
  - Protocol engine (`src/protocol.rs`) computing real-time NAV, constituent weights, allocation drift, mint/redeem share math, oracle-driven rebalance legs, factory fee accrual, runtime contract registry updates, and optional JSON state persistence (`HOODBASKETS_STATE_FILE`).
  - Serves the compiled Vite production bundle (`web/dist`) directly with hardened HTTP security headers (`X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`) and graceful shutdown (`Ctrl+C` / `SIGTERM`).
- **`contracts/`** — Dependency-free Foundry Solidity (`^0.8.24`) contracts:
  - `src/BasketFactory.sol` — Factory, approved Stock Token registry, fee defaults, oracle/ownership governance, and owner pause switch.
  - `src/BasketVault.sol` — ERC-20 index share vault with oracle-driven NAV, slippage-protected `mintWithSettlement` / `redeem`, decimal-normalized settlement scaling, `mintWithUnderlying`, and `triggerRebalance`.
  - `src/ChainlinkPriceOracle.sol` & `src/MockPriceOracle.sol` — Chainlink `AggregatorV3Interface` production oracle (with staleness & decimal normalization) and testnet oracle.
  - `script/DeployTestnet.s.sol` & `script/DeployMainnet.s.sol` — Pre-wired deployment scripts (see [`contracts/DEPLOY.md`](contracts/DEPLOY.md)).
- **`web/`** — Vite + React 19 + Tailwind CSS v4 frontend using verbatim [Liquid Glass UI](https://liquidglass.onemorethink.dev/docs) WebGL2 components + zero-dependency EIP-1193 wallet & Solidity ABI transaction signer.

## Verified Testnet Contracts (`46630`)

| Ticker | Address |
| --- | --- |
| `AMZN` | `0x5884aD2f920c162CFBbACc88C9C51AA75eC09E02` |
| `TSLA` | `0xC9f9c86933092BbbfFF3CCb4b105A4A94bf3Bd4E` |
| `AMD` | `0x71178BAc73cBeb415514eB542a8995b82669778d` |
| `PLTR` | `0x1FBE1a0e43594b3455993B5dE5Fd0A7A266298d0` |
| `NFLX` | `0x3b8262A63d25f0477c4DDE23F83cfe22Cb768C93` |
| `SPY` | `0x8823b40A23387Df76E127744FFB38b26eB012A5c` |
| `WETH` | `0x33e4191705c386532ba27cBF171Db86919200B94` |
| `USDC` | `0xbf4479C07Dc6fdc6dAa764A0ccA06969e894275F` |

## Run Locally

```powershell
# 1. Build frontend
cd web
npm install
npm run build

# 2. Test & run Rust server (serves UI + /api/* on http://127.0.0.1:8787)
cd ..\server
cargo test -j 2
cargo run --release -j 2
```

## Go-Live Guide

### 1. Deploy Smart Contracts

Follow [`contracts/DEPLOY.md`](contracts/DEPLOY.md) to deploy `BasketFactory`, the price oracle, and initial vaults (`H-AI`, `H-TECH`, `H-CORE`):

```bash
cd contracts

# Testnet (Chain ID 46630)
forge script script/DeployTestnet.s.sol \
  --rpc-url https://rpc.testnet.chain.robinhood.com \
  --broadcast \
  --private-key "$PRIVATE_KEY"

# Mainnet (Chain ID 4663, ChainlinkPriceOracle + USDG)
forge script script/DeployMainnet.s.sol \
  --rpc-url https://rpc.chain.robinhood.com \
  --broadcast \
  --private-key "$PRIVATE_KEY"
```

### 2. Wire Deployed Contract Addresses

Copy `.env.example` to `.env` and supply your deployed addresses (or update them live without restarting via the **Admin -> Deployed Contracts Registry** UI, which calls `POST /api/admin/contracts`):

```env
ROBINHOOD_CHAIN_ID=46630
ROBINHOOD_RPC_URL=https://rpc.testnet.chain.robinhood.com
ROBINHOOD_EXPLORER_URL=https://explorer.testnet.chain.robinhood.com
HOODBASKETS_STATE_FILE=/app/data/state.json
HOODBASKETS_FACTORY_ADDRESS=0x...
HOODBASKETS_ORACLE_ADDRESS=0x...
HOODBASKETS_VAULT_HAI=0x...
HOODBASKETS_VAULT_HTECH=0x...
HOODBASKETS_VAULT_HCORE=0x...
```

On startup (and whenever `POST /api/admin/contracts` or `GET /api/config?refresh=true` runs), the Rust server probes `eth_getCode` against the configured RPC. Once live contract bytecode is detected (`onchain_ready: true`), connected EIP-1193 wallets automatically execute real on-chain `approve` + vault/factory transactions and link receipts directly to Blockscout; otherwise the app runs cleanly in Testnet Simulator mode.

### 3. One-Command Cloud Hosting

#### Docker (Self-Hosted / Any Container Host)

```bash
docker build -t hoodbaskets:latest .
docker run -d --name hoodbaskets \
  -p 8787:8787 \
  -v hoodbaskets_data:/app/data \
  -e HOODBASKETS_STATE_FILE=/app/data/state.json \
  --env-file .env \
  hoodbaskets:latest
```

#### Fly.io

```bash
# First-time setup (creates persistent volume for state.json & deploys fly.toml)
fly volumes create hoodbaskets_data --region iad --size 1
fly secrets set \
  HOODBASKETS_FACTORY_ADDRESS=0x... \
  HOODBASKETS_ORACLE_ADDRESS=0x... \
  HOODBASKETS_VAULT_HAI=0x... \
  HOODBASKETS_VAULT_HTECH=0x... \
  HOODBASKETS_VAULT_HCORE=0x...
fly deploy
```

#### Render

1. Push the repository to GitHub/GitLab and select **New -> Blueprint** in Render.
2. Render auto-detects [`render.yaml`](render.yaml), builds the multi-stage `Dockerfile`, attaches the `/app/data` persistent disk, and monitors `/api/health`.
3. Fill in the optional `HOODBASKETS_*` contract address environment variables in the Render dashboard.

## Server API Reference

| Method & Route | Purpose |
| --- | --- |
| `GET /api/health` | Live RPC telemetry (`chain_id`, `block_number`, `gas_price_gwei`, `rpc_online`), uptime, pause state (`?refresh=true` bypasses 3s cache) |
| `GET /api/config` | Chain config, active factory/oracle/vault addresses, cached `eth_getCode` readiness (`onchain_ready`, `factory_onchain`, `oracle_onchain`, `vaults_onchain`) |
| `GET /api/tokens` | Stock Token & settlement asset catalog (`?wallet=0x...` includes live on-chain ETH & ERC-20 `balanceOf`) |
| `GET /api/baskets` | Vault list with real-time NAV, weights, drift, rebalance legs, and wallet positions |
| `POST /api/baskets` | Create basket (accepts optional on-chain `tx_hash` & `vault_address`) |
| `POST /api/baskets/{id}/mint` | Mint basket shares (accepts optional `tx_hash`; verifies receipt & records Blockscout link) |
| `POST /api/baskets/{id}/redeem` | Redeem basket shares (accepts optional `tx_hash`) |
| `POST /api/baskets/{id}/rebalance` | Rebalance vault back to target weights (accepts optional `tx_hash`) |
| `POST /api/oracle/simulate` | Simulate price ticks/presets (`ai_rally`, `tech_dip`, `random_tick`, or custom ticker move) |
| `GET /api/admin` | Protocol governance parameters, treasury fees, volume, and contract addresses |
| `POST /api/admin/fees` | Update pause switch and fee schedule (max 200 bps) |
| `POST /api/admin/contracts` | Update active factory/oracle/vault `0x` addresses at runtime, refresh `eth_getCode` status, and persist state |
| `GET /api/activity` | Recent protocol activity events with `onchain`, `explorer_tx_url`, `tx_verified`, and `block_number` |
