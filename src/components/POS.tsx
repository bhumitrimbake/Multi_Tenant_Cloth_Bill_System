import React, { useState, useEffect, useRef } from 'react';
import { getSKUs, getTenantSettings, createInvoice, getCustomers } from '../parseService';
import { SKU, TenantSettings, LineItem, Customer, User, Invoice } from '../types';
import { Html5QrcodeScanner } from 'html5-qrcode';
import { 
  Plus, 
  Minus, 
  Trash2, 
  Camera, 
  Search, 
  UserPlus, 
  Calculator, 
  BadgePercent, 
  FileCheck,
  Receipt,
  Sparkles,
  CreditCard,
  CircleCheck,
  Wallet,
  AlertCircle
} from 'lucide-react';

interface POSProps {
  tenantId: string;
  currentUser: User;
  onInvoiceCreated: (invoice: Invoice) => void;
}

export default function POS({ tenantId, currentUser, onInvoiceCreated }: POSProps) {
  const [skus, setSkus] = useState<SKU[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [settings, setSettings] = useState<TenantSettings | null>(null);
  const [loading, setLoading] = useState(true);

  // Cart State
  const [cart, setCart] = useState<Array<LineItem & { skuId: string, maxStock: number }>>([]);
  const [discount, setDiscount] = useState('0');
  const [discountType, setDiscountType] = useState<'flat' | 'percent'>('flat');
  const [orderNotes, setOrderNotes] = useState('');
  
  // Estimate mode
  const [isEstimate, setIsEstimate] = useState(false);

  // Scan input (USB keyboard barcode scanner)
  const [scanInput, setScanInput] = useState('');
  const scanInputRef = useRef<HTMLInputElement>(null);

  // Search SKU manually
  const [skuSearchQuery, setSkuSearchQuery] = useState('');
  const [showManualSkuList, setShowManualSkuList] = useState(false);

  // Customer state
  const [phoneInput, setPhoneInput] = useState('');
  const [nameInput, setNameInput] = useState('');
  const [activeCustomer, setActiveCustomer] = useState<Customer | null>(null);
  const [loyaltyPointsToRedeem, setLoyaltyPointsToRedeem] = useState(0);

  // Split payment amounts
  const [cashPay, setCashPay] = useState('');
  const [upiPay, setUpiPay] = useState('');
  const [cardPay, setCardPay] = useState('');
  const [useUdhar, setUseUdhar] = useState(false);

  // Webcam QR scanner
  const [showCamera, setShowCamera] = useState(false);
  const scannerRef = useRef<Html5QrcodeScanner | null>(null);

  const [checkoutError, setCheckoutError] = useState('');
  const [checkoutLoading, setCheckoutLoading] = useState(false);

  // Auto focus scan input on mount and after cart updates
  useEffect(() => {
    scanInputRef.current?.focus();
  }, [cart]);

  const loadData = async () => {
    try {
      const [skuList, setObj, custList] = await Promise.all([
        getSKUs(tenantId),
        getTenantSettings(tenantId),
        getCustomers(tenantId)
      ]);
      setSkus(skuList);
      setSettings(setObj);
      setCustomers(custList);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [tenantId]);

  // Handle USB scanner inputs
  const handleScanSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const code = scanInput.trim().toUpperCase();
    if (code) {
      addSkuToCartByCode(code);
    }
    setScanInput('');
  };

  const addSkuToCartByCode = (skuCode: string) => {
    const sku = skus.find(s => s.skuCode.toUpperCase() === skuCode.toUpperCase());
    if (sku) {
      if (sku.stockQty <= 0 && !isEstimate) {
        alert(`SKU ${skuCode} is currently out of stock!`);
        return;
      }
      addSkuToCart(sku);
    } else {
      alert(`SKU Tag ${skuCode} not found in inventory.`);
    }
  };

  const addSkuToCart = (sku: SKU) => {
    setCart(prev => {
      const existingIdx = prev.findIndex(item => item.skuCode === sku.skuCode);
      if (existingIdx !== -1) {
        const item = prev[existingIdx];
        if (item.qty >= sku.stockQty && !isEstimate) {
          alert(`Cannot exceed available stock of ${sku.stockQty} items.`);
          return prev;
        }
        const updated = [...prev];
        updated[existingIdx] = { ...item, qty: item.qty + 1 };
        return updated;
      } else {
        return [...prev, {
          skuCode: sku.skuCode,
          skuId: sku.id,
          category: sku.category,
          price: sku.price,
          qty: 1,
          maxStock: sku.stockQty,
          note: ''
        }];
      }
    });
  };

  // Customer Phone Lookup
  const handlePhoneChange = (val: string) => {
    setPhoneInput(val);
    const existing = customers.find(c => c.phoneNumber === val.trim());
    if (existing) {
      setActiveCustomer(existing);
      setNameInput(existing.name);
    } else {
      setActiveCustomer(null);
      setNameInput('');
      setLoyaltyPointsToRedeem(0);
    }
  };

  // Webcam Scanner setup
  useEffect(() => {
    if (showCamera) {
      setTimeout(() => {
        const scanner = new Html5QrcodeScanner(
          'qr-scanner-widget',
          { fps: 15, qrbox: { width: 250, height: 250 } },
          /* verbose= */ false
        );
        scanner.render(
          (decodedText) => {
            addSkuToCartByCode(decodedText.trim().toUpperCase());
            setShowCamera(false);
            scanner.clear();
          },
          (err) => {
            // ignore scanning errors
          }
        );
        scannerRef.current = scanner;
      }, 300);
    } else {
      if (scannerRef.current) {
        scannerRef.current.clear().catch(e => console.log(e));
        scannerRef.current = null;
      }
    }
    return () => {
      if (scannerRef.current) {
        scannerRef.current.clear().catch(e => console.log(e));
      }
    };
  }, [showCamera]);

  // Cart Calculations
  const subtotal = cart.reduce((sum, item) => sum + (item.price * item.qty), 0);
  
  // Calculate discount
  const discValue = parseFloat(discount) || 0;
  const calculatedDiscount = discountType === 'flat' 
    ? discValue 
    : Math.round((subtotal * discValue) / 100);

  // Loyalty point redeem (₹1 per point default redeem rate)
  const loyaltyRedeemAmount = loyaltyPointsToRedeem;

  // GST Calculation (if enabled in settings)
  let gstAmount = 0;
  if (settings?.enableGST) {
    const activeRate = settings.gstRate || 0;
    // GST is included in the subtotal, split it out
    // GST = Price - (Price / (1 + Rate/100))
    const totalBeforeDisc = subtotal - calculatedDiscount - loyaltyRedeemAmount;
    gstAmount = Math.round(totalBeforeDisc - (totalBeforeDisc / (1 + activeRate / 100)));
  }

  const finalTotal = Math.max(0, subtotal - calculatedDiscount - loyaltyRedeemAmount);

  // Split payment updates
  const cashAmount = parseFloat(cashPay) || 0;
  const upiAmount = parseFloat(upiPay) || 0;
  const cardAmount = parseFloat(cardPay) || 0;
  const paidTotal = cashAmount + upiAmount + cardAmount;
  const unpaidBalance = Math.max(0, finalTotal - paidTotal);

  // Auto fill payment to full cash/upi if only single field is typed
  const autoFillPayment = (method: 'cash' | 'upi' | 'card') => {
    if (method === 'cash') {
      setCashPay(finalTotal.toString());
      setUpiPay('');
      setCardPay('');
    } else if (method === 'upi') {
      setUpiPay(finalTotal.toString());
      setCashPay('');
      setCardPay('');
    } else if (method === 'card') {
      setCardPay(finalTotal.toString());
      setCashPay('');
      setUpiPay('');
    }
  };

  const handleCheckout = async () => {
    setCheckoutError('');

    // Enforce TenantSettings mandatory checks
    if (settings?.mandatoryCustomerName && !nameInput.trim()) {
      setCheckoutError('Customer Name is required per store settings.');
      return;
    }
    if (settings?.mandatoryCustomerNumber && !phoneInput.trim()) {
      setCheckoutError('Customer Phone Number is required per store settings.');
      return;
    }
    if (settings?.mandatoryNotes && !orderNotes.trim()) {
      setCheckoutError('Order Notes are required per store settings.');
      return;
    }

    if (cart.length === 0) {
      setCheckoutError('Cart is empty.');
      return;
    }

    // Validate payment matching if not using Udhar
    if (unpaidBalance > 0 && !useUdhar) {
      setCheckoutError(`Pending balance ₹${unpaidBalance}. Please complete split payment fields or toggle Credit Ledger (Udhar) to charge it.`);
      return;
    }

    if (unpaidBalance > 0 && useUdhar && !phoneInput.trim()) {
      setCheckoutError('A phone number is required to save balance to Credit Ledger (Udhar).');
      return;
    }

    setCheckoutLoading(true);

    try {
      // Build payments matrix
      const payments = [
        { method: 'cash' as const, amount: cashAmount },
        { method: 'upi' as const, amount: upiAmount },
        { method: 'card' as const, amount: cardAmount }
      ].filter(p => p.amount > 0);

      // Charge Udhar ledger if any remaining unpaidBalance
      const udharToCharge = useUdhar ? unpaidBalance : 0;

      const invoicePayload = {
        lineItems: cart.map(item => ({
          skuCode: item.skuCode,
          category: item.category,
          price: item.price,
          qty: item.qty,
          note: item.note
        })),
        customerName: nameInput.trim() || undefined,
        customerNumber: phoneInput.trim() || undefined,
        notes: orderNotes.trim() || undefined,
        subtotal,
        discount: calculatedDiscount + loyaltyRedeemAmount,
        total: finalTotal,
        gstAmount: settings?.enableGST ? gstAmount : undefined,
        payments,
        staffUserId: currentUser.id,
        staffUserName: currentUser.fullName,
        isEstimate,
        useLoyaltyPoints: loyaltyPointsToRedeem > 0 ? loyaltyPointsToRedeem : undefined,
        addToUdhar: udharToCharge > 0 ? udharToCharge : undefined
      };

      const result = await createInvoice(tenantId, invoicePayload);
      onInvoiceCreated(result);
      
      // Clear Cart
      setCart([]);
      setDiscount('0');
      setOrderNotes('');
      setPhoneInput('');
      setNameInput('');
      setActiveCustomer(null);
      setLoyaltyPointsToRedeem(0);
      setCashPay('');
      setUpiPay('');
      setCardPay('');
      setUseUdhar(false);
      setIsEstimate(false);
      
      // Refresh list
      loadData();
    } catch (err: any) {
      setCheckoutError(err.message || 'Checkout failed.');
    } finally {
      setCheckoutLoading(false);
    }
  };

  const updateLineQty = (skuCode: string, delta: number) => {
    setCart(prev => prev.map(item => {
      if (item.skuCode === skuCode) {
        const newQty = item.qty + delta;
        if (newQty <= 0) return null;
        if (newQty > item.maxStock && !isEstimate) {
          alert(`Cannot exceed stock limit of ${item.maxStock}.`);
          return item;
        }
        return { ...item, qty: newQty };
      }
      return item;
    }).filter(Boolean) as any);
  };

  const updateLineNote = (skuCode: string, note: string) => {
    setCart(prev => prev.map(item => item.skuCode === skuCode ? { ...item, note } : item));
  };

  const removeLineItem = (skuCode: string) => {
    setCart(prev => prev.filter(item => item.skuCode !== skuCode));
  };

  const manualSkuResults = skus.filter(s => 
    s.skuCode.toLowerCase().includes(skuSearchQuery.toLowerCase()) ||
    s.category.toLowerCase().includes(skuSearchQuery.toLowerCase())
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 font-sans">
      
      {/* LEFT 2 COLUMNS: Active Cart & Scanner & Manual SKU Lookup */}
      <div className="lg:col-span-2 space-y-6">
        
        {/* Scanning & Controls Panel */}
        <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm flex flex-col md:flex-row gap-4 items-center justify-between">
          <div className="flex-1 w-full">
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider block mb-1">Scan Tag / SKU Code</span>
            <form onSubmit={handleScanSubmit} className="relative flex items-center">
              <input
                ref={scanInputRef}
                type="text"
                placeholder="Scan QR or type code (e.g. SHIRT350) and hit Enter"
                value={scanInput}
                onChange={(e) => setScanInput(e.target.value)}
                className="w-full pl-3 pr-24 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 text-sm font-semibold tracking-wide text-slate-900"
              />
              <button
                type="button"
                onClick={() => setShowManualSkuList(!showManualSkuList)}
                className="absolute right-2 px-3 py-1 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-lg text-xs font-semibold flex items-center gap-1"
              >
                <Search className="w-3.5 h-3.5" />
                <span>Lookup</span>
              </button>
            </form>
          </div>

          <div className="flex gap-2 w-full md:w-auto self-end md:self-center">
            <button
              onClick={() => setShowCamera(!showCamera)}
              className="flex-1 md:flex-initial flex items-center justify-center gap-1.5 px-4 py-2.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-600 border border-indigo-100 rounded-xl font-bold text-sm transition-all"
            >
              <Camera className="w-4 h-4" />
              <span>Camera Scan</span>
            </button>

            <button
              onClick={() => setIsEstimate(!isEstimate)}
              className={`flex-1 md:flex-initial px-4 py-2.5 rounded-xl font-bold text-sm border transition-all flex items-center justify-center gap-1 ${
                isEstimate 
                  ? 'bg-amber-100 text-amber-800 border-amber-200' 
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <FileCheck className="w-4 h-4" />
              <span>{isEstimate ? "Estimate Mode" : "Real POS"}</span>
            </button>
          </div>
        </div>

        {/* Manual SKU Lookup Drawer */}
        {showManualSkuList && (
          <div className="bg-slate-50 p-4 rounded-2xl border border-slate-100 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-600 uppercase tracking-wide">Manual SKU Selector</span>
              <button onClick={() => setShowManualSkuList(false)} className="text-xs text-slate-400 hover:text-slate-600">Close</button>
            </div>
            <input
              type="text"
              placeholder="Search by category or price..."
              value={skuSearchQuery}
              onChange={(e) => setSkuSearchQuery(e.target.value)}
              className="w-full px-3 py-1.5 border border-slate-200 bg-white rounded-lg text-xs focus:outline-none"
            />
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 max-h-48 overflow-y-auto">
              {manualSkuResults.map(sku => (
                <button
                  key={sku.id}
                  onClick={() => addSkuToCart(sku)}
                  className="p-2.5 bg-white border border-slate-200 rounded-xl hover:border-indigo-500 hover:bg-indigo-50/50 text-left transition-all"
                >
                  <span className="font-bold text-slate-800 block text-xs truncate">{sku.skuCode}</span>
                  <span className="text-[10px] text-slate-500 block truncate">{sku.category}</span>
                  <span className="text-[10px] font-bold text-indigo-600 block">₹{sku.price} ({sku.stockQty} left)</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Camera scanning container */}
        {showCamera && (
          <div className="bg-slate-900 rounded-2xl p-4 overflow-hidden border border-slate-800 relative shadow-inner">
            <div className="flex justify-between items-center mb-3">
              <span className="text-xs font-bold text-indigo-400 uppercase tracking-wider flex items-center gap-1">
                <Camera className="w-4 h-4 animate-pulse" /> Live Camera Scanner Active
              </span>
              <button onClick={() => setShowCamera(false)} className="text-xs text-slate-400 hover:text-white">✕ Close</button>
            </div>
            <div id="qr-scanner-widget" className="w-full max-w-sm mx-auto overflow-hidden rounded-xl"></div>
          </div>
        )}

        {/* Cart Listing */}
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
          <div className="bg-slate-50 px-5 py-3 border-b border-slate-100 flex justify-between items-center">
            <h3 className="font-bold text-slate-800">Checkout Cart</h3>
            <span className="text-xs bg-indigo-100 text-indigo-700 font-bold px-2 py-0.5 rounded-full">
              {cart.reduce((sum, item) => sum + item.qty, 0)} Items
            </span>
          </div>

          <div className="divide-y divide-slate-100">
            {cart.length === 0 ? (
              <div className="p-12 text-center text-slate-400 text-sm space-y-1">
                <p className="font-semibold text-slate-500">POS Cart is empty.</p>
                <p className="text-xs text-slate-400">Scan QR stickers or search SKU codes to add clothing pieces.</p>
              </div>
            ) : (
              cart.map((item) => (
                <div key={item.skuCode} className="p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="flex-1">
                    <div className="flex items-start justify-between">
                      <div>
                        <span className="font-bold text-slate-900 tracking-tight text-base block">{item.skuCode}</span>
                        <span className="text-xs text-slate-500 block">{item.category} • ₹{item.price} per item</span>
                      </div>
                      <button 
                        onClick={() => removeLineItem(item.skuCode)}
                        className="p-1.5 hover:bg-red-50 text-slate-400 hover:text-red-500 rounded-lg md:hidden"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                    {/* Per line item notes */}
                    <input
                      type="text"
                      placeholder="Add custom note (e.g., small defect, sold as-is)"
                      value={item.note}
                      onChange={(e) => updateLineNote(item.skuCode, e.target.value)}
                      className="mt-2 block w-full px-2.5 py-1 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500 bg-slate-50"
                    />
                  </div>

                  <div className="flex items-center justify-between md:justify-end gap-6 border-t md:border-0 pt-3 md:pt-0">
                    {/* Quantity controls */}
                    <div className="flex items-center gap-1 bg-slate-50 p-1 rounded-xl border border-slate-200">
                      <button
                        onClick={() => updateLineQty(item.skuCode, -1)}
                        className="h-7 w-7 rounded-lg bg-white shadow-sm flex items-center justify-center text-slate-600 hover:bg-slate-100 font-bold"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="font-bold text-sm min-w-8 text-center text-slate-800">
                        {item.qty}
                      </span>
                      <button
                        onClick={() => updateLineQty(item.skuCode, 1)}
                        className="h-7 w-7 rounded-lg bg-white shadow-sm flex items-center justify-center text-slate-600 hover:bg-slate-100 font-bold"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="text-right min-w-20">
                      <span className="font-bold text-slate-900 block text-base">₹{(item.price * item.qty).toLocaleString('en-IN')}</span>
                    </div>

                    <button 
                      onClick={() => removeLineItem(item.skuCode)}
                      className="p-2 hover:bg-red-50 text-slate-300 hover:text-red-500 rounded-xl hidden md:block transition-all"
                    >
                      <Trash2 className="w-5 h-5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* RIGHT COLUMN: Customer, Discounts, Split Payments & Checkout */}
      <div className="space-y-6">
        
        {/* Customer Capture Module */}
        <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm space-y-4">
          <h3 className="font-bold text-slate-800 text-lg flex items-center gap-1.5">
            <UserPlus className="w-5 h-5 text-indigo-600" />
            <span>Customer Capture</span>
          </h3>

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wider">
                Phone Number {settings?.mandatoryCustomerNumber && <span className="text-red-500">*</span>}
              </label>
              <input
                type="text"
                placeholder="Enter 10-digit number"
                value={phoneInput}
                onChange={(e) => handlePhoneChange(e.target.value.replace(/[^0-9]/g, ''))}
                className="mt-1 block w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-900 font-semibold"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wider">
                Full Name {settings?.mandatoryCustomerName && <span className="text-red-500">*</span>}
              </label>
              <input
                type="text"
                placeholder="Walk-in Customer"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                className="mt-1 block w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-900"
              />
            </div>

            {/* Loyalty points module */}
            {activeCustomer && (
              <div className="bg-indigo-50 border border-indigo-100 p-3.5 rounded-xl space-y-2">
                <div className="flex justify-between items-center text-xs">
                  <span className="font-semibold text-indigo-700">Loyalty Balance:</span>
                  <span className="font-bold text-indigo-900">{activeCustomer.loyaltyPoints} points</span>
                </div>
                {activeCustomer.loyaltyPoints > 0 && (
                  <div className="flex items-center justify-between gap-2 border-t border-indigo-100/50 pt-2">
                    <span className="text-[11px] text-slate-600">Redeem points as ₹ discount:</span>
                    <input
                      type="number"
                      max={activeCustomer.loyaltyPoints}
                      min={0}
                      value={loyaltyPointsToRedeem}
                      onChange={(e) => setLoyaltyPointsToRedeem(Math.min(activeCustomer.loyaltyPoints, Math.max(0, parseInt(e.target.value) || 0)))}
                      className="w-16 px-1.5 py-0.5 border border-indigo-200 rounded text-center text-xs text-indigo-900 font-bold bg-white"
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Discount & Order Notes */}
        <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm space-y-4">
          <h3 className="font-bold text-slate-800 text-lg flex items-center gap-1.5">
            <BadgePercent className="w-5 h-5 text-indigo-600" />
            <span>Bill Discount & Notes</span>
          </h3>

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wider">Discounts</label>
              <div className="mt-1 flex rounded-xl border border-slate-200 overflow-hidden">
                <input
                  type="number"
                  value={discount}
                  onChange={(e) => setDiscount(e.target.value)}
                  className="block w-full px-3 py-2 text-sm focus:outline-none text-slate-900"
                />
                <button
                  type="button"
                  onClick={() => setDiscountType('flat')}
                  className={`px-3 py-2 text-xs font-bold border-l ${discountType === 'flat' ? 'bg-indigo-600 text-white' : 'bg-slate-50 text-slate-600'}`}
                >
                  ₹
                </button>
                <button
                  type="button"
                  onClick={() => setDiscountType('percent')}
                  className={`px-3 py-2 text-xs font-bold border-l ${discountType === 'percent' ? 'bg-indigo-600 text-white' : 'bg-slate-50 text-slate-600'}`}
                >
                  %
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wider">
                Order Note / Terms {settings?.mandatoryNotes && <span className="text-red-500">*</span>}
              </label>
              <textarea
                placeholder="e.g. Clearance item, no exchange"
                value={orderNotes}
                onChange={(e) => setOrderNotes(e.target.value)}
                rows={2}
                className="mt-1 block w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-900"
              />
            </div>
          </div>
        </div>

        {/* Bill Summary, Split Payment, Checkout */}
        <div className="bg-slate-900 text-white p-5 rounded-2xl border border-slate-800 space-y-4 shadow-xl">
          <h3 className="font-bold text-lg border-b border-slate-800 pb-3 flex items-center gap-1.5 text-indigo-400">
            <Calculator className="w-5 h-5" />
            <span>Bill Details</span>
          </h3>

          <div className="space-y-2 text-xs text-slate-300">
            <div className="flex justify-between">
              <span>Cart Subtotal</span>
              <span className="font-semibold text-slate-100">₹{subtotal.toLocaleString('en-IN')}</span>
            </div>
            {(calculatedDiscount > 0 || loyaltyRedeemAmount > 0) && (
              <div className="flex justify-between text-red-400">
                <span>Discounts Applied</span>
                <span className="font-semibold">-₹{(calculatedDiscount + loyaltyRedeemAmount).toLocaleString('en-IN')}</span>
              </div>
            )}
            {settings?.enableGST && (
              <div className="flex justify-between text-indigo-300">
                <span>Inclusive GST ({settings.gstRate}%)</span>
                <span>₹{gstAmount.toLocaleString('en-IN')}</span>
              </div>
            )}
            <div className="flex justify-between text-base font-bold text-white border-t border-slate-800 pt-3">
              <span>Payable Total</span>
              <span className="text-lg text-emerald-400">₹{finalTotal.toLocaleString('en-IN')}</span>
            </div>
          </div>

          {/* Split payment inputs */}
          <div className="border-t border-slate-800 pt-3 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-indigo-300">Split Payment Methods</span>
              <span className="text-[10px] text-slate-400">Tap to auto-fill full amount</span>
            </div>

            <div className="grid grid-cols-3 gap-2 text-slate-900 text-xs font-bold">
              <div className="relative">
                <input
                  type="number"
                  placeholder="Cash"
                  value={cashPay}
                  onChange={(e) => setCashPay(e.target.value)}
                  className="w-full px-2 py-1.5 rounded bg-slate-800 border border-slate-700 text-white text-center focus:outline-none focus:border-indigo-500"
                />
                <button 
                  onClick={() => autoFillPayment('cash')}
                  className="w-full mt-1 py-0.5 bg-slate-800 hover:bg-slate-700 text-slate-300 text-[9px] rounded text-center block"
                >
                  Cash (full)
                </button>
              </div>

              <div className="relative">
                <input
                  type="number"
                  placeholder="UPI"
                  value={upiPay}
                  onChange={(e) => setUpiPay(e.target.value)}
                  className="w-full px-2 py-1.5 rounded bg-slate-800 border border-slate-700 text-white text-center focus:outline-none focus:border-indigo-500"
                />
                <button 
                  onClick={() => autoFillPayment('upi')}
                  className="w-full mt-1 py-0.5 bg-slate-800 hover:bg-slate-700 text-slate-300 text-[9px] rounded text-center block"
                >
                  UPI (full)
                </button>
              </div>

              <div className="relative">
                <input
                  type="number"
                  placeholder="Card"
                  value={cardPay}
                  onChange={(e) => setCardPay(e.target.value)}
                  className="w-full px-2 py-1.5 rounded bg-slate-800 border border-slate-700 text-white text-center focus:outline-none focus:border-indigo-500"
                />
                <button 
                  onClick={() => autoFillPayment('card')}
                  className="w-full mt-1 py-0.5 bg-slate-800 hover:bg-slate-700 text-slate-300 text-[9px] rounded text-center block"
                >
                  Card (full)
                </button>
              </div>
            </div>

            {/* Udhar / credit balance split */}
            {unpaidBalance > 0 && (
              <div className="p-2.5 bg-slate-800/60 border border-slate-800 rounded-xl space-y-1.5">
                <div className="flex justify-between items-center text-xs">
                  <span className="text-amber-400 font-bold">Unpaid: ₹{unpaidBalance}</span>
                  <label className="flex items-center gap-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={useUdhar}
                      onChange={(e) => setUseUdhar(e.target.checked)}
                      className="rounded border-slate-600 bg-slate-700 text-indigo-600 focus:ring-0 focus:ring-offset-0"
                    />
                    <span className="font-semibold text-slate-200 text-[11px]">Save to Udhar</span>
                  </label>
                </div>
                {useUdhar && !phoneInput && (
                  <span className="text-[10px] text-red-400 block font-bold">⚠️ Enter customer phone to link Udhar</span>
                )}
              </div>
            )}
          </div>

          {checkoutError && (
            <div className="bg-red-950 border border-red-900 text-red-200 text-xs p-3 rounded-xl flex items-start gap-1.5">
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <span>{checkoutError}</span>
            </div>
          )}

          <button
            type="button"
            disabled={checkoutLoading || cart.length === 0}
            onClick={handleCheckout}
            className="w-full py-3.5 bg-emerald-600 hover:bg-emerald-500 active:scale-[0.98] text-white font-bold rounded-xl shadow-lg transition-all text-sm flex items-center justify-center gap-2 disabled:opacity-50 disabled:pointer-events-none"
          >
            <Receipt className="w-5 h-5" />
            <span>{checkoutLoading ? 'Billing Transaction...' : (isEstimate ? 'Generate Estimate Sheet' : 'Generate & Print Invoice')}</span>
          </button>
        </div>

      </div>

    </div>
  );
}
