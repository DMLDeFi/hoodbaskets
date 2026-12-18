use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use std::sync::Arc;
use std::time::{Duration, Instant};
use tokio::sync::RwLock;
use tokio::task::JoinSet;

pub const DEFAULT_RPC_URL: &str = "https://rpc.testnet.chain.robinhood.com";
pub const DEFAULT_EXPLORER_URL: &str = "https://explorer.testnet.chain.robinhood.com";
pub const EXPECTED_CHAIN_ID: u64 = 46630;

const CODE_CACHE_OK_TTL: Duration = Duration::from_secs(30);
const CODE_CACHE_ERR_TTL: Duration = Duration::from_secs(5);

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChainTelemetry {
    pub chain_id: u64,
    pub block_number: u64,
    pub gas_price_gwei: f64,
    pub rpc_latency_ms: u64,
    pub rpc_online: bool,
    pub rpc_url: String,
    pub explorer_url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct TxReceiptInfo {
    pub tx_hash: String,
    pub found: bool,
    pub succeeded: bool,
    pub block_number: Option<u64>,
}

#[derive(Debug, Clone)]
pub struct RpcClient {
    http: reqwest::Client,
    rpc_url: String,
    chain_id: u64,
    explorer_url: String,
    cache: Arc<RwLock<Option<(Instant, ChainTelemetry)>>>,
    code_cache: Arc<RwLock<HashMap<String, (Instant, bool, Duration)>>>,
}

#[derive(Debug, Deserialize)]
struct JsonRpcResponse {
    result: Option<Value>,
}

impl RpcClient {
    pub fn new(
        rpc_url: Option<String>,
        chain_id: Option<u64>,
        explorer_url: Option<String>,
    ) -> Self {
        let http = reqwest::Client::builder()
            .timeout(Duration::from_millis(1500))
            .build()
            .unwrap_or_else(|_| reqwest::Client::new());

        let clean_rpc = rpc_url
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| DEFAULT_RPC_URL.to_string());

        let clean_explorer = explorer_url
            .map(|s| s.trim().trim_end_matches('/').to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| DEFAULT_EXPLORER_URL.to_string());

        Self {
            http,
            rpc_url: clean_rpc,
            chain_id: chain_id.unwrap_or(EXPECTED_CHAIN_ID),
            explorer_url: clean_explorer,
            cache: Arc::new(RwLock::new(None)),
            code_cache: Arc::new(RwLock::new(HashMap::new())),
        }
    }

    pub fn rpc_url(&self) -> &str {
        &self.rpc_url
    }

    pub fn chain_id(&self) -> u64 {
        self.chain_id
    }

    pub fn explorer_url(&self) -> &str {
        &self.explorer_url
    }

    pub fn network_name(&self) -> String {
        match self.chain_id {
            4663 => "Robinhood Chain Mainnet".to_string(),
            46630 => "Robinhood Chain Testnet".to_string(),
            other => format!("Robinhood Chain ({other})"),
        }
    }

    async fn call_raw(&self, method: &str, params: Value) -> Result<Value, String> {
        let payload = json!({
            "jsonrpc": "2.0",
            "id": 1,
            "method": method,
            "params": params
        });
        let resp = self
            .http
            .post(&self.rpc_url)
            .json(&payload)
            .send()
            .await
            .map_err(|e| format!("rpc send error: {e}"))?;

        let parsed: JsonRpcResponse = resp
            .json()
            .await
            .map_err(|e| format!("rpc parse error: {e}"))?;

        parsed
            .result
            .ok_or_else(|| format!("missing result for {method}"))
    }

    pub async fn fetch_telemetry(&self, force_refresh: bool) -> ChainTelemetry {
        if !force_refresh {
            let guard = self.cache.read().await;
            if let Some((ts, cached)) = guard.as_ref() {
                if ts.elapsed() < Duration::from_secs(3) {
                    return cached.clone();
                }
            }
        }

        let started = Instant::now();
        let (chain_res, block_res, gas_res) = tokio::join!(
            self.call_raw("eth_chainId", json!([])),
            self.call_raw("eth_blockNumber", json!([])),
            self.call_raw("eth_gasPrice", json!([]))
        );
        let latency_ms = started.elapsed().as_millis() as u64;

        let telemetry = match (chain_res, block_res, gas_res) {
            (Ok(c), Ok(b), Ok(g)) => {
                let chain_id =
                    parse_hex_u64(c.as_str().unwrap_or("0x0")).unwrap_or(self.chain_id);
                let block_number = parse_hex_u64(b.as_str().unwrap_or("0x0")).unwrap_or(0);
                let gas_wei = parse_hex_u128(g.as_str().unwrap_or("0x0")).unwrap_or(0);
                let gas_price_gwei = (gas_wei as f64) / 1_000_000_000.0;
                ChainTelemetry {
                    chain_id,
                    block_number,
                    gas_price_gwei,
                    rpc_latency_ms: latency_ms,
                    rpc_online: block_number > 0,
                    rpc_url: self.rpc_url.clone(),
                    explorer_url: self.explorer_url.clone(),
                }
            }
            _ => ChainTelemetry {
                chain_id: self.chain_id,
                block_number: 0,
                gas_price_gwei: 0.0,
                rpc_latency_ms: latency_ms,
                rpc_online: false,
                rpc_url: self.rpc_url.clone(),
                explorer_url: self.explorer_url.clone(),
            },
        };

        let mut guard = self.cache.write().await;
        *guard = Some((Instant::now(), telemetry.clone()));
        telemetry
    }

    pub async fn has_code(&self, address: &str) -> bool {
        let Some(clean_addr) = normalize_address(address) else {
            return false;
        };

        {
            let guard = self.code_cache.read().await;
            if let Some((ts, deployed, ttl)) = guard.get(&clean_addr) {
                if ts.elapsed() < *ttl {
                    return *deployed;
                }
            }
        }

        let (deployed, ttl) = match self
            .call_raw("eth_getCode", json!([clean_addr, "latest"]))
            .await
        {
            Ok(val) => {
                let code = val.as_str().unwrap_or("0x");
                (is_deployed_bytecode(code), CODE_CACHE_OK_TTL)
            }
            Err(_) => (false, CODE_CACHE_ERR_TTL),
        };

        let mut guard = self.code_cache.write().await;
        guard.insert(clean_addr, (Instant::now(), deployed, ttl));
        deployed
    }

    pub async fn invalidate_code_cache(&self) {
        let mut guard = self.code_cache.write().await;
        guard.clear();
    }

    pub async fn check_codes(
        &self,
        addresses: &[String],
        force_refresh: bool,
    ) -> HashMap<String, bool> {
        if force_refresh {
            self.invalidate_code_cache().await;
        }

        let mut unique = HashSet::new();
        let mut set = JoinSet::new();

        for addr in addresses {
            let Some(clean) = normalize_address(addr) else {
                continue;
            };
            if !unique.insert(clean.clone()) {
                continue;
            }
            let client = self.clone();
            set.spawn(async move {
                let deployed = client.has_code(&clean).await;
                (clean, deployed)
            });
        }

        let mut out = HashMap::new();
        while let Some(res) = set.join_next().await {
            if let Ok((addr, deployed)) = res {
                out.insert(addr, deployed);
            }
        }
        out
    }

    pub async fn verify_tx_receipt(&self, tx_hash: &str) -> TxReceiptInfo {
        let Ok(clean_hash) = validate_tx_hash(tx_hash) else {
            return TxReceiptInfo {
                tx_hash: tx_hash.trim().to_string(),
                found: false,
                succeeded: false,
                block_number: None,
            };
        };

        match self
            .call_raw("eth_getTransactionReceipt", json!([clean_hash]))
            .await
        {
            Ok(val) => parse_receipt_value(clean_hash, &val),
            Err(_) => TxReceiptInfo {
                tx_hash: clean_hash,
                found: false,
                succeeded: false,
                block_number: None,
            },
        }
    }

    pub async fn fetch_wallet_balances(
        &self,
        wallet: &str,
        token_addresses: &[String],
    ) -> (f64, HashMap<String, f64>) {
        let Some(clean_wallet) = normalize_address(wallet) else {
            return (0.0, HashMap::new());
        };

        let eth_client = self.clone();
        let wallet_owned = clean_wallet.clone();
        let eth_fut = async move {
            match eth_client
                .call_raw("eth_getBalance", json!([wallet_owned, "latest"]))
                .await
            {
                Ok(v) => parse_hex_u128(v.as_str().unwrap_or("0x0"))
                    .map(|wei| (wei as f64) / 1e18)
                    .unwrap_or(0.0),
                Err(_) => 0.0,
            }
        };

        let calldata = format!("0x70a08231000000000000000000000000{}", &clean_wallet[2..]);
        let mut set = JoinSet::new();
        for addr in token_addresses {
            let client = self.clone();
            let addr_owned = addr.clone();
            let data = calldata.clone();
            set.spawn(async move {
                let bal = match client
                    .call_raw(
                        "eth_call",
                        json!([{ "to": addr_owned, "data": data }, "latest"]),
                    )
                    .await
                {
                    Ok(v) => parse_hex_u128(v.as_str().unwrap_or("0x0"))
                        .map(|raw| (raw as f64) / 1e18)
                        .unwrap_or(0.0),
                    Err(_) => 0.0,
                };
                (addr_owned, bal)
            });
        }

        let eth_balance = eth_fut.await;
        let mut balances = HashMap::new();
        while let Some(res) = set.join_next().await {
            if let Ok((addr, bal)) = res {
                balances.insert(addr, bal);
            }
        }
        (eth_balance, balances)
    }
}

