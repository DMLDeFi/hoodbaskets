mod api;
mod protocol;
mod rpc;

use axum::{
    body::Body,
    extract::State,
    http::{header, HeaderName, HeaderValue, Request, StatusCode},
    middleware::{self, Next},
    response::Response,
    Router,
};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Instant;
use tokio::sync::RwLock;

use api::{api_router, AppState};
use protocol::ProtocolState;
use rpc::RpcClient;

#[tokio::main]
async fn main() {
    let rpc_url = non_empty_env("ROBINHOOD_RPC_URL");
    let chain_id = non_empty_env("ROBINHOOD_CHAIN_ID").and_then(|v| v.parse::<u64>().ok());
    let explorer_url = non_empty_env("ROBINHOOD_EXPLORER_URL");
    let state_file = non_empty_env("HOODBASKETS_STATE_FILE").map(PathBuf::from);
    let dist_dir = resolve_dist_dir();

    let port_env = non_empty_env("PORT");
    let host_env = non_empty_env("HOST");
    let port: u16 = port_env
        .as_deref()
        .and_then(|v| v.parse().ok())
        .unwrap_or(8787);
    let host = resolve_bind_host(host_env.as_deref(), port_env.as_deref());

    let rpc = RpcClient::new(rpc_url, chain_id, explorer_url);

    let mut protocol = match state_file.as_ref() {
        Some(path) if path.exists() => match ProtocolState::load_from_file(path) {
            Ok(loaded) => {
                println!("Loaded persisted protocol state from {}", path.display());
                loaded
            }
            Err(err) => {
                eprintln!("Warning: {err}; starting with fresh protocol state");
                ProtocolState::new()
            }
        },
        _ => ProtocolState::new(),
    };
    protocol.set_explorer_base(rpc.explorer_url());
    protocol.apply_env_contract_overrides();

    let state = AppState {
        rpc: rpc.clone(),
        protocol: Arc::new(RwLock::new(protocol)),
        dist_dir: dist_dir.clone(),
        state_file: state_file.clone(),
        started_at: Instant::now(),
    };

    let app = build_app(state);

    let addr = format!("{host}:{port}");
    let listener = tokio::net::TcpListener::bind(&addr)
        .await
        .expect("failed to bind TCP listener");

    println!("HoodBaskets Rust server listening on http://{addr}");
    println!("Serving static bundle from {}", dist_dir.display());
    println!(
        "{} RPC: {} (Chain ID {})",
        rpc.network_name(),
        rpc.rpc_url(),
        rpc.chain_id()
    );
    println!("Block Explorer: {}", rpc.explorer_url());
    if let Some(ref path) = state_file {
        println!("State persistence file: {}", path.display());
    }

    axum::serve(listener, app)
        .with_graceful_shutdown(shutdown_signal())
        .await
        .expect("server error");
}

fn build_app(state: AppState) -> Router {
    Router::new()
        .nest("/api", api_router())
        .fallback(serve_spa)
        .layer(middleware::from_fn(add_security_headers))
        .with_state(state)
}

async fn add_security_headers(req: Request<Body>, next: Next) -> Response {
    let mut res = next.run(req).await;
    let headers = res.headers_mut();
    headers.insert(
        HeaderName::from_static("x-content-type-options"),
        HeaderValue::from_static("nosniff"),
    );
    headers.insert(
        HeaderName::from_static("referrer-policy"),
        HeaderValue::from_static("strict-origin-when-cross-origin"),
    );
    headers.insert(
        HeaderName::from_static("x-frame-options"),
        HeaderValue::from_static("SAMEORIGIN"),
    );
    res
}

async fn shutdown_signal() {
    let ctrl_c = async {
        tokio::signal::ctrl_c()
            .await
            .expect("failed to install Ctrl+C handler");
    };

    #[cfg(unix)]
    let terminate = async {
        tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate())
            .expect("failed to install SIGTERM handler")
            .recv()
            .await;
    };

    #[cfg(not(unix))]
    let terminate = std::future::pending::<()>();

    tokio::select! {
        _ = ctrl_c => {},
        _ = terminate => {},
    }

    println!("Shutdown signal received, draining connections...");
}

fn non_empty_env(key: &str) -> Option<String> {
    std::env::var(key)
        .ok()
        .map(|v| v.trim().to_string())
        .filter(|v| !v.is_empty())
}

fn resolve_bind_host(host_env: Option<&str>, port_env: Option<&str>) -> String {
    if let Some(host) = host_env.map(str::trim).filter(|s| !s.is_empty()) {
        return host.to_string();
    }
    if port_env.map(str::trim).filter(|s| !s.is_empty()).is_some() {
        "0.0.0.0".to_string()
    } else {
        "127.0.0.1".to_string()
    }
}

