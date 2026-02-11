import { Feature } from 'trac-peer';
import { formatTxMessage, formatSummary, formatTxLogLine } from './formatter.js';
import https from 'bare-https';

const EXPLORER_API = 'https://explorer.trac.network/api';
const DEFAULT_POLL_MS = 30_000;
const DEFAULT_CHANNEL = 'trac-explorer';
const DEFAULT_MAX_TX = 20;
const SUMMARY_EVERY_N_POLLS = 10; // ~5 min at 30s interval
const MAX_BACKOFF_MS = 300_000; // 5 min cap on error backoff

export class TracExplorer extends Feature {

  constructor(peer, options = {}) {
    super(peer, options);

    this.pollInterval = this._parsePositiveInt(options.poll_interval, DEFAULT_POLL_MS);
    this.broadcastChannel = options.channel || DEFAULT_CHANNEL;
    this.maxTx = this._parsePositiveInt(options.max_tx, DEFAULT_MAX_TX);

    this.lastSeenHash = null;
    this.running = false;
    this.consecutiveErrors = 0;
    this.pollsSinceSummary = 0;
    this.recentTxBatch = [];

    this.stats = {
      polls: 0,
      txBroadcast: 0,
      errors: 0,
      lastPollAt: null,
      startedAt: null,
    };
  }

  /**
   * Start the explorer polling loop.
   * Must be called AFTER sidechannel is ready.
   */
  async start() {
    this.running = true;
    this.stats.startedAt = Date.now();
    console.log(`[trac-explorer] Starting — channel: ${this.broadcastChannel}, interval: ${this.pollInterval}ms`);

    await this._setBaseline();

    while (this.running) {
      try {
        await this._pollAndBroadcast();
        this.consecutiveErrors = 0;
      } catch (err) {
        this.stats.errors++;
        this.consecutiveErrors++;
        console.error(`[trac-explorer] Poll error: ${err?.message ?? err}`);
        const backoff = Math.min(
          this.pollInterval * Math.pow(2, this.consecutiveErrors),
          MAX_BACKOFF_MS
        );
        console.log(`[trac-explorer] Backing off ${Math.round(backoff / 1000)}s`);
        await this.sleep(backoff);
        continue;
      }
      await this.sleep(this.pollInterval);
    }
  }

  async stop() {
    this.running = false;
    console.log('[trac-explorer] Stopped.');
  }

  /**
   * Fetch latest transactions once to set baseline.
   * Does NOT broadcast — prevents flooding on startup.
   */
  async _setBaseline() {
    try {
      const txs = await this._fetchTransactions();
      if (txs.length > 0) {
        this.lastSeenHash = txs[0].tx || txs[0].hash || txs[0].id || null;
        console.log(`[trac-explorer] Baseline set — latest tx: ${(this.lastSeenHash || '').slice(0, 12)}...`);
      } else {
        console.log('[trac-explorer] Baseline set — no transactions found.');
      }
    } catch (err) {
      console.error(`[trac-explorer] Baseline fetch failed: ${err?.message ?? err}`);
    }
  }

  /**
   * Core poll loop iteration:
   * 1. Fetch latest transactions
   * 2. Filter to only new ones
   * 3. Broadcast each to sidechannel
   * 4. Optionally send periodic summary
   */
  async _pollAndBroadcast() {
    const txs = await this._fetchTransactions();
    this.stats.polls++;
    this.stats.lastPollAt = Date.now();

    const newTxs = this._filterNewTransactions(txs);

    if (newTxs.length > 0) {
      // Update baseline to newest tx
      this.lastSeenHash = txs[0].tx || txs[0].hash || txs[0].id || this.lastSeenHash;

      for (const tx of newTxs) {
        const msg = formatTxMessage(tx);
        this._broadcast(msg);
        this.stats.txBroadcast++;
        console.log(`[trac-explorer] ${formatTxLogLine(msg)}`);
      }

      // Accumulate for summary
      this.recentTxBatch.push(...newTxs);

      // Write state
      try {
        await this.append('explorer_last_poll', {
          ts: Date.now(),
          newCount: newTxs.length,
          totalPolls: this.stats.polls,
        });
      } catch (_e) {
        // State write is optional, don't crash
      }
    }

    // Periodic summary
    this.pollsSinceSummary++;
    if (this.pollsSinceSummary >= SUMMARY_EVERY_N_POLLS) {
      this._broadcastSummary();
      this.pollsSinceSummary = 0;
    }
  }

