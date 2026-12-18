use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

use crate::rpc::{validate_eth_address, validate_tx_hash};

pub const EXPLORER_BASE: &str = "https://explorer.testnet.chain.robinhood.com";
pub const TOTAL_BPS: u32 = 10_000;
pub const MAX_FEE_BPS: u32 = 200;

fn default_explorer_base() -> String {
    EXPLORER_BASE.to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StockToken {
    pub symbol: String,
    pub name: String,
    pub sector: String,
    pub address: String,
    pub decimals: u8,
    pub price_usd: f64,
    pub change_24h_pct: f64,
    pub accent_hex: String,
    pub explorer_url: String,
    pub is_settlement: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TokenWithBalance {
    #[serde(flatten)]
    pub token: StockToken,
    pub wallet_balance: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WeightTarget {
    pub symbol: String,
    pub target_bps: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BasketRecord {
    pub id: String,
    pub name: String,
    pub symbol: String,
    pub description: String,
    pub vault_address: String,
    pub mint_fee_bps: u32,
    pub redeem_fee_bps: u32,
    pub rebalance_fee_bps: u32,
    pub threshold_bps: u32,
    pub total_shares: f64,
    pub targets: Vec<WeightTarget>,
    pub holdings: HashMap<String, f64>,
    pub created_at: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ConstituentView {
    pub symbol: String,
    pub name: String,
    pub address: String,
    pub explorer_url: String,
    pub accent_hex: String,
    pub price_usd: f64,
    pub change_24h_pct: f64,
    pub quantity: f64,
    pub value_usd: f64,
    pub target_bps: u32,
    pub current_bps: u32,
    pub drift_bps: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RebalanceLeg {
    pub symbol: String,
    pub action: String,
    pub delta_usd: f64,
    pub delta_tokens: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BasketView {
    pub id: String,
    pub name: String,
    pub symbol: String,
    pub description: String,
    pub vault_address: String,
    pub explorer_url: String,
    pub mint_fee_bps: u32,
    pub redeem_fee_bps: u32,
    pub rebalance_fee_bps: u32,
    pub threshold_bps: u32,
    pub total_shares: f64,
    pub total_nav_usd: f64,
    pub nav_per_share: f64,
    pub change_24h_pct: f64,
    pub max_drift_bps: u32,
    pub needs_rebalance: bool,
    pub user_shares: f64,
    pub user_value_usd: f64,
    pub constituents: Vec<ConstituentView>,
    pub rebalance_legs: Vec<RebalanceLeg>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ActivityEvent {
    pub id: String,
    pub kind: String,
    pub basket_id: String,
    pub basket_symbol: String,
    pub wallet: String,
    pub summary: String,
    pub usd_value: f64,
    pub fee_usd: f64,
    pub tx_hash: String,
    #[serde(default)]
    pub onchain: bool,
    #[serde(default)]
    pub explorer_tx_url: Option<String>,
    #[serde(default)]
    pub tx_verified: Option<bool>,
    #[serde(default)]
    pub block_number: Option<u64>,
    pub timestamp: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AdminConfig {
    pub factory_address: String,
    pub oracle_address: String,
    pub owner_address: String,
    pub fee_recipient: String,
    pub paused: bool,
    pub default_mint_fee_bps: u32,
    pub default_redeem_fee_bps: u32,
    pub default_rebalance_fee_bps: u32,
    pub protocol_fees_usd: f64,
    pub total_volume_usd: f64,
    pub total_rebalances: u64,
}

#[derive(Debug, Clone, Default)]
pub struct TxMeta {
    pub tx_hash: Option<String>,
    pub verified: Option<bool>,
    pub block_number: Option<u64>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct CreateBasketInput {
    pub name: String,
    pub symbol: String,
    pub description: String,
    pub targets: Vec<WeightTarget>,
    pub mint_fee_bps: Option<u32>,
    pub redeem_fee_bps: Option<u32>,
    pub rebalance_fee_bps: Option<u32>,
    pub threshold_bps: Option<u32>,
    pub initial_seed_usd: Option<f64>,
    pub creator_wallet: Option<String>,
    #[serde(default)]
    pub tx_hash: Option<String>,
    #[serde(default)]
    pub vault_address: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct CreateBasketOutcome {
    pub basket: BasketView,
    pub calldata_preview: String,
    pub event: ActivityEvent,
}

#[derive(Debug, Clone, Serialize)]
pub struct MintOutcome {
    pub basket: BasketView,
    pub shares_minted: f64,
    pub fee_usd: f64,
    pub net_usd: f64,
    pub event: ActivityEvent,
}

#[derive(Debug, Clone, Serialize)]
pub struct RedeemOutcome {
    pub basket: BasketView,
    pub shares_burned: f64,
    pub fee_usd: f64,
    pub net_usd: f64,
    pub event: ActivityEvent,
}

#[derive(Debug, Clone, Serialize)]
pub struct RebalanceOutcome {
    pub basket: BasketView,
    pub rebalanced_notional_usd: f64,
    pub fee_usd: f64,
    pub legs_executed: usize,
    pub event: ActivityEvent,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProtocolState {
    pub tokens: Vec<StockToken>,
    pub baskets: Vec<BasketRecord>,
    pub user_shares: HashMap<String, HashMap<String, f64>>,
    pub activity: Vec<ActivityEvent>,
    pub admin: AdminConfig,
    #[serde(default = "default_explorer_base")]
    pub explorer_base: String,
    nonce: u64,
}

impl Default for ProtocolState {
    fn default() -> Self {
        Self::new()
    }
}

impl ProtocolState {
    pub fn new() -> Self {
        let tokens = vec![
            StockToken {
                symbol: "AMZN".into(),
                name: "Amazon • Robinhood Token".into(),
                sector: "Cloud & Commerce".into(),
                address: "0x5884aD2f920c162CFBbACc88C9C51AA75eC09E02".into(),
                decimals: 18,
                price_usd: 228.40,
                change_24h_pct: 2.15,
                accent_hex: "#f59e0b".into(),
                explorer_url: format!("{EXPLORER_BASE}/token/0x5884aD2f920c162CFBbACc88C9C51AA75eC09E02"),
                is_settlement: false,
            },
            StockToken {
                symbol: "TSLA".into(),
                name: "Tesla • Robinhood Token".into(),
                sector: "Autonomy & Energy".into(),
                address: "0xC9f9c86933092BbbfFF3CCb4b105A4A94bf3Bd4E".into(),
                decimals: 18,
                price_usd: 389.20,
                change_24h_pct: 4.30,
                accent_hex: "#ef4444".into(),
                explorer_url: format!("{EXPLORER_BASE}/token/0xC9f9c86933092BbbfFF3CCb4b105A4A94bf3Bd4E"),
                is_settlement: false,
            },
            StockToken {
                symbol: "AMD".into(),
                name: "AMD • Robinhood Token".into(),
                sector: "Semiconductors".into(),
                address: "0x71178BAc73cBeb415514eB542a8995b82669778d".into(),
                decimals: 18,
                price_usd: 162.85,
                change_24h_pct: 3.45,
                accent_hex: "#10b981".into(),
                explorer_url: format!("{EXPLORER_BASE}/token/0x71178BAc73cBeb415514eB542a8995b82669778d"),
                is_settlement: false,
            },
            StockToken {
                symbol: "PLTR".into(),
                name: "Palantir • Robinhood Token".into(),
                sector: "Enterprise AI".into(),
                address: "0x1FBE1a0e43594b3455993B5dE5Fd0A7A266298d0".into(),
                decimals: 18,
                price_usd: 78.60,
                change_24h_pct: 5.20,
                accent_hex: "#6366f1".into(),
                explorer_url: format!("{EXPLORER_BASE}/token/0x1FBE1a0e43594b3455993B5dE5Fd0A7A266298d0"),
                is_settlement: false,
            },
            StockToken {
                symbol: "NFLX".into(),
                name: "Netflix • Robinhood Token".into(),
                sector: "Digital Media".into(),
                address: "0x3b8262A63d25f0477c4DDE23F83cfe22Cb768C93".into(),
                decimals: 18,
                price_usd: 912.50,
                change_24h_pct: 1.40,
                accent_hex: "#ec4899".into(),
                explorer_url: format!("{EXPLORER_BASE}/token/0x3b8262A63d25f0477c4DDE23F83cfe22Cb768C93"),
                is_settlement: false,
            },
            StockToken {
                symbol: "SPY".into(),
                name: "SPDR S&P 500 ETF • Robinhood Token".into(),
                sector: "Broad Equity ETF".into(),
                address: "0x8823b40A23387Df76E127744FFB38b26eB012A5c".into(),
                decimals: 18,
                price_usd: 604.10,
                change_24h_pct: 0.92,
                accent_hex: "#0ea5e9".into(),
                explorer_url: format!("{EXPLORER_BASE}/token/0x8823b40A23387Df76E127744FFB38b26eB012A5c"),
                is_settlement: false,
            },
            StockToken {
                symbol: "WETH".into(),
                name: "Wrapped Ether".into(),
                sector: "Settlement / Gas".into(),
                address: "0x33e4191705c386532ba27cBF171Db86919200B94".into(),
                decimals: 18,
                price_usd: 3420.00,
                change_24h_pct: 1.85,
                accent_hex: "#8b5cf6".into(),
                explorer_url: format!("{EXPLORER_BASE}/token/0x33e4191705c386532ba27cBF171Db86919200B94"),
                is_settlement: true,
            },
            StockToken {
                symbol: "USDC".into(),
                name: "Testnet USD Coin".into(),
                sector: "Settlement Stable".into(),
                address: "0xbf4479C07Dc6fdc6dAa764A0ccA06969e894275F".into(),
                decimals: 18,
                price_usd: 1.00,
                change_24h_pct: 0.00,
                accent_hex: "#14b8a6".into(),
                explorer_url: format!("{EXPLORER_BASE}/token/0xbf4479C07Dc6fdc6dAa764A0ccA06969e894275F"),
                is_settlement: true,
            },
        ];

        let price_map: HashMap<String, f64> = tokens
            .iter()
            .map(|t| (t.symbol.clone(), t.price_usd))
            .collect();

        // Seed H-AI with slight intentional drift so the Rebalance engine can be demonstrated immediately.
        let mut hai_holdings = HashMap::new();
        hai_holdings.insert("AMD".into(), (125_000.0 * 0.328) / price_map["AMD"]);
        hai_holdings.insert("PLTR".into(), (125_000.0 * 0.386) / price_map["PLTR"]);
        hai_holdings.insert("TSLA".into(), (125_000.0 * 0.286) / price_map["TSLA"]);

        let mut htech_holdings = HashMap::new();
        htech_holdings.insert("AMZN".into(), (240_000.0 * 0.352) / price_map["AMZN"]);
        htech_holdings.insert("NFLX".into(), (240_000.0 * 0.248) / price_map["NFLX"]);
        htech_holdings.insert("TSLA".into(), (240_000.0 * 0.255) / price_map["TSLA"]);
        htech_holdings.insert("AMD".into(), (240_000.0 * 0.145) / price_map["AMD"]);

        let mut hcore_holdings = HashMap::new();
        hcore_holdings.insert("SPY".into(), (410_000.0 * 0.548) / price_map["SPY"]);
        hcore_holdings.insert("AMZN".into(), (410_000.0 * 0.201) / price_map["AMZN"]);
        hcore_holdings.insert("TSLA".into(), (410_000.0 * 0.151) / price_map["TSLA"]);
        hcore_holdings.insert("PLTR".into(), (410_000.0 * 0.100) / price_map["PLTR"]);

        let now = now_unix();
        let baskets = vec![
            BasketRecord {
                id: "h-ai".into(),
                name: "AI & Compute Leaders".into(),
                symbol: "H-AI".into(),
                description: "Concentrated exposure to AI compute, enterprise intelligence, and autonomous mobility tokens.".into(),
                vault_address: "0xA100000000000000000000000000000000004663".into(),
                mint_fee_bps: 25,
                redeem_fee_bps: 25,
                rebalance_fee_bps: 15,
                threshold_bps: 150,
                total_shares: 1_250.0,
                targets: vec![
                    WeightTarget { symbol: "AMD".into(), target_bps: 3500 },
                    WeightTarget { symbol: "PLTR".into(), target_bps: 3500 },
                    WeightTarget { symbol: "TSLA".into(), target_bps: 3000 },
                ],
                holdings: hai_holdings,
                created_at: now.saturating_sub(86400 * 5),
            },
            BasketRecord {
                id: "h-tech".into(),
                name: "Mega-Cap Growth".into(),
                symbol: "H-TECH".into(),
                description: "Weighted basket across leading consumer cloud, streaming, and silicon Stock Tokens.".into(),
                vault_address: "0x7EC0000000000000000000000000000000004663".into(),
                mint_fee_bps: 20,
                redeem_fee_bps: 20,
                rebalance_fee_bps: 15,
                threshold_bps: 150,
                total_shares: 2_400.0,
                targets: vec![
                    WeightTarget { symbol: "AMZN".into(), target_bps: 3500 },
                    WeightTarget { symbol: "NFLX".into(), target_bps: 2500 },
                    WeightTarget { symbol: "TSLA".into(), target_bps: 2500 },
                    WeightTarget { symbol: "AMD".into(), target_bps: 1500 },
                ],
                holdings: htech_holdings,
                created_at: now.saturating_sub(86400 * 9),
            },
            BasketRecord {
                id: "h-core".into(),
                name: "US Equity Core".into(),
                symbol: "H-CORE".into(),
                description: "Balanced S&P 500 anchor tilted toward high-velocity US growth Stock Tokens.".into(),
                vault_address: "0xC08E000000000000000000000000000000004663".into(),
                mint_fee_bps: 15,
                redeem_fee_bps: 15,
                rebalance_fee_bps: 10,
                threshold_bps: 100,
                total_shares: 4_100.0,
                targets: vec![
                    WeightTarget { symbol: "SPY".into(), target_bps: 5500 },
                    WeightTarget { symbol: "AMZN".into(), target_bps: 2000 },
                    WeightTarget { symbol: "TSLA".into(), target_bps: 1500 },
                    WeightTarget { symbol: "PLTR".into(), target_bps: 1000 },
                ],
                holdings: hcore_holdings,
                created_at: now.saturating_sub(86400 * 14),
            },
        ];

        let mut user_shares = HashMap::new();
        let mut demo_positions = HashMap::new();
        demo_positions.insert("h-ai".into(), 25.0);
        demo_positions.insert("h-core".into(), 42.5);
        user_shares.insert("0x71c0000000000000000000000000000000009a4e".into(), demo_positions);

        let activity = vec![
            ActivityEvent {
                id: "evt-1".into(),
                kind: "MINT".into(),
                basket_id: "h-ai".into(),
                basket_symbol: "H-AI".into(),
                wallet: "0x71c0000000000000000000000000000000009a4e".into(),
                summary: "Minted 25.00 H-AI shares via USDC".into(),
                usd_value: 2500.0,
                fee_usd: 6.25,
                tx_hash: "0x4f91a2c8e0b3d7a1c4f69a2d1800000000000000000000000000000000000001".into(),
                onchain: false,
                explorer_tx_url: None,
                tx_verified: None,
                block_number: None,
                timestamp: now.saturating_sub(1800),
            },
            ActivityEvent {
                id: "evt-2".into(),
                kind: "REBALANCE".into(),
                basket_id: "h-core".into(),
                basket_symbol: "H-CORE".into(),
                wallet: "0x9B2E000000000000000000000000000000001104".into(),
                summary: "Oracle-driven rebalance restored 0 bps drift".into(),
                usd_value: 14200.0,
                fee_usd: 14.20,
                tx_hash: "0x8a11e4c09f2b1234abcd5678ef9000000000000000000000000000000000002".into(),
                onchain: false,
                explorer_tx_url: None,
                tx_verified: None,
                block_number: None,
                timestamp: now.saturating_sub(5400),
            },
        ];

        Self {
            tokens,
            baskets,
            user_shares,
            activity,
            admin: AdminConfig {
                factory_address: "0xF4C7000000000000000000000000000000004663".into(),
                oracle_address: "0x08AC000000000000000000000000000000004663".into(),
                owner_address: "0x0E4E000000000000000000000000000000004663".into(),
                fee_recipient: "0x78EA000000000000000000000000000000004663".into(),
                paused: false,
                default_mint_fee_bps: 20,
                default_redeem_fee_bps: 20,
                default_rebalance_fee_bps: 15,
                protocol_fees_usd: 1482.65,
                total_volume_usd: 742_900.0,
                total_rebalances: 19,
            },
            explorer_base: EXPLORER_BASE.to_string(),
            nonce: 3,
        }
    }

    pub fn load_from_file(path: &Path) -> Result<Self, String> {
        let raw = std::fs::read_to_string(path)
            .map_err(|e| format!("failed to read state file '{}': {e}", path.display()))?;
        serde_json::from_str(&raw)
            .map_err(|e| format!("failed to parse state file '{}': {e}", path.display()))
    }

    pub fn save_to_file(&self, path: &Path) -> Result<(), String> {
        if let Some(parent) = path.parent() {
            if !parent.as_os_str().is_empty() {
                std::fs::create_dir_all(parent).map_err(|e| {
                    format!("failed to create state dir '{}': {e}", parent.display())
                })?;
            }
        }
        let json = serde_json::to_string_pretty(self)
            .map_err(|e| format!("failed to serialize protocol state: {e}"))?;

        let tmp = Path::new(&format!("{}.tmp", path.display())).to_path_buf();
        std::fs::write(&tmp, &json)
            .map_err(|e| format!("failed to write temp state file '{}': {e}", tmp.display()))?;
        if let Err(rename_err) = std::fs::rename(&tmp, path) {
            let _ = std::fs::remove_file(&tmp);
            std::fs::write(path, &json).map_err(|write_err| {
                format!(
                    "failed to persist state file '{}' (rename: {rename_err}; write: {write_err})",
                    path.display()
                )
            })?;
        }
        Ok(())
    }

    pub fn set_explorer_base(&mut self, explorer_url: &str) {
        let clean = explorer_url.trim().trim_end_matches('/');
        if clean.is_empty() {
            return;
        }
        self.explorer_base = clean.to_string();
        for tok in &mut self.tokens {
            tok.explorer_url = format!("{}/token/{}", self.explorer_base, tok.address);
        }
        for evt in &mut self.activity {
            if evt.onchain {
                evt.explorer_tx_url = Some(format!("{}/tx/{}", self.explorer_base, evt.tx_hash));
            }
        }
    }

    pub fn apply_env_contract_overrides(&mut self) {
        let env_opt = |key: &str| {
            std::env::var(key)
                .ok()
                .map(|v| v.trim().to_string())
                .filter(|v| !v.is_empty())
        };
        self.apply_contract_overrides_from(
            env_opt("HOODBASKETS_FACTORY_ADDRESS"),
            env_opt("HOODBASKETS_ORACLE_ADDRESS"),
            env_opt("HOODBASKETS_VAULT_HAI"),
            env_opt("HOODBASKETS_VAULT_HTECH"),
            env_opt("HOODBASKETS_VAULT_HCORE"),
        );
    }

    fn apply_contract_overrides_from(
        &mut self,
        factory: Option<String>,
        oracle: Option<String>,
        vault_hai: Option<String>,
        vault_htech: Option<String>,
        vault_hcore: Option<String>,
    ) {
        if let Some(addr) = factory {
            match validate_eth_address(&addr) {
                Ok(valid) => self.admin.factory_address = valid,
                Err(e) => eprintln!("Warning: ignoring HOODBASKETS_FACTORY_ADDRESS ({e})"),
            }
        }
        if let Some(addr) = oracle {
            match validate_eth_address(&addr) {
                Ok(valid) => self.admin.oracle_address = valid,
                Err(e) => eprintln!("Warning: ignoring HOODBASKETS_ORACLE_ADDRESS ({e})"),
            }
        }
        let vault_overrides = [
            ("h-ai", "HOODBASKETS_VAULT_HAI", vault_hai),
            ("h-tech", "HOODBASKETS_VAULT_HTECH", vault_htech),
            ("h-core", "HOODBASKETS_VAULT_HCORE", vault_hcore),
        ];
        for (basket_id, env_name, maybe_addr) in vault_overrides {
            if let Some(addr) = maybe_addr {
                match validate_eth_address(&addr) {
                    Ok(valid) => {
                        if let Some(basket) = self.baskets.iter_mut().find(|b| b.id == basket_id) {
                            basket.vault_address = valid;
                        }
                    }
                    Err(e) => eprintln!("Warning: ignoring {env_name} ({e})"),
                }
            }
        }
    }

    pub fn update_contracts(
        &mut self,
        factory_address: Option<&str>,
        oracle_address: Option<&str>,
        vaults: Option<&HashMap<String, String>>,
    ) -> Result<(), String> {
        let clean_factory = match factory_address {
            Some(addr) => Some(validate_eth_address(addr)?),
            None => None,
        };
        let clean_oracle = match oracle_address {
            Some(addr) => Some(validate_eth_address(addr)?),
            None => None,
        };

        let mut validated_vaults: Vec<(usize, String)> = Vec::new();
        if let Some(map) = vaults {
            for (basket_id, addr) in map {
                let idx = self
                    .baskets
                    .iter()
                    .position(|b| b.id == *basket_id)
                    .ok_or_else(|| format!("Unknown basket '{basket_id}'"))?;
                let valid = validate_eth_address(addr)?;
                validated_vaults.push((idx, valid));
            }
        }

        if let Some(valid) = clean_factory {
            self.admin.factory_address = valid;
        }
        if let Some(valid) = clean_oracle {
            self.admin.oracle_address = valid;
        }
        for (idx, valid) in validated_vaults {
            self.baskets[idx].vault_address = valid;
        }

        Ok(())
    }

    pub fn vault_addresses(&self) -> HashMap<String, String> {
        self.baskets
            .iter()
            .map(|b| (b.id.clone(), b.vault_address.clone()))
            .collect()
    }

    fn token_map(&self) -> HashMap<String, &StockToken> {
        self.tokens.iter().map(|t| (t.symbol.clone(), t)).collect()
    }

    fn next_event_id(&mut self) -> String {
        self.nonce += 1;
        format!("evt-{}", self.nonce + 100)
    }

    fn next_sim_tx_hash(&mut self) -> String {
        self.nonce += 1;
        format!("0x{:064x}", self.nonce.wrapping_mul(0x9e3779b97f4a7c15_u64))
    }

    fn resolve_event_tx(
        &mut self,
        tx: TxMeta,
    ) -> Result<(String, bool, Option<String>, Option<bool>, Option<u64>), String> {
        if let Some(raw) = tx.tx_hash.filter(|h| !h.trim().is_empty()) {
            let clean = validate_tx_hash(&raw)?;
            let explorer_tx_url = Some(format!("{}/tx/{}", self.explorer_base, clean));
            Ok((clean, true, explorer_tx_url, tx.verified, tx.block_number))
        } else {
            let sim_hash = self.next_sim_tx_hash();
            Ok((sim_hash, false, None, None, None))
        }
    }

    fn normalize_wallet(wallet: Option<&str>) -> String {
        match wallet {
            Some(w) if !w.trim().is_empty() => w.trim().to_lowercase(),
            _ => "0x71c0000000000000000000000000000000009a4e".into(),
        }
    }

    pub fn list_baskets(&self, wallet: Option<&str>) -> Vec<BasketView> {
        let w = Self::normalize_wallet(wallet);
        self.baskets
            .iter()
            .map(|b| self.compute_basket_view(b, &w))
            .collect()
    }

    pub fn compute_basket_view(&self, b: &BasketRecord, wallet: &str) -> BasketView {
        let tokens = self.token_map();
        let mut total_nav_usd = 0.0;
        for target in &b.targets {
            let qty = b.holdings.get(&target.symbol).copied().unwrap_or(0.0);
            let price = tokens.get(&target.symbol).map(|t| t.price_usd).unwrap_or(0.0);
            total_nav_usd += qty * price;
        }

        let nav_per_share = if b.total_shares > 0.0 {
            total_nav_usd / b.total_shares
        } else {
            100.0
        };

        let mut constituents = Vec::with_capacity(b.targets.len());
        let mut rebalance_legs = Vec::new();
        let mut max_drift_bps: u32 = 0;
        let mut weighted_24h = 0.0;

        for target in &b.targets {
            let tok = tokens.get(&target.symbol).expect("basket target token must exist");
            let qty = b.holdings.get(&target.symbol).copied().unwrap_or(0.0);
            let val = qty * tok.price_usd;
            let current_bps = if total_nav_usd > 0.0 {
                ((val / total_nav_usd) * (TOTAL_BPS as f64)).round() as u32
            } else {
                target.target_bps
            };
            let drift_bps = (current_bps as i32) - (target.target_bps as i32);
            let abs_drift = drift_bps.unsigned_abs();
            if abs_drift > max_drift_bps {
                max_drift_bps = abs_drift;
            }
            weighted_24h += tok.change_24h_pct * ((target.target_bps as f64) / (TOTAL_BPS as f64));

            let target_val = total_nav_usd * ((target.target_bps as f64) / (TOTAL_BPS as f64));
            let delta_usd = target_val - val;
            if delta_usd.abs() >= 1.0 && tok.price_usd > 0.0 {
                rebalance_legs.push(RebalanceLeg {
                    symbol: target.symbol.clone(),
                    action: if delta_usd >= 0.0 { "BUY".into() } else { "SELL".into() },
                    delta_usd: delta_usd.abs(),
                    delta_tokens: (delta_usd / tok.price_usd).abs(),
                });
            }

            constituents.push(ConstituentView {
                symbol: tok.symbol.clone(),
                name: tok.name.clone(),
                address: tok.address.clone(),
                explorer_url: tok.explorer_url.clone(),
                accent_hex: tok.accent_hex.clone(),
                price_usd: tok.price_usd,
                change_24h_pct: tok.change_24h_pct,
                quantity: qty,
                value_usd: val,
                target_bps: target.target_bps,
                current_bps,
                drift_bps,
            });
        }

        let user_shares = self
            .user_shares
            .get(wallet)
            .and_then(|m| m.get(&b.id))
            .copied()
            .unwrap_or(0.0);

        BasketView {
            id: b.id.clone(),
            name: b.name.clone(),
            symbol: b.symbol.clone(),
            description: b.description.clone(),
            vault_address: b.vault_address.clone(),
            explorer_url: format!("{}/address/{}", self.explorer_base, b.vault_address),
            mint_fee_bps: b.mint_fee_bps,
            redeem_fee_bps: b.redeem_fee_bps,
            rebalance_fee_bps: b.rebalance_fee_bps,
            threshold_bps: b.threshold_bps,
            total_shares: b.total_shares,
            total_nav_usd,
            nav_per_share,
            change_24h_pct: weighted_24h,
            max_drift_bps,
            needs_rebalance: max_drift_bps >= b.threshold_bps,
            user_shares,
            user_value_usd: user_shares * nav_per_share,
            constituents,
            rebalance_legs,
        }
    }

    pub fn mint(
        &mut self,
        basket_id: &str,
        usd_amount: f64,
        settlement_asset: &str,
        wallet: Option<&str>,
        tx: TxMeta,
    ) -> Result<MintOutcome, String> {
        if self.admin.paused {
            return Err("Protocol factory is currently paused by owner".into());
        }
        if !usd_amount.is_finite() || usd_amount <= 0.0 {
            return Err("Mint amount must be greater than zero".into());
        }
        let w = Self::normalize_wallet(wallet);
        let idx = self
            .baskets
            .iter()
            .position(|b| b.id == basket_id)
            .ok_or_else(|| format!("Unknown basket '{basket_id}'"))?;

        let (tx_hash, onchain, explorer_tx_url, tx_verified, block_number) =
            self.resolve_event_tx(tx)?;

        let view_before = self.compute_basket_view(&self.baskets[idx], &w);
        let fee_usd = usd_amount * (self.baskets[idx].mint_fee_bps as f64 / TOTAL_BPS as f64);
        let net_usd = usd_amount - fee_usd;
        let shares_minted = net_usd / view_before.nav_per_share;

        let prices: HashMap<String, f64> = self
            .tokens
            .iter()
            .map(|t| (t.symbol.clone(), t.price_usd))
            .collect();

        let basket = &mut self.baskets[idx];
        for target in &basket.targets {
            let weight = (target.target_bps as f64) / (TOTAL_BPS as f64);
            let price = prices[&target.symbol];
            let added_qty = (net_usd * weight) / price;
            *basket.holdings.entry(target.symbol.clone()).or_insert(0.0) += added_qty;
        }
        basket.total_shares += shares_minted;
        let basket_symbol = basket.symbol.clone();
        let basket_id_owned = basket.id.clone();

        *self
            .user_shares
            .entry(w.clone())
            .or_default()
            .entry(basket_id_owned.clone())
            .or_insert(0.0) += shares_minted;

        self.admin.protocol_fees_usd += fee_usd;
        self.admin.total_volume_usd += usd_amount;

        let event_id = self.next_event_id();
        let event = ActivityEvent {
            id: event_id,
            kind: "MINT".into(),
            basket_id: basket_id_owned,
            basket_symbol: basket_symbol.clone(),
            wallet: w.clone(),
            summary: format!("Minted {shares_minted:.4} {basket_symbol} via {settlement_asset}"),
            usd_value: usd_amount,
            fee_usd,
            tx_hash,
            onchain,
            explorer_tx_url,
            tx_verified,
            block_number,
            timestamp: now_unix(),
        };
        self.activity.insert(0, event.clone());
        self.activity.truncate(40);

        let basket_view = self.compute_basket_view(&self.baskets[idx], &w);
        Ok(MintOutcome {
            basket: basket_view,
            shares_minted,
            fee_usd,
            net_usd,
            event,
        })
    }

    pub fn redeem(
        &mut self,
        basket_id: &str,
        shares: f64,
        settlement_asset: &str,
        wallet: Option<&str>,
        tx: TxMeta,
    ) -> Result<RedeemOutcome, String> {
        if self.admin.paused {
            return Err("Protocol factory is currently paused by owner".into());
        }
        if !shares.is_finite() || shares <= 0.0 {
            return Err("Redeem shares must be greater than zero".into());
        }
        let w = Self::normalize_wallet(wallet);
        let idx = self
            .baskets
            .iter()
            .position(|b| b.id == basket_id)
            .ok_or_else(|| format!("Unknown basket '{basket_id}'"))?;

        let held = self
            .user_shares
            .get(&w)
            .and_then(|m| m.get(basket_id))
            .copied()
            .unwrap_or(0.0);
        if shares > held + 1e-9 {
            return Err(format!("Insufficient balance: hold {held:.4} shares, requested {shares:.4}"));
        }
        let burn_shares = shares.min(held);

        let view_before = self.compute_basket_view(&self.baskets[idx], &w);
        if burn_shares >= self.baskets[idx].total_shares {
            return Err("Cannot burn 100% of vault seed liquidity".into());
        }

        let (tx_hash, onchain, explorer_tx_url, tx_verified, block_number) =
            self.resolve_event_tx(tx)?;

        let gross_usd = burn_shares * view_before.nav_per_share;
        let fee_usd = gross_usd * (self.baskets[idx].redeem_fee_bps as f64 / TOTAL_BPS as f64);
        let net_usd = gross_usd - fee_usd;
        let burn_ratio = burn_shares / self.baskets[idx].total_shares;

        let basket = &mut self.baskets[idx];
        for qty in basket.holdings.values_mut() {
            *qty *= 1.0 - burn_ratio;
        }
        basket.total_shares -= burn_shares;
        let basket_symbol = basket.symbol.clone();
        let basket_id_owned = basket.id.clone();

        if let Some(m) = self.user_shares.get_mut(&w) {
            if let Some(s) = m.get_mut(&basket_id_owned) {
                *s = (*s - burn_shares).max(0.0);
            }
        }

        self.admin.protocol_fees_usd += fee_usd;
        self.admin.total_volume_usd += gross_usd;

        let event_id = self.next_event_id();
        let event = ActivityEvent {
            id: event_id,
            kind: "REDEEM".into(),
            basket_id: basket_id_owned,
            basket_symbol: basket_symbol.clone(),
            wallet: w.clone(),
            summary: format!("Redeemed {burn_shares:.4} {basket_symbol} for {settlement_asset}"),
            usd_value: net_usd,
            fee_usd,
            tx_hash,
            onchain,
            explorer_tx_url,
            tx_verified,
            block_number,
            timestamp: now_unix(),
        };
        self.activity.insert(0, event.clone());
        self.activity.truncate(40);

        let basket_view = self.compute_basket_view(&self.baskets[idx], &w);
        Ok(RedeemOutcome {
            basket: basket_view,
            shares_burned: burn_shares,
            fee_usd,
            net_usd,
            event,
        })
    }

    pub fn rebalance(
        &mut self,
        basket_id: &str,
        wallet: Option<&str>,
        tx: TxMeta,
    ) -> Result<RebalanceOutcome, String> {
        if self.admin.paused {
            return Err("Protocol factory is currently paused by owner".into());
        }
        let w = Self::normalize_wallet(wallet);
        let idx = self
            .baskets
            .iter()
            .position(|b| b.id == basket_id)
            .ok_or_else(|| format!("Unknown basket '{basket_id}'"))?;

        let (tx_hash, onchain, explorer_tx_url, tx_verified, block_number) =
            self.resolve_event_tx(tx)?;

        let view_before = self.compute_basket_view(&self.baskets[idx], &w);
        let legs_executed = view_before.rebalance_legs.len();
        let turnover_usd: f64 = view_before
            .rebalance_legs
            .iter()
            .map(|l| l.delta_usd)
            .sum::<f64>()
            / 2.0;

        let fee_usd = turnover_usd * (self.baskets[idx].rebalance_fee_bps as f64 / TOTAL_BPS as f64);
        let post_fee_nav = (view_before.total_nav_usd - fee_usd).max(0.0);

        let prices: HashMap<String, f64> = self
            .tokens
            .iter()
            .map(|t| (t.symbol.clone(), t.price_usd))
            .collect();

        let basket = &mut self.baskets[idx];
        for target in &basket.targets {
            let weight = (target.target_bps as f64) / (TOTAL_BPS as f64);
            let price = prices[&target.symbol];
            let new_qty = (post_fee_nav * weight) / price;
            basket.holdings.insert(target.symbol.clone(), new_qty);
        }
        let basket_symbol = basket.symbol.clone();
        let basket_id_owned = basket.id.clone();

        self.admin.protocol_fees_usd += fee_usd;
        self.admin.total_volume_usd += turnover_usd;
        self.admin.total_rebalances += 1;

        let event_id = self.next_event_id();
        let event = ActivityEvent {
            id: event_id,
            kind: "REBALANCE".into(),
            basket_id: basket_id_owned,
            basket_symbol: basket_symbol.clone(),
            wallet: w.clone(),
            summary: format!(
                "Rebalanced {basket_symbol} ({legs_executed} legs, cleared {} bps drift)",
                view_before.max_drift_bps
            ),
            usd_value: turnover_usd,
            fee_usd,
            tx_hash,
            onchain,
            explorer_tx_url,
            tx_verified,
            block_number,
            timestamp: now_unix(),
        };
        self.activity.insert(0, event.clone());
        self.activity.truncate(40);

        let basket_view = self.compute_basket_view(&self.baskets[idx], &w);
        Ok(RebalanceOutcome {
            basket: basket_view,
            rebalanced_notional_usd: turnover_usd,
            fee_usd,
            legs_executed,
            event,
        })
    }

    pub fn create_basket(
        &mut self,
        input: CreateBasketInput,
        mut tx: TxMeta,
    ) -> Result<CreateBasketOutcome, String> {
        if self.admin.paused {
            return Err("Protocol factory is currently paused by owner".into());
        }
        let name = input.name.trim().to_string();
        let symbol = input.symbol.trim().to_uppercase();
        if name.len() < 3 || symbol.len() < 2 || symbol.len() > 12 {
            return Err("Basket requires a valid name (>=3 chars) and symbol (2-12 chars)".into());
        }
        if input.targets.len() < 2 || input.targets.len() > 6 {
            return Err("Basket must contain between 2 and 6 Stock Tokens".into());
        }

        let valid_tokens: HashSet<String> = self
            .tokens
            .iter()
            .filter(|t| !t.is_settlement)
            .map(|t| t.symbol.clone())
            .collect();

        let mut seen = HashSet::new();
        let mut total_bps: u32 = 0;
        let mut clean_targets = Vec::new();
        for t in &input.targets {
            let sym = t.symbol.trim().to_uppercase();
            if !valid_tokens.contains(&sym) {
                return Err(format!("Unsupported Stock Token '{sym}'"));
            }
            if !seen.insert(sym.clone()) {
                return Err(format!("Duplicate constituent '{sym}'"));
            }
            if t.target_bps == 0 {
                return Err(format!("Weight for '{sym}' must be positive"));
            }
            total_bps += t.target_bps;
            clean_targets.push(WeightTarget {
                symbol: sym,
                target_bps: t.target_bps,
            });
        }
        if total_bps != TOTAL_BPS {
            return Err(format!("Target weights must sum to 10,000 bps (100%), got {total_bps} bps"));
        }

        let mint_fee_bps = input.mint_fee_bps.unwrap_or(self.admin.default_mint_fee_bps);
        let redeem_fee_bps = input.redeem_fee_bps.unwrap_or(self.admin.default_redeem_fee_bps);
        let rebalance_fee_bps = input
            .rebalance_fee_bps
            .unwrap_or(self.admin.default_rebalance_fee_bps);
        let threshold_bps = input.threshold_bps.unwrap_or(150).clamp(25, 1000);

        if mint_fee_bps > MAX_FEE_BPS || redeem_fee_bps > MAX_FEE_BPS || rebalance_fee_bps > MAX_FEE_BPS {
            return Err(format!("Fees cannot exceed {MAX_FEE_BPS} bps (2.00%)"));
        }

        let explicit_vault = match input.vault_address.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            Some(addr) => Some(validate_eth_address(addr)?),
            None => None,
        };

        if tx.tx_hash.is_none() {
            tx.tx_hash = input.tx_hash.clone();
        }
        let (tx_hash, onchain, explorer_tx_url, tx_verified, block_number) =
            self.resolve_event_tx(tx)?;

        let slug_base = symbol
            .to_lowercase()
            .chars()
            .filter(|c| c.is_ascii_alphanumeric() || *c == '-')
            .collect::<String>();
        let id = if self.baskets.iter().any(|b| b.id == slug_base) {
            format!("{slug_base}-{}", self.baskets.len() + 1)
        } else {
            slug_base
        };

        let seed_usd = input.initial_seed_usd.unwrap_or(25_000.0).clamp(100.0, 5_000_000.0);
        let initial_shares = seed_usd / 100.0;

        let prices: HashMap<String, f64> = self
            .tokens
            .iter()
            .map(|t| (t.symbol.clone(), t.price_usd))
            .collect();
        let addr_map: HashMap<String, String> = self
            .tokens
            .iter()
            .map(|t| (t.symbol.clone(), t.address.clone()))
            .collect();

        let mut holdings = HashMap::new();
        for t in &clean_targets {
            let val = seed_usd * ((t.target_bps as f64) / (TOTAL_BPS as f64));
            holdings.insert(t.symbol.clone(), val / prices[&t.symbol]);
        }

        let vault_address = match explicit_vault {
            Some(valid) => valid,
            None => {
                self.nonce += 1;
                format!("0xB45E{:036x}", self.nonce + 46630)
            }
        };
        let w = Self::normalize_wallet(input.creator_wallet.as_deref());

        let record = BasketRecord {
            id: id.clone(),
            name: name.clone(),
            symbol: symbol.clone(),
            description: if input.description.trim().is_empty() {
                "Custom Stock Token basket deployed via HoodBaskets Factory.".into()
            } else {
                input.description.trim().to_string()
            },
            vault_address,
            mint_fee_bps,
            redeem_fee_bps,
            rebalance_fee_bps,
            threshold_bps,
            total_shares: initial_shares,
            targets: clean_targets.clone(),
            holdings,
            created_at: now_unix(),
        };

        *self
            .user_shares
            .entry(w.clone())
            .or_default()
            .entry(id.clone())
            .or_insert(0.0) += initial_shares;

        let calldata_addrs: Vec<String> = clean_targets
            .iter()
            .map(|t| addr_map[&t.symbol].clone())
            .collect();
        let calldata_bps: Vec<String> = clean_targets
            .iter()
            .map(|t| t.target_bps.to_string())
            .collect();
        let calldata_preview = format!(
            "BasketFactory.createBasket(\"{}\", \"{}\", [{}], [{}], {}, {}, {}, {})",
            name,
            symbol,
            calldata_addrs.join(", "),
            calldata_bps.join(", "),
            mint_fee_bps,
            redeem_fee_bps,
            rebalance_fee_bps,
            threshold_bps
        );

        let event_id = self.next_event_id();
        let event = ActivityEvent {
            id: event_id,
            kind: "CREATE".into(),
            basket_id: id,
            basket_symbol: symbol.clone(),
            wallet: w.clone(),
            summary: format!("Deployed {symbol} vault (${seed_usd:.0} seed)"),
            usd_value: seed_usd,
            fee_usd: 0.0,
            tx_hash,
            onchain,
            explorer_tx_url,
            tx_verified,
            block_number,
            timestamp: now_unix(),
        };
        self.activity.insert(0, event.clone());
        self.activity.truncate(40);

        self.baskets.push(record);
        let view = self.compute_basket_view(self.baskets.last().unwrap(), &w);

        Ok(CreateBasketOutcome {
            basket: view,
            calldata_preview,
            event,
        })
    }

    pub fn simulate_oracle_move(
        &mut self,
        preset: Option<&str>,
        ticker: Option<&str>,
        pct_change: Option<f64>,
    ) -> Result<Vec<StockToken>, String> {
        let mut moves: HashMap<&str, f64> = HashMap::new();
        match preset.unwrap_or("custom") {
            "ai_rally" => {
                moves.insert("PLTR", 7.5);
                moves.insert("AMD", 5.8);
                moves.insert("TSLA", -2.1);
                moves.insert("AMZN", 2.4);
            }
            "tech_dip" => {
                moves.insert("TSLA", -6.2);
                moves.insert("NFLX", -4.4);
                moves.insert("AMD", -3.9);
                moves.insert("SPY", -1.4);
            }
            "random_tick" => {
                self.nonce += 1;
                let seed = self.nonce;
                let tickers = ["AMZN", "TSLA", "AMD", "PLTR", "NFLX", "SPY"];
                for (i, sym) in tickers.iter().enumerate() {
                    let wave = (((seed.wrapping_mul(31) + (i as u64) * 17) % 9) as f64) - 4.0;
                    moves.insert(sym, wave * 0.85);
                }
            }
            _ => {
                let sym = ticker
                    .map(|s| s.trim().to_uppercase())
                    .ok_or_else(|| "Provide preset or ticker + pct_change".to_string())?;
                let pct = pct_change.unwrap_or(2.5).clamp(-40.0, 60.0);
                for tok in &mut self.tokens {
                    if tok.symbol == sym && !tok.is_settlement {
                        tok.price_usd = (tok.price_usd * (1.0 + pct / 100.0)).max(0.5);
                        tok.change_24h_pct += pct;
                        return Ok(self.tokens.clone());
                    }
                }
                return Err(format!("Unknown equity token '{sym}'"));
            }
        }

        for tok in &mut self.tokens {
            if let Some(pct) = moves.get(tok.symbol.as_str()) {
                tok.price_usd = (tok.price_usd * (1.0 + pct / 100.0)).max(0.5);
                tok.change_24h_pct += *pct;
            }
        }
        Ok(self.tokens.clone())
    }

    pub fn update_admin_fees(
        &mut self,
        paused: Option<bool>,
        default_mint_fee_bps: Option<u32>,
        default_redeem_fee_bps: Option<u32>,
        default_rebalance_fee_bps: Option<u32>,
        apply_to_all_baskets: bool,
    ) -> Result<AdminConfig, String> {
        let mint_bps = default_mint_fee_bps.unwrap_or(self.admin.default_mint_fee_bps);
        let redeem_bps = default_redeem_fee_bps.unwrap_or(self.admin.default_redeem_fee_bps);
        let reb_bps = default_rebalance_fee_bps.unwrap_or(self.admin.default_rebalance_fee_bps);
        if mint_bps > MAX_FEE_BPS || redeem_bps > MAX_FEE_BPS || reb_bps > MAX_FEE_BPS {
            return Err(format!("Fee bps must be <= {MAX_FEE_BPS}"));
        }
        if let Some(p) = paused {
            self.admin.paused = p;
        }
        self.admin.default_mint_fee_bps = mint_bps;
        self.admin.default_redeem_fee_bps = redeem_bps;
        self.admin.default_rebalance_fee_bps = reb_bps;

        if apply_to_all_baskets {
            for b in &mut self.baskets {
                b.mint_fee_bps = mint_bps;
                b.redeem_fee_bps = redeem_bps;
                b.rebalance_fee_bps = reb_bps;
            }
        }
        Ok(self.admin.clone())
    }
}

fn now_unix() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mint_and_redeem_conserve_value_and_collect_fees() {
        let mut proto = ProtocolState::new();
        let initial_fees = proto.admin.protocol_fees_usd;
        let wallet = Some("0x1111111111111111111111111111111111111111");

        let mint_res = proto
            .mint("h-ai", 10_000.0, "USDC", wallet, TxMeta::default())
            .unwrap();
        assert!((mint_res.fee_usd - 25.0).abs() < 1e-6); // 25 bps of 10,000
        assert!((mint_res.net_usd - 9_975.0).abs() < 1e-6);
        assert!((proto.admin.protocol_fees_usd - (initial_fees + 25.0)).abs() < 1e-6);
        assert!(mint_res.shares_minted > 90.0);
        assert!(!mint_res.event.onchain);
        assert!(mint_res.event.explorer_tx_url.is_none());

        let redeem_res = proto
            .redeem("h-ai", mint_res.shares_minted * 0.5, "USDC", wallet, TxMeta::default())
            .unwrap();
        assert!(redeem_res.fee_usd > 0.0);
        assert!(redeem_res.basket.user_shares > 0.0);
    }

    #[test]
    fn onchain_tx_meta_sets_explorer_url_and_verification_fields() {
        let mut proto = ProtocolState::new();
        proto.set_explorer_base("https://explorer.chain.robinhood.com/");
        let real_hash = format!("0x{}", "12".repeat(32));

        let res = proto
            .mint(
                "h-ai",
                1_000.0,
                "USDC",
                Some("0x1111111111111111111111111111111111111111"),
                TxMeta {
                    tx_hash: Some(real_hash.clone()),
                    verified: Some(true),
                    block_number: Some(9001),
                },
            )
            .unwrap();

        assert!(res.event.onchain);
        assert_eq!(res.event.tx_hash, real_hash);
        assert_eq!(
            res.event.explorer_tx_url.as_deref(),
            Some(format!("https://explorer.chain.robinhood.com/tx/{real_hash}").as_str())
        );
        assert_eq!(res.event.tx_verified, Some(true));
        assert_eq!(res.event.block_number, Some(9001));
    }

    #[test]
    fn oracle_shock_creates_drift_and_rebalance_restores_targets() {
        let mut proto = ProtocolState::new();
        proto
            .simulate_oracle_move(Some("ai_rally"), None, None)
            .unwrap();

        let before = proto
            .list_baskets(None)
            .into_iter()
            .find(|b| b.id == "h-ai")
            .unwrap();
        assert!(before.max_drift_bps > 150);
        assert!(before.needs_rebalance);

        let reb = proto.rebalance("h-ai", None, TxMeta::default()).unwrap();
        assert!(reb.basket.max_drift_bps <= 2);
        assert!(!reb.basket.needs_rebalance);
        assert!(reb.fee_usd > 0.0);
    }

    #[test]
    fn create_basket_validates_weight_sum_and_uniqueness() {
        let mut proto = ProtocolState::new();
        let bad = proto.create_basket(
            CreateBasketInput {
                name: "Bad Weights".into(),
                symbol: "H-BAD".into(),
                description: "Should fail".into(),
                targets: vec![
                    WeightTarget { symbol: "AMD".into(), target_bps: 5000 },
                    WeightTarget { symbol: "TSLA".into(), target_bps: 4000 },
                ],
                mint_fee_bps: None,
                redeem_fee_bps: None,
                rebalance_fee_bps: None,
                threshold_bps: None,
                initial_seed_usd: None,
                creator_wallet: None,
                tx_hash: None,
                vault_address: None,
            },
            TxMeta::default(),
        );
        assert!(bad.is_err());

        let tx_hash = format!("0x{}", "ab".repeat(32));
        let custom_vault = "0x9999999999999999999999999999999999999999";
        let good = proto
            .create_basket(
                CreateBasketInput {
                    name: "Streaming & Chips".into(),
                    symbol: "H-MEDIA".into(),
                    description: "Custom basket".into(),
                    targets: vec![
                        WeightTarget { symbol: "NFLX".into(), target_bps: 6000 },
                        WeightTarget { symbol: "AMD".into(), target_bps: 4000 },
                    ],
                    mint_fee_bps: Some(20),
                    redeem_fee_bps: Some(20),
                    rebalance_fee_bps: Some(10),
                    threshold_bps: Some(150),
                    initial_seed_usd: Some(50_000.0),
                    creator_wallet: None,
                    tx_hash: Some(tx_hash.clone()),
                    vault_address: Some(custom_vault.into()),
                },
                TxMeta {
                    tx_hash: Some(tx_hash.clone()),
                    verified: Some(true),
                    block_number: Some(12345),
                },
            )
            .unwrap();
        assert_eq!(good.basket.symbol, "H-MEDIA");
        assert_eq!(good.basket.vault_address, custom_vault);
        assert!((good.basket.total_nav_usd - 50_000.0).abs() < 1e-3);
        assert!(good.calldata_preview.contains("BasketFactory.createBasket"));
        assert!(good.event.onchain);
        assert_eq!(good.event.tx_hash, tx_hash);
    }

    #[test]
    fn paused_factory_blocks_mutations() {
        let mut proto = ProtocolState::new();
        proto
            .update_admin_fees(Some(true), None, None, None, false)
            .unwrap();
        let err = proto.mint("h-core", 1000.0, "USDC", None, TxMeta::default());
        assert!(err.is_err());
    }

    #[test]
    fn update_contracts_validates_atomically_and_persists_state() {
        let mut proto = ProtocolState::new();
        let orig_factory = proto.admin.factory_address.clone();

        // Atomic failure: valid factory + unknown basket leaves factory untouched.
        let mut bad_vaults = HashMap::new();
        bad_vaults.insert(
            "nonexistent".into(),
            "0x1111111111111111111111111111111111111111".into(),
        );
        assert!(proto
            .update_contracts(
                Some("0x1111111111111111111111111111111111111111"),
                None,
                Some(&bad_vaults),
            )
            .is_err());
        assert_eq!(proto.admin.factory_address, orig_factory);

        // Valid update succeeds.
        let mut vaults = HashMap::new();
        vaults.insert(
            "h-ai".into(),
            "0x3333333333333333333333333333333333333333".into(),
        );
        proto
            .update_contracts(
                Some("0x1111111111111111111111111111111111111111"),
                Some("0x2222222222222222222222222222222222222222"),
                Some(&vaults),
            )
            .unwrap();
        assert_eq!(
            proto.admin.factory_address,
            "0x1111111111111111111111111111111111111111"
        );
        assert_eq!(
            proto.admin.oracle_address,
            "0x2222222222222222222222222222222222222222"
        );
        assert_eq!(
            proto.vault_addresses().get("h-ai").map(String::as_str),
            Some("0x3333333333333333333333333333333333333333")
        );

        // Round-trip save & load to temp file.
        let tmp_path = std::env::temp_dir().join(format!(
            "hoodbaskets_state_test_{}_{}.json",
            std::process::id(),
            now_unix()
        ));
        proto.save_to_file(&tmp_path).unwrap();
        let loaded = ProtocolState::load_from_file(&tmp_path).unwrap();
        let _ = std::fs::remove_file(&tmp_path);

        assert_eq!(loaded.admin.factory_address, proto.admin.factory_address);
        assert_eq!(loaded.admin.oracle_address, proto.admin.oracle_address);
        assert_eq!(loaded.vault_addresses(), proto.vault_addresses());
    }

    #[test]
    fn env_contract_overrides_apply_valid_and_ignore_invalid() {
        let mut proto = ProtocolState::new();
        let orig_oracle = proto.admin.oracle_address.clone();
        proto.apply_contract_overrides_from(
            Some("0x4444444444444444444444444444444444444444".into()),
            Some("not-an-address".into()),
            Some("0x5555555555555555555555555555555555555555".into()),
            Some("0x6666666666666666666666666666666666666666".into()),
            Some("0x7777777777777777777777777777777777777777".into()),
        );
        assert_eq!(
            proto.admin.factory_address,
            "0x4444444444444444444444444444444444444444"
        );
        assert_eq!(proto.admin.oracle_address, orig_oracle);
        let v = proto.vault_addresses();
        assert_eq!(v["h-ai"], "0x5555555555555555555555555555555555555555");
        assert_eq!(v["h-tech"], "0x6666666666666666666666666666666666666666");
        assert_eq!(v["h-core"], "0x7777777777777777777777777777777777777777");
    }
}
