/**
 * A CSV cell (RFC 4180): quoted when it holds a comma, quote or line break; a text cell
 * starting with = + - @ (or a tab or carriage return) gets a leading apostrophe so a
 * spreadsheet shows it rather than running it as a formula (names are the user's text).
 */
export function csvCell(value: string | number): string {
  let text = String(value)
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(text)) text = `'${text}`
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

/** Rows as CSV text with CRLF line endings. */
export const csvText = (rows: readonly (readonly (string | number)[])[]): string =>
  `${rows.map((r) => r.map(csvCell).join(",")).join("\r\n")}\r\n`
