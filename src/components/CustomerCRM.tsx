import React, { useCallback, useEffect, useState } from 'react';
import { getCustomers, getCreditTransactions, addCreditTransaction } from '../parseService';
import { Customer, CreditTransaction } from '../types';
import { 
  Coins, 
  IndianRupee, 
  Search, 
  FileSpreadsheet,
  TrendingDown
} from 'lucide-react';

interface CustomerCRMProps {
  tenantId: string;
}

export default function CustomerCRM({ tenantId }: CustomerCRMProps) {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);

  // Search filter
  const [searchTerm, setSearchTerm] = useState('');

  // Selected customer for Udhar/Credit Ledger modal
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [creditsList, setCreditsList] = useState<CreditTransaction[]>([]);
  const [creditsLoading, setCreditsLoading] = useState(false);

  // New Credit tx states
  const [txType, setTxType] = useState<'repayment' | 'charge'>('repayment');
  const [txAmount, setTxAmount] = useState('');
  const [txNote, setTxNote] = useState('');
  const [txError, setTxError] = useState('');
  const [txSuccess, setTxSuccess] = useState('');
  const [txSaving, setTxSaving] = useState(false);
  const [crmError, setCrmError] = useState('');

  const fetchCRM = useCallback(async () => {
    setLoading(true);
    setCrmError('');
    try {
      const list = await getCustomers(tenantId);
      setCustomers(list);
    } catch (error) {
      console.error(error);
      setCrmError('Could not load the customer database.');
    } finally {
      setLoading(false);
    }
  }, [tenantId]);

  useEffect(() => {
    fetchCRM();
  }, [fetchCRM]);

  // Load Credit Ledger for selected Customer
  const loadLedger = async (customer: Customer) => {
    setCreditsLoading(true);
    setTxError('');
    setTxSuccess('');
    try {
      const list = await getCreditTransactions(tenantId, customer.id);
      setCreditsList(list);
    } catch (error) {
      console.error(error);
      setTxError('Could not load the credit ledger.');
    } finally {
      setCreditsLoading(false);
    }
  };

  const handleOpenLedger = (cust: Customer) => {
    setTxAmount('');
    setTxNote('');
    setTxError('');
    setTxSuccess('');
    setTxType('repayment');
    setSelectedCustomer(cust);
    loadLedger(cust);
  };

  const handleCloseLedger = () => {
    setSelectedCustomer(null);
    setCreditsList([]);
    setTxAmount('');
    setTxNote('');
    setTxError('');
    setTxSuccess('');
  };

  const handleAddLedgerTx = async (e: React.FormEvent) => {
    e.preventDefault();
    setTxError('');
    setTxSuccess('');

    if (!selectedCustomer) return;

    const amt = parseFloat(txAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setTxError('Please enter a valid amount.');
      return;
    }
    if (txType === 'repayment' && amt > selectedCustomer.creditBalance) {
      setTxError(`Repayment cannot exceed the current due of ₹${selectedCustomer.creditBalance}.`);
      return;
    }

    setTxSaving(true);
    try {
      await addCreditTransaction(tenantId, selectedCustomer.id, txType, amt, txNote);
      setTxSuccess(`${txType === 'repayment' ? 'Repayment' : 'Charge'} registered successfully!`);
      setTxAmount('');
      setTxNote('');
      
      // Reload Ledger and CRM balances
      const list = await getCreditTransactions(tenantId, selectedCustomer.id);
      setCreditsList(list);

      // Re-hydrate selected customer balance local state
      setSelectedCustomer(prev => {
        if (!prev) return null;
        const delta = txType === 'charge' ? amt : -amt;
        return { ...prev, creditBalance: Math.max(0, prev.creditBalance + delta) };
      });

      // Refresh parent CRM
      fetchCRM();
    } catch (error) {
      console.error(error);
      setTxError(error instanceof Error ? error.message : 'Transaction failed to register.');
    } finally {
      setTxSaving(false);
    }
  };

  const exportCRMToCSV = () => {
    if (customers.length === 0) return;
    
    const headers = ['Customer Name', 'Phone Number', 'Total Visits', 'Total Spend (INR)', 'Last Visit Date', 'Loyalty Points Balance', 'Credit Balance (Udhar)'];
    const rows = customers.map(c => [
      c.name,
      c.phoneNumber,
      c.totalVisits,
      c.totalSpend,
      new Date(c.lastVisitDate).toLocaleDateString('en-IN'),
      c.loyaltyPoints,
      c.creditBalance
    ]);
    const escapeCSV = (value: string | number) => `"${String(value).replace(/"/g, '""')}"`;
    const csvContent = [headers, ...rows]
      .map(row => row.map(escapeCSV).join(','))
      .join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8' });
    const encodedUri = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", "StyleSpire_Customer_CRM_Broadcast.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(encodedUri);
  };

  const filteredCustomers = customers.filter(c => 
    c.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    c.phoneNumber.includes(searchTerm)
  );

  return (
    <div className="space-y-6 font-sans">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">CRM & Marketing Database</h1>
          <p className="text-sm text-slate-500">Track customer spending habits, issue loyalty discounts, and manage credit ledgers (Udhar).</p>
        </div>
        <button
          onClick={exportCRMToCSV}
          disabled={customers.length === 0}
          className="flex items-center gap-1.5 px-4 py-2.5 bg-indigo-600 text-white text-sm font-bold rounded-xl hover:bg-indigo-700 shadow-sm transition-all disabled:opacity-40"
        >
          <FileSpreadsheet className="w-4 h-4" />
          <span>Export WhatsApp Broadcast (CSV)</span>
        </button>
      </div>

      {/* Query search block */}
      <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm max-w-md">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3.5" />
          <input
            type="text"
            placeholder="Search customer name or phone number..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-3 py-2.5 text-xs border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-slate-50/50"
          />
        </div>
      </div>

      {crmError && (
        <div className="bg-red-50 text-red-700 text-xs p-3 rounded-xl border border-red-100">
          {crmError}
        </div>
      )}

      {/* CRM list grid */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
        <table className="w-full text-left text-sm text-slate-600">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-100 text-slate-400 text-xs font-bold uppercase tracking-wider">
              <th className="px-6 py-3.5">Customer Name</th>
              <th className="px-6 py-3.5">Phone Number</th>
              <th className="px-6 py-3.5 text-center">Visits</th>
              <th className="px-6 py-3.5">Total Spend</th>
              <th className="px-6 py-3.5">Last Visit Date</th>
              <th className="px-6 py-3.5 text-center">Loyalty Coins</th>
              <th className="px-6 py-3.5 text-center">Udhar Ledger</th>
              <th className="px-6 py-3.5 text-right">Ledger</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr>
                <td colSpan={8} className="text-center py-12">
                  <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-indigo-600 mx-auto"></div>
                </td>
              </tr>
            ) : filteredCustomers.length === 0 ? (
              <tr>
                <td colSpan={8} className="text-center py-12 text-slate-400 text-xs">
                  No active customer database logs found.
                </td>
              </tr>
            ) : (
              filteredCustomers.map((cust) => (
                <tr key={cust.id} className="hover:bg-slate-50/50 transition-all">
                  <td className="px-6 py-4 font-bold text-slate-900 tracking-tight">{cust.name}</td>
                  <td className="px-6 py-4 font-semibold text-slate-700">{cust.phoneNumber}</td>
                  <td className="px-6 py-4 text-center font-bold text-slate-800">{cust.totalVisits}</td>
                  <td className="px-6 py-4 font-bold text-indigo-950">₹{cust.totalSpend.toLocaleString('en-IN')}</td>
                  <td className="px-6 py-4 text-xs text-slate-500">
                    {new Date(cust.lastVisitDate).toLocaleDateString('en-IN', { dateStyle: 'medium' })}
                  </td>
                  <td className="px-6 py-4 text-center">
                    <span className="inline-flex items-center gap-0.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-50 text-amber-700 border border-amber-100">
                      <Coins className="w-3.5 h-3.5" />
                      <span>{cust.loyaltyPoints}</span>
                    </span>
                  </td>
                  <td className="px-6 py-4 text-center">
                    <span className={`inline-flex items-center gap-0.5 px-2.5 py-0.5 rounded-full text-xs font-bold ${
                      cust.creditBalance > 0 
                        ? 'bg-red-50 text-red-700 border border-red-100' 
                        : 'bg-slate-50 text-slate-500'
                    }`}>
                      <IndianRupee className="w-3.5 h-3.5" />
                      <span>{cust.creditBalance} Due</span>
                    </span>
                  </td>
                  <td className="px-6 py-4 text-right">
                    <button
                      onClick={() => handleOpenLedger(cust)}
                      className="px-3 py-1.5 bg-slate-50 hover:bg-indigo-50 border border-slate-200 hover:border-indigo-100 text-slate-700 hover:text-indigo-600 rounded-xl text-xs font-bold transition-all"
                    >
                      Credit Ledger
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Credit Ledger / Udhar Modal */}
      {selectedCustomer && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4 z-50 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-xl max-w-2xl w-full border border-slate-100 overflow-hidden flex flex-col my-8">
            <div className="bg-slate-900 p-5 text-white flex justify-between items-center">
              <div>
                <h3 className="text-lg font-bold">Udhar Credit Ledger</h3>
                <p className="text-xs text-slate-300">Statement for {selectedCustomer.name} ({selectedCustomer.phoneNumber})</p>
              </div>
              <button
                type="button"
                onClick={handleCloseLedger}
                aria-label="Close credit ledger"
                className="text-slate-400 hover:text-white"
              >
                ✕
              </button>
            </div>

            {/* Quick Ledger Balance Stat */}
            <div className="bg-red-50/50 p-5 border-b border-red-100 flex justify-between items-center">
              <div>
                <span className="text-xs font-semibold text-red-500 uppercase tracking-wider block">Total Balance Due</span>
                <span className="text-2xl font-black text-red-700 block mt-0.5">₹{selectedCustomer.creditBalance}</span>
              </div>
              <div className="p-3 bg-red-100 rounded-xl text-red-700">
                <TrendingDown className="w-6 h-6" />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-100">
              {/* Left col: ledger list logs */}
              <div className="p-5 flex flex-col h-[350px]">
                <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wide mb-3">Statement of Accounts</h4>
                <div className="flex-1 overflow-y-auto space-y-2.5 pr-1.5">
                  {creditsLoading ? (
                    <div className="text-center py-12">
                      <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-indigo-600 mx-auto"></div>
                    </div>
                  ) : creditsList.length === 0 ? (
                    <div className="text-center py-12 text-slate-400 text-xs">
                      No ledger transactions logged.
                    </div>
                  ) : (
                    creditsList.map((cr) => (
                      <div key={cr.id} className="p-3 rounded-xl border border-slate-100 text-xs flex justify-between bg-white shadow-sm">
                        <div className="space-y-0.5">
                          <span className={`font-bold uppercase tracking-wider text-[9px] px-2 py-0.5 rounded-full inline-block mb-1 ${
                            cr.type === 'charge' ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-700'
                          }`}>
                            {cr.type === 'charge' ? 'Due Charged' : 'Paid Repayment'}
                          </span>
                          <span className="text-[10px] text-slate-400 block">{new Date(cr.createdAt).toLocaleDateString()}</span>
                          {cr.note && <span className="text-[10px] text-slate-500 italic block">{cr.note}</span>}
                        </div>
                        <div className="text-right">
                          <span className={`font-bold text-sm block ${
                            cr.type === 'charge' ? 'text-red-600' : 'text-emerald-600'
                          }`}>
                            {cr.type === 'charge' ? '+' : '-'} ₹{cr.amount}
                          </span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Right col: add repayment or dues form */}
              <div className="p-5 bg-slate-50/50">
                <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wide mb-4">Record New Ledger Action</h4>

                <form onSubmit={handleAddLedgerTx} className="space-y-4">
                  {txError && (
                    <div className="bg-red-50 text-red-700 text-xs p-2.5 rounded-lg border-l-4 border-red-500">
                      {txError}
                    </div>
                  )}

                  {txSuccess && (
                    <div className="bg-emerald-50 text-emerald-700 text-xs p-2.5 rounded-lg border-l-4 border-emerald-500">
                      {txSuccess}
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 uppercase">Action Type</label>
                    <div className="grid grid-cols-2 gap-2 mt-1 bg-white p-1 border rounded-lg">
                      <button
                        type="button"
                        onClick={() => setTxType('repayment')}
                        className={`py-1.5 rounded-md text-xs font-bold ${txType === 'repayment' ? 'bg-emerald-600 text-white' : 'text-slate-600 hover:bg-slate-50'}`}
                      >
                        Repayment
                      </button>
                      <button
                        type="button"
                        onClick={() => setTxType('charge')}
                        className={`py-1.5 rounded-md text-xs font-bold ${txType === 'charge' ? 'bg-red-600 text-white' : 'text-slate-600 hover:bg-slate-50'}`}
                      >
                        Due Charge
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 uppercase">Amount (₹)</label>
                    <input
                      type="number"
                      required
                      min="0.01"
                      step="0.01"
                      value={txAmount}
                      onChange={(e) => setTxAmount(e.target.value)}
                      placeholder="e.g. 500"
                      className="mt-1 block w-full px-3 py-1.5 text-sm border rounded-lg bg-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 uppercase">Note / Remarks</label>
                    <input
                      type="text"
                      value={txNote}
                      onChange={(e) => setTxNote(e.target.value)}
                      placeholder="e.g. Cash payment received"
                      className="mt-1 block w-full px-3 py-1.5 text-sm border rounded-lg bg-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={txSaving}
                    className={`w-full py-2.5 text-white font-bold rounded-xl text-xs transition-all ${
                      txType === 'repayment' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-red-600 hover:bg-red-700'
                    }`}
                  >
                    {txSaving ? 'Registering...' : (txType === 'repayment' ? 'Post Repayment' : 'Add Due Balance')}
                  </button>
                </form>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