  /**
   * Send periodic summary of recent activity.
   */
  _broadcastSummary() {
    const periodMinutes = Math.round(
      (SUMMARY_EVERY_N_POLLS * this.pollInterval) / 60_000
    );
    const summary = formatSummary(this.recentTxBatch, periodMinutes);
    this._broadcast(summary);
    console.log(
      `[trac-explorer] Summary: ${summary.tx_count} txs, ${summary.unique_addresses} addresses (last ${periodMinutes} min)`
    );
    this.recentTxBatch = [];
  }

  /**
   * Fetch transactions from the Trac Explorer API.
   * @returns {Promise<object[]>} Array of transaction objects
   */
  async _fetchTransactions() {
    const url = `${EXPLORER_API}/transactions?offset=0&max=${this.maxTx}`;
    const data = await this._httpsGetJson(url);

    // API may return { transactions: [...] } or just [...]
    // NOTE: The Trac Explorer API returns transactions as a JSON *string*,
    // not a native array. We must handle both cases.
    if (Array.isArray(data)) return data;
    if (data && typeof data.transactions === 'string') {
      try {
        const parsed = JSON.parse(data.transactions);
        return Array.isArray(parsed) ? parsed : [];
      } catch (_e) {
        return [];
      }
    }
    if (data && Array.isArray(data.transactions)) return data.transactions;
    if (data && Array.isArray(data.data)) return data.data;
    return [];
  }

  /**
   * Make HTTPS GET request and parse JSON response.
   * Uses bare-https for Pear runtime compatibility.
   */
  _httpsGetJson(url) {
    return new Promise((resolve, reject) => {
      const req = https.request(url, {
        method: 'GET',
        headers: {
          'Accept': 'application/json',
          'User-Agent': 'Trac-Explorer-Monitor/1.0',
        }
      }, (res) => {
        if (res.statusCode < 200 || res.statusCode >= 300) {
          return reject(new Error(`HTTP ${res.statusCode}`));
        }
        let body = '';
        res.on('data', chunk => body += chunk);
        res.on('end', () => {
          try {
            resolve(JSON.parse(body));
          } catch (e) {
            reject(new Error('Invalid JSON response'));
          }
        });
      });
      req.on('error', reject);
      req.end();
    });
  }

  /**
   * Filter transactions to only those newer than lastSeenHash.
   * @param {object[]} txs - All fetched transactions (newest first)
   * @returns {object[]} Only new transactions
   */
  _filterNewTransactions(txs) {
    if (!this.lastSeenHash || txs.length === 0) return [];
    const newTxs = [];
    for (const tx of txs) {
      const hash = tx.tx || tx.hash || tx.id || '';
      if (hash === this.lastSeenHash) break;
      newTxs.push(tx);
    }
    return newTxs;
  }

  /**
   * Broadcast a message to the explorer sidechannel.
   * @param {object} message - JSON-serializable message
   */
  _broadcast(message) {
    const sc = this.peer?.sidechannel;
    if (!sc) {
      console.error('[trac-explorer] No sidechannel available for broadcast.');
      return false;
    }
    return sc.broadcast(this.broadcastChannel, message);
  }

  /**
   * Parse a positive integer from input, with fallback default.
   */
  _parsePositiveInt(val, fallback) {
    if (val === undefined || val === null) return fallback;
    const parsed = parseInt(val, 10);
    return !isNaN(parsed) && parsed > 0 ? parsed : fallback;
  }
}

export default TracExplorer;
