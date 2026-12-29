FROM rust:1-bookworm AS builder
WORKDIR /src
COPY . .
RUN cargo build --release -p sdkwork-api-manager-standalone-gateway

FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY database /app/database
COPY etc/oem /app/etc/oem
ENV SDKWORK_MANAGER_APP_ROOT=/app
COPY --from=builder /src/target/release/sdkwork-api-manager-standalone-gateway /usr/local/bin/sdkwork-api-manager-standalone-gateway
ENV SDKWORK_MANAGER_APPLICATION_PUBLIC_INGRESS_BIND=0.0.0.0:18092
ENV MANAGER_API_BIND=0.0.0.0:18092
EXPOSE 18092
CMD ["sdkwork-api-manager-standalone-gateway"]
