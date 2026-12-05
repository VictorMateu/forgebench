ARG RUST_BASE
FROM ${RUST_BASE}
SHELL ["/bin/bash", "-o", "pipefail", "-c"]
RUN curl -fsSL --retry 3 https://nodejs.org/dist/v24.22.1/node-v24.22.1-linux-x64.tar.xz -o /tmp/node.tar.xz \
    && echo '6c172a9ab6718f7b801fb5a7bd486af2ee5e32758086a04b84fcce2aa77095e6  /tmp/node.tar.xz' | sha256sum -c - \
    && tar -xJf /tmp/node.tar.xz -C /usr/local --strip-components=1 \
    && rm /tmp/node.tar.xz
RUN curl -fsSL --retry 3 https://github.com/grafana/k6/releases/download/v2.4.0/k6-v2.4.0-linux-amd64.tar.gz -o /tmp/k6.tar.gz \
    && echo '5a5ecf23529ccf93135bc7e5b0c1cd5126ecf5f2672e22eed1556a0ab74abb87  /tmp/k6.tar.gz' | sha256sum -c - \
    && tar -xzf /tmp/k6.tar.gz -C /usr/local/bin --strip-components=1 k6-v2.4.0-linux-amd64/k6 \
    && rm /tmp/k6.tar.gz
COPY source.bundle /tmp/source.bundle
RUN git init /experiment \
    && git -C /experiment fetch /tmp/source.bundle HEAD \
    && git -C /experiment checkout --detach FETCH_HEAD \
    && rm /tmp/source.bundle
WORKDIR /experiment
RUN npm --prefix backends/typescript ci --no-audit --no-fund \
    && npm --prefix backends/typescript run build \
    && npm --prefix experiments/exp-001 ci --no-audit --no-fund \
    && npm --prefix experiments/exp-001 run contract
WORKDIR /experiment/backends/rust
RUN rustc -V && cargo build --locked --release
WORKDIR /experiment
