/**
 * Simple in-memory cache with Time-To-Live (TTL) expiration.
 * Used to deduplicate messages and prevent infinite echo loops.
 */
class TtlCache {
  constructor(defaultTtlMs = 300000) { // 5 minutes default
    this.cache = new Map();
    this.defaultTtlMs = defaultTtlMs;
  }

  /**
   * Set a key in the cache with an optional TTL
   * @param {string} key 
   * @param {any} value 
   * @param {number} ttlMs - TTL in milliseconds
   */
  set(key, value = true, ttlMs = this.defaultTtlMs) {
    // Clear existing timeout if key exists
    if (this.cache.has(key)) {
      const existing = this.cache.get(key);
      if (existing.timeoutId) {
        clearTimeout(existing.timeoutId);
      }
    }

    const timeoutId = setTimeout(() => {
      this.delete(key);
    }, ttlMs);

    // Unref the timer so it doesn't prevent Node.js from exiting in tests
    if (timeoutId && typeof timeoutId.unref === 'function') {
      timeoutId.unref();
    }

    this.cache.set(key, { value, timeoutId });
  }

  /**
   * Check if cache has key
   * @param {string} key 
   * @returns {boolean}
   */
  has(key) {
    return this.cache.has(key);
  }

  /**
   * Get value of a key
   * @param {string} key 
   * @returns {any}
   */
  get(key) {
    const entry = this.cache.get(key);
    return entry ? entry.value : undefined;
  }

  /**
   * Delete a key and clear its timeout
   * @param {string} key 
   * @returns {boolean}
   */
  delete(key) {
    const entry = this.cache.get(key);
    if (entry) {
      if (entry.timeoutId) {
        clearTimeout(entry.timeoutId);
      }
      return this.cache.delete(key);
    }
    return false;
  }

  /**
   * Clear all items in the cache
   */
  clear() {
    for (const entry of this.cache.values()) {
      if (entry.timeoutId) {
        clearTimeout(entry.timeoutId);
      }
    }
    this.cache.clear();
  }
}

// Export a single instance to be shared across files
module.exports = new TtlCache();
