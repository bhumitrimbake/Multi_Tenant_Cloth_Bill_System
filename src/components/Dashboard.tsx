import { useState, useEffect } from 'react';
import { getInvoices, getSKUs, getCustomers, getTenantSettings } from '../parseService';
import { SKU, Invoice, Customer, TenantSettings, User } from '../types';
import { 
  TrendingUp, 
  ShoppingBag, 
  Tags, 
  Users, 
  AlertTriangle, 
  Clock, 
  ArrowUpRight, 
  DollarSign,
  UserCheck
} from 'lucide-react';

interface DashboardProps {
  tenantId: string;
  currentUser: User;
}

export default function Dashboard({ tenantId, currentUser }: DashboardProps) {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [skus, setSkus] = useState<SKU[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [settings, setSettings] = useState<TenantSettings | null>(null);
  const [loading, setLoading] = useState(true);

  // Filter thresholds
  const [deadStockDays, setDeadStockDays] = useState(30);

  useEffect(() => {
    async function loadData() {
      try {
        const [invList, skuList, custList, setObj] = await Promise.all([
          getInvoices(tenantId),
          getSKUs(tenantId),
          getCustomers(tenantId),
          getTenantSettings(tenantId)
        ]);
        setInvoices(invList);
        setSkus(skuList);
        setCustomers(custList);
        setSettings(setObj);
      } catch (e) {
        console.error("Dashboard failed to load stats:", e);
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, [tenantId]);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600"></div>
      </div>
    );
  }

  // --- Calculations ---
  
  // Today's Date helpers
  const today = new Date();
  const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate());

  const todayInvoices = invoices.filter(inv => {
    const invDate = new Date(inv.createdAt);
    return invDate >= todayStart && !inv.isEstimate;
  });

  const todaySales = todayInvoices.reduce((sum, inv) => sum + inv.total, 0);
  const todayCount = todayInvoices.length;

  // Monthly revenue
  const thisMonthStart = new Date(today.getFullYear(), today.getMonth(), 1);
  const monthlyInvoices = invoices.filter(inv => {
    const invDate = new Date(inv.createdAt);
    return invDate >= thisMonthStart && !inv.isEstimate;
  });
  const monthlySales = monthlyInvoices.reduce((sum, inv) => sum + inv.total, 0);

  // Top category
  const categoryQtyMap: { [key: string]: number } = {};
  invoices.forEach(inv => {
    if (inv.isEstimate) return;
    inv.lineItems.forEach(item => {
      categoryQtyMap[item.category] = (categoryQtyMap[item.category] || 0) + item.qty;
    });
  });
  let topCategory = 'None';
  let topCategoryQty = 0;
  Object.entries(categoryQtyMap).forEach(([cat, qty]) => {
    if (qty > topCategoryQty) {
      topCategory = cat;
      topCategoryQty = qty;
    }
  });

  // Low stock alert list
  const lowStockThreshold = settings?.lowStockThreshold ?? 10;
  const lowStockSKUs = skus.filter(s => s.stockQty <= (s.price > 1000 ? Math.max(2, Math.floor(lowStockThreshold/2)) : lowStockThreshold));

  // Dead stock check (SKUs with zero sales in the last N days)
  const deadStockThresholdDate = new Date();
  deadStockThresholdDate.setDate(deadStockThresholdDate.getDate() - deadStockDays);

  // Find all sold SKU codes in last N days
  const recentlySoldSKUs = new Set<string>();
  invoices.forEach(inv => {
    if (inv.isEstimate) return;
    const invDate = new Date(inv.createdAt);
    if (invDate >= deadStockThresholdDate) {
      inv.lineItems.forEach(item => recentlySoldSKUs.add(item.skuCode));
    }
  });
  const deadStockSKUs = skus.filter(s => s.stockQty > 0 && !recentlySoldSKUs.has(s.skuCode));

  // Staff billing performance
  const staffPerformance: { [name: string]: { amount: number, count: number } } = {};
  invoices.forEach(inv => {
    if (inv.isEstimate) return;
    const name = inv.staffUserName || 'Owner/Unknown';
    if (!staffPerformance[name]) {
      staffPerformance[name] = { amount: 0, count: 0 };
    }
    staffPerformance[name].amount += inv.total;
    staffPerformance[name].count += 1;
  });

  // Daily Sales chart data (last 7 days)
  const last7Days = Array.from({ length: 7 }).map((_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - i);
    return d;
  }).reverse();

  const chartData = last7Days.map(date => {
    const label = date.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric' });
    const dateStart = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const dateEnd = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1);
    
    const dayInvs = invoices.filter(inv => {
      const d = new Date(inv.createdAt);
      return d >= dateStart && d < dateEnd && !inv.isEstimate;
    });

    const salesTotal = dayInvs.reduce((sum, inv) => sum + inv.total, 0);
    return { label, sales: salesTotal };
  });

  // Scale to the busiest day so bars are comparable; 1 avoids dividing by zero
  const maxChartValue = Math.max(...chartData.map(d => d.sales), 1);

  // ₹870 · ₹1.2k · ₹1.5L · ₹2.3Cr — the old label floored to whole thousands,
  // so any day under ₹1,000 read "₹0k"
  const compactRupees = (n: number): string => {
    const trim = (v: number) => (v >= 100 ? Math.round(v).toString() : v.toFixed(1).replace(/\.0$/, ''));
    if (n >= 10000000) return `₹${trim(n / 10000000)}Cr`;
    if (n >= 100000) return `₹${trim(n / 100000)}L`;
    if (n >= 1000) return `₹${trim(n / 1000)}k`;
    return `₹${Math.round(n).toLocaleString('en-IN')}`;
  };

  return (
    <div className="space-y-6 font-sans">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Welcome back, {currentUser.fullName}!
          </h1>
          <p className="text-sm text-slate-500">
            Real-time operations summary for <span className="font-semibold text-indigo-600">{settings?.storeName}</span>.
          </p>
        </div>
      </div>

      {/* Grid Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Stat 1 */}
        <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm flex items-center justify-between">
          <div>
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider block">Today's Sales</span>
            <span className="text-2xl font-bold text-slate-900 mt-1 block">₹{todaySales.toLocaleString('en-IN')}</span>
            <span className="text-[11px] text-emerald-600 font-medium flex items-center gap-0.5 mt-1.5">
              <ArrowUpRight className="w-3 h-3" />
              <span>{todayCount} Invoices generated</span>
            </span>
          </div>
          <div className="h-12 w-12 rounded-xl bg-indigo-50 flex items-center justify-center text-indigo-600">
            <TrendingUp className="w-6 h-6" />
          </div>
        </div>

        {/* Stat 2 */}
        <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm flex items-center justify-between">
          <div>
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider block">Monthly Sales</span>
            <span className="text-2xl font-bold text-slate-900 mt-1 block">₹{monthlySales.toLocaleString('en-IN')}</span>
            <span className="text-[11px] text-slate-500 font-medium block mt-1.5">
              Current month billing performance
            </span>
          </div>
          <div className="h-12 w-12 rounded-xl bg-emerald-50 flex items-center justify-center text-emerald-600">
            <ShoppingBag className="w-6 h-6" />
          </div>
        </div>

        {/* Stat 3 */}
        <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm flex items-center justify-between">
          <div>
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider block">Top Selling Category</span>
            <span className="text-2xl font-bold text-indigo-900 mt-1 block truncate max-w-[160px]">{topCategory}</span>
            <span className="text-[11px] text-slate-500 font-medium block mt-1.5">
              {topCategoryQty} items sold in total
            </span>
          </div>
          <div className="h-12 w-12 rounded-xl bg-amber-50 flex items-center justify-center text-amber-600">
            <Tags className="w-6 h-6" />
          </div>
        </div>

        {/* Stat 4 */}
        <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm flex items-center justify-between">
          <div>
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider block">Loyal Customers</span>
            <span className="text-2xl font-bold text-slate-900 mt-1 block">{customers.length}</span>
            <span className="text-[11px] text-indigo-600 font-medium block mt-1.5 underline cursor-pointer">
              View registered CRM
            </span>
          </div>
          <div className="h-12 w-12 rounded-xl bg-sky-50 flex items-center justify-center text-sky-600">
            <Users className="w-6 h-6" />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 Cols: Sales Trend and Staff Billing */}
        <div className="lg:col-span-2 space-y-6">
          {/* Sales Trend Visual Block */}
          <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm">
            <div className="flex items-center justify-between mb-6">
              <div>
                <h3 className="font-bold text-slate-800 text-lg">Sales Revenue Trend</h3>
                <p className="text-xs text-slate-500">Daily sales breakdown over the past 7 days</p>
              </div>
              <div className="h-8 px-2.5 rounded-lg bg-indigo-50 border border-indigo-100 flex items-center gap-1.5 text-xs text-indigo-600 font-semibold">
                <Clock className="w-3.5 h-3.5" />
                <span>Live Update</span>
              </div>
            </div>

            {/* SVG Bar Chart */}
            <div className="h-60 flex items-end justify-between gap-2.5 pt-4 border-b border-slate-100 pb-2">
              {chartData.map((d, i) => {
                const barHeightPct = (d.sales / maxChartValue) * 100;
                return (
                  <div key={i} className="flex-1 flex flex-col items-center group relative h-full justify-end">
                    {/* Exact amount on hover */}
                    <div className="absolute bottom-full mb-2 bg-slate-950 text-white text-[10px] px-2 py-1 rounded shadow-md opacity-0 group-hover:opacity-100 transition-opacity z-10 whitespace-nowrap pointer-events-none">
                      ₹{d.sales.toLocaleString('en-IN')}
                    </div>
                    {/* Value sits above the bar so short bars stay readable */}
                    <span className={`text-[10px] font-bold mb-1 whitespace-nowrap ${d.sales > 0 ? 'text-slate-700' : 'text-slate-300'}`}>
                      {d.sales > 0 ? compactRupees(d.sales) : '—'}
                    </span>
                    {/* Bar */}
                    <div
                      className={`w-full rounded-t-lg transition-all cursor-pointer ${
                        d.sales > 0 ? 'bg-indigo-600/90 group-hover:bg-indigo-600' : 'bg-slate-200'
                      }`}
                      style={{ height: `${d.sales > 0 ? Math.max(barHeightPct * 0.88, 4) : 2}%` }}
                    />
                    {/* Label */}
                    <span className="text-[10px] text-slate-400 font-medium mt-2 text-center truncate w-full">
                      {d.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Staff Performance */}
          <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm">
            <h3 className="font-bold text-slate-800 text-lg mb-4">Counter Performance</h3>
            <div className="space-y-4">
              {Object.keys(staffPerformance).length === 0 ? (
                <p className="text-sm text-slate-400 text-center py-4">No billing operations recorded yet.</p>
              ) : (
                Object.entries(staffPerformance).map(([name, performance], i) => (
                  <div key={i} className="flex items-center justify-between border-b border-slate-50 pb-3 last:border-0 last:pb-0">
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-10 rounded-xl bg-slate-50 flex items-center justify-center text-slate-600 border border-slate-100">
                        <UserCheck className="w-5 h-5 text-indigo-500" />
                      </div>
                      <div>
                        <p className="text-sm font-semibold text-slate-800">{name}</p>
                        <p className="text-xs text-slate-400">{performance.count} receipts processed</p>
                      </div>
                    </div>
                    <div className="text-right">
                      <span className="text-sm font-bold text-slate-900 block">₹{performance.amount.toLocaleString('en-IN')}</span>
                      <span className="text-[10px] font-semibold text-indigo-600 uppercase bg-indigo-50 px-2 py-0.5 rounded-full">
                        Active
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Right Col: Low Stock Alerts & Dead Stock view */}
        <div className="space-y-6">
          {/* Low Stock Indicators */}
          <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-slate-800 text-lg flex items-center gap-1.5">
                <AlertTriangle className="w-5 h-5 text-amber-500" />
                <span>Restock Alerts</span>
              </h3>
              <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-amber-50 text-amber-600">
                {lowStockSKUs.length} items
              </span>
            </div>

            <div className="max-h-64 overflow-y-auto space-y-3 pr-1">
              {lowStockSKUs.length === 0 ? (
                <div className="text-center py-8">
                  <span className="text-sm text-slate-400 block">Inventory stock counts are healthy!</span>
                </div>
              ) : (
                lowStockSKUs.map((s) => (
                  <div key={s.id} className="p-3 bg-amber-50/50 border border-amber-100 rounded-xl flex items-center justify-between text-sm">
                    <div>
                      <span className="font-bold text-slate-800 block">{s.skuCode}</span>
                      <span className="text-xs text-slate-500">{s.category} • ₹{s.price}</span>
                    </div>
                    <div className="text-right">
                      <span className="text-sm font-bold text-red-600 block">{s.stockQty} left</span>
                      <span className="text-[10px] text-amber-600 font-medium">Critical</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Dead Stock View */}
          <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-bold text-slate-800 text-lg flex items-center gap-1.5">
                <AlertTriangle className="w-5 h-5 text-indigo-500" />
                <span>Dead Stock View</span>
              </h3>
              <select
                value={deadStockDays}
                onChange={(e) => setDeadStockDays(Number(e.target.value))}
                className="text-xs font-medium border border-slate-200 bg-slate-50 rounded-lg p-1"
              >
                <option value={15}>15 days</option>
                <option value={30}>30 days</option>
                <option value={45}>45 days</option>
                <option value={60}>60 days</option>
              </select>
            </div>
            <p className="text-xs text-slate-400 mb-4">Stock on shelf with zero sales in last {deadStockDays} days</p>

            <div className="max-h-60 overflow-y-auto space-y-3 pr-1">
              {deadStockSKUs.length === 0 ? (
                <div className="text-center py-6">
                  <span className="text-xs text-slate-400 block">No idle or dead stock detected!</span>
                </div>
              ) : (
                deadStockSKUs.map((s) => (
                  <div key={s.id} className="p-3 bg-slate-50 rounded-xl flex items-center justify-between text-sm border border-slate-100">
                    <div>
                      <span className="font-semibold text-slate-800 block">{s.skuCode}</span>
                      <span className="text-xs text-slate-500">{s.category} • ₹{s.price}</span>
                    </div>
                    <div className="text-right">
                      <span className="text-sm font-semibold text-slate-700 block">{s.stockQty} Qty</span>
                      <span className="text-[10px] font-semibold text-amber-600">No Sales</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
