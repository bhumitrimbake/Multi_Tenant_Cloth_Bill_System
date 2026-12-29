import React, { useState, useEffect, useRef } from 'react';
import { getSKUs, addOrIncrementSKU, adjustStock, bulkImportSKUs, getTenantSettings } from '../parseService';
import { SKU, TenantSettings } from '../types';
import { QRCodeSVG } from 'qrcode.react';
import { 
  Plus, 
  Search, 
  QrCode, 
  Upload, 
  Download, 
  TrendingDown, 
  Sparkles, 
  Printer, 
  RefreshCw,
  Sliders,
  AlertCircle
} from 'lucide-react';

interface InventoryProps {
  tenantId: string;
}

export default function Inventory({ tenantId }: InventoryProps) {
  const [skus, setSkus] = useState<SKU[]>([]);
  const [settings, setSettings] = useState<TenantSettings | null>(null);
  const [loading, setLoading] = useState(true);

  // Form State
  const [category, setCategory] = useState('');
  const [price, setPrice] = useState('');
  const [initialQty, setInitialQty] = useState('');
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Bulk Import
  const [showImport, setShowImport] = useState(false);
  const [importText, setImportText] = useState('');
  const [importError, setImportError] = useState('');

  // Search
  const [searchTerm, setSearchTerm] = useState('');

  // QR Print Sheet
  const [printSku, setPrintSku] = useState<SKU | null>(null);
  const [printCopies, setPrintCopies] = useState(12);

  const printAreaRef = useRef<HTMLDivElement>(null);

  const fetchInventory = async () => {
    try {
      const [list, setObj] = await Promise.all([
        getSKUs(tenantId),
        getTenantSettings(tenantId)
      ]);
      setSkus(list);
      setSettings(setObj);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchInventory();
  }, [tenantId]);

  const handleAddSku = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    const p = parseFloat(price);
    const q = parseInt(initialQty || '0', 10);

    if (!category.trim() || isNaN(p) || p <= 0 || isNaN(q) || q < 0) {
      setError('Please fill all fields with valid numbers.');
      return;
    }

    setAdding(true);
    try {
      const saved = await addOrIncrementSKU(tenantId, category, p, q);
      setSuccess(`SKU ${saved.skuCode} generated / stock added successfully!`);
      setCategory('');
      setPrice('');
      setInitialQty('');
      fetchInventory();
    } catch (err: any) {
      setError(err.message || 'Failed to add SKU.');
    } finally {
      setAdding(false);
    }
  };

  const handleAdjust = async (skuId: string, delta: number) => {
    try {
      await adjustStock(skuId, delta);
      setSkus(prev => prev.map(s => s.id === skuId ? { ...s, stockQty: Math.max(0, s.stockQty + delta) } : s));
    } catch (e) {
      alert("Failed to adjust stock.");
    }
  };

  const handleBulkImport = async () => {
    setImportError('');
    if (!importText.trim()) {
      setImportError('Please enter some data.');
      return;
    }

    const lines = importText.split('\n');
    const parsed: Array<{ category: string, price: number, stockQty: number }> = [];

    // format: category, price, stockQty
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;
      const parts = line.split(',');
      if (parts.length < 3) {
        setImportError(`Line ${i + 1} has insufficient columns. Must be Category, Price, StockQty`);
        return;
      }
      const cat = parts[0].trim();
      const pr = parseFloat(parts[1]);
      const st = parseInt(parts[2], 10);

      if (!cat || isNaN(pr) || isNaN(st)) {
        setImportError(`Line ${i + 1} contains invalid values: "${line}"`);
        return;
      }
      parsed.push({ category: cat, price: pr, stockQty: st });
    }

    try {
      const count = await bulkImportSKUs(tenantId, parsed);
      setSuccess(`Successfully imported ${count} items.`);
      setShowImport(false);
      setImportText('');
      fetchInventory();
    } catch (e) {
      setImportError('Bulk operation failed.');
    }
  };

  const handlePrintQRSheet = () => {
    const printContent = printAreaRef.current?.innerHTML;
    const win = window.open('', '', 'height=600,width=800');
    if (win) {
      win.document.write('<html><head><title>Print QR Sheet</title>');
      win.document.write('<style>');
      win.document.write('body { font-family: sans-serif; margin: 40px; }');
      win.document.write('.qr-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 20px; }');
      win.document.write('.qr-card { border: 1px dashed #ccc; padding: 15px; text-align: center; border-radius: 8px; }');
      win.document.write('.qr-label { font-size: 11px; font-weight: bold; margin-top: 8px; font-family: monospace; }');
      win.document.write('.qr-sub { font-size: 10px; color: #666; }');
      win.document.write('@media print { body { margin: 20px; } }');
      win.document.write('</style></head><body>');
      win.document.write('<h2 style="text-align:center; margin-bottom: 30px;">SKU QR Label Sheet</h2>');
      win.document.write(printContent || '');
      win.document.write('</body></html>');
      win.document.close();
      win.focus();
      setTimeout(() => {
        win.print();
      }, 500);
    }
  };

  const filteredSkus = skus.filter(s => 
    s.skuCode.toLowerCase().includes(searchTerm.toLowerCase()) ||
    s.category.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div className="space-y-6 font-sans">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Clothing Inventory & QR codes</h1>
          <p className="text-sm text-slate-500">Clothing inventory is grouped by category & price bucket. Each bucket has one unique QR tag.</p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => setShowImport(true)}
            className="flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold border border-slate-200 bg-white hover:bg-slate-50 rounded-xl shadow-sm text-slate-700 transition-all"
          >
            <Upload className="w-4 h-4 text-indigo-600" />
            <span>CSV Import</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* SKU Add Panel */}
        <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm h-fit">
          <h3 className="font-bold text-slate-800 text-lg mb-4 flex items-center gap-1.5">
            <Plus className="w-5 h-5 text-indigo-600" />
            <span>Generate New SKU</span>
          </h3>

          <form onSubmit={handleAddSku} className="space-y-4">
            {error && (
              <div className="bg-red-50 text-red-700 text-xs p-3 rounded-lg border-l-4 border-red-500">
                {error}
              </div>
            )}
            {success && (
              <div className="bg-emerald-50 text-emerald-700 text-xs p-3 rounded-lg border-l-4 border-emerald-500">
                {success}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wider">Category (Free Text)</label>
              <input
                type="text"
                required
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="e.g. Shirt, Jeans, Kurti, Saree"
                className="mt-1 block w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wider">Price (₹)</label>
              <input
                type="number"
                required
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="e.g. 350"
                className="mt-1 block w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wider">Initial Stock Qty</label>
              <input
                type="number"
                required
                value={initialQty}
                onChange={(e) => setInitialQty(e.target.value)}
                placeholder="e.g. 50"
                className="mt-1 block w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="bg-indigo-50/50 p-3 rounded-xl border border-indigo-100 text-xs text-indigo-700">
              <span className="font-bold flex items-center gap-1 mb-1">
                <Sparkles className="w-3.5 h-3.5" /> Auto-Generated Format:
              </span>
              If Category is "Shirt" and Price is 350, the generated tag will be <span className="font-semibold text-indigo-900">SHIRT350</span>. If already exists, the quantity increments automatically.
            </div>

            <button
              type="submit"
              disabled={adding}
              className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-xl text-sm transition-all"
            >
              {adding ? 'Generating...' : 'Create SKU Tag'}
            </button>
          </form>
        </div>

        {/* SKU List Table */}
        <div className="lg:col-span-2 bg-white p-5 rounded-2xl border border-slate-100 shadow-sm flex flex-col">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 mb-4">
            <h3 className="font-bold text-slate-800 text-lg">Active Stock Codes</h3>
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
              <input
                type="text"
                placeholder="Search category or SKU code..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 bg-slate-50 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          <div className="overflow-x-auto border border-slate-100 rounded-xl">
            <table className="w-full text-left text-sm text-slate-600 border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-100 text-slate-400 text-xs font-semibold uppercase tracking-wider">
                  <th className="px-4 py-3">SKU Code</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Price</th>
                  <th className="px-4 py-3 text-center">Stock</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={5} className="text-center py-8">
                      <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-indigo-600 mx-auto"></div>
                    </td>
                  </tr>
                ) : filteredSkus.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="text-center py-8 text-slate-400 text-xs">
                      No stock items found matching your search.
                    </td>
                  </tr>
                ) : (
                  filteredSkus.map((sku) => {
                    const isLow = settings && sku.stockQty <= settings.lowStockThreshold;
                    return (
                      <tr key={sku.id} className="hover:bg-slate-50/50 transition-colors">
                        <td className="px-4 py-3.5 font-bold text-slate-900 tracking-tight">{sku.skuCode}</td>
                        <td className="px-4 py-3.5">{sku.category}</td>
                        <td className="px-4 py-3.5 font-semibold text-slate-800">₹{sku.price}</td>
                        <td className="px-4 py-3.5">
                          <div className="flex items-center justify-center gap-2">
                            <button
                              onClick={() => handleAdjust(sku.id, -1)}
                              className="h-6 w-6 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center font-bold"
                            >
                              -
                            </button>
                            <span className={`font-bold min-w-10 text-center ${isLow ? 'text-amber-600' : 'text-slate-800'}`}>
                              {sku.stockQty}
                            </span>
                            <button
                              onClick={() => handleAdjust(sku.id, 1)}
                              className="h-6 w-6 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center font-bold"
                            >
                              +
                            </button>
                          </div>
                          {isLow && (
                            <span className="text-[9px] text-amber-600 block text-center font-bold mt-0.5">Low Stock</span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          <button
                            onClick={() => setPrintSku(sku)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold bg-indigo-50 text-indigo-600 border border-indigo-100 hover:bg-indigo-100 rounded-lg transition-all"
                          >
                            <QrCode className="w-3.5 h-3.5" />
                            <span>QR Label</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Bulk CSV Import Modal */}
      {showImport && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl shadow-xl max-w-lg w-full border border-slate-100 overflow-hidden">
            <div className="bg-slate-900 p-5 text-white flex justify-between items-center">
              <div className="flex items-center gap-2">
                <Upload className="w-5 h-5 text-indigo-400" />
                <h3 className="text-lg font-bold">Bulk CSV Stock Import</h3>
              </div>
              <button onClick={() => setShowImport(false)} className="text-slate-400 hover:text-white">✕</button>
            </div>

            <div className="p-6 space-y-4">
              <p className="text-xs text-slate-500">
                Paste comma-separated rows. Formats: <span className="font-semibold text-slate-700">Category, Price, StockQuantity</span>
              </p>
              
              <div className="bg-slate-50 p-3 rounded-lg border text-[11px] font-mono text-slate-600 space-y-1">
                <div className="font-bold text-slate-700 border-b pb-1 mb-1">Example Template Format:</div>
                <div>Shirt, 350, 40</div>
                <div>Jeans, 799, 15</div>
                <div>Kurti, 499, 25</div>
              </div>

              {importError && (
                <div className="bg-red-50 border-l-4 border-red-500 text-red-700 text-xs p-3 rounded-r-lg">
                  {importError}
                </div>
              )}

              <textarea
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                placeholder="Shirt, 350, 40&#10;Jeans, 799, 15"
                rows={6}
                className="w-full p-3 font-mono text-xs border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />

              <div className="flex justify-end gap-2 text-sm pt-2">
                <button
                  onClick={() => setShowImport(false)}
                  className="px-4 py-2 border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  onClick={handleBulkImport}
                  className="px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 font-semibold"
                >
                  Process Import
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Print QR Code Sheet Modal */}
      {printSku && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl shadow-xl max-w-2xl w-full border border-slate-100 overflow-hidden">
            <div className="bg-indigo-900 p-5 text-white flex justify-between items-center">
              <div>
                <h3 className="text-lg font-bold">Print Tag Labels</h3>
                <p className="text-xs text-indigo-200 mt-0.5">Print QR stickers for category {printSku.category} at ₹{printSku.price}</p>
              </div>
              <button onClick={() => setPrintSku(null)} className="text-indigo-200 hover:text-white">✕</button>
            </div>

            <div className="p-6 space-y-6">
              <div className="flex items-center gap-4 border-b border-slate-100 pb-4">
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase">Number of label copies</label>
                  <select
                    value={printCopies}
                    onChange={(e) => setPrintCopies(Number(e.target.value))}
                    className="mt-1 block w-28 border border-slate-200 rounded-lg p-2 text-sm text-slate-900"
                  >
                    <option value={4}>4 Labels</option>
                    <option value={8}>8 Labels</option>
                    <option value={12}>12 Labels</option>
                    <option value={24}>24 Labels</option>
                    <option value={36}>36 Labels</option>
                    <option value={48}>48 Labels</option>
                  </select>
                </div>
                <div className="pt-4 text-xs text-slate-500">
                  Multiple labels are printed in a clean grids sheet to stick on individual hangers/tags.
                </div>
              </div>

              {/* Live Preview of the Sheet */}
              <div className="border border-dashed border-slate-200 p-4 rounded-xl max-h-60 overflow-y-auto bg-slate-50">
                <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wide mb-3">Sheet Layout Preview</h4>
                <div ref={printAreaRef} className="qr-grid">
                  {Array.from({ length: printCopies }).map((_, idx) => (
                    <div key={idx} className="qr-card">
                      <div className="flex justify-center">
                        <QRCodeSVG value={printSku.skuCode} size={65} level="M" />
                      </div>
                      <div className="qr-label">{printSku.skuCode}</div>
                      <div className="qr-sub">MRP: ₹{printSku.price}</div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2 text-sm">
                <button
                  onClick={() => setPrintSku(null)}
                  className="px-4 py-2 border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50"
                >
                  Close
                </button>
                <button
                  onClick={handlePrintQRSheet}
                  className="px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 font-semibold flex items-center gap-1.5"
                >
                  <Printer className="w-4 h-4" />
                  <span>Send to Printer</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