pub fn validate_eth_address(addr: &str) -> Result<String, String> {
    let trimmed = addr.trim();
    let hex_part = trimmed
        .strip_prefix("0x")
        .or_else(|| trimmed.strip_prefix("0X"))
        .ok_or_else(|| format!("Invalid Ethereum address '{trimmed}': must start with 0x"))?;
    if hex_part.len() != 40 || !hex_part.chars().all(|c| c.is_ascii_hexdigit()) {
        return Err(format!(
            "Invalid Ethereum address '{trimmed}': expected 0x followed by 40 hex characters"
        ));
    }
    Ok(format!("0x{hex_part}"))
}

pub fn validate_tx_hash(hash: &str) -> Result<String, String> {
    let trimmed = hash.trim();
    let hex_part = trimmed
        .strip_prefix("0x")
        .or_else(|| trimmed.strip_prefix("0X"))
        .ok_or_else(|| format!("Invalid tx_hash '{trimmed}': must start with 0x"))?;
    if hex_part.len() != 64 || !hex_part.chars().all(|c| c.is_ascii_hexdigit()) {
        return Err(format!(
            "Invalid tx_hash '{trimmed}': expected 0x followed by 64 hex characters"
        ));
    }
    Ok(format!("0x{}", hex_part.to_lowercase()))
}

