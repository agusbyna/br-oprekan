# WARP /64 hop egress

The OpenCode Zen free tier is metered per egress IP, and its quota resets at
00:00 UTC. A busy agent spends one IP's budget long before that. The WARP hop
lane gives the daemon a rotating IPv6 `/64` without a Cloudflare account, root,
or system-wide routing changes: `wgcf` registers a free WARP device, and
`wireproxy` exposes it as a local HTTP CONNECT proxy on `127.0.0.1:42901`.

Both tools are downloaded on demand from their GitHub releases (SHA-256
verified) into `~/.bansos/warp/bin`. Nothing else on the machine is touched.

## Enabling

```sh
bansos warp on          # route the OpenCode lane through the tunnel
bansos warp status      # engine state, config, proactive summary
bansos warp hop         # force a fresh /64 now
bansos warp setup       # pre-install wgcf + wireproxy (also auto-installs)
bansos warp proactive off
bansos warp off
```

The dashboard exposes the same switches on the Relay tab. Settings live in
`~/.bansos/relay-state.json` under `warp`, so a backup/restore keeps them:

```json
{
  "warp": {
    "enabled": true,
    "autoHop": true,
    "proactive": true,
    "maxHops": 2
  }
}
```

Set `proxyUrl` to use an external HTTP CONNECT proxy instead of the managed
tunnel; in that case no hops are performed.

## What gets hopped

Only `https://opencode.ai` traffic. Every other upstream (KiloCode, LLM7,
OVHcloud, local gateways) keeps direct egress, because rotating their IP does
not change their budgets and would only add latency.

The hop lane also pins the BoringSSL/JA4 TLS cipher list
(`5b57614c22b0`), because OpenCode's edge fingerprints the TLS ClientHello.
Without it, Node's default OpenSSL order is refused even from a clean IP with
valid headers and body.

## Reactive rotation

When OpenCode answers a wall:

| Upstream body | Classification | Action |
|---|---|---|
| `429` … `"overloaded"` | transient overload | retry the same request in place, 8 attempts, 800 → 4000 ms backoff; no cooldown |
| `429 FreeUsageLimitError` / "Rate limit exceeded" | quota | rotate the `/64` (marking the spent block), replay the turn; then cool the model and fail over |
| `403` "abusive traffic from this IP" | IP flagged | rotate the `/64` without burning the block, replay once |
| `403 FreeTierError` "…only from within OpenCode" | shape gate | no cooldown: every egress fails identically, so the error is surfaced |

`maxHops` bounds rotations per turn (default 2). After the budget is spent, the
normal failover runs: another Zen model, then the KiloCode gateway, LLM7 or
OVHcloud.

Missing binaries are downloaded on the first recoverable wall. Opt out with:

```sh
BANSOS_WARP_AUTO=0        # no reactive recovery at all
BANSOS_WARP_AUTO_SETUP=0  # never auto-install binaries
```

## Proactive rotation

Waiting for the 429 still spends one refused turn. Proactive rotation moves to
a fresh `/64` ahead of the wall:

- every **20 turns** on the same block, or
- every **20 minutes** on the same block, or
- immediately when the block is already marked spent for today (persisted in
  `~/.bansos/warp/burnt-blocks.json`, expiring at the UTC day boundary).

A turn that arrives while a rotation is in flight waits for it (bounded to
20 s) rather than leaving through the block being retired. A failed rotation
backs off for 60 s instead of retrying on every turn.

Tune with:

```sh
BANSOS_WARP_PROACTIVE=0        # off
BANSOS_WARP_ROTATE_EVERY=30    # turns
BANSOS_WARP_ROTATE_MINUTES=45  # minutes
```

## Security

Strict mode (`security.mode: "strict"`) disables and locks WARP egress exactly
like the relay: the CLI refuses mutations, `/bansos/warp` answers `403`, and
requests keep direct egress to the allowlisted upstreams.

## Endpoints

| Method | Path | Does |
|---|---|---|
| `GET` | `/bansos/warp` | engine status, settings, proactive summary (locked in strict mode) |
| `POST` | `/bansos/warp` | `{ enabled?, proactive?, autoHop?, maxHops?, proxyUrl? }` or `{ action: "hop" \| "setup" \| "stop" }` |

`GET /healthz` and `GET /bansos/status` also report `warp.enabled`,
`warp.active`, `warp.running` and the last egress IP.

## Failure modes

- **Port 42901 in use** — `WARP_PROXY_PORT` picks another port; the daemon and
  engine must agree, so set it for both.
- **WireGuard UDP blocked** — the tunnel never becomes ready within 25 s; the
  daemon logs `WARP start failed` and falls back to direct egress. The turn is
  not lost, and the model is cooled down/failed over as usual.
- **Upstream quota shared across /64s** — a fresh block can still be spent
  (WARP blocks are shared). The per-turn hop budget stops the daemon from
  rotating forever, and the KiloCode/LLM7/OVH failover still runs.
- **Platform** — Linux, macOS and Windows (amd64/arm64) are supported. A
  platform without release assets fails the install and stays direct.
