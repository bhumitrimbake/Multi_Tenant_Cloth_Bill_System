import React, { useState, useEffect } from 'react';
import {
  superGetAllTenants,
  superUpdateTenantStatus,
  superCreateTenant,
  superUpdateTenantSubscription,
  superUpdateTenant,
  superDeleteTenant,
  isSubscriptionExpired
} from '../parseService';
import { Tenant, SubscriptionPlan } from '../types';
import {
  ShieldCheck,
  PlusCircle,
  Store,
  Calendar,
  TrendingUp,
  Clock,
  FileCheck2,
  Sparkles,
  Infinity as InfinityIcon,
  Mail,
  KeyRound,
  AlertTriangle,
  Pencil,
  Trash2
} from 'lucide-react';

const PLAN_OPTIONS: Array<{ value: SubscriptionPlan; label: string; months?: number }> = [
  { value: '1m', label: '1 Month', months: 1 },
  { value: '3m', label: '3 Months', months: 3 },
  { value: '6m', label: '6 Months', months: 6 },
  { value: '1y', label: '1 Year', months: 12 },
  { value: 'unlimited', label: 'Unlimited (never expires)' },
  { value: 'custom', label: 'Custom date…' }
];

/** Resolve a plan choice into an absolute expiry date. null = unlimited. */
function resolveExpiry(plan: SubscriptionPlan, customDate: string, from: Date = new Date()): Date | null {
  if (plan === 'unlimited') return null;
  if (plan === 'custom') return customDate ? new Date(customDate + 'T23:59:59') : null;
  const months = PLAN_OPTIONS.find(p => p.value === plan)?.months ?? 1;
  const d = new Date(from);
  d.setMonth(d.getMonth() + months);
  return d;
}

function formatExpiry(date?: Date | null): string {
  if (!date) return 'Unlimited';
  return new Date(date).toLocaleDateString('en-IN', { dateStyle: 'medium' });
}

function daysLeft(date: Date): number {
  return Math.ceil((new Date(date).getTime() - Date.now()) / 86400000);
}

/** Forgiving comparison for the delete confirmation: ignores case and extra spaces. */
function namesMatch(a: string, b: string): boolean {
  const normalize = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();
  return normalize(a) === normalize(b);
}

