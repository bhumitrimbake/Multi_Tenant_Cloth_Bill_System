import React, { useState, useEffect } from 'react';
import { restoreCurrentUser, logout, getTenant, changePassword } from './parseService';
import { User, Tenant, CreatedInvoice } from './types';
import { demoOwnerUser, demoSuperAdminUser, demoTenant } from './demoData';
import Auth from './components/Auth';
import Dashboard from './components/Dashboard';
import POS from './components/POS';
import Inventory from './components/Inventory';
import InvoiceHistory from './components/InvoiceHistory';
import CustomerCRM from './components/CustomerCRM';
import Settings from './components/Settings';
import SuperAdmin from './components/SuperAdmin';
import ErrorBoundary from './components/ErrorBoundary';
import { 
  Building2, 
  ShoppingBag, 
  Tags, 
  Receipt, 
  Users, 
  Settings2, 
  ShieldCheck, 
  LogOut, 
  TrendingUp,
  Menu,
  X,
  Sparkles,
  KeyRound
} from 'lucide-react';

export default function App() {
  const isDemo = typeof window !== 'undefined' && window.location.search.includes('demo=1');
  const demoTab = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('tab') : null;

  const [currentUser, setCurrentUser] = useState<User | null>(
    isDemo ? (demoTab === 'super' ? demoSuperAdminUser : demoOwnerUser) : null
  );
  const [authReady, setAuthReady] = useState(isDemo);
  const [tenant, setTenant] = useState<Tenant | null>(isDemo ? demoTenant : null);
  // Start on the tab that matches the role — a super admin owns no store, so mounting
  // the store Dashboard first would query (and create) settings for an empty tenantId.
  const [activeTab, setActiveTab] = useState<'dashboard' | 'pos' | 'inventory' | 'history' | 'crm' | 'settings' | 'super'>(
    demoTab ? (demoTab as any) : (currentUser?.role === 'super_admin' ? 'super' : 'dashboard')
  );
  
  // Highlighting/auto-viewing newly printed invoice
  const [newInvoiceId, setNewInvoiceId] = useState<string | null>(null);
  const [checkoutNotice, setCheckoutNotice] = useState<string | null>(null);

  // Mobile menu
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Change password modal
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [passwordSaving, setPasswordSaving] = useState(false);

  useEffect(() => {
    if (isDemo) return;
    let active = true;
    restoreCurrentUser().then(user => {
      if (!active) return;
      setCurrentUser(user);
      setAuthReady(true);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const expireSession = () => {
      logout();
      setCurrentUser(null);
      setTenant(null);
    };
    window.addEventListener('billing-session-expired', expireSession);
    return () => window.removeEventListener('billing-session-expired', expireSession);
  }, []);

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError('');
    if (newPassword.length < 6) {
      setPasswordError('Password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('Passwords do not match.');
      return;
    }
    setPasswordSaving(true);
    try {
      await changePassword(newPassword);
      alert('Password changed successfully. Please sign in again with your new password.');
      setShowPasswordModal(false);
      setNewPassword('');
      setConfirmPassword('');
      handleLogout();
    } catch (err: any) {
      setPasswordError(err.message || 'Failed to change password.');
    } finally {
      setPasswordSaving(false);
    }
  };

  useEffect(() => {
    async function loadTenantDetails() {
      if (currentUser && currentUser.tenantId) {
        try {
          const t = await getTenant(currentUser.tenantId);
          setTenant(t);
        } catch (e) {
          console.error("Failed to load tenant:", e);
        }
      } else {
        setTenant(null);
      }
    }

    loadTenantDetails();

    // Default tab based on role
    if (currentUser) {
      if (currentUser.role === 'super_admin') {
        setActiveTab('super');
      } else {
        setActiveTab('dashboard');
      }
    }
  }, [currentUser]);

  const handleAuthSuccess = (user: User) => {
    setCurrentUser(user);
  };

  const handleLogout = () => {
    logout();
    setCurrentUser(null);
    setTenant(null);
  };

  const handleInvoiceCreated = (invoice: CreatedInvoice) => {
    // Auto shift to history and open the new bill; carry over anything that
    // could not be confirmed so the cashier actually sees it
    setNewInvoiceId(invoice.id);
    setCheckoutNotice(invoice.warnings?.length ? invoice.warnings.join(' ') : null);
    setActiveTab('history');
  };

  if (!authReady) {
    return <div className="min-h-screen bg-slate-50 flex items-center justify-center text-sm text-slate-500">Checking your session…</div>;
  }

  if (!currentUser) {
    return <Auth onAuthSuccess={handleAuthSuccess} />;
  }

  // Navigation Links definition
  const navigationItems = [
    { id: 'dashboard' as const, label: 'Dashboard', icon: TrendingUp, roles: ['owner', 'staff'] },
    { id: 'pos' as const, label: 'Billing POS', icon: ShoppingBag, roles: ['owner', 'staff'] },
    { id: 'inventory' as const, label: 'QR Inventory', icon: Tags, roles: ['owner', 'staff'] },
    { id: 'history' as const, label: 'Receipts & History', icon: Receipt, roles: ['owner', 'staff'] },
    { id: 'crm' as const, label: 'Customer CRM', icon: Users, roles: ['owner', 'staff'] },
    { id: 'settings' as const, label: 'Store Settings', icon: Settings2, roles: ['owner'] },
    { id: 'super' as const, label: 'Super Admin', icon: ShieldCheck, roles: ['super_admin'] },
  ].filter(item => item.roles.includes(currentUser.role));

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col md:flex-row text-slate-800 font-sans">
      
      {/* MOBILE HEADER */}
      <div className="md:hidden bg-slate-900 text-white p-4 flex items-center justify-between sticky top-0 z-40">
        <div className="flex items-center gap-2">
          <div className="h-8 w-8 rounded-lg bg-indigo-500 flex items-center justify-center text-white font-black text-sm">
            <Building2 className="w-4.5 h-4.5" />
          </div>
          <div>
            <h1 className="text-xs font-bold leading-tight">{tenant?.name || 'Central Platform'}</h1>
            <p className="text-[10px] text-indigo-300 capitalize">{currentUser.role === 'super_admin' ? 'Platform Administrator' : currentUser.fullName}</p>
          </div>
        </div>
        
        <button 
          onClick={() => setMobileMenuOpen(!mobileMenuOpen)} 
          className="p-1.5 hover:bg-slate-800 rounded-lg"
        >
          {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {/* MOBILE DRAWER */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 top-[60px] bg-slate-950/80 backdrop-blur-sm z-30 md:hidden" onClick={() => setMobileMenuOpen(false)}>
          <div className="bg-slate-900 text-white p-4 w-64 h-full flex flex-col space-y-2" onClick={e => e.stopPropagation()}>
            {navigationItems.map(item => (
              <button
                key={item.id}
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-semibold transition-all ${
                  activeTab === item.id 
                    ? 'bg-indigo-600 text-white' 
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <item.icon className="w-5 h-5" />
                <span>{item.label}</span>
              </button>
            ))}
            <div className="border-t border-slate-800 pt-4 mt-auto">
              <button
                onClick={() => {
                  setShowPasswordModal(true);
                  setMobileMenuOpen(false);
                }}
                className="w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-semibold text-slate-300 hover:bg-slate-800 hover:text-white transition-all"
              >
                <KeyRound className="w-5 h-5" />
                <span>Change Password</span>
              </button>
              <button
                onClick={handleLogout}
                className="w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-bold text-red-400 hover:bg-red-900/20 hover:text-red-300 transition-all"
              >
                <LogOut className="w-5 h-5" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DESKTOP SIDEBAR */}
      <div className="hidden md:flex flex-col w-64 bg-slate-900 text-white p-5 space-y-6 sticky top-0 h-screen shrink-0 border-r border-slate-800">
        
        {/* Branding Title */}
        <div className="flex items-center gap-2.5 border-b border-slate-800 pb-5">
          <div className="h-9 w-9 rounded-xl bg-indigo-600 flex items-center justify-center text-white font-black text-base shadow-lg shadow-indigo-500/20">
            <Building2 className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-sm font-black leading-none tracking-tight truncate max-w-[150px]">
              {tenant?.name || 'Platform Console'}
            </h1>
            <span className="text-[10px] text-slate-400 block mt-0.5 capitalize font-semibold flex items-center gap-0.5">
              <Sparkles className="w-3 h-3 text-indigo-400 animate-pulse" />
              <span>{currentUser.role.replace('_', ' ')}</span>
            </span>
          </div>
        </div>

        {/* Navigation directory List */}
        <div className="flex-1 space-y-1.5 overflow-y-auto">
          {navigationItems.map(item => (
            <button
              key={item.id}
              onClick={() => setActiveTab(item.id)}
              className={`w-full flex items-center gap-3.5 px-4 py-3 rounded-xl text-xs font-bold uppercase tracking-wider transition-all ${
                activeTab === item.id 
                  ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/10' 
                  : 'text-slate-400 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <item.icon className="w-4.5 h-4.5 shrink-0" />
              <span>{item.label}</span>
            </button>
          ))}
        </div>

        {/* Profile Info & Logout */}
        <div className="border-t border-slate-800 pt-4 flex flex-col space-y-3.5">
          <div className="px-1 text-xs">
            <span className="text-slate-400 block font-semibold">Logged in as:</span>
            <span className="font-bold text-slate-200 block truncate max-w-[190px] mt-0.5">{currentUser.fullName}</span>
          </div>

          <button
            onClick={() => setShowPasswordModal(true)}
            className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl border border-slate-700 text-slate-300 hover:bg-slate-800 hover:text-white text-xs font-bold uppercase tracking-wider transition-all"
          >
            <KeyRound className="w-4 h-4" />
            <span>Change Password</span>
          </button>

          <button
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl border border-red-500/30 text-red-400 hover:bg-red-500/10 hover:text-red-300 text-xs font-bold uppercase tracking-wider transition-all"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {/* MAIN VIEW CONTROLLER */}
      <main className="flex-1 p-4 md:p-8 max-w-7xl mx-auto w-full overflow-hidden">
        <ErrorBoundary key={activeTab} label={navigationItems.find(n => n.id === activeTab)?.label}>
          {activeTab === 'dashboard' && <Dashboard tenantId={currentUser.tenantId} currentUser={currentUser} />}
          {activeTab === 'pos' && <POS tenantId={currentUser.tenantId} currentUser={currentUser} onInvoiceCreated={handleInvoiceCreated} />}
          {activeTab === 'inventory' && <Inventory tenantId={currentUser.tenantId} />}
          {activeTab === 'history' && <InvoiceHistory tenantId={currentUser.tenantId} newInvoiceId={newInvoiceId} onClearNewInvoice={() => setNewInvoiceId(null)} notice={checkoutNotice} onClearNotice={() => setCheckoutNotice(null)} />}
          {activeTab === 'crm' && <CustomerCRM tenantId={currentUser.tenantId} />}
          {activeTab === 'settings' && <Settings tenantId={currentUser.tenantId} />}
          {activeTab === 'super' && <SuperAdmin />}
        </ErrorBoundary>
      </main>

      {/* CHANGE PASSWORD MODAL */}
      {showPasswordModal && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl shadow-xl max-w-sm w-full border border-slate-100 overflow-hidden">
            <div className="bg-slate-900 p-5 text-white flex items-center gap-2">
              <KeyRound className="w-5 h-5 text-indigo-400" />
              <h3 className="text-lg font-bold">Change Password</h3>
            </div>
            <form onSubmit={handleChangePassword} className="p-6 space-y-4">
              {passwordError && (
                <div className="bg-red-50 border-l-4 border-red-500 p-3 text-sm text-red-700 rounded-r-lg">
                  {passwordError}
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-slate-600 uppercase">New Password</label>
                <input
                  type="password"
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="••••••••"
                  className="mt-1 block w-full px-3 py-2 border border-slate-200 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 uppercase">Confirm New Password</label>
                <input
                  type="password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                  className="mt-1 block w-full px-3 py-2 border border-slate-200 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                />
              </div>
              <p className="text-[11px] text-slate-500">
                After changing your password you will be signed out and must sign in again.
              </p>
              <div className="pt-2 border-t border-slate-100 flex justify-end gap-2 text-sm">
                <button
                  type="button"
                  onClick={() => {
                    setShowPasswordModal(false);
                    setPasswordError('');
                    setNewPassword('');
                    setConfirmPassword('');
                  }}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={passwordSaving}
                  className="px-4 py-2 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 font-semibold disabled:opacity-60"
                >
                  {passwordSaving ? 'Saving...' : 'Update Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}
