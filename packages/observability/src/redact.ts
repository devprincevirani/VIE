/** Matches names such as "client_secret" and "accessToken", but not counts such as "input_tokens". */
const SECRET_NAME =
  /password|passwd|passphrase|pwd|secret|authorization|cookie|credential|rawheaders|(?:api|access|private)[-_]?key|token(?!s)|(?:access|refresh)[-_]?tokens/i;

/** Secrets inside a longer text, such as an address in an error message. */
const SECRET_TEXTS: [pattern: RegExp, replacement: string][] = [
  // The first form is "user:password@", and the password can have a "/" or "@" in it.
  [/:\/\/(?:[^\s/:@]{0,256}:[^\s"]{0,256}|[^\s/]{0,256})@/g, "://[redacted]@"],
  [/\bBearer\s+[\w.~+/=-]+/gi, "Bearer [redacted]"],
];

/** Works on the finished line, so it covers nested fields, errors and fields from any library. */
export function redactLine(line: string): string {
  const redacted = JSON.stringify(JSON.parse(line), (name, value: unknown) => {
    if (value !== null && SECRET_NAME.test(name)) return "[redacted]";
    return typeof value === "string" ? redactText(value) : value;
  });
  return `${redacted}\n`;
}

function redactText(text: string): string {
  return SECRET_TEXTS.reduce((result, [pattern, mark]) => result.replace(pattern, mark), text);
}