fn resolve_dist_dir() -> PathBuf {
    if let Some(env_dir) = non_empty_env("HOODBASKETS_DIST_DIR") {
        let p = PathBuf::from(env_dir);
        if p.exists() {
            return p;
        }
    }
    let candidates = [
        PathBuf::from("/app/dist"),
        PathBuf::from("web/dist"),
        PathBuf::from("../web/dist"),
        PathBuf::from("c:/Users/OLUWATOBI/Desktop/tobi/hoodbaskets/web/dist"),
    ];
    for c in candidates {
        if c.exists() {
            return c;
        }
    }
    PathBuf::from("../web/dist")
}

async fn serve_spa(State(state): State<AppState>, req: Request<Body>) -> Response {
    let raw_path = req.uri().path();
    let rel = raw_path.trim_start_matches('/');

    let Ok(base) = state.dist_dir.canonicalize() else {
        return text_response(
            StatusCode::NOT_FOUND,
            "Frontend bundle not found. Run `npm run build` in hoodbaskets/web.",
        );
    };

    let candidate = if rel.is_empty() {
        base.join("index.html")
    } else {
        base.join(rel)
    };

    let target = match candidate.canonicalize() {
        Ok(p) if p.starts_with(&base) && p.is_file() => p,
        _ => base.join("index.html"),
    };

    match tokio::fs::read(&target).await {
        Ok(bytes) => {
            let mime = mime_for(&target);
            let cache = if target.extension().and_then(|e| e.to_str()) == Some("html") {
                "no-cache"
            } else {
                "public, max-age=31536000, immutable"
            };
            Response::builder()
                .status(StatusCode::OK)
                .header(header::CONTENT_TYPE, mime)
                .header(header::CACHE_CONTROL, cache)
                .body(Body::from(bytes))
                .unwrap_or_else(|_| text_response(StatusCode::INTERNAL_SERVER_ERROR, "build error"))
        }
        Err(_) => text_response(StatusCode::NOT_FOUND, "Not found"),
    }
}

fn mime_for(path: &Path) -> &'static str {
    match path.extension().and_then(|e| e.to_str()) {
        Some("html") => "text/html; charset=utf-8",
        Some("js") | Some("mjs") => "application/javascript; charset=utf-8",
        Some("css") => "text/css; charset=utf-8",
        Some("svg") => "image/svg+xml",
        Some("png") => "image/png",
        Some("jpg") | Some("jpeg") => "image/jpeg",
        Some("json") => "application/json",
        Some("wasm") => "application/wasm",
        Some("ico") => "image/x-icon",
        Some("woff2") => "font/woff2",
        _ => "application/octet-stream",
    }
}

