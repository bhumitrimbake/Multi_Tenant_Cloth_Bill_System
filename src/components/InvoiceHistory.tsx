import React, { useState, useEffect } from 'react';
import { getInvoices, getTenantSettings, updateInvoiceDetails, deleteInvoice } from '../parseService';
import { Invoice, TenantSettings } from '../types';
import { jsPDF } from 'jspdf';
import { renderInvoiceHTML, renderInvoiceDocument, amountInWords, PrintLayout } from '../invoiceTemplate';
import { downloadThermalPDF } from '../invoicePdf';
import {
  Search,
  Printer,
  Download,
  Share2,
  Calendar,
  Phone,
  Mail,
  Eye,
  Pencil,
  Trash2,
  AlertTriangle,
  CheckCircle2
} from 'lucide-react';

interface InvoiceHistoryProps {
  tenantId: string;
  newInvoiceId?: string | null;
  onClearNewInvoice?: () => void;
  /** Bookkeeping warnings carried over from the checkout that just finished */
  notice?: string | null;
  onClearNotice?: () => void;
}

export default function InvoiceHistory({ tenantId, newInvoiceId, onClearNewInvoice, notice, onClearNotice }: InvoiceHistoryProps) {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [settings, setSettings] = useState<TenantSettings | null>(null);
  const [loading, setLoading] = useState(true);

  // Search filter
  const [searchTerm, setSearchTerm] = useState('');
  const [dateRange, setDateRange] = useState<'all' | 'today' | 'week' | 'month'>('all');

  // Selected invoice for detail view modal
  const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null);
  const [printLayout, setPrintLayout] = useState<PrintLayout>('a4');

  // Banner shown after an edit or delete
  const [banner, setBanner] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Edit bill
  const [editInvoice, setEditInvoice] = useState<Invoice | null>(null);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState('');

  // Delete bill
  const [deleteTarget, setDeleteTarget] = useState<Invoice | null>(null);
  const [restoreStock, setRestoreStock] = useState(true);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  // Show checkout warnings once, then hand them back so they don't reappear
  useEffect(() => {
    if (notice) {
      setBanner({ kind: 'err', text: notice });
      onClearNotice?.();
    }
  }, [notice]);

  const openEdit = (inv: Invoice) => {
    setEditInvoice(inv);
    setEditName(inv.customerName || '');
    setEditPhone(inv.customerNumber || '');
    setEditNotes(inv.notes || '');
    setEditError('');
  };

  const handleEditSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editInvoice) return;
    setEditError('');
    setEditSaving(true);
    try {
      const updated = await updateInvoiceDetails(editInvoice.id, {
        customerName: editName,
        customerNumber: editPhone,
        notes: editNotes
      });
      setInvoices(prev => prev.map(i => (i.id === updated.id ? updated : i)));
      // Keep an open receipt in sync with the edit
      setSelectedInvoice(prev => (prev && prev.id === updated.id ? updated : prev));
      setEditInvoice(null);
      setBanner({ kind: 'ok', text: `${updated.invoiceNumber} updated.` });
    } catch (err: any) {
      setEditError(err.message || 'Could not update this bill.');
    } finally {
      setEditSaving(false);
    }
  };

  const openDelete = (inv: Invoice) => {
    setDeleteTarget(inv);
    setRestoreStock(!inv.isEstimate);
    setDeleteError('');
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleteError('');
    setDeleting(true);
    try {
      const { stockRestored, customerAdjusted } = await deleteInvoice(deleteTarget.id, { restoreStock });
      setInvoices(prev => prev.filter(i => i.id !== deleteTarget.id));
      setSelectedInvoice(prev => (prev && prev.id === deleteTarget.id ? null : prev));
      const number = deleteTarget.invoiceNumber;
      setDeleteTarget(null);
      setBanner({
        kind: 'ok',
        text: `${number} deleted.` +
          (stockRestored > 0 ? ` ${stockRestored} unit(s) returned to inventory.` : '') +
          (customerAdjusted ? ' Customer spend and loyalty points were rolled back.' : '')
      });
    } catch (err: any) {
      setDeleteError(err.message || 'Could not delete this bill.');
    } finally {
      setDeleting(false);
    }
  };

  const fetchInvoices = async () => {
    try {
      const [list, setObj] = await Promise.all([
        getInvoices(tenantId),
        getTenantSettings(tenantId)
      ]);
      setInvoices(list);
      setSettings(setObj);

      // Auto open newly created invoice if passed
      if (newInvoiceId) {
        const found = list.find(i => i.id === newInvoiceId);
        if (found) {
          setSelectedInvoice(found);
        }
        if (onClearNewInvoice) onClearNewInvoice();
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchInvoices();
  }, [tenantId, newInvoiceId]);

  // Filters calculation
  const filteredInvoices = invoices.filter(inv => {
    // Search matching
    const matchSearch = 
      inv.invoiceNumber.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (inv.customerNumber && inv.customerNumber.includes(searchTerm)) ||
      (inv.customerName && inv.customerName.toLowerCase().includes(searchTerm.toLowerCase()));

    // Date matching
    if (!matchSearch) return false;
    if (dateRange === 'all') return true;

    const date = new Date(inv.createdAt);
    const today = new Date();
    const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate());

    if (dateRange === 'today') {
      return date >= todayStart;
    } else if (dateRange === 'week') {
      const weekAgo = new Date();
      weekAgo.setDate(weekAgo.getDate() - 7);
      return date >= weekAgo;
    } else if (dateRange === 'month') {
      const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
      return date >= monthStart;
    }
    return true;
  });

  // Print the exact same markup the preview shows, in its own window with its own CSS
  const handlePrintHTML = () => {
    if (!selectedInvoice) return;

    const win = window.open('', '_blank', 'height=800,width=900');
    if (!win) {
      alert('Your browser blocked the print window. Please allow pop-ups for this site and try again.');
      return;
    }

    win.document.open();
    win.document.write(renderInvoiceDocument(selectedInvoice, settings, printLayout));
    win.document.close();

    // Wait for the logo/QR images to settle, otherwise the sheet prints half-empty
    const startPrint = () => {
      if (printLayout !== 'a4') {
        // A roll has a fixed width and whatever length the receipt needs. CSS has no
        // valid "auto" page length, so measure the receipt and set an exact size —
        // otherwise the browser silently falls back to A4/Letter.
        const widthMm = printLayout === 'thermal80' ? 80 : 58;
        const receipt = win.document.querySelector('.inv') as HTMLElement | null;
        const heightPx = receipt ? receipt.getBoundingClientRect().height : 800;
        const heightMm = Math.ceil((heightPx * 25.4) / 96) + 8;
        const pageStyle = win.document.createElement('style');
        pageStyle.textContent = `@page { size: ${widthMm}mm ${heightMm}mm; margin: 0; } html, body { width: ${widthMm}mm; }`;
        win.document.head.appendChild(pageStyle);
      }
      win.focus();
      win.print();
    };
    // Close only after the print dialog is dismissed, so the job is never cancelled
    win.onafterprint = () => win.close();

    if (win.document.readyState === 'complete') {
      setTimeout(startPrint, 250);
    } else {
      win.onload = () => setTimeout(startPrint, 250);
    }
  };

  // Programmatic A4 PDF that mirrors the printed layout.
  // Note: jsPDF's built-in fonts have no rupee glyph, so amounts use "Rs."
  const handleDownloadPDF = () => {
    if (!selectedInvoice) return;
    // Thermal formats get a roll-width PDF cut to the receipt's length
    if (printLayout !== 'a4') {
      downloadThermalPDF(selectedInvoice, settings, printLayout === 'thermal80' ? 80 : 58);
      return;
    }
    const inv = selectedInvoice;
    const isEstimate = !!inv.isEstimate;
    const rs = (n: number) => 'Rs. ' + n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const L = 14;              // left margin
    const R = 196;             // right edge
    const PAGE_BOTTOM = 275;
    const INDIGO: [number, number, number] = [79, 70, 229];
    const SLATE: [number, number, number] = [30, 41, 59];
    const MUTED: [number, number, number] = [100, 116, 139];

    // ---- header
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(17);
    doc.setTextColor(...SLATE);
    doc.text(settings?.storeName || 'Store', L, 20);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...MUTED);
    doc.text('Retail Garments & Apparel', L, 25);
    if (settings?.enableGST && settings.gstNumber) {
      doc.setTextColor(...INDIGO);
      doc.setFont('helvetica', 'bold');
      doc.text(`GSTIN: ${settings.gstNumber}`, L, 29.5);
    }

    // document type badge
    const badge = isEstimate ? 'ESTIMATE' : 'TAX INVOICE';
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    const badgeW = doc.getTextWidth(badge) + 10;
    doc.setFillColor(...(isEstimate ? [180, 83, 9] as [number, number, number] : INDIGO));
    doc.roundedRect(R - badgeW, 13, badgeW, 8, 1.5, 1.5, 'F');
    doc.setTextColor(255, 255, 255);
    doc.text(badge, R - badgeW / 2, 18.6, { align: 'center' });

    doc.setTextColor(...SLATE);
    doc.setFontSize(13);
    doc.text(inv.invoiceNumber, R, 27, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...MUTED);
    doc.text(new Date(inv.createdAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }), R, 32, { align: 'right' });

    doc.setFillColor(...INDIGO);
    doc.rect(L, 36, R - L, 0.8, 'F');

    // ---- party cards
    const cardY = 41;
    const cardH = 22;
    const cardW = (R - L - 4) / 2;
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(L, cardY, cardW, cardH, 2, 2, 'S');
    doc.roundedRect(L + cardW + 4, cardY, cardW, cardH, 2, 2, 'S');

    doc.setFontSize(7);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...MUTED);
    doc.text('BILLED TO', L + 4, cardY + 5.5);
    doc.text('INVOICE DETAILS', L + cardW + 8, cardY + 5.5);

    doc.setTextColor(...SLATE);
    doc.setFontSize(10);
    doc.text(inv.customerName || (inv.customerNumber ? 'Valued Customer' : 'Walk-in Customer'), L + 4, cardY + 12);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(...MUTED);
    if (inv.customerNumber) doc.text(`Phone: ${inv.customerNumber}`, L + 4, cardY + 17.5);

    doc.text(`Billed by: ${inv.staffUserName}`, L + cardW + 8, cardY + 12);
    doc.text(`Items: ${inv.lineItems.reduce((n, i) => n + i.qty, 0)} unit(s)`, L + cardW + 8, cardY + 17.5);

    // ---- items table
    const colNo = L + 3;
    const colItem = L + 12;
    const colRate = L + 118;
    const colQty = L + 140;
    const colAmt = R - 3;
    let y = cardY + cardH + 8;

    const drawTableHead = () => {
      doc.setFillColor(...SLATE);
      doc.rect(L, y, R - L, 8, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.text('#', colNo, y + 5.4);
      doc.text('ITEM DESCRIPTION', colItem, y + 5.4);
      doc.text('RATE', colRate + 18, y + 5.4, { align: 'right' });
      doc.text('QTY', colQty + 12, y + 5.4, { align: 'right' });
      doc.text('AMOUNT', colAmt, y + 5.4, { align: 'right' });
      y += 8;
    };
    drawTableHead();

    doc.setFont('helvetica', 'normal');
    inv.lineItems.forEach((item, idx) => {
      const rowH = item.note ? 14 : 11;
      if (y + rowH > PAGE_BOTTOM) {
        doc.addPage();
        y = 20;
        drawTableHead();
      }
      if (idx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(L, y, R - L, rowH, 'F');
      }
      doc.setTextColor(...MUTED);
      doc.setFontSize(8.5);
      doc.text(String(idx + 1), colNo, y + 6);

      doc.setTextColor(...SLATE);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.text(item.skuCode, colItem, y + 5);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(...MUTED);
      doc.text(item.category, colItem, y + 9);
      if (item.note) {
        doc.setTextColor(180, 83, 9);
        doc.setFontSize(7.5);
        doc.text(`* ${item.note}`, colItem, y + 12.5);
      }

      doc.setTextColor(...SLATE);
      doc.setFontSize(9);
      doc.text(rs(item.price), colRate + 18, y + 6, { align: 'right' });
      doc.text(String(item.qty), colQty + 12, y + 6, { align: 'right' });
      doc.setFont('helvetica', 'bold');
      doc.text(rs(item.price * item.qty), colAmt, y + 6, { align: 'right' });
      doc.setFont('helvetica', 'normal');

      doc.setDrawColor(232, 237, 243);
      doc.line(L, y + rowH, R, y + rowH);
      y += rowH;
    });

    // ---- totals
    if (y + 45 > PAGE_BOTTOM) { doc.addPage(); y = 20; }
    y += 8;
    const boxL = R - 74;

    const totalRow = (label: string, value: string, color: [number, number, number] = MUTED) => {
      doc.setTextColor(...color);
      doc.setFontSize(9);
      doc.text(label, boxL, y);
      doc.text(value, colAmt, y, { align: 'right' });
      y += 5.5;
    };
    totalRow('Subtotal', rs(inv.subtotal));
    if (inv.discount > 0) totalRow('Discount', '- ' + rs(inv.discount), [185, 28, 28]);
    if (settings?.enableGST && inv.gstAmount) {
      totalRow(`GST${settings.gstRate ? ` @ ${settings.gstRate}%` : ''} (incl.)`, rs(inv.gstAmount), [67, 56, 202]);
    }

    y += 1;
    doc.setFillColor(...INDIGO);
    doc.roundedRect(boxL - 4, y, R - boxL + 4, 12, 2, 2, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text(isEstimate ? 'ESTIMATED' : 'TOTAL PAID', boxL, y + 7.8);
    doc.setFontSize(13);
    doc.text(rs(inv.total), colAmt, y + 8.2, { align: 'right' });
    const totalsBottom = y + 12;

    // ---- amount in words + payments + notes (left column)
    let ly = y - (inv.discount > 0 ? 11 : 5.5) - (settings?.enableGST && inv.gstAmount ? 5.5 : 0) - 8;
    doc.setTextColor(...MUTED);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.text('AMOUNT IN WORDS', L, ly);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...SLATE);
    const words = doc.splitTextToSize(amountInWords(inv.total), boxL - L - 10);
    doc.text(words, L, ly + 4.5);
    ly += 4.5 + words.length * 4 + 3;

    if (inv.payments?.length) {
      const paid = inv.payments.filter(p => p.amount > 0)
        .map(p => `${p.method.toUpperCase()}: ${rs(p.amount)}`).join('   |   ');
      if (paid) {
        doc.setTextColor(...MUTED);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7);
        doc.text('PAYMENT SETTLEMENT', L, ly);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(...SLATE);
        doc.text(paid, L, ly + 4.5);
        ly += 10;
      }
    }

    y = Math.max(totalsBottom, ly) + 8;

    if (inv.notes) {
      if (y + 16 > PAGE_BOTTOM) { doc.addPage(); y = 20; }
      doc.setDrawColor(203, 213, 225);
      doc.setTextColor(...MUTED);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.text('NOTES / TERMS', L + 3, y + 5);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      const noteLines = doc.splitTextToSize(inv.notes, R - L - 8);
      doc.text(noteLines, L + 3, y + 9.5);
      doc.roundedRect(L, y, R - L, 12 + noteLines.length * 4, 2, 2, 'S');
      y += 16 + noteLines.length * 4;
    }

    // ---- signature + footer
    if (y + 28 > PAGE_BOTTOM) { doc.addPage(); y = 20; }
    y += 12;
    doc.setDrawColor(148, 163, 184);
    doc.line(R - 55, y, R, y);
    doc.setTextColor(...SLATE);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text('Authorised Signatory', R - 27.5, y + 5, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...MUTED);
    doc.text(`Thank you for shopping with ${settings?.storeName || 'us'}!`, (L + R) / 2, y + 16, { align: 'center' });
    doc.setFontSize(7);
    doc.setTextColor(148, 163, 184);
    doc.text(
      isEstimate
        ? 'This is an estimate only and not a valid tax invoice. Prices subject to change.'
        : 'This is a computer generated invoice and does not require a physical signature.',
      (L + R) / 2, y + 20.5, { align: 'center' }
    );

    doc.save(`${isEstimate ? 'Estimate' : 'Invoice'}-${inv.invoiceNumber}.pdf`);
  };

  // WhatsApp click-to-chat sharing
  const handleShareWhatsApp = () => {
    if (!selectedInvoice) return;
    const store = settings?.storeName || 'Our Store';
    const lines = [
      `*${store}* 🧾`,
      `${selectedInvoice.isEstimate ? 'Estimate' : 'Invoice'}: *${selectedInvoice.invoiceNumber}*`,
      `Date: ${new Date(selectedInvoice.createdAt).toLocaleDateString('en-IN')}`,
      '',
      '*Items:*',
      ...selectedInvoice.lineItems.map(i => `• ${i.category} (${i.skuCode}) x${i.qty} — ₹${(i.price * i.qty).toLocaleString('en-IN')}`),
      '',
      `Subtotal: ₹${selectedInvoice.subtotal.toLocaleString('en-IN')}`,
      ...(selectedInvoice.discount > 0 ? [`Discount: -₹${selectedInvoice.discount.toLocaleString('en-IN')}`] : []),
      `*Total: ₹${selectedInvoice.total.toLocaleString('en-IN')}*`,
      '',
      `Thank you for shopping with ${store}!`,
      ...(settings?.whatsappGroupLink ? [`Join our updates group: ${settings.whatsappGroupLink}`] : [])
    ];
    const phone = selectedInvoice.customerNumber ? '91' + selectedInvoice.customerNumber.replace(/\D/g, '').slice(-10) : '';
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(lines.join('\n'))}`, '_blank');
  };

  // Email Sharing
  const handleShareEmail = () => {
    if (!selectedInvoice) return;
    const store = settings?.storeName || 'Our Store';
    const subject = encodeURIComponent(`${selectedInvoice.isEstimate ? 'Estimate' : 'Invoice'} ${selectedInvoice.invoiceNumber} - ${store}`);
    const body = encodeURIComponent(
      `Hi ${selectedInvoice.customerName || 'Valued Customer'},\n\n` +
      `Here is your purchase summary for ${selectedInvoice.invoiceNumber} from ${store}:\n\n` +
      selectedInvoice.lineItems.map(i => `${i.category} (${i.skuCode}) x ${i.qty} = Rs.${(i.price * i.qty).toLocaleString('en-IN')}`).join('\n') +
      `\n\nTotal: Rs.${selectedInvoice.total.toLocaleString('en-IN')}\n(${amountInWords(selectedInvoice.total)})\n\nThank you for your business!`
    );
    window.open(`mailto:?subject=${subject}&body=${body}`, '_blank');
  };

  return (
    <div className="space-y-6 font-sans">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Receipts & Invoice History</h1>
        <p className="text-sm text-slate-500">Query previous transactions, export PDFs, or print thermal formats for active sales.</p>
      </div>

      {/* Query Search / Controls */}
      <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm flex flex-col md:flex-row gap-4 items-center justify-between">
        <div className="relative flex-1 w-full">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
          <input
            type="text"
            placeholder="Search by Invoice number, customer phone, or name..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-slate-50/50"
          />
        </div>

        <div className="flex gap-2 w-full md:w-auto">
          <button
            onClick={() => setDateRange('all')}
            className={`flex-1 md:flex-initial px-4 py-2 text-xs font-bold rounded-lg border transition-all ${dateRange === 'all' ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}
          >
            All
          </button>
          <button
            onClick={() => setDateRange('today')}
            className={`flex-1 md:flex-initial px-4 py-2 text-xs font-bold rounded-lg border transition-all ${dateRange === 'today' ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}
          >
            Today
          </button>
          <button
            onClick={() => setDateRange('week')}
            className={`flex-1 md:flex-initial px-4 py-2 text-xs font-bold rounded-lg border transition-all ${dateRange === 'week' ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}
          >
            Last 7 Days
          </button>
          <button
            onClick={() => setDateRange('month')}
            className={`flex-1 md:flex-initial px-4 py-2 text-xs font-bold rounded-lg border transition-all ${dateRange === 'month' ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}
          >
            This Month
          </button>
        </div>
      </div>

      {banner && (
        <div className={`flex items-start justify-between gap-3 p-3.5 rounded-xl border-l-4 text-sm ${
          banner.kind === 'ok'
            ? 'bg-emerald-50 border-emerald-500 text-emerald-800'
            : 'bg-red-50 border-red-500 text-red-800'
        }`}>
          <span className="flex items-center gap-2 font-semibold">
            {banner.kind === 'ok' ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
            {banner.text}
          </span>
          <button onClick={() => setBanner(null)} className="opacity-60 hover:opacity-100 font-bold">✕</button>
        </div>
      )}

      {/* Invoice Table list */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
        <table className="w-full text-left text-sm text-slate-600">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-100 text-slate-400 text-xs font-bold uppercase tracking-wider">
              <th className="px-6 py-3.5">Invoice Number</th>
              <th className="px-6 py-3.5">Date / Time</th>
              <th className="px-6 py-3.5">Customer details</th>
              <th className="px-6 py-3.5">Bill Total</th>
              <th className="px-6 py-3.5 text-center">Type</th>
              <th className="px-6 py-3.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr>
                <td colSpan={6} className="text-center py-12">
                  <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-indigo-600 mx-auto"></div>
                </td>
              </tr>
            ) : filteredInvoices.length === 0 ? (
              <tr>
                <td colSpan={6} className="text-center py-12 text-slate-400">
                  No invoices found matching current filters.
                </td>
              </tr>
            ) : (
              filteredInvoices.map((inv) => (
                <tr key={inv.id} className="hover:bg-slate-50/50 transition-all">
                  <td className="px-6 py-4 font-bold text-slate-900 tracking-tight">{inv.invoiceNumber}</td>
                  <td className="px-6 py-4 text-xs text-slate-500">
                    <span className="flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5 text-slate-400" />
                      <span>{new Date(inv.createdAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</span>
                    </span>
                  </td>
                  <td className="px-6 py-4">
                    {inv.customerNumber ? (
                      <div>
                        <p className="text-sm font-semibold text-slate-800">{inv.customerName || 'Walk-in Customer'}</p>
                        <p className="text-[10px] text-slate-500 flex items-center gap-0.5 mt-0.5">
                          <Phone className="w-3 h-3 text-slate-400" />
                          <span>{inv.customerNumber}</span>
                        </p>
                      </div>
                    ) : (
                      <span className="text-xs text-slate-400 font-medium">Walk-in</span>
                    )}
                  </td>
                  <td className="px-6 py-4 font-bold text-slate-900">₹{inv.total.toLocaleString('en-IN')}</td>
                  <td className="px-6 py-4 text-center">
                    <span className={`px-2.5 py-0.5 text-[10px] font-bold rounded-full uppercase ${inv.isEstimate ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'}`}>
                      {inv.isEstimate ? 'Estimate' : 'Invoice'}
                    </span>
                  </td>
                  <td className="px-6 py-4">
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        onClick={() => setSelectedInvoice(inv)}
                        title="Open receipt — print, PDF or share"
                        className="flex items-center gap-1 px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 border border-indigo-100 text-indigo-600 rounded-xl text-xs font-semibold"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Open</span>
                      </button>
                      <button
                        onClick={() => openEdit(inv)}
                        title="Edit customer details & notes"
                        aria-label={`Edit ${inv.invoiceNumber}`}
                        className="p-2 rounded-xl border border-slate-200 text-slate-500 hover:bg-amber-50 hover:text-amber-600 hover:border-amber-200 transition-all"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => openDelete(inv)}
                        title="Delete this bill"
                        aria-label={`Delete ${inv.invoiceNumber}`}
                        className="p-2 rounded-xl border border-slate-200 text-slate-500 hover:bg-red-50 hover:text-red-600 hover:border-red-200 transition-all"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Edit bill modal */}
      {editInvoice && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full border border-slate-100 overflow-hidden">
            <div className="bg-slate-900 p-5 text-white">
              <h3 className="text-lg font-bold flex items-center gap-2">
                <Pencil className="w-5 h-5 text-amber-400" />
                <span>Edit Bill</span>
              </h3>
              <p className="text-xs text-slate-300 mt-1">{editInvoice.invoiceNumber}</p>
            </div>

            <form onSubmit={handleEditSave} className="p-6 space-y-4 text-xs">
              {editError && (
                <div className="bg-red-50 text-red-700 p-2.5 rounded-lg border-l-4 border-red-500">{editError}</div>
              )}

              <div>
                <label className="block font-semibold text-slate-600 uppercase">Customer Name</label>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  placeholder="Walk-in Customer"
                  className="mt-1 block w-full px-3 py-2 border rounded-xl text-sm text-slate-900 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-600 uppercase">Customer Phone</label>
                <input
                  type="text"
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  placeholder="10-digit number"
                  className="mt-1 block w-full px-3 py-2 border rounded-xl text-sm text-slate-900 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-600 uppercase">Notes / Terms</label>
                <textarea
                  rows={3}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="mt-1 block w-full px-3 py-2 border rounded-xl text-sm text-slate-900 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                />
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-[11px] text-slate-600 leading-relaxed">
                <span className="font-bold text-slate-800 block mb-0.5">Items and amounts can't be edited</span>
                They are tied to stock that already moved and to totals already added to the customer's
                history. To change what was sold, delete this bill (returning the stock) and bill it again.
              </div>

              <div className="pt-2 border-t border-slate-100 flex justify-end gap-2 text-sm">
                <button
                  type="button"
                  onClick={() => setEditInvoice(null)}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editSaving}
                  className="px-4 py-2 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 font-semibold disabled:opacity-60"
                >
                  {editSaving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete bill modal */}
      {deleteTarget && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full border border-slate-100 overflow-hidden">
            <div className="bg-red-600 p-5 text-white">
              <h3 className="text-lg font-bold flex items-center gap-2">
                <Trash2 className="w-5 h-5" />
                <span>Delete {deleteTarget.isEstimate ? 'Estimate' : 'Bill'}</span>
              </h3>
              <p className="text-xs text-red-100 mt-1">
                {deleteTarget.invoiceNumber} · ₹{deleteTarget.total.toLocaleString('en-IN')}
              </p>
            </div>

            <div className="p-6 space-y-4 text-xs">
              {deleteError && (
                <div className="bg-red-50 text-red-700 p-2.5 rounded-lg border-l-4 border-red-500">{deleteError}</div>
              )}

              <div className="bg-red-50 border border-red-100 rounded-xl p-3.5 text-red-800 leading-relaxed">
                <span className="font-bold flex items-center gap-1.5 mb-1">
                  <AlertTriangle className="w-4 h-4" /> This cannot be undone.
                </span>
                The bill will be permanently removed from your records and will no longer appear in
                sales reports.
              </div>

              {!deleteTarget.isEstimate && (
                <>
                  <label className="flex items-start gap-2.5 p-3 bg-slate-50 border border-slate-200 rounded-xl cursor-pointer">
                    <input
                      type="checkbox"
                      checked={restoreStock}
                      onChange={(e) => setRestoreStock(e.target.checked)}
                      className="mt-0.5 rounded border-slate-300 text-indigo-600"
                    />
                    <span className="text-slate-700">
                      <span className="font-bold block">Return items to inventory</span>
                      Adds {deleteTarget.lineItems.reduce((n, i) => n + i.qty, 0)} unit(s) back to stock.
                      Leave this on for a cancelled or wrongly-billed sale.
                    </span>
                  </label>

                  {deleteTarget.customerNumber && (
                    <p className="text-[11px] text-slate-500">
                      The customer's spend, visit count and loyalty points for this bill will also be rolled back.
                    </p>
                  )}
                </>
              )}

              <div className="pt-2 border-t border-slate-100 flex justify-end gap-2 text-sm">
                <button
                  type="button"
                  onClick={() => setDeleteTarget(null)}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 font-medium"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleDelete}
                  disabled={deleting}
                  className="px-4 py-2 rounded-lg bg-red-600 text-white hover:bg-red-700 font-semibold disabled:opacity-60"
                >
                  {deleting ? 'Deleting...' : 'Delete Forever'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Invoice Detail Modal Overlay */}
      {selectedInvoice && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4 z-50 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-xl max-w-4xl w-full border border-slate-100 overflow-hidden flex flex-col my-8">
            <div className="bg-slate-900 p-5 text-white flex justify-between items-center">
              <div>
                <h3 className="text-lg font-bold">Billing Receipt</h3>
                <p className="text-xs text-slate-300">Invoice {selectedInvoice.invoiceNumber} details & sharing options</p>
              </div>
              <button onClick={() => setSelectedInvoice(null)} className="text-slate-400 hover:text-white">✕</button>
            </div>

            {/* Print Selection Layout bar */}
            <div className="bg-slate-50 p-3 border-b border-slate-100 flex items-center justify-between gap-4 text-xs">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-slate-500">Print Formatter:</span>
                <div className="flex bg-white rounded-lg border overflow-hidden">
                  <button
                    onClick={() => setPrintLayout('a4')}
                    className={`px-3 py-1.5 font-bold ${printLayout === 'a4' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-50'}`}
                  >
                    A4 Page
                  </button>
                  <button
                    onClick={() => setPrintLayout('thermal80')}
                    className={`px-3 py-1.5 font-bold ${printLayout === 'thermal80' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-50'}`}
                  >
                    80mm Thermal
                  </button>
                  <button
                    onClick={() => setPrintLayout('thermal58')}
                    className={`px-3 py-1.5 font-bold ${printLayout === 'thermal58' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-50'}`}
                  >
                    58mm Thermal
                  </button>
                </div>
              </div>

              <div className="flex gap-2">
                <button
                  onClick={handleDownloadPDF}
                  className="flex items-center gap-1 bg-white border border-slate-200 text-slate-700 px-3 py-1.5 rounded-lg font-bold hover:bg-slate-50"
                >
                  <Download className="w-3.5 h-3.5 text-indigo-600" />
                  <span>PDF ({printLayout === 'a4' ? 'A4' : printLayout === 'thermal80' ? '80mm' : '58mm'})</span>
                </button>
                <button
                  onClick={() => openEdit(selectedInvoice)}
                  className="flex items-center gap-1 bg-white border border-slate-200 text-slate-700 px-3 py-1.5 rounded-lg font-bold hover:bg-amber-50 hover:text-amber-700 hover:border-amber-200"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Edit</span>
                </button>
                <button
                  onClick={() => openDelete(selectedInvoice)}
                  className="flex items-center gap-1 bg-white border border-slate-200 text-slate-700 px-3 py-1.5 rounded-lg font-bold hover:bg-red-50 hover:text-red-700 hover:border-red-200"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete</span>
                </button>
              </div>
            </div>

            {/* Live preview — same markup and CSS the printer receives */}
            <div className="p-6 overflow-y-auto max-h-[440px] bg-slate-100">
              <div
                className={`bg-white mx-auto shadow-sm ${
                  printLayout === 'a4' ? 'p-8 max-w-[210mm]' : 'p-3 w-fit'
                }`}
                dangerouslySetInnerHTML={{ __html: renderInvoiceHTML(selectedInvoice, settings, printLayout) }}
              />
            </div>

            {/* Modal actions / sharing bar */}
            <div className="bg-slate-900 p-4 border-t border-slate-800 flex flex-wrap gap-2 justify-between items-center text-xs">
              <span className="text-slate-400 font-medium">Quick share options:</span>
              <div className="flex gap-2">
                <button
                  onClick={handleShareWhatsApp}
                  disabled={!selectedInvoice.customerNumber}
                  className="flex items-center gap-1 bg-emerald-600 text-white px-3 py-2 rounded-xl font-bold hover:bg-emerald-500 disabled:opacity-40 transition-all"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>WhatsApp Broadcast</span>
                </button>
                <button
                  onClick={handleShareEmail}
                  className="flex items-center gap-1 bg-white text-slate-800 px-3 py-2 rounded-xl font-bold hover:bg-slate-100 transition-all"
                >
                  <Mail className="w-3.5 h-3.5 text-indigo-600" />
                  <span>Email Invoice</span>
                </button>
                <button
                  onClick={handlePrintHTML}
                  className="flex items-center gap-1.5 bg-indigo-600 text-white px-4 py-2 rounded-xl font-bold hover:bg-indigo-500 active:scale-95 transition-all"
                >
                  <Printer className="w-4 h-4" />
                  <span>Print {printLayout === 'a4' ? 'A4' : printLayout === 'thermal80' ? '80mm' : '58mm'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
