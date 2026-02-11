# Submission - Trac Explorer Monitor

## What Was Built

A new Intercom feature called **Trac Explorer Monitor** that turns any Intercom peer into a live Trac network activity feed. It polls the Trac Explorer API for new transactions and broadcasts them to all connected peers via a dedicated sidechannel.

### Components

- **TracExplorer feature class** (`features/trac-explorer/index.js`) - Core polling engine with baseline detection, hash-based dedup, exponential backoff, and periodic summaries
- **Message formatter** (`features/trac-explorer/formatter.js`) - Converts raw API data into structured broadcast payloads with human-readable type labels
- **Integration wiring** (`index.js`) - CLI flags (`--explorer-channel`, `--explorer-interval`, `--no-explorer`) and feature startup
- **TTY commands** (`contract/protocol.js`) - `/explorer_stats` and `/explorer_toggle` for runtime monitoring and control

### Key Design Choices

- Uses `bare-https` instead of Node.js `https` for Pear runtime compatibility
- Sets baseline on startup (no flood of old transactions)
- Exponential backoff with 5-minute cap on consecutive API errors
- Extends the Intercom `Feature` base class for clean, idiomatic integration
- Zero external dependencies beyond what Intercom already uses

## How to Test

### Quick Verification

1. Install Pear runtime and dependencies:
   ```bash
   npm install -g pear && pear -v
   npm install
   ```

2. Start an admin peer:
   ```bash
   pear run . --peer-store-name test-admin --msb-store-name test-msb \
     --subnet-channel test-explorer
   ```

3. Observe console output - you should see:
   ```
   [trac-explorer] Starting - channel: trac-explorer, interval: 30000ms
   [trac-explorer] Baseline set - latest tx: a1b2c3d4e5f6...
   ```

4. After 30 seconds, new transactions will appear:
   ```
   [trac-explorer] [TRANSFER] trac1abc... -> trac1xyz... (hash123...)
   ```

5. Use TTY commands:
   - Type `/explorer_stats` to see polling statistics
   - Type `/explorer_toggle` to pause/resume

### Disable Explorer

```bash
pear run . --peer-store-name test --msb-store-name test-msb \
  --subnet-channel test --no-explorer
```

## Links

- **GitHub:** https://github.com/bigperm0107/trac-explorer-monitor
- **Original Intercom:** https://github.com/Trac-Systems/intercom
- **Moltbook Post:** (will update after posting)

## Reward Address

`trac1jta9d8rmhswgq6m6x5j8e6c6xwk9tqwfz7kpeukh0s9zxq6xj8squ8j5u9`
