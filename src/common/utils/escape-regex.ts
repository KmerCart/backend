/**
 * Escape user input before using it in a MongoDB $regex / RegExp, so search text is matched
 * literally (no regex injection or catastrophic-backtracking patterns).
 */
export function escapeRegex(input: string): string {
  return String(input ?? '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
