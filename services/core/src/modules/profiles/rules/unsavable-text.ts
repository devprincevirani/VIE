/**
 * The path of the first text that PostgreSQL cannot save, such as "task.instructions". Copied text
 * can have a zero character or half an emoji, which people cannot see.
 */
export function findUnsavableText(value: unknown, path: string[] = []): string | undefined {
  if (typeof value === "string") {
    return value.includes("\0") || /\p{Cs}/u.test(value) ? path.join(".") : undefined;
  }
  if (typeof value !== "object" || value === null) return undefined;
  for (const [key, each] of Object.entries(value)) {
    const found = findUnsavableText(each, [...path, key]);
    if (found !== undefined) return found;
  }
  return undefined;
}
