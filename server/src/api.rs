use axum::{
    extract::{Path, Query, State},
    http::StatusCode,
    response::IntoResponse,
    routing::{get, post},
    Json, Router,
};
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Arc;
use std::time::Instant;
use tokio::sync::RwLock;

use crate::protocol::{CreateBasketInput, ProtocolState, TokenWithBalance, TxMeta};
use crate::rpc::{normalize_address, validate_tx_hash, ChainTelemetry, RpcClient};

#[derive(Clone)]
pub struct AppState {
    pub rpc: RpcClient,
    pub protocol: Arc<RwLock<ProtocolState>>,
    pub dist_dir: PathBuf,
    pub state_file: Option<PathBuf>,
    pub started_at: Instant,
}

impl AppState {
    pub async fn persist_state(&self, snapshot: ProtocolState) {
        let Some(path) = self.state_file.clone() else {
            return;
        };
        let res = tokio::task::spawn_blocking(move || snapshot.save_to_file(&path)).await;
        match res {
            Ok(Ok(())) => {}
            Ok(Err(err)) => eprintln!("Warning: {err}"),
            Err(err) => eprintln!("Warning: state persistence task failed: {err}"),
        }
    }

    pub async fn build_config_response(&self, force_refresh: bool) -> ProtocolConfigResponse {
        let (factory_address, oracle_address, vaults) = {
            let proto = self.protocol.read().await;
            (
                proto.admin.factory_address.clone(),
                proto.admin.oracle_address.clone(),
                proto.vault_addresses(),
            )
        };

        let mut probe_addrs = Vec::with_capacity(2 + vaults.len());
        probe_addrs.push(factory_address.clone());
        probe_addrs.push(oracle_address.clone());
        for addr in vaults.values() {
            probe_addrs.push(addr.clone());
        }

        let code_map = self.rpc.check_codes(&probe_addrs, force_refresh).await;
        let has_code_for = |addr: &str| {
            normalize_address(addr)
                .and_then(|norm| code_map.get(&norm).copied())
                .unwrap_or(false)
        };

        let factory_onchain = has_code_for(&factory_address);
        let oracle_onchain = has_code_for(&oracle_address);
        let vaults_onchain: HashMap<String, bool> = vaults
            .iter()
            .map(|(id, addr)| (id.clone(), has_code_for(addr)))
            .collect();
        let onchain_ready = factory_onchain || vaults_onchain.values().any(|&live| live);

        ProtocolConfigResponse {
            chain_id: self.rpc.chain_id(),
            network_name: self.rpc.network_name(),
            rpc_url: self.rpc.rpc_url().to_string(),
            explorer_url: self.rpc.explorer_url().to_string(),
            factory_address,
            oracle_address,
            vaults,
            onchain_ready,
            factory_onchain,
            oracle_onchain,
            vaults_onchain,
            state_persistence_enabled: self.state_file.is_some(),
        }
    }
}

