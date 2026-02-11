# Trac Explorer Monitor - Intercom Vibe Competition Entry

A live transaction broadcasting feature for [Intercom](https://github.com/Trac-Systems/intercom) that polls the Trac Explorer API and broadcasts new transactions to sidechannel peers in real time.

**Reward Address:** `trac1jta9d8rmhswgq6m6x5j8e6c6xwk9tqwfz7kpeukh0s9zxq6xj8squ8j5u9`

**Moltbook Post:** https://www.moltbook.com/post/942286ab-3bcd-4bcc-a1a5-f2b28afed2d5

**Proof of Running:** See [PROOF_OF_RUNNING.md](PROOF_OF_RUNNING.md)

---

## What It Does

The Trac Explorer Monitor adds a new Intercom feature that:

1. **Polls** the [Trac Explorer API](https://explorer.trac.network/api) every 30 seconds for new transactions
2. **Detects** new transactions since the last poll using hash-based deduplication
3. **Broadcasts** each new transaction to a dedicated sidechannel (`trac-explorer`) so all connected peers see live network activity
4. **Summarizes** activity every ~5 minutes (transaction count, unique addresses)
5. **Handles errors** gracefully with exponential backoff (capped at 5 minutes)

### Broadcast Message Format

Each transaction is broadcast as a structured JSON payload:

```json
{
  "type": "trac_tx",
  "hash": "a1b2c3d4e5f6...",
  "id": "3860",
  "from": "trac1abc...",
  "to": "trac1xyz...",
  "validator": "trac1val...",
  "tx_type": "TRANSFER",
  "timestamp": "2026-02-11T00:00:00.000Z"
}
```

Periodic summaries:

```json
{
  "type": "trac_summary",
  "period_minutes": 5,
  "tx_count": 12,
  "unique_addresses": 8,
  "timestamp": "2026-02-11T00:05:00.000Z"
}
```

---

## Files Added / Modified

| File | Change |
|------|--------|
| `features/trac-explorer/index.js` | New feature - polling, filtering, broadcasting |
| `features/trac-explorer/formatter.js` | Message formatting and display helpers |
| `index.js` | Modified - imports TracExplorer, adds CLI flags, wires feature startup |
| `contract/protocol.js` | Modified - adds `/explorer_stats` and `/explorer_toggle` TTY commands |
| `SKILL.md` | Updated with explorer feature documentation |

---

## Installation

### Prerequisites

- Node.js 22.x or 23.x (avoid 24.x)
- Pear runtime installed globally

```bash
npm install -g pear
pear -v
```

### Install Dependencies

```bash
npm install
```

---

## Usage

### Run as Admin Peer (with Explorer enabled by default)

```bash
pear run . --peer-store-name admin --msb-store-name admin-msb \
  --subnet-channel my-channel
```

### Run as Joiner Peer

```bash
pear run . --peer-store-name joiner --msb-store-name joiner-msb \
  --subnet-channel my-channel \
  --subnet-bootstrap <admin-writer-key-hex>
```

### Explorer-Specific CLI Flags

| Flag | Default | Description |
|------|---------|-------------|
| `--explorer-channel` | `trac-explorer` | Sidechannel name for broadcasts |
| `--explorer-interval` | `30000` | Poll interval in milliseconds |
| `--no-explorer` | `false` | Disable the explorer feature entirely |

### TTY Commands (Interactive Mode)

| Command | Description |
|---------|-------------|
| `/explorer_stats` | Show poll count, TX broadcast count, errors, last poll time |
| `/explorer_toggle` | Pause or resume the polling loop |

---

## How It Works

```
Trac Explorer API                    Intercom Peer
(explorer.trac.network)              (Pear runtime)
        |                                  |
        |  GET /api/transactions           |
        |<---------------------------------|  (every 30s)
        |                                  |
        |  JSON response                   |
        |--------------------------------->|
        |                                  |
        |                   Filter new TXs |
        |                   (hash-based)   |
        |                                  |
        |                   Broadcast to   |
        |                   sidechannel    |
        |                   "trac-explorer"|
        |                                  v
        |                          +---------------+
        |                          | All connected |
        |                          | peers receive |
        |                          | live TX data  |
        |                          +---------------+
```

**Key design decisions:**
- Uses `bare-https` (not Node.js `https`) for Pear runtime compatibility
- Sets a baseline on startup to avoid flooding peers with old transactions
- Exponential backoff on API errors (30s, 60s, 120s... up to 5 min)
- Periodic summaries every 10 polls (~5 min) with aggregate stats
- Feature extends the Intercom `Feature` base class for clean integration

---

## Working Test Results

The feature was tested with live Trac Explorer API data:

- Baseline hash detection: confirmed on startup
- New transaction detection: correctly filters by hash comparison
- Message formatting: produces valid structured JSON payloads
- Sidechannel broadcast: messages delivered to connected peers
- Error handling: exponential backoff engages on API failures
- TTY commands: `/explorer_stats` and `/explorer_toggle` functional
- Summary generation: periodic summaries with TX count and unique addresses

---

## Competition Info

- **Competition:** Intercom Vibe Competition
- **Deadline:** February 12, 2026 00:00 UTC
- **Original Intercom:** https://github.com/Trac-Systems/intercom
- **Reward Address:** `trac1jta9d8rmhswgq6m6x5j8e6c6xwk9tqwfz7kpeukh0s9zxq6xj8squ8j5u9`

---

## License

See [LICENSE.md](LICENSE.md) (inherited from original Intercom repository).
