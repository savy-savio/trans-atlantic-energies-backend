/**
 * Input hygiene for visitor-supplied text.
 *
 * Values are stored as plain text (never as HTML) and escaped wherever they are rendered
 * (see utils/escapeHtml.ts), which is the correct defence against XSS. These helpers remove
 * the things that have no legitimate place in a contact form: control characters, NUL bytes,
 * invisible/bidirectional-override characters (used for spoofing) and header-injection newlines.
 */

// Zero-width characters and bidi overrides/isolates.
const INVISIBLE = /[\u200B-\u200D\u2060\uFEFF\u202A-\u202E\u2066-\u2069]/g;
// C0 controls except TAB (\u0009), LF (\u000A) and CR (\u000D), plus DEL.
const CONTROL_KEEP_WHITESPACE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

/** Single-line fields (name, subject, ...): collapses all whitespace/newlines to single spaces. */
export function cleanSingleLine(value: string): string {
  return value
    .normalize('NFC')
    .replace(INVISIBLE, '')
    .replace(/[\u0000-\u001F\u007F\u2028\u2029]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Multi-line fields (message): keeps line breaks, caps blank runs at one empty line. */
export function cleanMultiLine(value: string): string {
  return value
    .normalize('NFC')
    .replace(INVISIBLE, '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u2028\u2029]/g, '\n')
    .replace(CONTROL_KEEP_WHITESPACE, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
