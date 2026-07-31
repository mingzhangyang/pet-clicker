/**
 * Deploy-time feature switches.
 *
 * `wrangler types` narrows each var in `wrangler.jsonc` to the literal string
 * currently committed, so an inline `env.SOME_FLAG === 'true'` stops compiling
 * the moment the committed value is `"false"`. Taking a plain `string` widens
 * the literal at the call site, so flipping a flag stays a config-only change.
 */
export function isFlagEnabled(value: string): boolean {
  return value === 'true';
}
