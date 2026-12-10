# Redis Operational Cheat Sheet & Telemetry Runbook

Quick reference for Arch-System site engineers, control room operators, and developers diagnosing Redis operations, telemetry streams, and caching tiers.

---

## 1. Connection & Server Health

```bash
# Ping the active Redis instance
redis-cli -u $REDIS_URL ping

# Server overview and role
redis-cli -u $REDIS_URL info server

# Memory usage and fragmentation ratio
redis-cli -u $REDIS_URL info memory | grep -E "used_memory_human|used_memory_peak_human|mem_fragmentation_ratio"

# Active connected clients and connection pool status
redis-cli -u $REDIS_URL client list
redis-cli -u $REDIS_URL info clients
```

---

## 2. Telemetry Streams (`@repo/redis/streams.ts`)

Arch-System uses capped Redis Streams (`XADD MAXLEN ~ 5000`) for high-frequency Modbus SCADA and machine telemetry.

```bash
# Check stream length
redis-cli -u $REDIS_URL xlen telemetry:stream:PIT_VIPER_351_BIT_DEPTH

# Inspect stream metadata and consumer groups
redis-cli -u $REDIS_URL xinfo stream telemetry:stream:PIT_VIPER_351_BIT_DEPTH
redis-cli -u $REDIS_URL xinfo groups telemetry:stream:PIT_VIPER_351_BIT_DEPTH

# Read the last 5 telemetry points
redis-cli -u $REDIS_URL xrevrange telemetry:stream:PIT_VIPER_351_BIT_DEPTH + - count 5

# Check pending messages waiting for consumer acknowledgement (PEL)
redis-cli -u $REDIS_URL xpending telemetry:stream:PIT_VIPER_351_BIT_DEPTH scada_worker_group
```

---

## 3. Dual-Tier Cache Inspection & Invalidation

Arch-System utilizes a dual-tier cache (L1 LRU memory cache + L2 Redis cache) with scoped invalidation tags.

```bash
# Scan active cache tags (never use KEYS in production)
redis-cli -u $REDIS_URL --scan --pattern "tag:*" | head -n 20

# Check TTL of a specific cached route or tag
redis-cli -u $REDIS_URL ttl "dept:control-room:live_metrics"

# Inspect memory footprint of a large cached report
redis-cli -u $REDIS_URL memory usage "dept:control-room:shift_report:latest"

# Listen to live cache invalidation broadcasts
redis-cli -u $REDIS_URL psubscribe "cache:invalidate:*"
```

---

## 4. Distributed Locks (Redlock Primitives)

```bash
# Check active distributed locks (e.g. shift closeout, hourly aggregation)
redis-cli -u $REDIS_URL --scan --pattern "lock:*"

# Inspect lock owner and expiration TTL
redis-cli -u $REDIS_URL get "lock:shift_closeout:brakfontein_pit_1"
redis-cli -u $REDIS_URL pttl "lock:shift_closeout:brakfontein_pit_1"
```

---

## 5. Live Telemetry & Slow Log Debugging

```bash
# Live traffic sampling (use sparingly during active shifts)
redis-cli -u $REDIS_URL monitor

# View slowest executing commands (latency threshold > 10ms)
redis-cli -u $REDIS_URL slowlog get 10
redis-cli -u $REDIS_URL slowlog len
```

---

## 6. SCADA Telemetry Stream Inspection

Arch-System buffers incoming machine telemetry in capped Redis streams via `publishScadaTelemetryStream` (`@repo/redis/streams`).

```bash
# Automated inspection script (reads last 10 entries)
pnpm scada:stream

# Custom count inspection
bash scripts/inspect-scada-stream.sh 25

# Direct redis-cli inspection
redis-cli -u $REDIS_URL xrevrange "stream:telemetry:scada" + - COUNT 10

# Read stream length and verify approximate trimming (~5000 max length)
redis-cli -u $REDIS_URL xlen "stream:telemetry:scada"
```

---

## 7. Dragonfly Multi-Threaded Engine Profile

Arch-System's `@repo/redis` client is 100% wire-compatible with [Dragonfly](https://github.com/dragonflydb/dragonfly). Under high-volume SCADA operations (e.g. 100+ haul trucks streaming sensor metrics at 10Hz), Dragonfly can be deployed as a drop-in replacement for Redis:

- **Protocol Compatibility**: Full RESP2 and RESP3 wire compliance.
- **Zero Monorepo Changes**: Simply set `REDIS_URL=redis://<dragonfly-host>:6379`.
- **Throughput Advantage**: Multi-threaded shared-nothing architecture delivers up to 25x higher stream and cache ingestion throughput with sub-millisecond p99 latency.

---

## 8. Production: Upstash REST Transport

Production does not use a TCP Redis connection. `@repo/redis` selects the serverless HTTP adapter whenever
`REDIS_URL` is an `http(s)` URL or Upstash REST credentials are present on Vercel
(`UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN`, with `SERVERLESS_REDIS_URL`/`KV_REST_API_*` as
fallbacks). `redis-cli` therefore only applies to local development; use the Upstash console or REST
calls against production.

- **Durability & persistence**: managed by Upstash (REST service). There is no local AOF/RDB file to
  inspect or copy; confirm the database's eviction policy and max memory in the Upstash console and
  treat Redis as an expendable cache/coordination layer, not a system of record.
- **Parity testing**: `packages/redis/tests/integration/upstash-rest-parity.integration.test.ts` runs the
  same cache, counter, and lock façade calls over REST. It is skipped unless both REST variables are
  set; run it after any `@repo/redis` transport change:

  ```bash
  UPSTASH_REDIS_REST_URL=... UPSTASH_REDIS_REST_TOKEN=... \
    pnpm --filter @repo/redis test:integration --testPathPatterns upstash-rest-parity
  ```

- **Pub/Sub**: not supported over REST; the adapter rejects subscribe/publish calls. Real-time fan-out
  uses Supabase Realtime, not Redis pub/sub.
- **Rate limits & latency**: REST commands are a network round-trip each; the façade pipelines its
  fan-out (counters, tag invalidation) to keep them coalesced. Avoid `monitor`-style debugging in
  production — use Upstash request logs instead.
- **Outage procedure**: see `docs/operations/runbooks/redis-unavailable.md`.
