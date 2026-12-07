import { escapeHtml } from '../../../utils/escapeHtml';

/** Branding applied to every outgoing email. All values come from configuration. */
export interface BrandOptions {
  companyName: string;
  /** Public website, shown in the footer when set (https only). */
  websiteUrl?: string;
  /** Absolute https URL of a logo image. When unset the header shows the company name as text. */
  logoUrl?: string;
}

export const FONT = 'font-family:Arial,Helvetica,sans-serif;';

const NAVY = '#0b2a5b';
const RED = '#e31f29';

/** One label/value line of a details table. `valueHtml` must already be escaped. */
export function detailRow(label: string, valueHtml: string): string {
  return `<tr>
  <td class="stack" style="padding:12px 20px 2px;width:140px;vertical-align:top;${FONT}font-size:12px;font-weight:bold;letter-spacing:.05em;text-transform:uppercase;color:#64748b;border-bottom:1px solid #e8ecf2;">${escapeHtml(label)}</td>
  <td class="stack" style="padding:12px 20px;vertical-align:top;${FONT}font-size:15px;line-height:1.5;color:#0f172a;border-bottom:1px solid #e8ecf2;">${valueHtml}</td>
</tr>`;
}

export interface LayoutOptions {
  brand: BrandOptions;
  /** <title> and the text shown in inbox previews. */
  title: string;
  preheader: string;
  /** Small line above the heading in the header band. */
  eyebrow: string;
  heading: string;
  /** Escaped HTML placed between the header and the footer. */
  bodyHtml: string;
  /** Escaped HTML for the line(s) under the card. */
  footerHtml: string;
}

/** Shared responsive shell: branded header band, white card, footer. Table-based for email-client compatibility. */
export function renderLayout(o: LayoutOptions): string {
  const { brand } = o;
  const logo = brand.logoUrl
    ? `<img src="${escapeHtml(brand.logoUrl)}" alt="${escapeHtml(brand.companyName)}" height="40" style="display:block;border:0;height:40px;width:auto;margin:0 0 12px;">`
    : '';
  const site = brand.websiteUrl
    ? ` &middot; <a href="${escapeHtml(brand.websiteUrl)}" style="color:#64748b;text-decoration:underline;">${escapeHtml(brand.websiteUrl.replace(/^https?:\/\//, ''))}</a>`
    : '';

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<title>${escapeHtml(o.title)}</title>
<style>
@media only screen and (max-width:520px){
  .px{padding-left:16px!important;padding-right:16px!important}
  .stack{display:block!important;width:100%!important;box-sizing:border-box!important;border-bottom:0!important}
}
</style>
</head>
<body style="margin:0;padding:0;background:#f1f4f9;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${escapeHtml(o.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f4f9;padding:24px 12px;">
<tr><td align="center">
  <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #e1e6ee;">
    <tr><td class="px" style="background:${NAVY};padding:22px 20px;border-bottom:4px solid ${RED};">
      ${logo}
      <div style="${FONT}font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#9db6e0;">${escapeHtml(o.eyebrow)}</div>
      <div style="${FONT}font-size:21px;font-weight:bold;line-height:1.3;color:#ffffff;margin-top:4px;">${escapeHtml(o.heading)}</div>
    </td></tr>
${o.bodyHtml}
    <tr><td class="px" style="padding:14px 20px 22px;${FONT}font-size:12px;line-height:1.6;color:#64748b;border-top:1px solid #eef1f6;">
      ${o.footerHtml}<br>
      <strong style="color:#334155;">${escapeHtml(brand.companyName)}</strong>${site}
    </td></tr>
  </table>
</td></tr>
</table>
</body>
</html>`;
}
