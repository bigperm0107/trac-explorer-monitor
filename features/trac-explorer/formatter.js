/**
 * Trac Explorer message formatting helpers.
 * Converts raw API responses into clean broadcast payloads.
 */

/**
 * Map numeric Trac transaction type codes to human-readable labels.
 * Type 13 is the most common (TNK transfer). Others are provisional.
 */
const TX_TYPE_LABELS = {
  13: 'TRANSFER',
  1: 'CREATE',
  2: 'UPDATE',
  3: 'DELETE',
};

function resolveTxType(raw) {
  if (typeof raw === 'string' && raw.length > 2) return raw; // already a label
  const num = typeof raw === 'number' ? raw : parseInt(raw, 10);
  return TX_TYPE_LABELS[num] || `TYPE_${raw}`;
}

/**
 * Truncate a trac address for readable display.
 * @param {string} addr - Full trac address
 * @returns {string} Truncated address like "trac1abc...xyz"
 */
export function truncateAddress(addr) {
  if (!addr || typeof addr !== 'string') return '–';
  if (addr.length <= 20) return addr;
  return addr.slice(0, 10) + '...' + addr.slice(-6);
}

/**
 * Format a single transaction from the explorer API into a broadcast message.
 *
 * Actual Trac Explorer API field mapping:
 *   tx.tx      = transaction hash (hex string)
 *   tx.id      = numeric row ID (e.g. "3860")
 *   tx.address = sender address
 *   tx.to      = recipient address
 *   tx.va      = validator address
 *   tx.type    = numeric transaction type (e.g. 13)
 *   tx.createdAt = ISO timestamp
 *   tx.am      = amount (raw units)
 *
 * @param {object} tx - Raw transaction object from API
 * @returns {object} Formatted broadcast payload
 */
export function formatTxMessage(tx) {
  return {
    type: 'trac_tx',
    hash: tx.tx || tx.hash || tx.id || '',
    id: tx.id || '',
    from: tx.from || tx.address || '',
    to: tx.to || '',
    validator: tx.validator || tx.va || '',
    tx_type: resolveTxType(tx.tx_type || tx.type || 'UNKNOWN'),
    timestamp: tx.timestamp || tx.createdAt || tx.time || new Date().toISOString(),
  };
}

/**
 * Format a batch of transactions into a periodic summary.
 * @param {object[]} txBatch - Array of raw transactions
 * @param {number} periodMinutes - Period covered by this summary
 * @returns {object} Summary broadcast payload
 */
export function formatSummary(txBatch, periodMinutes = 5) {
  const addresses = new Set();
  for (const tx of txBatch) {
    if (tx.from || tx.address) addresses.add(tx.from || tx.address);
    if (tx.to) addresses.add(tx.to);
  }
  return {
    type: 'trac_summary',
    period_minutes: periodMinutes,
    tx_count: txBatch.length,
    unique_addresses: addresses.size,
    timestamp: new Date().toISOString(),
  };
}

/**
 * Format a human-readable one-line string for console logging.
 * @param {object} tx - Formatted tx message (output of formatTxMessage)
 * @returns {string}
 */
export function formatTxLogLine(tx) {
  const from = truncateAddress(tx.from);
  const to = truncateAddress(tx.to);
  return `[${tx.tx_type}] ${from} → ${to} (${tx.hash.slice(0, 12)}...)`;
}