fn text_response(status: StatusCode, msg: &'static str) -> Response {
    Response::builder()
        .status(status)
        .header(header::CONTENT_TYPE, "text/plain; charset=utf-8")
        .body(Body::from(msg))
        .unwrap()
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::{routing::post, Json};
    use serde_json::{json, Value};

    #[test]
    fn host_defaults_to_loopback_locally_and_all_interfaces_when_port_is_set() {
        assert_eq!(resolve_bind_host(None, None), "127.0.0.1");
        assert_eq!(resolve_bind_host(None, Some("8787")), "0.0.0.0");
        assert_eq!(resolve_bind_host(Some("127.0.0.1"), Some("8787")), "127.0.0.1");
        assert_eq!(resolve_bind_host(Some("0.0.0.0"), None), "0.0.0.0");
    }

    #[tokio::test]
    async fn api_config_admin_contracts_tx_receipts_and_security_headers() {
        let live_factory = "0x1111111111111111111111111111111111111111";
        let live_oracle = "0x2222222222222222222222222222222222222222";
        let live_hai = "0x3333333333333333333333333333333333333333";
        let verified_tx = format!("0x{}", "cd".repeat(32));
        let verified_tx_clone = verified_tx.clone();

        // Start a mock JSON-RPC server.
        let rpc_app = Router::new().route(
            "/",
            post(move |Json(body): Json<Value>| {
                let verified_tx = verified_tx_clone.clone();
                async move {
                    let method = body.get("method").and_then(|v| v.as_str()).unwrap_or("");
                    let first = body
                        .get("params")
                        .and_then(|v| v.as_array())
                        .and_then(|p| p.first())
                        .and_then(|v| v.as_str())
                        .unwrap_or("");
                    let result = match method {
                        "eth_getCode" => {
                            if first.eq_ignore_ascii_case(live_factory)
                                || first.eq_ignore_ascii_case(live_oracle)
                                || first.eq_ignore_ascii_case(live_hai)
                            {
                                json!("0x6080604052")
                            } else {
                                json!("0x")
                            }
                        }
                        "eth_getTransactionReceipt" => {
                            if first.eq_ignore_ascii_case(&verified_tx) {
                                json!({ "status": "0x1", "blockNumber": "0x63" })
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

        let rpc_listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let rpc_addr = rpc_listener.local_addr().unwrap();
        let rpc_handle = tokio::spawn(async move {
            let _ = axum::serve(rpc_listener, rpc_app).await;
        });

        // Temporary persistence file for state save verification.
        let state_path = std::env::temp_dir().join(format!(
            "hoodbaskets_api_integration_{}.json",
            std::process::id()
        ));
        let _ = std::fs::remove_file(&state_path);

        let rpc = RpcClient::new(
            Some(format!("http://{rpc_addr}")),
            Some(46630),
            Some("https://explorer.testnet.chain.robinhood.com".into()),
        );
        let state = AppState {
            rpc,
            protocol: Arc::new(RwLock::new(ProtocolState::new())),
            dist_dir: PathBuf::from("nonexistent-dist-for-test"),
            state_file: Some(state_path.clone()),
            started_at: Instant::now(),
        };

        let app_listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let app_addr = app_listener.local_addr().unwrap();
        let app_handle = tokio::spawn(async move {
            let _ = axum::serve(app_listener, build_app(state)).await;
        });

        let http = reqwest::Client::new();
        let base = format!("http://{app_addr}");

        // 1. GET /api/config + security headers check.
        let cfg_resp = http.get(format!("{base}/api/config")).send().await.unwrap();
        assert_eq!(cfg_resp.status(), reqwest::StatusCode::OK);
        assert_eq!(
            cfg_resp.headers().get("x-content-type-options").unwrap(),
            "nosniff"
        );
        assert_eq!(
            cfg_resp.headers().get("referrer-policy").unwrap(),
            "strict-origin-when-cross-origin"
        );
        assert_eq!(cfg_resp.headers().get("x-frame-options").unwrap(), "SAMEORIGIN");
        let cfg: Value = cfg_resp.json().await.unwrap();
        assert_eq!(cfg["chain_id"], 46630);
        assert_eq!(cfg["onchain_ready"], false);
        assert_eq!(cfg["state_persistence_enabled"], true);

        // 2. POST /api/admin/contracts rejects bad addresses.
        let bad_resp = http
            .post(format!("{base}/api/admin/contracts"))
            .json(&json!({ "factory_address": "0xbad" }))
            .send()
            .await
            .unwrap();
        assert_eq!(bad_resp.status(), reqwest::StatusCode::BAD_REQUEST);

        // 3. POST /api/admin/contracts updates addresses, probes eth_getCode, and persists state.
        let upd_resp = http
            .post(format!("{base}/api/admin/contracts"))
            .json(&json!({
                "factory_address": live_factory,
                "oracle_address": live_oracle,
                "vaults": { "h-ai": live_hai }
            }))
            .send()
            .await
            .unwrap();
        assert_eq!(upd_resp.status(), reqwest::StatusCode::OK);
        let upd: Value = upd_resp.json().await.unwrap();
        assert_eq!(upd["config"]["onchain_ready"], true);
        assert_eq!(upd["config"]["factory_onchain"], true);
        assert_eq!(upd["config"]["oracle_onchain"], true);
        assert_eq!(upd["config"]["vaults_onchain"]["h-ai"], true);
        assert_eq!(upd["config"]["vaults_onchain"]["h-tech"], false);
        assert!(state_path.exists());

        // 4. POST /api/baskets/h-ai/mint with real tx_hash checks receipt & sets explorer_tx_url.
        let mint_resp = http
            .post(format!("{base}/api/baskets/h-ai/mint"))
            .json(&json!({
                "usd_amount": 500.0,
                "settlement_asset": "USDC",
                "tx_hash": verified_tx
            }))
            .send()
            .await
            .unwrap();
        assert_eq!(mint_resp.status(), reqwest::StatusCode::OK);
        let mint_body: Value = mint_resp.json().await.unwrap();
        assert_eq!(mint_body["event"]["onchain"], true);
        assert_eq!(mint_body["event"]["tx_verified"], true);
        assert_eq!(mint_body["event"]["block_number"], 99);
        assert_eq!(
            mint_body["event"]["explorer_tx_url"],
            format!("https://explorer.testnet.chain.robinhood.com/tx/{verified_tx}")
        );

        // 5. Simulation mode (no tx_hash) does not mark onchain and leaves explorer_tx_url null.
        let sim_resp = http
            .post(format!("{base}/api/baskets/h-ai/rebalance"))
            .json(&json!({}))
            .send()
            .await
            .unwrap();
        assert_eq!(sim_resp.status(), reqwest::StatusCode::OK);
        let sim_body: Value = sim_resp.json().await.unwrap();
        assert_eq!(sim_body["event"]["onchain"], false);
        assert!(sim_body["event"]["explorer_tx_url"].is_null());

        // 6. Security headers also present on SPA fallback responses.
        let spa_resp = http.get(format!("{base}/")).send().await.unwrap();
        assert_eq!(
            spa_resp.headers().get("x-content-type-options").unwrap(),
            "nosniff"
        );
        assert_eq!(
            spa_resp.headers().get("referrer-policy").unwrap(),
            "strict-origin-when-cross-origin"
        );
        assert_eq!(spa_resp.headers().get("x-frame-options").unwrap(), "SAMEORIGIN");

        let _ = std::fs::remove_file(&state_path);
        app_handle.abort();
        rpc_handle.abort();
    }
}
