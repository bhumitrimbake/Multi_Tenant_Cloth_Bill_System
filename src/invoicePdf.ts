import { jsPDF } from 'jspdf';
import { Invoice, TenantSettings } from './types';
import { amountInWords } from './invoiceTemplate';

/**
 * Thermal-roll PDF (80mm or 58mm wide) whose page length matches the receipt.
 *
 * jsPDF can't resize a page after drawing on it, so the receipt is laid out twice:
 * once on a very long scratch page to find where the content ends, then again on a
 * page cut to exactly that length. Courier is used to match the printed roll, and
 * amounts use "Rs." because jsPDF's built-in fonts have no rupee glyph.
 */
export function downloadThermalPDF(inv: Invoice, s: TenantSettings | null, widthMm: 80 | 58): void {
  const scratch = new jsPDF({ unit: 'mm', format: [widthMm, 3000], orientation: 'portrait' });
  const contentEnd = drawThermal(scratch, inv, s, widthMm);

  const height = Math.max(Math.ceil(contentEnd + 6), 60);
  const doc = new jsPDF({ unit: 'mm', format: [widthMm, height], orientation: 'portrait' });
  drawThermal(doc, inv, s, widthMm);

  doc.save(`${inv.isEstimate ? 'Estimate' : 'Receipt'}-${inv.invoiceNumber}-${widthMm}mm.pdf`);
}

const money = (n: number) => n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Draws the receipt and returns the y position (mm) just below the last line. */
function drawThermal(doc: jsPDF, inv: Invoice, s: TenantSettings | null, W: number): number {
  const isEstimate = !!inv.isEstimate;
  const M = W === 80 ? 4 : 3;              // side margin
  const L = M;
  const R = W - M;
  const CW = R - L;                        // content width
  const base = W === 80 ? 8.5 : 7.5;       // base font size, pt
  const lh = (pt: number) => pt * 0.3528 * 1.3; // line height in mm for a font size
  let y = M + 2;

  const font = (size: number, style: 'normal' | 'bold' | 'italic' = 'normal') => {
    doc.setFont('courier', style);
    doc.setFontSize(size);
  };

  const center = (text: string, size: number, style: 'normal' | 'bold' | 'italic' = 'normal') => {
    font(size, style);
    const lines: string[] = doc.splitTextToSize(text, CW);
    lines.forEach(line => {
      y += lh(size);
      doc.text(line, W / 2, y, { align: 'center' });
    });
  };

  const dashed = () => {
    y += 2;
    doc.setLineDashPattern([0.8, 0.8], 0);
    doc.setLineWidth(0.2);
    doc.line(L, y, R, y);
    doc.setLineDashPattern([], 0);
    y += 0.5;
  };

  const solid = (weight = 0.25) => {
    y += 1.2;
    doc.setLineWidth(weight);
    doc.line(L, y, R, y);
    y += 0.3;
  };

  /** Label on the left, value on the right; a long value wraps under itself. */
  const kv = (label: string, value: string, size = base, style: 'normal' | 'bold' = 'normal') => {
    font(size, style);
    const labelW = doc.getTextWidth(label + ' ');
    const valueLines: string[] = doc.splitTextToSize(value, Math.max(CW - labelW, 10));
    y += lh(size);
    doc.text(label, L, y);
    valueLines.forEach((line, i) => {
      if (i > 0) y += lh(size);
      doc.text(line, R, y, { align: 'right' });
    });
  };

  doc.setTextColor(0, 0, 0);
  doc.setDrawColor(0, 0, 0);

  // Header
  center((s?.storeName || 'Store').toUpperCase(), base + 3, 'bold');
  if (s?.enableGST && s.gstNumber) center(`GSTIN: ${s.gstNumber}`, base - 1);
  y += 0.8;
  center(isEstimate ? '* ESTIMATE *' : 'TAX INVOICE', base, 'bold');

  // Bill details
  dashed();
  kv('Bill No', inv.invoiceNumber, base, 'bold');
  kv('Date', new Date(inv.createdAt).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' }));
  kv('Cashier', inv.staffUserName || '-');
  if (inv.customerName || inv.customerNumber) kv('Customer', inv.customerName || 'Customer');
  if (inv.customerNumber) kv('Phone', inv.customerNumber);

  // Items
  dashed();
  font(base - 0.5, 'bold');
  y += lh(base - 0.5);
  doc.text('ITEM', L, y);
  doc.text('AMOUNT', R, y, { align: 'right' });
  solid(0.3);

  inv.lineItems.forEach(item => {
    font(base, 'bold');
    const skuLines: string[] = doc.splitTextToSize(item.skuCode, CW);
    skuLines.forEach(line => { y += lh(base); doc.text(line, L, y); });

    if (item.category && item.category !== item.skuCode) {
      font(base - 1.5);
      const catLines: string[] = doc.splitTextToSize(item.category, CW);
      catLines.forEach(line => { y += lh(base - 1.5); doc.text(line, L, y); });
    }
    if (item.note) {
      font(base - 1.5, 'italic');
      const noteLines: string[] = doc.splitTextToSize(`* ${item.note}`, CW);
      noteLines.forEach(line => { y += lh(base - 1.5); doc.text(line, L, y); });
    }

    font(base);
    y += lh(base);
    doc.text(`${item.qty} x ${money(item.price)}`, L + 2, y);
    font(base, 'bold');
    doc.text(money(item.price * item.qty), R, y, { align: 'right' });
    y += 0.8;
  });

  // Totals
  dashed();
  kv('Subtotal', money(inv.subtotal));
  if (inv.discount > 0) kv('Discount', `- ${money(inv.discount)}`);
  if (s?.enableGST && inv.gstAmount) {
    kv(`GST${s.gstRate ? ` ${s.gstRate}%` : ''} incl.`, money(inv.gstAmount));
  }
  solid(0.4);
  kv('TOTAL', `Rs. ${money(inv.total)}`, base + 2.5, 'bold');
  y += 1.2;
  doc.setLineWidth(0.25);
  doc.line(L, y, R, y);
  y += 0.7;
  doc.line(L, y, R, y);

  // Payments
  const paid = (inv.payments || []).filter(p => p.amount > 0);
  if (paid.length) {
    y += 1;
    paid.forEach(p => kv(`Paid (${p.method.toUpperCase()})`, money(p.amount), base - 0.5));
  }

  y += 1.5;
  center(`(${amountInWords(inv.total)})`, base - 1.5, 'italic');

  if (inv.notes) {
    dashed();
    font(base - 1);
    const noteLines: string[] = doc.splitTextToSize(inv.notes, CW);
    noteLines.forEach(line => { y += lh(base - 1); doc.text(line, L, y); });
  }

  // Footer
  dashed();
  y += 1;
  center('Thank you & visit again!', base, 'bold');
  center(isEstimate ? 'Estimate only - not a tax invoice' : 'Computer generated receipt', base - 2);

  return y;
}
