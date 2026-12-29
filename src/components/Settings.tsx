import React, { useState, useEffect } from 'react';
import { getTenantSettings, updateTenantSettings, getStaffUsers, createStaffUser, updateUserStatus } from '../parseService';
import { TenantSettings, User } from '../types';
import { 
  Settings2, 
  Store, 
  Lock, 
  Percent, 
  HelpCircle, 
  Users, 
  ToggleLeft, 
  ToggleRight, 
  UserPlus,
  Save,
  ShieldAlert,
  CheckCircle2
} from 'lucide-react';

interface SettingsProps {
  tenantId: string;
}

export default function Settings({ tenantId }: SettingsProps) {
  const [settings, setSettings] = useState<TenantSettings | null>(null);
  const [staffList, setStaffList] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);

  // Edit states
  const [storeName, setStoreName] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [instagramLink, setInstagramLink] = useState('');
  const [whatsappGroupLink, setWhatsappGroupLink] = useState('');
  const [mandatoryCustomerName, setMandatoryCustomerName] = useState(false);
  const [mandatoryCustomerNumber, setMandatoryCustomerNumber] = useState(false);
  const [mandatoryNotes, setMandatoryNotes] = useState(false);
  const [invoicePrefix, setInvoicePrefix] = useState('');
  const [currentInvoiceNumber, setCurrentInvoiceNumber] = useState(1000);
  const [lowStockThreshold, setLowStockThreshold] = useState(10);
  const [enableGST, setEnableGST] = useState(false);
  const [gstRate, setGstRate] = useState(12);
  const [gstNumber, setGstNumber] = useState('');
  const [loyaltyPointsPer100, setLoyaltyPointsPer100] = useState(1);

  // New Staff state
  const [staffName, setStaffName] = useState('');
  const [staffUsername, setStaffUsername] = useState('');
  const [staffPassword, setStaffPassword] = useState('');
  const [staffError, setStaffError] = useState('');
  const [staffSuccess, setStaffSuccess] = useState('');
  const [staffLoading, setStaffLoading] = useState(false);

  const [saving, setSaving] = useState(false);
  const [success, setSuccess] = useState('');
  const [error, setError] = useState('');
  const [savedAt, setSavedAt] = useState<Date | null>(null);

  /** The exact values currently in the form. */
  const buildPayload = (): TenantSettings => ({
    tenantId,
    storeName,
    logoUrl: logoUrl.trim() || undefined,
    instagramLink: instagramLink.trim() || undefined,
    whatsappGroupLink: whatsappGroupLink.trim() || undefined,
    mandatoryCustomerName,
    mandatoryCustomerNumber,
    mandatoryNotes,
    invoicePrefix,
    currentInvoiceNumber,
    lowStockThreshold,
    enableGST,
    gstRate,
    gstNumber: gstNumber.trim() || undefined,
    loyaltyPointsPer100
  });

  const COMPARED_FIELDS: Array<{ key: keyof TenantSettings; label: string }> = [
    { key: 'storeName', label: 'Store Name' },
    { key: 'logoUrl', label: 'Logo URL' },
    { key: 'instagramLink', label: 'Instagram link' },
    { key: 'whatsappGroupLink', label: 'WhatsApp link' },
    { key: 'mandatoryCustomerName', label: 'Name mandatory' },
    { key: 'mandatoryCustomerNumber', label: 'Phone mandatory' },
    { key: 'mandatoryNotes', label: 'Notes mandatory' },
    { key: 'invoicePrefix', label: 'Receipt prefix' },
    { key: 'currentInvoiceNumber', label: 'Next invoice number' },
    { key: 'lowStockThreshold', label: 'Low stock threshold' },
    { key: 'enableGST', label: 'GST mode' },
    { key: 'gstRate', label: 'GST rate' },
    { key: 'gstNumber', label: 'GSTIN' },
    { key: 'loyaltyPointsPer100', label: 'Loyalty points' }
  ];

  // Treat undefined and '' as the same so an empty optional field isn't "changed"
  const normalize = (v: unknown) => (v === undefined || v === null ? '' : v);

  const diffFields = (a: TenantSettings, b: TenantSettings): string[] =>
    COMPARED_FIELDS.filter(f => normalize(a[f.key]) !== normalize(b[f.key])).map(f => f.label);

  // Anything edited but not yet saved?
  const unsavedFields = settings ? diffFields(buildPayload(), settings) : [];
  const isDirty = unsavedFields.length > 0;

  /** Push a settings record into the form fields. */
  const applySettings = (s: TenantSettings) => {
    setStoreName(s.storeName);
    setLogoUrl(s.logoUrl || '');
    setInstagramLink(s.instagramLink || '');
    setWhatsappGroupLink(s.whatsappGroupLink || '');
    setMandatoryCustomerName(s.mandatoryCustomerName);
    setMandatoryCustomerNumber(s.mandatoryCustomerNumber);
    setMandatoryNotes(s.mandatoryNotes);
    setInvoicePrefix(s.invoicePrefix);
    setCurrentInvoiceNumber(s.currentInvoiceNumber);
    setLowStockThreshold(s.lowStockThreshold);
    setEnableGST(s.enableGST);
    setGstRate(s.gstRate);
    setGstNumber(s.gstNumber || '');
    setLoyaltyPointsPer100(s.loyaltyPointsPer100);
  };

  const fetchSettingsAndStaff = async () => {
    setError('');
    try {
      const [setObj, staff] = await Promise.all([
        getTenantSettings(tenantId),
        getStaffUsers(tenantId)
      ]);
      setSettings(setObj);
      setStaffList(staff);
      applySettings(setObj);
    } catch (e: any) {
      console.error(e);
      setError(e?.message || 'Could not load your store settings from Back4App.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSettingsAndStaff();
  }, [tenantId]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSuccess('');
    setError('');

    try {
      const payload = buildPayload();
      await updateTenantSettings(payload);

      // Read the row back so "saved" means "confirmed stored on Back4App",
      // not just "the request didn't throw".
      const fresh = await getTenantSettings(tenantId);
      const rejected = diffFields(payload, fresh);

      if (rejected.length > 0) {
        setSettings(fresh);
        applySettings(fresh);
        setError(
          `The server did not keep these changes: ${rejected.join(', ')}. ` +
          `The form now shows what is actually stored. Check the class permissions for TenantSettings in Back4App.`
        );
      } else {
        setSettings(fresh);
        setSavedAt(new Date());
        setSuccess('Saved & verified on Back4App');
      }
    } catch (err: any) {
      setError(err.message || 'Failed to update settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setStaffError('');
    setStaffSuccess('');

    if (!staffName.trim() || !staffUsername.trim() || !staffPassword.trim()) {
      setStaffError('Please fill all fields.');
      return;
    }

    setStaffLoading(true);
    try {
      await createStaffUser(tenantId, staffUsername, staffName, staffPassword);
      setStaffSuccess('Staff user created successfully!');
      setStaffName('');
      setStaffUsername('');
      setStaffPassword('');
      // Reload staff list
      const staff = await getStaffUsers(tenantId);
      setStaffList(staff);
    } catch (err: any) {
      setStaffError(err.message || 'Failed to register staff.');
    } finally {
      setStaffLoading(false);
    }
  };

  const toggleStaffStatus = async (userId: string, currentStatus: 'active' | 'suspended') => {
    const nextStatus = currentStatus === 'active' ? 'suspended' : 'active';
    try {
      await updateUserStatus(userId, nextStatus);
      setStaffList(prev => prev.map(u => u.id === userId ? { ...u, status: nextStatus } : u));
    } catch (e) {
      alert("Failed to change staff status. Check Parse ACL permissions.");
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6 font-sans">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Store Settings & Staff</h1>
        <p className="text-sm text-slate-500">Configure receipt parameters, branding metadata, inclusive tax thresholds, and staff access credentials.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Main Settings Form */}
        <form onSubmit={handleSaveSettings} className="lg:col-span-2 bg-white p-6 rounded-2xl border border-slate-100 shadow-sm space-y-6">
          <div className="flex items-center justify-between border-b pb-4">
            <h3 className="font-bold text-slate-800 text-lg flex items-center gap-1.5">
              <Store className="w-5 h-5 text-indigo-600" />
              <span>Branding & Retail Details</span>
            </h3>
            {saving ? (
              <span className="text-xs text-indigo-600 font-bold animate-pulse">Saving changes...</span>
            ) : isDirty ? (
              <span className="text-xs text-amber-600 font-bold flex items-center gap-1">
                <ShieldAlert className="w-3.5 h-3.5" /> Unsaved changes
              </span>
            ) : savedAt ? (
              <span className="text-xs text-emerald-600 font-bold flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" /> All changes saved
              </span>
            ) : null}
          </div>

          {/* Save result — a failed save used to be completely invisible here */}
          {error && (
            <div className="bg-red-50 border-l-4 border-red-500 p-3.5 rounded-r-xl text-sm text-red-700">
              <div className="flex items-center gap-1.5 font-bold">
                <ShieldAlert className="w-4 h-4" /> Not saved
              </div>
              <p className="mt-1 text-xs leading-relaxed">{error}</p>
            </div>
          )}

          {success && !isDirty && (
            <div className="bg-emerald-50 border-l-4 border-emerald-500 p-3.5 rounded-r-xl text-sm text-emerald-700">
              <div className="flex items-center gap-1.5 font-bold">
                <CheckCircle2 className="w-4 h-4" /> {success}
              </div>
              {savedAt && (
                <p className="mt-1 text-xs">
                  Confirmed at {savedAt.toLocaleTimeString('en-IN')} — these values are what will load after a refresh.
                </p>
              )}
            </div>
          )}

          {isDirty && !saving && (
            <div className="bg-amber-50 border-l-4 border-amber-400 p-3.5 rounded-r-xl text-xs text-amber-800">
              <span className="font-bold">You have unsaved changes:</span> {unsavedFields.join(', ')}.
              <span className="block mt-0.5">Press “Save Configuration” below — refreshing now would discard them.</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 uppercase">Store Name</label>
              <input
                type="text"
                required
                value={storeName}
                onChange={(e) => setStoreName(e.target.value)}
                className="mt-1 block w-full px-3 py-2 border rounded-xl text-sm text-slate-950 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 uppercase">Logo Image URL</label>
              <input
                type="text"
                placeholder="e.g. https://domain.com/logo.png"
                value={logoUrl}
                onChange={(e) => setLogoUrl(e.target.value)}
                className="mt-1 block w-full px-3 py-2 border rounded-xl text-sm text-slate-950 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 uppercase">Instagram link</label>
              <input
                type="text"
                placeholder="e.g. https://instagram.com/stylespire"
                value={instagramLink}
                onChange={(e) => setInstagramLink(e.target.value)}
                className="mt-1 block w-full px-3 py-2 border rounded-xl text-sm text-slate-950 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 uppercase">WhatsApp Updates group Link</label>
              <input
                type="text"
                placeholder="e.g. https://chat.whatsapp.com/group-hash"
                value={whatsappGroupLink}
                onChange={(e) => setWhatsappGroupLink(e.target.value)}
                className="mt-1 block w-full px-3 py-2 border rounded-xl text-sm text-slate-950 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          <div className="border-t border-slate-100 pt-6 space-y-4">
            <h4 className="text-xs font-bold text-slate-400 uppercase tracking-widest">Billing Validations</h4>
            
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <label className="flex items-center gap-2 p-3 bg-slate-50 border rounded-xl cursor-pointer">
                <input
                  type="checkbox"
                  checked={mandatoryCustomerName}
                  onChange={(e) => setMandatoryCustomerName(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600"
                />
                <span className="text-xs font-semibold text-slate-700">Name is Mandatory</span>
              </label>

              <label className="flex items-center gap-2 p-3 bg-slate-50 border rounded-xl cursor-pointer">
                <input
                  type="checkbox"
                  checked={mandatoryCustomerNumber}
                  onChange={(e) => setMandatoryCustomerNumber(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600"
                />
                <span className="text-xs font-semibold text-slate-700">Phone is Mandatory</span>
              </label>

              <label className="flex items-center gap-2 p-3 bg-slate-50 border rounded-xl cursor-pointer">
                <input
                  type="checkbox"
                  checked={mandatoryNotes}
                  onChange={(e) => setMandatoryNotes(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600"
                />
                <span className="text-xs font-semibold text-slate-700">Notes is Mandatory</span>
              </label>
            </div>
          </div>

          <div className="border-t border-slate-100 pt-6 grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 uppercase">Receipt Prefix</label>
              <input
                type="text"
                value={invoicePrefix}
                onChange={(e) => setInvoicePrefix(e.target.value)}
                className="mt-1 block w-full px-3 py-2 border rounded-xl text-sm text-slate-950 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 uppercase">Next Invoice Number</label>
              <input
                type="number"
                value={currentInvoiceNumber}
                onChange={(e) => setCurrentInvoiceNumber(parseInt(e.target.value) || 1000)}
                className="mt-1 block w-full px-3 py-2 border rounded-xl text-sm text-slate-950 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 uppercase">Low Stock Threshold</label>
              <input
                type="number"
                value={lowStockThreshold}
                onChange={(e) => setLowStockThreshold(parseInt(e.target.value) || 10)}
                className="mt-1 block w-full px-3 py-2 border rounded-xl text-sm text-slate-950 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          {/* GST Mode setup */}
          <div className="border-t border-slate-100 pt-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-sm font-bold text-slate-800">Tax Settings (Inclusive GST)</h4>
                <p className="text-[11px] text-slate-400">Configure GST rates for invoices</p>
              </div>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={enableGST}
                  onChange={(e) => setEnableGST(e.target.checked)}
                  className="rounded text-indigo-600 border-slate-300"
                />
                <span className="text-xs font-bold text-indigo-600">GST Mode Active</span>
              </label>
            </div>

            {enableGST && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 uppercase">GST Rate (%)</label>
                  <select
                    value={gstRate}
                    onChange={(e) => setGstRate(parseInt(e.target.value))}
                    className="mt-1 block w-full px-3 py-2 border rounded-xl text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value={5}>5% (Hosiery / Handlooms)</option>
                    <option value={12}>12% (Apparel / Ready-mades)</option>
                    <option value={18}>18% (Luxury fashion/Leathers)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 uppercase">GSTIN Registration Number</label>
                  <input
                    type="text"
                    placeholder="e.g. 27AAAAA1111A1Z1"
                    value={gstNumber}
                    onChange={(e) => setGstNumber(e.target.value.toUpperCase())}
                    className="mt-1 block w-full px-3 py-2 border rounded-xl text-sm text-slate-950 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Loyalty Point config */}
          <div className="border-t border-slate-100 pt-6 space-y-4">
            <div>
              <h4 className="text-sm font-bold text-slate-800">Customer Loyalty Rewards</h4>
              <p className="text-[11px] text-slate-400">Configure how many loyalty points customers earn per expenditure tier</p>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 uppercase">Points Issued per ₹100 spent</label>
              <input
                type="number"
                min={0}
                value={loyaltyPointsPer100}
                onChange={(e) => setLoyaltyPointsPer100(parseInt(e.target.value) || 1)}
                className="mt-1 block w-24 px-3 py-1.5 border rounded-xl text-sm focus:outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className={`w-full flex items-center justify-center gap-1.5 py-3 font-bold rounded-xl text-sm shadow-md transition-all disabled:opacity-60 ${
              isDirty || !savedAt
                ? 'bg-indigo-600 hover:bg-indigo-700 text-white'
                : 'bg-emerald-600 hover:bg-emerald-700 text-white'
            }`}
          >
            {saving ? (
              <>
                <Save className="w-4 h-4 animate-pulse" />
                <span>Saving changes...</span>
              </>
            ) : !isDirty && savedAt ? (
              <>
                <CheckCircle2 className="w-4 h-4" />
                <span>Saved — nothing left to save</span>
              </>
            ) : (
              <>
                <Save className="w-4 h-4" />
                <span>Save Configuration{isDirty ? ` (${unsavedFields.length} change${unsavedFields.length > 1 ? 's' : ''})` : ''}</span>
              </>
            )}
          </button>
        </form>

        {/* Staff Management Panel */}
        <div className="space-y-6">
          {/* Add Staff form */}
          <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm space-y-4">
            <h3 className="font-bold text-slate-800 text-base flex items-center gap-1.5 border-b pb-3">
              <UserPlus className="w-5 h-5 text-indigo-600" />
              <span>Create Staff User</span>
            </h3>

            <form onSubmit={handleAddStaff} className="space-y-3 text-xs">
              {staffError && <div className="bg-red-50 text-red-700 p-2 rounded">{staffError}</div>}
              {staffSuccess && <div className="bg-emerald-50 text-emerald-700 p-2 rounded">{staffSuccess}</div>}

              <div>
                <label className="block font-semibold text-slate-600 uppercase">Staff Full Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. James Smith"
                  value={staffName}
                  onChange={(e) => setStaffName(e.target.value)}
                  className="mt-1 block w-full px-3 py-2 border rounded-xl text-sm focus:outline-none focus:ring-1 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-600 uppercase">Username / Email</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. james@store.com"
                  value={staffUsername}
                  onChange={(e) => setStaffUsername(e.target.value)}
                  className="mt-1 block w-full px-3 py-2 border rounded-xl text-sm focus:outline-none focus:ring-1 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-600 uppercase">Initial Password</label>
                <input
                  type="password"
                  required
                  placeholder="••••••••"
                  value={staffPassword}
                  onChange={(e) => setStaffPassword(e.target.value)}
                  className="mt-1 block w-full px-3 py-2 border rounded-xl text-sm focus:outline-none focus:ring-1 focus:ring-indigo-500"
                />
              </div>

              <button
                type="submit"
                disabled={staffLoading}
                className="w-full py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-xs"
              >
                {staffLoading ? 'Registering...' : 'Register Staff Account'}
              </button>
            </form>
          </div>

          {/* Active Staff List */}
          <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm space-y-4">
            <h3 className="font-bold text-slate-800 text-base flex items-center gap-1.5">
              <Users className="w-5 h-5 text-indigo-600" />
              <span>Counter Operators ({staffList.length})</span>
            </h3>

            <div className="space-y-3">
              {staffList.length === 0 ? (
                <p className="text-xs text-slate-400 text-center py-4">No secondary staff accounts registered.</p>
              ) : (
                staffList.map((operator) => (
                  <div key={operator.id} className="p-3 bg-slate-50 border border-slate-100 rounded-xl flex items-center justify-between text-xs">
                    <div>
                      <p className="font-bold text-slate-800">{operator.fullName}</p>
                      <p className="text-slate-500 mt-0.5">{operator.username}</p>
                    </div>
                    <button
                      onClick={() => toggleStaffStatus(operator.id, operator.status)}
                      className={`px-2 py-1 rounded text-[10px] font-bold uppercase transition-all ${
                        operator.status === 'active' 
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-100 hover:bg-red-50 hover:text-red-700 hover:border-red-100' 
                          : 'bg-red-50 text-red-700 border border-red-100 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-100'
                      }`}
                    >
                      {operator.status === 'active' ? 'Active' : 'Suspended'}
                    </button>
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
