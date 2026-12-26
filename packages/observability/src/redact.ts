/** Matches names such as "client_secret" and "accessToken", but not counts such as "input_tokens". */
const SECRET_NAME =
  /password|passwd|secret|authorization|cookie|credential|(?:api|access|private)[-_]?key|token(?!s)/i;

/** Works on the finished line, so it covers nested fields, errors and fields from any library. */
export function redactLine(line: string): string {
  const redacted = JSON.stringify(JSON.parse(line), (name, value: unknown) =>
    value !== null && SECRET_NAME.test(name) ? "[redacted]" : value,
  );
  return `${redacted}\n`;
}