pub fn normalize_address(addr: &str) -> Option<String> {
    validate_eth_address(addr)
        .ok()
        .map(|clean| clean.to_lowercase())
}

fn is_deployed_bytecode(code: &str) -> bool {
    let clean = code
        .trim()
        .trim_start_matches("0x")
        .trim_start_matches("0X");
    !clean.is_empty() && clean.chars().any(|c| c != '0')
}

fn parse_receipt_value(tx_hash: String, val: &Value) -> TxReceiptInfo {
    let Some(obj) = val.as_object() else {
        return TxReceiptInfo {
            tx_hash,
            found: false,
            succeeded: false,
            block_number: None,
        };
    };

    let succeeded = obj
        .get("status")
        .and_then(|v| v.as_str())
        .and_then(parse_hex_u64)
        .map(|s| s == 1)
        .unwrap_or(false);

    let block_number = obj
        .get("blockNumber")
        .and_then(|v| v.as_str())
        .and_then(parse_hex_u64);

    TxReceiptInfo {
        tx_hash,
        found: true,
        succeeded,
        block_number,
    }
}

fn parse_hex_u64(s: &str) -> Option<u64> {
    let clean = s.trim_start_matches("0x").trim_start_matches("0X");
    if clean.is_empty() {
        return Some(0);
    }
    u64::from_str_radix(clean, 16).ok()
}

