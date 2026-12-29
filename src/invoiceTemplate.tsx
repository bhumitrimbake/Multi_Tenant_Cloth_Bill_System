import { renderToStaticMarkup } from 'react-dom/server';
import { QRCodeSVG } from 'qrcode.react';
import { Invoice, TenantSettings } from './types';

export type PrintLayout = 'a4' | 'thermal80' | 'thermal58';

/**
 * Renders an invoice as a self-contained HTML string with its own CSS.
 *
 * The print window has no access to the app's Tailwind stylesheet, so every rule
 * the receipt needs lives here. Preview and print share this output, which is what
 * keeps what you see on screen identical to what comes out of the printer.
 */

const money = (n: number) => n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Indian numbering: 1,23,456 -> "One Lakh Twenty Three Thousand Four Hundred Fifty Six" */
export function amountInWords(amount: number): string {
  const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
    'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const twoDigits = (n: number): string =>
    n < 20 ? ones[n] : (tens[Math.floor(n / 10)] + (n % 10 ? ' ' + ones[n % 10] : ''));

  const threeDigits = (n: number): string => {
    const h = Math.floor(n / 100);
    const rest = n % 100;
    return (h ? ones[h] + ' Hundred' + (rest ? ' ' : '') : '') + (rest ? twoDigits(rest) : '');
  };

  const rupees = Math.floor(Math.abs(amount));
  const paise = Math.round((Math.abs(amount) - rupees) * 100);
  if (rupees === 0 && paise === 0) return 'Zero Rupees Only';

  const parts: string[] = [];
  const crore = Math.floor(rupees / 10000000);
  const lakh = Math.floor((rupees % 10000000) / 100000);
  const thousand = Math.floor((rupees % 100000) / 1000);
  const hundred = rupees % 1000;

  if (crore) parts.push(threeDigits(crore) + ' Crore');
  if (lakh) parts.push(threeDigits(lakh) + ' Lakh');
  if (thousand) parts.push(threeDigits(thousand) + ' Thousand');
  if (hundred) parts.push(threeDigits(hundred));

  let words = parts.join(' ').trim() + ' Rupees';
  if (paise) words += ' and ' + twoDigits(paise) + ' Paise';
  return words + ' Only';
}

function qrMarkup(value: string, size: number): string {
  // A malformed link must never take down the whole receipt
  try {
    return renderToStaticMarkup(<QRCodeSVG value={value} size={size} level="M" />);
  } catch (e) {
    console.warn('Could not render QR code for', value, e);
    return '';
  }
}

/* ---------------------------------------------------------------- styles --- */