#[derive(Debug, Deserialize)]
pub struct WalletQuery {
    pub wallet: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct RefreshQuery {
    pub refresh: Option<bool>,
}

#[derive(Debug, Serialize)]
pub struct HealthResponse {
    pub status: &'static str,
    pub uptime_secs: u64,
    pub telemetry: ChainTelemetry,
    pub basket_count: usize,
    pub paused: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProtocolConfigResponse {
    pub chain_id: u64,
    pub network_name: String,
    pub rpc_url: String,
    pub explorer_url: String,
    pub factory_address: String,
    pub oracle_address: String,
    pub vaults: HashMap<String, String>,
    pub onchain_ready: bool,
    pub factory_onchain: bool,
    pub oracle_onchain: bool,
    pub vaults_onchain: HashMap<String, bool>,
    pub state_persistence_enabled: bool,
}

#[derive(Debug, Deserialize)]
pub struct MintRequest {
    pub usd_amount: f64,
    pub settlement_asset: Option<String>,
    pub wallet: Option<String>,
    pub tx_hash: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct RedeemRequest {
    pub shares: f64,
    pub settlement_asset: Option<String>,
    pub wallet: Option<String>,
    pub tx_hash: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct RebalanceRequest {
    pub wallet: Option<String>,
    pub tx_hash: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct OracleSimRequest {
    pub preset: Option<String>,
    pub ticker: Option<String>,
    pub pct_change: Option<f64>,
}

#[derive(Debug, Deserialize)]
pub struct AdminUpdateRequest {
    pub paused: Option<bool>,
    pub default_mint_fee_bps: Option<u32>,
    pub default_redeem_fee_bps: Option<u32>,
    pub default_rebalance_fee_bps: Option<u32>,
    pub apply_to_all_baskets: Option<bool>,
}

#[derive(Debug, Deserialize)]
pub struct AdminContractsRequest {
    pub factory_address: Option<String>,
    pub oracle_address: Option<String>,
    pub vaults: Option<HashMap<String, String>>,
}

pub fn api_router() -> Router<AppState> {
    Router::new()
        .route("/health", get(get_health))
        .route("/config", get(get_config))
        .route("/tokens", get(get_tokens))
        .route("/baskets", get(get_baskets).post(post_create_basket))
        .route("/baskets/{id}/mint", post(post_mint))
        .route("/baskets/{id}/redeem", post(post_redeem))
        .route("/baskets/{id}/rebalance", post(post_rebalance))
        .route("/oracle/simulate", post(post_oracle_simulate))
        .route("/admin", get(get_admin))
        .route("/admin/fees", post(post_admin_fees))
        .route("/admin/contracts", post(post_admin_contracts))
        .route("/activity", get(get_activity))
}

fn bad_request(msg: String) -> (StatusCode, Json<serde_json::Value>) {
    (StatusCode::BAD_REQUEST, Json(json!({ "error": msg })))
}

async fn resolve_tx_meta(
    rpc: &RpcClient,
    raw_tx_hash: Option<String>,
) -> Result<TxMeta, (StatusCode, Json<serde_json::Value>)> {
    let trimmed = raw_tx_hash
        .map(|h| h.trim().to_string())
        .filter(|h| !h.is_empty());
    let Some(raw) = trimmed else {
        return Ok(TxMeta::default());
    };
    let normalized = validate_tx_hash(&raw).map_err(bad_request)?;
    let receipt = rpc.verify_tx_receipt(&normalized).await;
    let verified = if receipt.found {
        Some(receipt.succeeded)
    } else {
        None
    };
    Ok(TxMeta {
        tx_hash: Some(normalized),
        verified,
        block_number: receipt.block_number,
    })
}

async fn get_health(
    State(state): State<AppState>,
    Query(q): Query<RefreshQuery>,
) -> Json<HealthResponse> {
    let telemetry = state.rpc.fetch_telemetry(q.refresh.unwrap_or(false)).await;
    let proto = state.protocol.read().await;
    Json(HealthResponse {
        status: "ok",
        uptime_secs: state.started_at.elapsed().as_secs(),
        telemetry,
        basket_count: proto.baskets.len(),
        paused: proto.admin.paused,
    })
}

async fn get_config(
    State(state): State<AppState>,
    Query(q): Query<RefreshQuery>,
) -> Json<ProtocolConfigResponse> {
    Json(state.build_config_response(q.refresh.unwrap_or(false)).await)
}

async fn get_tokens(
    State(state): State<AppState>,
    Query(q): Query<WalletQuery>,
) -> impl IntoResponse {
    let tokens = {
        let proto = state.protocol.read().await;
        proto.tokens.clone()
    };

    let (eth_balance, balances) = match q.wallet.as_deref() {
        Some(wallet)
            if !wallet.eq_ignore_ascii_case("0x71c0000000000000000000000000000000009a4e") =>
        {
            let addrs: Vec<String> = tokens.iter().map(|t| t.address.clone()).collect();
            state.rpc.fetch_wallet_balances(wallet, &addrs).await
        }
        _ => (0.0, Default::default()),
    };

    let items: Vec<TokenWithBalance> = tokens
        .into_iter()
        .map(|t| {
            let bal = if q.wallet.is_some() {
                Some(balances.get(&t.address).copied().unwrap_or(0.0))
            } else {
                None
            };
            TokenWithBalance {
                token: t,
                wallet_balance: bal,
            }
        })
        .collect();

    Json(json!({
        "eth_balance": if q.wallet.is_some() { Some(eth_balance) } else { None },
        "tokens": items
    }))
}

async fn get_baskets(
    State(state): State<AppState>,
    Query(q): Query<WalletQuery>,
) -> impl IntoResponse {
    let proto = state.protocol.read().await;
    let baskets = proto.list_baskets(q.wallet.as_deref());
    Json(json!({ "baskets": baskets }))
}

async fn post_create_basket(
    State(state): State<AppState>,
    Json(input): Json<CreateBasketInput>,
) -> Result<impl IntoResponse, (StatusCode, Json<serde_json::Value>)> {
    let tx_meta = resolve_tx_meta(&state.rpc, input.tx_hash.clone()).await?;
    let (outcome, snapshot) = {
        let mut proto = state.protocol.write().await;
        let outcome = proto.create_basket(input, tx_meta).map_err(bad_request)?;
        let snapshot = state.state_file.as_ref().map(|_| proto.clone());
        (outcome, snapshot)
    };
    if let Some(snap) = snapshot {
        state.persist_state(snap).await;
    }
    Ok((StatusCode::CREATED, Json(outcome)))
}

async fn post_mint(
    State(state): State<AppState>,
    Path(id): Path<String>,
    Json(req): Json<MintRequest>,
) -> Result<impl IntoResponse, (StatusCode, Json<serde_json::Value>)> {
    let tx_meta = resolve_tx_meta(&state.rpc, req.tx_hash).await?;
    let settlement = req.settlement_asset.unwrap_or_else(|| "USDC".into());
    let (outcome, snapshot) = {
        let mut proto = state.protocol.write().await;
        let outcome = proto
            .mint(&id, req.usd_amount, &settlement, req.wallet.as_deref(), tx_meta)
            .map_err(bad_request)?;
        let snapshot = state.state_file.as_ref().map(|_| proto.clone());
        (outcome, snapshot)
    };
    if let Some(snap) = snapshot {
        state.persist_state(snap).await;
    }
    Ok(Json(outcome))
}

async fn post_redeem(
    State(state): State<AppState>,
    Path(id): Path<String>,
    Json(req): Json<RedeemRequest>,
) -> Result<impl IntoResponse, (StatusCode, Json<serde_json::Value>)> {
    let tx_meta = resolve_tx_meta(&state.rpc, req.tx_hash).await?;
    let settlement = req.settlement_asset.unwrap_or_else(|| "USDC".into());
    let (outcome, snapshot) = {
        let mut proto = state.protocol.write().await;
        let outcome = proto
            .redeem(&id, req.shares, &settlement, req.wallet.as_deref(), tx_meta)
            .map_err(bad_request)?;
        let snapshot = state.state_file.as_ref().map(|_| proto.clone());
        (outcome, snapshot)
    };
    if let Some(snap) = snapshot {
        state.persist_state(snap).await;
    }
    Ok(Json(outcome))
}

async fn post_rebalance(
    State(state): State<AppState>,
    Path(id): Path<String>,
    Json(req): Json<RebalanceRequest>,
) -> Result<impl IntoResponse, (StatusCode, Json<serde_json::Value>)> {
    let tx_meta = resolve_tx_meta(&state.rpc, req.tx_hash).await?;
    let (outcome, snapshot) = {
        let mut proto = state.protocol.write().await;
        let outcome = proto
            .rebalance(&id, req.wallet.as_deref(), tx_meta)
            .map_err(bad_request)?;
        let snapshot = state.state_file.as_ref().map(|_| proto.clone());
        (outcome, snapshot)
    };
    if let Some(snap) = snapshot {
        state.persist_state(snap).await;
    }
    Ok(Json(outcome))
}

async fn post_oracle_simulate(
    State(state): State<AppState>,
    Json(req): Json<OracleSimRequest>,
) -> Result<impl IntoResponse, (StatusCode, Json<serde_json::Value>)> {
    let (tokens, baskets, snapshot) = {
        let mut proto = state.protocol.write().await;
        let tokens = proto
            .simulate_oracle_move(req.preset.as_deref(), req.ticker.as_deref(), req.pct_change)
            .map_err(bad_request)?;
        let baskets = proto.list_baskets(None);
        let snapshot = state.state_file.as_ref().map(|_| proto.clone());
        (tokens, baskets, snapshot)
    };
    if let Some(snap) = snapshot {
        state.persist_state(snap).await;
    }
    Ok(Json(json!({ "tokens": tokens, "baskets": baskets })))
}

async fn get_admin(State(state): State<AppState>) -> impl IntoResponse {
    let proto = state.protocol.read().await;
    Json(proto.admin.clone())
}

async fn post_admin_fees(
    State(state): State<AppState>,
    Json(req): Json<AdminUpdateRequest>,
) -> Result<impl IntoResponse, (StatusCode, Json<serde_json::Value>)> {
    let (admin, baskets, snapshot) = {
        let mut proto = state.protocol.write().await;
        let admin = proto
            .update_admin_fees(
                req.paused,
                req.default_mint_fee_bps,
                req.default_redeem_fee_bps,
                req.default_rebalance_fee_bps,
                req.apply_to_all_baskets.unwrap_or(false),
            )
            .map_err(bad_request)?;
        let baskets = proto.list_baskets(None);
        let snapshot = state.state_file.as_ref().map(|_| proto.clone());
        (admin, baskets, snapshot)
    };
    if let Some(snap) = snapshot {
        state.persist_state(snap).await;
    }
    Ok(Json(json!({ "admin": admin, "baskets": baskets })))
}

async fn post_admin_contracts(
    State(state): State<AppState>,
    Json(req): Json<AdminContractsRequest>,
) -> Result<impl IntoResponse, (StatusCode, Json<serde_json::Value>)> {
    let (admin, baskets, snapshot) = {
        let mut proto = state.protocol.write().await;
        proto
            .update_contracts(
                req.factory_address.as_deref(),
                req.oracle_address.as_deref(),
                req.vaults.as_ref(),
            )
            .map_err(bad_request)?;
        let admin = proto.admin.clone();
        let baskets = proto.list_baskets(None);
        let snapshot = state.state_file.as_ref().map(|_| proto.clone());
        (admin, baskets, snapshot)
    };

    let config = state.build_config_response(true).await;
    if let Some(snap) = snapshot {
        state.persist_state(snap).await;
    }

    Ok(Json(json!({
        "config": config,
        "admin": admin,
        "baskets": baskets
    })))
}

async fn get_activity(State(state): State<AppState>) -> impl IntoResponse {
    let proto = state.protocol.read().await;
    Json(json!({ "events": proto.activity }))
}
