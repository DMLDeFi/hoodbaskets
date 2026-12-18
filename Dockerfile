# Stage 1: Build React + Vite + Liquid Glass UI frontend bundle
FROM node:22-bookworm-slim AS web-builder

WORKDIR /src/web

COPY web/package.json web/package-lock.json ./
RUN npm ci

COPY web/ ./
RUN npm run build

# Stage 2: Build single-binary Rust Axum protocol server
FROM rust:1-bookworm AS server-builder

WORKDIR /src/server

RUN apt-get update \
    && apt-get install -y --no-install-recommends pkg-config libssl-dev ca-certificates \
    && rm -rf /var/lib/apt/lists/*

# Cache dependency compilation independently of application source changes.
# Intentionally excludes server/rust-toolchain.toml (Windows GNU pin for local dev).
COPY server/Cargo.toml server/Cargo.lock ./
RUN mkdir -p src \
    && printf 'fn main() {}\n' > src/main.rs \
    && cargo build --release --locked \
    && rm -rf src

COPY server/src ./src
RUN touch src/main.rs && cargo build --release --locked

# Stage 3: Minimal Debian runtime image
FROM debian:bookworm-slim AS runtime

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates libssl3 curl \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --system --create-home --uid 10001 hoodbaskets \
    && mkdir -p /app/data \
    && chown -R hoodbaskets:hoodbaskets /app

WORKDIR /app

COPY --from=server-builder --chown=hoodbaskets:hoodbaskets /src/server/target/release/hoodbaskets-server /app/hoodbaskets-server
COPY --from=web-builder --chown=hoodbaskets:hoodbaskets /src/web/dist /app/dist

ENV HOST=0.0.0.0 \
    PORT=8787 \
    HOODBASKETS_DIST_DIR=/app/dist \
    ROBINHOOD_CHAIN_ID=46630 \
    ROBINHOOD_RPC_URL=https://rpc.testnet.chain.robinhood.com \
    ROBINHOOD_EXPLORER_URL=https://explorer.testnet.chain.robinhood.com

EXPOSE 8787

USER hoodbaskets

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD curl -fsS "http://127.0.0.1:${PORT:-8787}/api/health" || exit 1

CMD ["/app/hoodbaskets-server"]