function styles(layout: PrintLayout): string {
  const shared = `
    .inv * { box-sizing: border-box; }
    .inv {
      color: #0f172a;
      background: #fff;
      -webkit-font-smoothing: antialiased;
    }
    .inv table { width: 100%; border-collapse: collapse; }
    .inv .right { text-align: right; }
    .inv .center { text-align: center; }
    .inv .muted { color: #64748b; }
    .inv .bold { font-weight: 700; }
  `;

  if (layout === 'a4') {
    return `
      @page { size: A4; margin: 14mm; }
      ${shared}
      .inv {
        width: 100%;
        max-width: 182mm;
        margin: 0 auto;
        font-family: "Helvetica Neue", Helvetica, Arial, sans-serif;
        font-size: 10.5pt;
        line-height: 1.45;
      }

      /* Header */
      .inv-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; }
      .inv-brand { display: flex; gap: 12px; align-items: flex-start; }
      .inv-logo { width: 58px; height: 58px; object-fit: contain; border-radius: 8px; border: 1px solid #e2e8f0; }
      .inv-store { font-size: 17pt; font-weight: 800; letter-spacing: -0.3px; margin: 0 0 2px; }
      .inv-sub { font-size: 8.5pt; color: #64748b; margin: 0; }
      .inv-gstin { font-size: 8pt; font-weight: 700; color: #4338ca; margin-top: 3px; letter-spacing: 0.4px; }

      .inv-titlebox { text-align: right; flex-shrink: 0; }
      .inv-doctype {
        display: inline-block; padding: 5px 12px; border-radius: 5px;
        background: #4f46e5; color: #fff;
        font-size: 10pt; font-weight: 800; letter-spacing: 1.2px; text-transform: uppercase;
      }
      .inv-doctype.estimate { background: #b45309; }
      .inv-no { font-size: 13pt; font-weight: 800; margin-top: 7px; }
      .inv-date { font-size: 8.5pt; color: #64748b; }

      .inv-rule { height: 2px; background: #4f46e5; margin: 12px 0 0; border-radius: 2px; }

      /* Party blocks */
      .inv-parties { display: flex; gap: 14px; margin: 14px 0 16px; }
      .inv-card { flex: 1; border: 1px solid #e2e8f0; border-radius: 7px; padding: 10px 12px; }
      .inv-card h4 {
        margin: 0 0 5px; font-size: 7.5pt; font-weight: 800;
        text-transform: uppercase; letter-spacing: 1px; color: #64748b;
      }
      .inv-card .line { font-size: 9.5pt; }
      .inv-card .name { font-weight: 700; font-size: 10.5pt; }

      /* Items */
      .inv-items thead th {
        background: #1e293b; color: #fff;
        font-size: 8pt; font-weight: 700; text-transform: uppercase; letter-spacing: 0.6px;
        padding: 8px 10px; text-align: left;
      }
      .inv-items thead th:first-child { border-radius: 5px 0 0 0; }
      .inv-items thead th:last-child { border-radius: 0 5px 0 0; }
      .inv-items tbody td { padding: 8px 10px; border-bottom: 1px solid #e8edf3; font-size: 9.5pt; vertical-align: top; }
      .inv-items tbody tr:nth-child(even) td { background: #f8fafc; }
      .inv-items .sku { font-weight: 700; }
      .inv-items .cat { font-size: 8pt; color: #64748b; }
      .inv-items .note { font-size: 8pt; color: #b45309; font-style: italic; margin-top: 2px; }
      .inv-items .num { white-space: nowrap; }

      /* Totals */
      .inv-bottom { display: flex; gap: 16px; margin-top: 14px; align-items: flex-start; }
      .inv-bottom-left { flex: 1; }
      .inv-totals { width: 74mm; flex-shrink: 0; }
      .inv-totals .row { display: flex; justify-content: space-between; padding: 4px 0; font-size: 9.5pt; }
      .inv-totals .row.disc { color: #b91c1c; }
      .inv-totals .row.tax { color: #4338ca; }
      .inv-totals .grand {
        display: flex; justify-content: space-between; align-items: center;
        margin-top: 6px; padding: 9px 12px; border-radius: 6px;
        background: #4f46e5; color: #fff;
      }
      .inv-totals .grand .lbl { font-size: 9pt; font-weight: 700; text-transform: uppercase; letter-spacing: 0.8px; }
      .inv-totals .grand .val { font-size: 14pt; font-weight: 800; }

      .inv-words {
        margin-top: 10px; padding: 7px 10px; border-left: 3px solid #4f46e5;
        background: #f8fafc; border-radius: 0 5px 5px 0; font-size: 8.5pt;
      }
      .inv-words b { text-transform: uppercase; letter-spacing: 0.5px; font-size: 7.5pt; color: #64748b; display: block; }

      .inv-pay { margin-top: 10px; }
      .inv-pay h4 { margin: 0 0 5px; font-size: 7.5pt; text-transform: uppercase; letter-spacing: 1px; color: #64748b; }
      .inv-chip {
        display: inline-block; margin: 0 5px 5px 0; padding: 3px 9px; border-radius: 4px;
        background: #eef2ff; border: 1px solid #c7d2fe; color: #3730a3;
        font-size: 8.5pt; font-weight: 700; text-transform: uppercase;
      }

      .inv-notes {
        margin-top: 12px; padding: 9px 11px; border: 1px dashed #cbd5e1;
        border-radius: 6px; font-size: 8.5pt; color: #475569;
      }
      .inv-notes b { display: block; color: #0f172a; margin-bottom: 2px; }

      /* Footer */
      .inv-foot { margin-top: 16px; padding-top: 12px; border-top: 1px solid #e2e8f0; display: flex; justify-content: space-between; align-items: flex-end; gap: 16px; }
      .inv-qrs { display: flex; gap: 16px; }
      .inv-qr { text-align: center; }
      .inv-qr svg { display: block; }
      .inv-qr span { display: block; font-size: 7pt; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px; color: #475569; margin-top: 3px; }
      .inv-sign { text-align: center; min-width: 52mm; }
      .inv-sign .space { height: 30px; }
      .inv-sign .line { border-top: 1px solid #94a3b8; padding-top: 4px; font-size: 8.5pt; font-weight: 600; }
      .inv-thanks { text-align: center; margin-top: 12px; font-size: 8.5pt; color: #64748b; }
      .inv-legal { text-align: center; margin-top: 3px; font-size: 7pt; color: #94a3b8; }
    `;
  }

  // Thermal roll receipts — monospace, single column, dashed rules
  const w = layout === 'thermal80' ? 76 : 54;
  const base = layout === 'thermal80' ? 9 : 8;
  return `
    /* Page size is set at print time from the measured receipt length
       ("80mm auto" is not valid CSS and makes browsers fall back to A4). */
    ${shared}
    .inv {
      width: ${w}mm;
      margin: 0 auto;
      font-family: "SF Mono", "DejaVu Sans Mono", Consolas, "Courier New", monospace;
      font-size: ${base}pt;
      line-height: 1.35;
    }
    .inv-logo { display: block; margin: 0 auto 4px; max-width: ${layout === 'thermal80' ? 42 : 34}px; height: auto; }
    .inv-store { font-size: ${base + 3}pt; font-weight: 800; text-align: center; margin: 0; text-transform: uppercase; letter-spacing: 0.3px; }
    .inv-sub, .inv-gstin { text-align: center; font-size: ${base - 1}pt; margin: 1px 0 0; }
    .inv-doctype { display: block; text-align: center; font-weight: 800; letter-spacing: 1.5px; margin: 4px 0 0; font-size: ${base}pt; }

    .sep { border-top: 1px dashed #000; margin: 5px 0; }

    .kv { display: flex; justify-content: space-between; gap: 6px; }
    .kv span:last-child { text-align: right; word-break: break-word; }

    .inv-items thead th {
      font-size: ${base - 1}pt; text-transform: uppercase; text-align: left;
      border-bottom: 1px solid #000; padding: 2px 0;
    }
    .inv-items tbody td { padding: 2px 0; font-size: ${base - 0.5}pt; vertical-align: top; }
    .inv-items .cat { font-size: ${base - 1.5}pt; }
    .inv-items .note { font-size: ${base - 1.5}pt; font-style: italic; }

    .inv-totals .row { display: flex; justify-content: space-between; padding: 1px 0; }
    .inv-totals .grand {
      display: flex; justify-content: space-between;
      border-top: 1px solid #000; border-bottom: 3px double #000;
      padding: 3px 0; margin-top: 3px; font-size: ${base + 2}pt; font-weight: 800;
    }
    .inv-words { margin-top: 4px; font-size: ${base - 1.5}pt; text-align: center; }
    .inv-chip { display: inline-block; margin-right: 5px; font-size: ${base - 1}pt; text-transform: uppercase; }
    .inv-notes { margin-top: 4px; font-size: ${base - 1.5}pt; }
    .inv-qrs { display: flex; flex-direction: column; align-items: center; gap: 6px; margin-top: 6px; }
    .inv-qr { text-align: center; }
    .inv-qr svg { display: block; margin: 0 auto; }
    .inv-qr span { font-size: ${base - 2}pt; text-transform: uppercase; }
    .inv-thanks { text-align: center; margin-top: 5px; font-size: ${base - 1}pt; }
    .inv-legal { text-align: center; font-size: ${base - 2}pt; margin-top: 2px; }
  `;
}