export default function SuperAdmin() {
  const [tenants, setTenants] = useState<Array<Tenant & { skuCount: number, invoiceCount: number }>>([]);
  const [loading, setLoading] = useState(true);

  // New Tenant Form
  const [newTenantName, setNewTenantName] = useState('');
  const [ownerFullName, setOwnerFullName] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [ownerPassword, setOwnerPassword] = useState('');
  const [plan, setPlan] = useState<SubscriptionPlan>('1y');
  const [customDate, setCustomDate] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Renewal modal
  const [renewTenant, setRenewTenant] = useState<Tenant | null>(null);
  const [renewPlan, setRenewPlan] = useState<SubscriptionPlan>('1y');
  const [renewCustomDate, setRenewCustomDate] = useState('');
  const [renewing, setRenewing] = useState(false);

  // Edit modal
  const [editTenant, setEditTenant] = useState<Tenant | null>(null);
  const [editName, setEditName] = useState('');
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState('');

  // Delete modal
  const [deleteTenant, setDeleteTenant] = useState<(Tenant & { skuCount: number, invoiceCount: number }) | null>(null);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const fetchTenants = async () => {
    try {
      const list = await superGetAllTenants();
      setTenants(list);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTenants();
  }, []);

  const handleCreateTenant = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (!newTenantName.trim()) {
      setError('Please enter a valid store name.');
      return;
    }
    if (ownerPassword.length < 6) {
      setError('The owner password must be at least 6 characters.');
      return;
    }
    if (plan === 'custom' && !customDate) {
      setError('Please pick a custom expiry date.');
      return;
    }

    const expiry = resolveExpiry(plan, customDate);

    setCreating(true);
    try {
      await superCreateTenant({
        name: newTenantName.trim(),
        ownerEmail: ownerEmail,
        ownerPassword: ownerPassword,
        ownerFullName: ownerFullName.trim(),
        subscriptionExpiresAt: expiry
      });
      setSuccess(
        `Store "${newTenantName.trim()}" is live. The owner can now sign in as ${ownerEmail.trim().toLowerCase()}. Subscription: ${formatExpiry(expiry)}.`
      );
      setNewTenantName('');
      setOwnerFullName('');
      setOwnerEmail('');
      setOwnerPassword('');
      setPlan('1y');
      setCustomDate('');
      fetchTenants();
    } catch (err: any) {
      setError(err.message || 'Failed to create tenant.');
    } finally {
      setCreating(false);
    }
  };

  const openEdit = (tenant: Tenant) => {
    setEditTenant(tenant);
    setEditName(tenant.name);
    setEditError('');
  };

  const handleEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTenant) return;
    setEditError('');
    setEditSaving(true);
    try {
      await superUpdateTenant(editTenant.id, { name: editName });
      setTenants(prev => prev.map(t => t.id === editTenant.id ? { ...t, name: editName.trim() } : t));
      setEditTenant(null);
    } catch (err: any) {
      setEditError(err.message || 'Failed to update the store.');
    } finally {
      setEditSaving(false);
    }
  };

  const openDelete = (tenant: Tenant & { skuCount: number, invoiceCount: number }) => {
    setDeleteTenant(tenant);
    setDeleteConfirmText('');
    setDeleteError('');
  };

  const handleDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deleteTenant) return;
    if (!namesMatch(deleteConfirmText, deleteTenant.name)) {
      setDeleteError(`Type the store name exactly: ${deleteTenant.name}`);
      return;
    }
    setDeleteError('');
    setDeleting(true);
    try {
      const { removed, usersFullyRemoved } = await superDeleteTenant(deleteTenant.id);
      const summary = Object.entries(removed)
        .filter(([, n]) => n > 0)
        .map(([cls, n]) => `${n} ${cls}`)
        .join(', ') || 'no records';
      setTenants(prev => prev.filter(t => t.id !== deleteTenant.id));
      setDeleteTenant(null);
      setSuccess(
        `Deleted "${deleteTenant.name}" (${summary}). ` +
        (usersFullyRemoved
          ? 'Login accounts were removed.'
          : 'Its login accounts are now permanently blocked from signing in. To erase them completely, delete them in the Back4App dashboard under the User class.')
      );
    } catch (err: any) {
      setDeleteError(err.message || 'Failed to delete the store.');
    } finally {
      setDeleting(false);
    }
  };

  const openRenew = (tenant: Tenant) => {
    setRenewTenant(tenant);
    setRenewPlan(tenant.subscriptionExpiresAt ? '1y' : 'unlimited');
    setRenewCustomDate('');
  };

  const handleRenew = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renewTenant) return;
    if (renewPlan === 'custom' && !renewCustomDate) return;

    // Extend from the existing expiry when it's still in the future, otherwise from today
    const current = renewTenant.subscriptionExpiresAt ? new Date(renewTenant.subscriptionExpiresAt) : null;
    const base = current && current.getTime() > Date.now() ? current : new Date();
    const expiry = resolveExpiry(renewPlan, renewCustomDate, base);

    setRenewing(true);
    try {
      await superUpdateTenantSubscription(renewTenant.id, expiry);
      setTenants(prev => prev.map(t => t.id === renewTenant.id ? { ...t, subscriptionExpiresAt: expiry } : t));
      setRenewTenant(null);
    } catch (err: any) {
      alert(err.message || 'Failed to update the subscription.');
    } finally {
      setRenewing(false);
    }
  };

  const handleToggleStatus = async (tenantId: string, currentStatus: 'active' | 'suspended') => {
    const nextStatus = currentStatus === 'active' ? 'suspended' : 'active';
    try {
      await superUpdateTenantStatus(tenantId, nextStatus);
      setTenants(prev => prev.map(t => t.id === tenantId ? { ...t, status: nextStatus } : t));
    } catch (e) {
      alert("Failed to update tenant status.");
    }
  };

  // Aggregates
  const totalStores = tenants.length;
  const activeStores = tenants.filter(t => t.status === 'active').length;
  const totalSKUsAcrossPlatform = tenants.reduce((sum, t) => sum + t.skuCount, 0);
  const totalInvoicesAcrossPlatform = tenants.reduce((sum, t) => sum + t.invoiceCount, 0);
  const expiredStores = tenants.filter(t => isSubscriptionExpired(t)).length;
  const unlimitedStores = tenants.filter(t => !t.subscriptionExpiresAt).length;
  const expiringSoon = tenants.filter(
    t => t.subscriptionExpiresAt && !isSubscriptionExpired(t) && daysLeft(t.subscriptionExpiresAt) <= 15
  ).length;

  return (
    <div className="space-y-6 font-sans">
      <div className="border-b pb-4">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-1.5">
          <ShieldCheck className="w-7 h-7 text-indigo-600" />
          <span>Central Platform Super Admin</span>
        </h1>
        <p className="text-sm text-slate-500">Global multi-tenant system controls. Provision new accounts, suspend operations, and audit global stats.</p>
      </div>

      {/* Global Platforms aggregate statistics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm flex items-center justify-between">
          <div>
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider block">Global Brands</span>
            <span className="text-2xl font-black text-slate-900 mt-1 block">{totalStores} Stores</span>
            <span className="text-[10px] text-indigo-600 font-bold block mt-1 uppercase bg-indigo-50 px-2 py-0.5 rounded-full w-fit">
              {activeStores} Active operations
            </span>
          </div>
          <div className="h-10 w-10 bg-indigo-50 text-indigo-600 rounded-lg flex items-center justify-center">
            <Store className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm flex items-center justify-between">
          <div>
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider block">Platform SKUs</span>
            <span className="text-2xl font-black text-slate-900 mt-1 block">{totalSKUsAcrossPlatform} Buckets</span>
            <span className="text-[10px] text-slate-400 font-semibold block mt-1.5">
              Categories & Price catalogs
            </span>
          </div>
          <div className="h-10 w-10 bg-amber-50 text-amber-600 rounded-lg flex items-center justify-center">
            <FileCheck2 className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm flex items-center justify-between">
          <div>
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider block">Receipts Processed</span>
            <span className="text-2xl font-black text-slate-900 mt-1 block">{totalInvoicesAcrossPlatform} Invoices</span>
            <span className="text-[10px] text-emerald-600 font-semibold block mt-1.5">
              Across all stores
            </span>
          </div>
          <div className="h-10 w-10 bg-emerald-50 text-emerald-600 rounded-lg flex items-center justify-center">
            <TrendingUp className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm flex items-center justify-between">
          <div>
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider block">Subscriptions</span>
            <span className={`text-2xl font-black mt-1 block ${expiredStores > 0 ? 'text-red-700' : 'text-emerald-700'}`}>
              {expiredStores} Expired
            </span>
            <span className="text-[10px] text-slate-400 font-semibold block mt-1.5">
              {unlimitedStores} unlimited · {expiringSoon} expiring in 15d
            </span>
          </div>
          <div className={`h-10 w-10 rounded-lg flex items-center justify-center ${expiredStores > 0 ? 'bg-red-50 text-red-600' : 'bg-sky-50 text-sky-600'}`}>
            <Clock className="w-5 h-5" />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Provision new Tenant store form */}
        <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm h-fit">
          <h3 className="font-bold text-slate-800 text-lg mb-4 flex items-center gap-1.5">
            <PlusCircle className="w-5 h-5 text-indigo-600" />
            <span>Provision New Store</span>
          </h3>

          <form onSubmit={handleCreateTenant} className="space-y-4 text-xs">
            {error && <div className="bg-red-50 text-red-700 p-2.5 rounded-lg border-l-4 border-red-500">{error}</div>}
            {success && <div className="bg-emerald-50 text-emerald-700 p-2.5 rounded-lg border-l-4 border-emerald-500">{success}</div>}

            <div>
              <label className="block font-semibold text-slate-600 uppercase">Brand / Company Name</label>
              <input
                type="text"
                required
                placeholder="e.g. Threads of India"
                value={newTenantName}
                onChange={(e) => setNewTenantName(e.target.value)}
                className="mt-1 block w-full px-3 py-2 border rounded-xl text-sm focus:outline-none focus:ring-1 focus:ring-indigo-500 text-slate-900"
              />
            </div>

            {/* Owner login credentials */}
            <div className="pt-3 border-t border-slate-100 space-y-3">
              <span className="font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-indigo-500" /> Owner Login Account
              </span>

              <div>
                <label className="block font-semibold text-slate-600 uppercase">Owner Full Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Priya Mehta"
                  value={ownerFullName}
                  onChange={(e) => setOwnerFullName(e.target.value)}
                  className="mt-1 block w-full px-3 py-2 border rounded-xl text-sm focus:outline-none focus:ring-1 focus:ring-indigo-500 text-slate-900"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-600 uppercase">Owner Email (login ID)</label>
                <input
                  type="email"
                  required
                  placeholder="owner@theirstore.com"
                  value={ownerEmail}
                  onChange={(e) => setOwnerEmail(e.target.value)}
                  className="mt-1 block w-full px-3 py-2 border rounded-xl text-sm focus:outline-none focus:ring-1 focus:ring-indigo-500 text-slate-900"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-600 uppercase">Temporary Password</label>
                <input
                  type="text"
                  required
                  minLength={6}
                  placeholder="min. 6 characters"
                  value={ownerPassword}
                  onChange={(e) => setOwnerPassword(e.target.value)}
                  className="mt-1 block w-full px-3 py-2 border rounded-xl text-sm focus:outline-none focus:ring-1 focus:ring-indigo-500 text-slate-900 font-mono"
                />
                <p className="text-[10px] text-slate-400 mt-1">
                  Share this with the owner — they can change it from Change Password after signing in.
                </p>
              </div>
            </div>

            {/* Subscription */}
            <div className="pt-3 border-t border-slate-100 space-y-3">
              <span className="font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-indigo-500" /> Subscription Validity
              </span>

              <div>
                <select
                  value={plan}
                  onChange={(e) => setPlan(e.target.value as SubscriptionPlan)}
                  className="block w-full px-3 py-2 border rounded-xl text-sm focus:outline-none focus:ring-1 focus:ring-indigo-500 text-slate-900 bg-white"
                >
                  {PLAN_OPTIONS.map(p => (
                    <option key={p.value} value={p.value}>{p.label}</option>
                  ))}
                </select>
              </div>

              {plan === 'custom' && (
                <input
                  type="date"
                  required
                  value={customDate}
                  onChange={(e) => setCustomDate(e.target.value)}
                  className="block w-full px-3 py-2 border rounded-xl text-sm focus:outline-none focus:ring-1 focus:ring-indigo-500 text-slate-900"
                />
              )}

              <p className="text-[11px] text-slate-500">
                Expires on: <span className="font-bold text-slate-700">{formatExpiry(resolveExpiry(plan, customDate))}</span>
                {plan === 'unlimited' && ' — the store never locks out.'}
              </p>
            </div>

            <div className="bg-indigo-50 p-3.5 rounded-xl border border-indigo-100 text-[11px] text-indigo-700 leading-normal space-y-1">
              <span className="font-bold flex items-center gap-1 mb-1">
                <Sparkles className="w-3.5 h-3.5 animate-pulse" /> Automated Bootstrap:
              </span>
              Creates the tenant, its isolated data tables, default serial prefixes, clean settings, and the owner's login — ready to use immediately.
            </div>

            <button
              type="submit"
              disabled={creating}
              className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-sm shadow transition-all disabled:opacity-60"
            >
              {creating ? 'Provisioning...' : 'Bootstrap Tenant Store'}
            </button>
          </form>
        </div>

        {/* Global Tenants Directory list */}
        <div className="lg:col-span-2 bg-white p-5 rounded-2xl border border-slate-100 shadow-sm flex flex-col">
          <h3 className="font-bold text-slate-800 text-lg mb-4">Store Tenants Directory</h3>
          
          <div className="overflow-x-auto border rounded-xl">
            <table className="w-full text-left text-sm text-slate-600">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-100 text-slate-400 text-xs font-bold uppercase tracking-wider">
                  <th className="px-5 py-3">Store details</th>
                  <th className="px-5 py-3">Subscription</th>
                  <th className="px-5 py-3 text-center">SKUs</th>
                  <th className="px-5 py-3 text-center">Invoices</th>
                  <th className="px-5 py-3 text-right">Status Controls</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={5} className="text-center py-12">
                      <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-indigo-600 mx-auto"></div>
                    </td>
                  </tr>
                ) : tenants.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="text-center py-12 text-slate-400 text-xs">
                      No tenants registered on the platform database.
                    </td>
                  </tr>
                ) : (
                  tenants.map((t) => (
                    <tr key={t.id} className="hover:bg-slate-50/50 transition-colors">
                      <td className="px-5 py-3.5">
                        <div>
                          <p className="font-bold text-slate-900 tracking-tight">{t.name}</p>
                          {t.ownerEmail && (
                            <p className="text-[10px] text-slate-500 flex items-center gap-1 mt-0.5">
                              <Mail className="w-3 h-3 text-slate-400" />
                              <span>{t.ownerEmail}</span>
                            </p>
                          )}
                          <p className="text-[10px] text-slate-400 flex items-center gap-1 mt-0.5">
                            <Calendar className="w-3 h-3" />
                            <span>Since {new Date(t.createdAt).toLocaleDateString('en-IN', { dateStyle: 'medium' })}</span>
                          </p>
                        </div>
                      </td>
                      <td className="px-5 py-3.5">
                        {!t.subscriptionExpiresAt ? (
                          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-violet-50 text-violet-700 border border-violet-100 text-[10px] font-bold uppercase">
                            <InfinityIcon className="w-3.5 h-3.5" /> Unlimited
                          </span>
                        ) : isSubscriptionExpired(t) ? (
                          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-red-50 text-red-700 border border-red-100 text-[10px] font-bold uppercase">
                            <AlertTriangle className="w-3.5 h-3.5" /> Expired {formatExpiry(t.subscriptionExpiresAt)}
                          </span>
                        ) : (
                          <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold uppercase border ${
                            daysLeft(t.subscriptionExpiresAt) <= 15
                              ? 'bg-amber-50 text-amber-700 border-amber-100'
                              : 'bg-emerald-50 text-emerald-700 border-emerald-100'
                          }`}>
                            <Clock className="w-3.5 h-3.5" />
                            {formatExpiry(t.subscriptionExpiresAt)} · {daysLeft(t.subscriptionExpiresAt)}d
                          </span>
                        )}
                        <button
                          onClick={() => openRenew(t)}
                          className="block mt-1.5 text-[10px] font-bold text-indigo-600 hover:text-indigo-800 uppercase tracking-wide"
                        >
                          Manage plan →
                        </button>
                      </td>
                      <td className="px-5 py-3.5 text-center font-bold text-slate-800">{t.skuCount}</td>
                      <td className="px-5 py-3.5 text-center font-bold text-slate-800">{t.invoiceCount}</td>
                      <td className="px-5 py-3.5">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => handleToggleStatus(t.id, t.status)}
                            title={t.status === 'active' ? 'Click to suspend this store' : 'Click to re-activate this store'}
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold uppercase transition-all ${
                              t.status === 'active'
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-100 hover:bg-red-50 hover:text-red-700 hover:border-red-100'
                                : 'bg-red-50 text-red-700 border border-red-100 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-100'
                            }`}
                          >
                            {t.status === 'active' ? 'Active' : 'Suspended'}
                          </button>

                          <button
                            onClick={() => openEdit(t)}
                            title="Edit store"
                            aria-label={`Edit ${t.name}`}
                            className="p-2 rounded-xl border border-slate-200 text-slate-500 hover:bg-indigo-50 hover:text-indigo-600 hover:border-indigo-200 transition-all"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>

                          <button
                            onClick={() => openDelete(t)}
                            title="Delete store permanently"
                            aria-label={`Delete ${t.name}`}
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
        </div>

      </div>

      {/* Edit store modal */}
      {editTenant && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl shadow-xl max-w-sm w-full border border-slate-100 overflow-hidden">
            <div className="bg-slate-900 p-5 text-white">
              <h3 className="text-lg font-bold flex items-center gap-2">
                <Pencil className="w-5 h-5 text-indigo-400" />
                <span>Edit Store</span>
              </h3>
              <p className="text-xs text-slate-300 mt-1">ID: {editTenant.id}</p>
            </div>

            <form onSubmit={handleEdit} className="p-6 space-y-4 text-xs">
              {editError && (
                <div className="bg-red-50 text-red-700 p-2.5 rounded-lg border-l-4 border-red-500">{editError}</div>
              )}

              <div>
                <label className="block font-semibold text-slate-600 uppercase">Brand / Company Name</label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="mt-1 block w-full px-3 py-2 border rounded-xl text-sm focus:outline-none focus:ring-1 focus:ring-indigo-500 text-slate-900"
                />
                <p className="text-[10px] text-slate-400 mt-1">
                  Renames the tenant and its store settings — the owner sees the new name immediately.
                </p>
              </div>

              <div className="bg-slate-50 border border-slate-100 rounded-xl p-3 space-y-1.5">
                <div>
                  <span className="block text-slate-500 font-semibold uppercase text-[10px]">Owner login</span>
                  <span className="font-bold text-slate-800">{editTenant.ownerEmail || '—'}</span>
                </div>
                <div>
                  <span className="block text-slate-500 font-semibold uppercase text-[10px]">Subscription</span>
                  <span className="font-bold text-slate-800">{formatExpiry(editTenant.subscriptionExpiresAt)}</span>
                </div>
                <p className="text-[10px] text-slate-400 pt-1">
                  The login email is set by the owner's account and can't be changed here. Use Manage plan to change the subscription.
                </p>
              </div>

              <div className="pt-2 border-t border-slate-100 flex justify-end gap-2 text-sm">
                <button
                  type="button"
                  onClick={() => setEditTenant(null)}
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

      {/* Delete store modal */}
      {deleteTenant && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl shadow-xl max-w-sm w-full border border-slate-100 overflow-hidden">
            <div className="bg-red-600 p-5 text-white">
              <h3 className="text-lg font-bold flex items-center gap-2">
                <Trash2 className="w-5 h-5" />
                <span>Delete Store</span>
              </h3>
              <p className="text-xs text-red-100 mt-1">{deleteTenant.name}</p>
            </div>

            <form onSubmit={handleDelete} className="p-6 space-y-4 text-xs">
              {deleteError && (
                <div className="bg-red-50 text-red-700 p-2.5 rounded-lg border-l-4 border-red-500">{deleteError}</div>
              )}

              <div className="bg-red-50 border border-red-100 rounded-xl p-3.5 text-red-800 leading-relaxed">
                <span className="font-bold flex items-center gap-1.5 mb-1.5">
                  <AlertTriangle className="w-4 h-4" /> This cannot be undone.
                </span>
                Permanently erases <span className="font-bold">{deleteTenant.skuCount} SKUs</span>,{' '}
                <span className="font-bold">{deleteTenant.invoiceCount} invoices</span>, and every customer,
                credit ledger entry and setting belonging to this store. Its owner and staff will be
                blocked from signing in immediately.
              </div>

              <div>
                <label className="block font-semibold text-slate-600 uppercase">
                  Type <span className="text-red-600 font-mono normal-case">{deleteTenant.name}</span> to confirm
                </label>
                <div className="flex gap-2 mt-1">
                  <input
                    type="text"
                    autoFocus
                    autoComplete="off"
                    value={deleteConfirmText}
                    onChange={(e) => { setDeleteConfirmText(e.target.value); setDeleteError(''); }}
                    className="block w-full px-3 py-2 border rounded-xl text-sm focus:outline-none focus:ring-1 focus:ring-red-500 text-slate-900"
                  />
                  <button
                    type="button"
                    onClick={() => setDeleteConfirmText(deleteTenant.name)}
                    title="Fill in the store name"
                    className="shrink-0 px-3 rounded-xl border border-slate-200 text-slate-500 hover:bg-slate-50 font-semibold"
                  >
                    Fill
                  </button>
                </div>
                {deleteConfirmText.length > 0 && (
                  <p className={`mt-1 font-semibold ${namesMatch(deleteConfirmText, deleteTenant.name) ? 'text-emerald-600' : 'text-slate-400'}`}>
                    {namesMatch(deleteConfirmText, deleteTenant.name) ? '✓ Name matches — press Delete Forever' : 'Name does not match yet'}
                  </p>
                )}
              </div>

              <div className="pt-2 border-t border-slate-100 flex justify-end gap-2 text-sm">
                <button
                  type="button"
                  onClick={() => setDeleteTenant(null)}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={deleting}
                  className="px-4 py-2 rounded-lg bg-red-600 text-white hover:bg-red-700 font-semibold disabled:opacity-60"
                >
                  {deleting ? 'Deleting...' : 'Delete Forever'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Manage subscription modal */}
      {renewTenant && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl shadow-xl max-w-sm w-full border border-slate-100 overflow-hidden">
            <div className="bg-slate-900 p-5 text-white">
              <h3 className="text-lg font-bold flex items-center gap-2">
                <Clock className="w-5 h-5 text-indigo-400" />
                <span>Manage Subscription</span>
              </h3>
              <p className="text-xs text-slate-300 mt-1">{renewTenant.name}</p>
            </div>

            <form onSubmit={handleRenew} className="p-6 space-y-4 text-xs">
              <div className="bg-slate-50 border border-slate-100 rounded-xl p-3">
                <span className="block text-slate-500 font-semibold uppercase text-[10px]">Currently expires</span>
                <span className="font-bold text-slate-800 text-sm">{formatExpiry(renewTenant.subscriptionExpiresAt)}</span>
                {renewTenant.subscriptionExpiresAt && isSubscriptionExpired(renewTenant) && (
                  <span className="block text-red-600 font-bold mt-0.5">Expired — the owner and staff cannot sign in.</span>
                )}
              </div>

              <div>
                <label className="block font-semibold text-slate-600 uppercase">New Plan</label>
                <select
                  value={renewPlan}
                  onChange={(e) => setRenewPlan(e.target.value as SubscriptionPlan)}
                  className="mt-1 block w-full px-3 py-2 border rounded-xl text-sm focus:outline-none focus:ring-1 focus:ring-indigo-500 text-slate-900 bg-white"
                >
                  {PLAN_OPTIONS.map(p => (
                    <option key={p.value} value={p.value}>{p.label}</option>
                  ))}
                </select>
              </div>

              {renewPlan === 'custom' && (
                <input
                  type="date"
                  required
                  value={renewCustomDate}
                  onChange={(e) => setRenewCustomDate(e.target.value)}
                  className="block w-full px-3 py-2 border rounded-xl text-sm focus:outline-none focus:ring-1 focus:ring-indigo-500 text-slate-900"
                />
              )}

              <p className="text-[11px] text-slate-500">
                New expiry:{' '}
                <span className="font-bold text-slate-700">
                  {formatExpiry(resolveExpiry(
                    renewPlan,
                    renewCustomDate,
                    renewTenant.subscriptionExpiresAt && new Date(renewTenant.subscriptionExpiresAt).getTime() > Date.now()
                      ? new Date(renewTenant.subscriptionExpiresAt)
                      : new Date()
                  ))}
                </span>
                {renewPlan !== 'unlimited' && renewPlan !== 'custom' && ' (added on top of any remaining time)'}
              </p>

              <div className="pt-2 border-t border-slate-100 flex justify-end gap-2 text-sm">
                <button
                  type="button"
                  onClick={() => setRenewTenant(null)}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={renewing}
                  className="px-4 py-2 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 font-semibold disabled:opacity-60"
                >
                  {renewing ? 'Saving...' : 'Update Plan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
