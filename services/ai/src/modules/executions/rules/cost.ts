export interface Prices {
  /** Millionths of a dollar for a million tokens. null means not known. */
  inputPriceMicros: number | null;
  outputPriceMicros: number | null;
}

export interface Tokens {
  inputTokens: number | null;
  outputTokens: number | null;
}

/** Millionths of a dollar, rounded up. null when the price is not known. */
export function costOf(
  { inputPriceMicros, outputPriceMicros }: Prices,
  { inputTokens, outputTokens }: Tokens,
): number | null {
  if (inputPriceMicros === null || outputPriceMicros === null) return null;
  const total = (inputTokens ?? 0) * inputPriceMicros + (outputTokens ?? 0) * outputPriceMicros;
  return Math.ceil(total / 1_000_000);
}