/* ------------------------------------------------------------- markup --- */

function a4Body(inv: Invoice, s: TenantSettings | null, qrSize: number): string {
  const isEstimate = !!inv.isEstimate;
  const gstLine = s?.enableGST && inv.gstAmount
    ? `<div class="row tax"><span>GST${s.gstRate ? ` @ ${s.gstRate}%` : ''} (incl.)</span><span>₹${money(inv.gstAmount)}</span></div>`
    : '';

  const rows = inv.lineItems.map((it, i) => `
    <tr>
      <td class="center">${i + 1}</td>
      <td>
        <div class="sku">${escapeHtml(it.skuCode)}</div>
        <div class="cat">${escapeHtml(it.category)}</div>
        ${it.note ? `<div class="note">${escapeHtml(it.note)}</div>` : ''}
      </td>
      <td class="right num">₹${money(it.price)}</td>
      <td class="center num">${it.qty}</td>
      <td class="right num bold">₹${money(it.price * it.qty)}</td>
    </tr>`).join('');

  const qrs = [
    s?.instagramLink ? `<div class="inv-qr">${qrMarkup(s.instagramLink, qrSize)}<span>Instagram</span></div>` : '',
    s?.whatsappGroupLink ? `<div class="inv-qr">${qrMarkup(s.whatsappGroupLink, qrSize)}<span>WhatsApp</span></div>` : ''
  ].filter(Boolean).join('');

  return `
    <div class="inv-top">
      <div class="inv-brand">
        ${s?.logoUrl ? `<img class="inv-logo" src="${escapeHtml(s.logoUrl)}" alt="" referrerpolicy="no-referrer">` : ''}
        <div>
          <h1 class="inv-store">${escapeHtml(s?.storeName || 'Store')}</h1>
          <p class="inv-sub">Retail Garments &amp; Apparel</p>
          ${s?.enableGST && s.gstNumber ? `<div class="inv-gstin">GSTIN: ${escapeHtml(s.gstNumber)}</div>` : ''}
        </div>
      </div>
      <div class="inv-titlebox">
        <div class="inv-doctype${isEstimate ? ' estimate' : ''}">${isEstimate ? 'Estimate' : 'Tax Invoice'}</div>
        <div class="inv-no">${escapeHtml(inv.invoiceNumber)}</div>
        <div class="inv-date">${new Date(inv.createdAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</div>
      </div>
    </div>
    <div class="inv-rule"></div>

    <div class="inv-parties">
      <div class="inv-card">
        <h4>Billed To</h4>
        ${inv.customerName || inv.customerNumber
          ? `<div class="line name">${escapeHtml(inv.customerName || 'Valued Customer')}</div>
             ${inv.customerNumber ? `<div class="line muted">Phone: ${escapeHtml(inv.customerNumber)}</div>` : ''}`
          : `<div class="line muted">Walk-in Customer</div>`}
      </div>
      <div class="inv-card">
        <h4>Invoice Details</h4>
        <div class="line"><span class="muted">Billed by:</span> <b>${escapeHtml(inv.staffUserName)}</b></div>
        <div class="line"><span class="muted">Items:</span> ${inv.lineItems.reduce((n, i) => n + i.qty, 0)} unit(s)</div>
      </div>
    </div>

    <table class="inv-items">
      <thead>
        <tr>
          <th style="width:8%" class="center">#</th>
          <th style="width:46%">Item Description</th>
          <th style="width:16%" class="right">Rate</th>
          <th style="width:10%" class="center">Qty</th>
          <th style="width:20%" class="right">Amount</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>

    <div class="inv-bottom">
      <div class="inv-bottom-left">
        <div class="inv-words">
          <b>Amount in words</b>
          ${escapeHtml(amountInWords(inv.total))}
        </div>
        ${inv.payments?.length ? `
          <div class="inv-pay">
            <h4>Payment Settlement</h4>
            ${inv.payments.filter(p => p.amount > 0).map(p => `<span class="inv-chip">${escapeHtml(p.method)} · ₹${money(p.amount)}</span>`).join('')}
          </div>` : ''}
        ${inv.notes ? `<div class="inv-notes"><b>Notes / Terms</b>${escapeHtml(inv.notes)}</div>` : ''}
      </div>

      <div class="inv-totals">
        <div class="row"><span>Subtotal</span><span>₹${money(inv.subtotal)}</span></div>
        ${inv.discount > 0 ? `<div class="row disc"><span>Discount</span><span>− ₹${money(inv.discount)}</span></div>` : ''}
        ${gstLine}
        <div class="grand"><span class="lbl">${isEstimate ? 'Estimated' : 'Total Paid'}</span><span class="val">₹${money(inv.total)}</span></div>
      </div>
    </div>

    <div class="inv-foot">
      <div class="inv-qrs">${qrs}</div>
      <div class="inv-sign">
        <div class="space"></div>
        <div class="line">Authorised Signatory</div>
      </div>
    </div>
    <div class="inv-thanks">Thank you for shopping with ${escapeHtml(s?.storeName || 'us')}!</div>
    <div class="inv-legal">${isEstimate
      ? 'This is an estimate only and not a valid tax invoice. Prices subject to change.'
      : 'This is a computer generated invoice and does not require a physical signature.'}</div>
  `;
}