fn parse_hex_u128(s: &str) -> Option<u128> {
    let clean = s.trim_start_matches("0x").trim_start_matches("0X");
    if clean.is_empty() {
        return Some(0);
    }
    let capped = if clean.len() > 32 {
        &clean[clean.len() - 32..]
    } else {
        clean
    };
    u128::from_str_radix(capped, 16).ok()
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::{routing::post, Json, Router};

    #[test]
    fn validates_eth_addresses_and_tx_hashes() {
        let addr = validate_eth_address("0x5884aD2f920c162CFBbACc88C9C51AA75eC09E02").unwrap();
        assert_eq!(addr, "0x5884aD2f920c162CFBbACc88C9C51AA75eC09E02");
        assert!(validate_eth_address("0x1234").is_err());
        assert!(validate_eth_address("5884aD2f920c162CFBbACc88C9C51AA75eC09E02").is_err());
        assert!(validate_eth_address("0xZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZ").is_err());

        let tx = format!("0x{}", "Ab".repeat(32));
        let clean_tx = validate_tx_hash(&tx).unwrap();
        assert_eq!(clean_tx, format!("0x{}", "ab".repeat(32)));
        assert!(validate_tx_hash("0xdeadbeef").is_err());
    }

    #[test]
    fn detects_deployed_bytecode() {
        assert!(!is_deployed_bytecode("0x"));
        assert!(!is_deployed_bytecode("0x0"));
        assert!(!is_deployed_bytecode("0x0000"));
        assert!(is_deployed_bytecode("0x6080604052"));
    }

    #[tokio::test]
    async fn mock_rpc_has_code_and_verify_tx_receipt() {
        let deployed_addr = "0x1111111111111111111111111111111111111111";
        let empty_addr = "0x2222222222222222222222222222222222222222";
        let ok_tx = format!("0x{}", "aa".repeat(32));
        let reverted_tx = format!("0x{}", "bb".repeat(32));
        let pending_tx = format!("0x{}", "cc".repeat(32));

        let ok_tx_clone = ok_tx.clone();
        let rev_tx_clone = reverted_tx.clone();

        let app = Router::new().route(
            "/",
            post(move |Json(body): Json<Value>| {
                let ok_tx = ok_tx_clone.clone();
                let rev_tx = rev_tx_clone.clone();
                async move {
                    let method = body.get("method").and_then(|v| v.as_str()).unwrap_or("");
                    let params = body.get("params").and_then(|v| v.as_array());
                    let first = params
                        .and_then(|p| p.first())
                        .and_then(|v| v.as_str())
                        .unwrap_or("");

                    let result = match method {
                        "eth_getCode" => {
                            if first.eq_ignore_ascii_case(deployed_addr) {
                                json!("0x6080604052")
                            } else {
                                json!("0x")
                            }
                        }
                        "eth_getTransactionReceipt" => {
                            if first.eq_ignore_ascii_case(&ok_tx) {
                                json!({ "status": "0x1", "blockNumber": "0x2a" })
                            } else if first.eq_ignore_ascii_case(&rev_tx) {
                                json!({ "status": "0x0", "blockNumber": "0x2b" })
                            } else {
                                Value::Null
                            }
                        }
                        _ => Value::Null,
                    };

                    Json(json!({ "jsonrpc": "2.0", "id": 1, "result": result }))
                }
            }),
        );

        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        let server_handle = tokio::spawn(async move {
            let _ = axum::serve(listener, app).await;
        });

        let client = RpcClient::new(
            Some(format!("http://{addr}")),
            Some(46630),
            Some("https://explorer.testnet.chain.robinhood.com/".into()),
        );
        assert_eq!(client.explorer_url(), "https://explorer.testnet.chain.robinhood.com");
        assert_eq!(client.network_name(), "Robinhood Chain Testnet");

        assert!(client.has_code(deployed_addr).await);
        assert!(!client.has_code(empty_addr).await);

        let ok_receipt = client.verify_tx_receipt(&ok_tx).await;
        assert!(ok_receipt.found);
        assert!(ok_receipt.succeeded);
        assert_eq!(ok_receipt.block_number, Some(42));

        let rev_receipt = client.verify_tx_receipt(&reverted_tx).await;
        assert!(rev_receipt.found);
        assert!(!rev_receipt.succeeded);
        assert_eq!(rev_receipt.block_number, Some(43));

        let pend_receipt = client.verify_tx_receipt(&pending_tx).await;
        assert!(!pend_receipt.found);
        assert!(!pend_receipt.succeeded);
        assert_eq!(pend_receipt.block_number, None);

        server_handle.abort();
    }
}
