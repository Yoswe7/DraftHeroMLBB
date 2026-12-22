/**
 * Disabled-by-default adapter boundary for optional Phase 4 AI draft screenshot import.
 */

/**
 * Returns whether an AI screenshot import provider is configured on this device.
 * Always false in Phase 1.
 * @returns {boolean}
 */
export function isScreenshotImportConfigured() {
  return false;
}

/**
 * Parse a draft/profile screenshot into candidate hero stat entries.
 * @param {File | Blob} _imageFile
 * @param {Record<string, unknown>} [_config]
 * @returns {Promise<never>}
 */
export async function parseDraftScreenshot(_imageFile, _config) {
  throw new Error('AI screenshot import is not configured yet (Phase 4 optional feature).');
}