function thermalBody(inv: Invoice, s: TenantSettings | null, qrSize: number): string {
  const isEstimate = !!inv.isEstimate;

  const rows = inv.lineItems.map(it => `
    <tr>
      <td colspan="3">
        <span class="bold">${escapeHtml(it.skuCode)}</span>
        <div class="cat">${escapeHtml(it.category)}</div>
        ${it.note ? `<div class="note">* ${escapeHtml(it.note)}</div>` : ''}
      </td>
    </tr>
    <tr>
      <td>${it.qty} x ${money(it.price)}</td>
      <td></td>
      <td class="right bold">${money(it.price * it.qty)}</td>
    </tr>`).join('');

  const qrs = [
    s?.instagramLink ? `<div class="inv-qr">${qrMarkup(s.instagramLink, qrSize)}<span>Instagram</span></div>` : '',
    s?.whatsappGroupLink ? `<div class="inv-qr">${qrMarkup(s.whatsappGroupLink, qrSize)}<span>WhatsApp</span></div>` : ''
  ].filter(Boolean).join('');

  return `
    ${s?.logoUrl ? `<img class="inv-logo" src="${escapeHtml(s.logoUrl)}" alt="" referrerpolicy="no-referrer">` : ''}
    <h1 class="inv-store">${escapeHtml(s?.storeName || 'Store')}</h1>
    ${s?.enableGST && s.gstNumber ? `<p class="inv-gstin">GSTIN: ${escapeHtml(s.gstNumber)}</p>` : ''}
    <div class="inv-doctype">${isEstimate ? '* ESTIMATE *' : 'TAX INVOICE'}</div>

    <div class="sep"></div>
    <div class="kv"><span>Bill No</span><span class="bold">${escapeHtml(inv.invoiceNumber)}</span></div>
    <div class="kv"><span>Date</span><span>${new Date(inv.createdAt).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' })}</span></div>
    <div class="kv"><span>Cashier</span><span>${escapeHtml(inv.staffUserName)}</span></div>
    ${inv.customerName || inv.customerNumber ? `<div class="kv"><span>Customer</span><span>${escapeHtml(inv.customerName || 'Customer')}</span></div>` : ''}
    ${inv.customerNumber ? `<div class="kv"><span>Phone</span><span>${escapeHtml(inv.customerNumber)}</span></div>` : ''}
    <div class="sep"></div>

    <table class="inv-items">
      <thead><tr><th colspan="2">Item</th><th class="right">Amount</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>

    <div class="sep"></div>
    <div class="inv-totals">
      <div class="row"><span>Subtotal</span><span>${money(inv.subtotal)}</span></div>
      ${inv.discount > 0 ? `<div class="row"><span>Discount</span><span>- ${money(inv.discount)}</span></div>` : ''}
      ${s?.enableGST && inv.gstAmount ? `<div class="row"><span>GST${s.gstRate ? ` ${s.gstRate}%` : ''} incl.</span><span>${money(inv.gstAmount)}</span></div>` : ''}
      <div class="grand"><span>TOTAL</span><span>₹${money(inv.total)}</span></div>
    </div>

    ${inv.payments?.length ? `<div style="margin-top:4px">${inv.payments.filter(p => p.amount > 0).map(p => `<span class="inv-chip">${escapeHtml(p.method)}: ${money(p.amount)}</span>`).join('')}</div>` : ''}
    <div class="inv-words">(${escapeHtml(amountInWords(inv.total))})</div>
    ${inv.notes ? `<div class="sep"></div><div class="inv-notes">${escapeHtml(inv.notes)}</div>` : ''}

    ${qrs ? `<div class="sep"></div><div class="inv-qrs">${qrs}</div>` : ''}
    <div class="sep"></div>
    <div class="inv-thanks">Thank you &amp; visit again!</div>
    <div class="inv-legal">${isEstimate ? 'Estimate only - not a tax invoice' : 'Computer generated receipt'}</div>
  `;
}

