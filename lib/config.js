/**
 * Host-side tunables for dsh-ai-analyze.
 *
 * The plugin reads a plain `config` object from its cordis.patch.yml row; a
 * missing or malformed field always falls back to the documented default so a
 * hand-edited patch can never crash activation.
 */

/** Loader row id, package name and Client module id are kept identical. */
export const PLUGIN_NAME = 'dsh-ai-analyze'

/**
 * Clamp one numeric setting.
 * @param {unknown} value raw value from the patch.
 * @param {number} fallback default when the value is not numeric.
 * @param {number} min lower bound.
 * @param {number} max upper bound.
 * @returns {number}
 */
function clamped(value, fallback, min, max) {
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) return fallback
  return Math.min(max, Math.max(min, parsed))
}

/**
 * Normalize the raw patch config into the engine's resolved settings.
 * @param {unknown} raw the `config` object of the Loader row.
 * @returns {{
 *   enabled: boolean,
 *   minIntervalMs: number,
 *   minNewLines: number,
 *   alwaysOn: boolean,
 *   watchWindowMs: number,
 *   maxDigestLines: number,
 *   language: 'zh' | 'en',
 *   style: 'plain' | 'professional',
 *   provider: string,
 *   model: string,
 *   maxTokens: number,
 *   timeoutMs: number,
 * }}
 */
export function normalizeConfig(raw) {
  const input = raw !== null && typeof raw === 'object' ? raw : {}
  return {
    enabled: input.enabled !== false,
    minIntervalMs: clamped(input.minIntervalMs, 8000, 2000, 300000),
    minNewLines: clamped(input.minNewLines, 2, 1, 50),
    alwaysOn: input.alwaysOn === true,
    watchWindowMs: clamped(input.watchWindowMs, 20000, 5000, 300000),
    maxDigestLines: clamped(input.maxDigestLines, 80, 10, 200),
    language: input.language === 'en' ? 'en' : 'zh',
    style: input.style === 'professional' ? 'professional' : 'plain',
    provider: typeof input.provider === 'string' ? input.provider.trim() : '',
    model: typeof input.model === 'string' ? input.model.trim() : '',
    maxTokens: clamped(input.maxTokens, 900, 200, 3000),
    timeoutMs: clamped(input.timeoutMs, 60000, 10000, 180000),
  }
}