/** Style block + markup, ready to drop into the preview pane or a print window. */
export function renderInvoiceHTML(inv: Invoice, s: TenantSettings | null, layout: PrintLayout): string {
  const qrSize = layout === 'a4' ? 62 : layout === 'thermal80' ? 74 : 62;
  try {
    const body = layout === 'a4' ? a4Body(inv, s, qrSize) : thermalBody(inv, s, qrSize);
    return `<style>${styles(layout)}</style><div class="inv">${body}</div>`;
  } catch (e: any) {
    console.error('Invoice render failed:', e);
    return `<div style="font-family:sans-serif;padding:16px;border:1px solid #fecaca;background:#fef2f2;border-radius:8px;color:#991b1b">
      <b>This receipt could not be rendered.</b>
      <div style="font-size:12px;margin-top:6px">${escapeHtml(e?.message || 'Unknown error')}</div>
    </div>`;
  }
}

/** Full standalone document for the print window. */
export function renderInvoiceDocument(inv: Invoice, s: TenantSettings | null, layout: PrintLayout): string {
  return `<!doctype html>
<html>
<head>
  <meta charset="utf-8">
  <title>${escapeHtml(inv.invoiceNumber)} — ${escapeHtml(s?.storeName || 'Invoice')}</title>
  <style>html,body{margin:0;padding:0;background:#fff;} @media print { body { margin:0; } }</style>
</head>
<body>${renderInvoiceHTML(inv, s, layout)}</body>
</html>`;
}
