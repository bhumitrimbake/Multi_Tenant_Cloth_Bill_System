// Use the browser dist build — the default ESM entry breaks under Vite
// ("Cannot read properties of undefined (reading 'currentInstallationId')").
// The dist build is UMD, so unwrap whichever interop layer actually holds the SDK.
// @ts-ignore - no type declarations for the dist build
import * as ParseNS from 'parse/dist/parse.min.js';
const Parse: any =
  [(ParseNS as any).default?.default, (ParseNS as any).default, ParseNS, (globalThis as any).Parse]
    .find(c => c && typeof c.initialize === 'function');
if (!Parse) {
  throw new Error('Parse SDK failed to load.');
}

// In the browser Parse defaults to "single instance" mode: every copy of the same
// record (e.g. a customer loaded by POS and again at checkout) shares one state and
// one save queue, so a single save that never settles blocks every later save of
// that record. This app converts Parse objects to plain objects straight away and
// never relies on shared instances, so give each fetch its own independent state.
Parse.Object.disableSingleInstance();
import {
  Tenant,
  TenantSettings,
  SKU,
  Invoice,
  Customer,
  User,
  DatabaseConfig,
  CreditTransaction,
  LineItem,
  TenantStatus,
  CreatedInvoice
} from './types';
import {
  demoTenant,
  demoSettings,
  demoSKUs,
  demoCustomers,
  demoInvoices,
  demoCredits
} from './demoData';

const isDemo = () => typeof window !== 'undefined' && window.location.search.includes('demo=1');

const STORAGE_PREFIX = 'billing_system_';
const CONFIG_KEY = STORAGE_PREFIX + 'db_config';
const CURRENT_USER_KEY = STORAGE_PREFIX + 'current_user';

// Legacy mock-mode localStorage keys — cleared on load so no fake data lingers
const LEGACY_MOCK_KEYS = [
  'users', 'tenants', 'settings', 'skus', 'customers', 'invoices', 'credits'
].map(k => STORAGE_PREFIX + k);
LEGACY_MOCK_KEYS.forEach(k => localStorage.removeItem(k));

// Credentials can come from build-time env vars (recommended) or the in-app setup modal
const ENV_APP_ID = (import.meta as any).env?.VITE_PARSE_APP_ID || '';
const ENV_JS_KEY = (import.meta as any).env?.VITE_PARSE_JS_KEY || '';
const ENV_SERVER_URL = (import.meta as any).env?.VITE_PARSE_SERVER_URL || 'https://parseapi.back4app.com';

export function getDatabaseConfig(): DatabaseConfig {
  if (ENV_APP_ID && ENV_JS_KEY) {
    return {
      appId: ENV_APP_ID,
      jsKey: ENV_JS_KEY,
      serverUrl: ENV_SERVER_URL,
      isConfigured: true
    };
  }
  const saved = localStorage.getItem(CONFIG_KEY);
  if (saved) {
    try {
      const parsed = JSON.parse(saved);
      return {
        appId: parsed.appId || '',
        jsKey: parsed.jsKey || '',
        serverUrl: parsed.serverUrl || 'https://parseapi.back4app.com',
        isConfigured: Boolean(parsed.appId && parsed.jsKey)
      };
    } catch (e) {
      // ignore corrupt config
    }
  }
  return {
    appId: '',
    jsKey: '',
    serverUrl: 'https://parseapi.back4app.com',
    isConfigured: false
  };
}

export function saveDatabaseConfig(config: DatabaseConfig) {
  localStorage.setItem(CONFIG_KEY, JSON.stringify(config));
  if (config.isConfigured) {
    initializeParse(config);
  }
}

function initializeParse(config: DatabaseConfig) {
  Parse.initialize(config.appId, config.jsKey);
  Parse.serverURL = config.serverUrl;
}

// Initialize on load if configured
const initialConfig = getDatabaseConfig();
if (initialConfig.isConfigured) {
  try {
    initializeParse(initialConfig);
  } catch (e) {
    console.error('Parse initialization failed:', e);
  }
}

export function isParseConfigured(): boolean {
  return getDatabaseConfig().isConfigured;
}

/** Remembers whether the optional Cloud Code function exists, so we ask at most once. */
let cloudCreateInvoiceAvailable: boolean | null = null;

/**
 * Rejects if `promise` hasn't settled in `ms`. Network calls in the checkout path
 * are wrapped in this so a stalled request surfaces an error instead of hanging
 * the UI on a spinner forever.
 */
function withTimeout<T = any>(promise: any, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    Promise.resolve(promise).then(
      (value: T) => { clearTimeout(timer); resolve(value); },
      (error: any) => { clearTimeout(timer); reject(error); }
    );
  });
}

function requireParse() {
  if (!isParseConfigured()) {
    throw new Error(
      'Back4App is not configured. Open the database setup (top-right on the sign-in screen) and enter your Back4App Application ID and JavaScript Key, or set VITE_PARSE_APP_ID / VITE_PARSE_JS_KEY in your .env file.'
    );
  }
}

function mapTenant(t: any): Tenant {
  const expiry = t.get('subscriptionExpiresAt');
  return {
    id: t.id,
    name: t.get('name'),
    logoUrl: t.get('logoUrl'),
    instagramLink: t.get('instagramLink'),
    whatsappGroupLink: t.get('whatsappGroupLink'),
    status: (t.get('status') || 'active') as TenantStatus,
    createdAt: t.get('createdAt') || new Date(),
    ownerEmail: t.get('ownerEmail') || '',
    subscriptionExpiresAt: expiry ? new Date(expiry) : null
  };
}

/** A tenant is expired when it has an expiry date that is in the past. Null = unlimited. */
export function isSubscriptionExpired(tenant: Pick<Tenant, 'subscriptionExpiresAt'>): boolean {
  if (!tenant.subscriptionExpiresAt) return false;
  return new Date(tenant.subscriptionExpiresAt).getTime() < Date.now();
}

/**
 * Parse switches the active session to any user created via signUp.
 * Run the signup inside this helper so the caller's own session is restored afterwards.
 */
async function preservingSession<T>(fn: () => Promise<T>): Promise<T> {
  const callerToken = Parse.User.current()?.getSessionToken();
  try {
    return await fn();
  } finally {
    if (callerToken && Parse.User.current()?.getSessionToken() !== callerToken) {
      try {
        await Parse.User.become(callerToken);
      } catch (e) {
        console.warn('Could not restore the original session:', e);
      }
    }
  }
}

function mapParseUser(parseUser: any): User {
  return {
    id: parseUser.id,
    tenantId: parseUser.get('tenantId') || '',
    username: parseUser.getUsername() || '',
    role: parseUser.get('role') || 'staff',
    fullName: parseUser.get('fullName') || 'Unknown',
    status: parseUser.get('status') || 'active',
    createdAt: parseUser.get('createdAt') || new Date()
  };
}

// AUTHENTICATION
export async function login(usernameInput: string, passwordInput: string): Promise<User> {
  requireParse();
  const normalizedUser = usernameInput.trim().toLowerCase();

  const parseUser = await Parse.User.logIn(normalizedUser, passwordInput);
  const userObj = mapParseUser(parseUser);

  if (userObj.status === 'suspended') {
    await Parse.User.logOut();
    throw new Error('Your account has been suspended.');
  }

  if (userObj.tenantId && userObj.role !== 'super_admin') {
    const tenant = await getTenant(userObj.tenantId);
    // The store was deleted — leave no way in, even if the login record survived
    if (!tenant) {
      await Parse.User.logOut();
      throw new Error('This store no longer exists. Please contact the platform administrator.');
    }
    if (tenant && tenant.status === 'suspended') {
      await Parse.User.logOut();
      throw new Error('This store/tenant has been suspended by the Admin.');
    }
    if (tenant && isSubscriptionExpired(tenant)) {
      await Parse.User.logOut();
      const on = new Date(tenant.subscriptionExpiresAt!).toLocaleDateString('en-IN', { dateStyle: 'medium' });
      throw new Error(`Your subscription expired on ${on}. Please contact the platform administrator to renew.`);
    }
  }

  localStorage.setItem(CURRENT_USER_KEY, JSON.stringify(userObj));
  return userObj;
}

export async function changePassword(newPassword: string): Promise<void> {
  requireParse();
  const current = Parse.User.current();
  if (!current) {
    throw new Error('Your session has expired. Please sign out and sign in again, then retry.');
  }
  current.setPassword(newPassword);
  await current.save();
  // Parse revokes all sessions on password change — force a clean re-login
  localStorage.removeItem(CURRENT_USER_KEY);
}

export function logout() {
  if (isParseConfigured()) {
    Parse.User.logOut().catch(() => { /* session may already be invalid */ });
  }
  localStorage.removeItem(CURRENT_USER_KEY);
}

export function getCurrentUser(): User | null {
  const saved = localStorage.getItem(CURRENT_USER_KEY);
  if (saved) {
    try {
      const user = JSON.parse(saved);
      user.createdAt = new Date(user.createdAt);
      return user;
    } catch (e) {
      // ignore
    }
  }
  return null;
}

/**
 * The UI's cached profile is not proof that Parse still accepts its session.
 * Validate the SDK's persisted session before showing authenticated screens.
 */
export async function restoreCurrentUser(): Promise<User | null> {
  if (isDemo()) return getCurrentUser();
  const cachedUser = getCurrentUser();
  if (!cachedUser || !isParseConfigured()) return null;

  const parseUser = Parse.User.current();
  if (!parseUser || parseUser.id !== cachedUser.id) {
    localStorage.removeItem(CURRENT_USER_KEY);
    return null;
  }

  try {
    await parseUser.fetch();
    return mapParseUser(parseUser);
  } catch (error: any) {
    // Parse error 209 means the server has revoked/expired this session.
    if (error?.code === 209 || error?.code === 101) {
      await Parse.User.logOut().catch(() => undefined);
      localStorage.removeItem(CURRENT_USER_KEY);
      return null;
    }
    // Preserve the signed-in UI on transient network/server errors. The actual
    // request will show its normal error and the user can retry when online.
    return cachedUser;
  }
}

export async function registerTenant(
  storeName: string,
  ownerEmail: string,
  passwordInput: string,
  ownerFullName: string
): Promise<User> {
  requireParse();
  const normalizedEmail = ownerEmail.trim().toLowerCase();

  // 1. Create Tenant
  const TenantObj = Parse.Object.extend('Tenant');
  const tenant = new TenantObj();
  tenant.set('name', storeName);
  tenant.set('status', 'active');
  const savedTenant = await tenant.save();

  // 2. Create TenantSettings
  const SettingsObj = Parse.Object.extend('TenantSettings');
  const settings = new SettingsObj();
  settings.set('tenantId', savedTenant.id);
  settings.set('storeName', storeName);
  settings.set('mandatoryCustomerName', false);
  settings.set('mandatoryCustomerNumber', false);
  settings.set('mandatoryNotes', false);
  settings.set('invoicePrefix', storeName.substring(0, 3).toUpperCase() + '-');
  settings.set('currentInvoiceNumber', 1000);
  settings.set('lowStockThreshold', 10);
  settings.set('enableGST', false);
  settings.set('gstRate', 0);
  settings.set('loyaltyPointsPer100', 1);
  await settings.save();

  // 3. Register the owner user
  const user = new Parse.User();
  user.setUsername(normalizedEmail);
  user.setPassword(passwordInput);
  user.setEmail(normalizedEmail);
  user.set('fullName', ownerFullName);
  user.set('role', 'owner');
  user.set('tenantId', savedTenant.id);
  user.set('status', 'active');

  let registeredUser: any;
  try {
    registeredUser = await user.signUp();
  } catch (e: any) {
    // Roll back orphaned tenant + settings if signup failed (e.g. email taken)
    await Promise.allSettled([savedTenant.destroy(), settings.destroy()]);
    throw new Error(e.message || 'Failed to register account on Back4App.');
  }

  const userRes: User = {
    id: registeredUser.id,
    tenantId: savedTenant.id,
    username: normalizedEmail,
    role: 'owner',
    fullName: ownerFullName,
    status: 'active',
    createdAt: registeredUser.get('createdAt') || new Date()
  };
  localStorage.setItem(CURRENT_USER_KEY, JSON.stringify(userRes));
  return userRes;
}

export async function createStaffUser(tenantId: string, usernameInput: string, fullName: string, passwordInput: string): Promise<User> {
  requireParse();
  const normalizedUsername = usernameInput.trim().toLowerCase();

  const savedUser = await preservingSession(async () => {
    const user = new Parse.User();
    user.setUsername(normalizedUsername);
    user.setPassword(passwordInput);
    user.set('fullName', fullName);
    user.set('role', 'staff');
    user.set('tenantId', tenantId);
    user.set('status', 'active');
    return await user.signUp();
  });

  return {
    id: savedUser.id,
    tenantId,
    username: normalizedUsername,
    role: 'staff',
    fullName,
    status: 'active',
    createdAt: savedUser.get('createdAt') || new Date()
  };
}

export async function getStaffUsers(tenantId: string): Promise<User[]> {
  requireParse();
  const query = new Parse.Query(Parse.User);
  query.equalTo('tenantId', tenantId);
  query.equalTo('role', 'staff');
  const parseUsers = await query.find();
  return parseUsers.map(u => mapParseUser(u));
}

export async function updateUserStatus(userId: string, status: 'active' | 'suspended'): Promise<void> {
  requireParse();
  try {
    const query = new Parse.Query(Parse.User);
    const user = await query.get(userId);
    user.set('status', status);
    await user.save();
  } catch (e: any) {
    throw new Error('Failed to update user status. Editing other users requires a Cloud Code function or relaxed CLP on the _User class in Back4App.');
  }
}

// TENANT / SETTINGS
export async function getTenant(tenantId: string): Promise<Tenant | null> {
  if (isDemo()) return demoTenant;
  requireParse();
  try {
    const query = new Parse.Query('Tenant');
    const parseTenant = await query.get(tenantId);
    return mapTenant(parseTenant);
  } catch (e) {
    console.error(e);
    return null;
  }
}

const DEFAULT_SETTINGS: Omit<TenantSettings, 'tenantId'> = {
  storeName: 'My Clothing Store',
  mandatoryCustomerName: false,
  mandatoryCustomerNumber: false,
  mandatoryNotes: false,
  invoicePrefix: 'INV-',
  currentInvoiceNumber: 1000,
  lowStockThreshold: 10,
  enableGST: false,
  gstRate: 0,
  loyaltyPointsPer100: 1
};

/**
 * Finds a tenant's settings row, always the OLDEST one.
 *
 * Several screens load settings at the same time, so a brand-new store can end up
 * with more than one row. Without a deterministic order, a read and a write could
 * land on different rows — which looks exactly like "I saved it but it reverted".
 * Extra rows are removed here so the duplicates heal themselves.
 */
async function findSettingsRow(tenantId: string): Promise<any | undefined> {
  const query = new Parse.Query('TenantSettings');
  query.equalTo('tenantId', tenantId);
  query.ascending('createdAt');
  const rows = await query.find();
  if (rows.length > 1) {
    console.warn(`Found ${rows.length} settings rows for tenant ${tenantId}; keeping the oldest and removing the rest.`);
    Parse.Object.destroyAll(rows.slice(1)).catch((e: any) =>
      console.warn('Could not clean up duplicate settings rows:', e)
    );
  }
  return rows[0];
}

export async function getTenantSettings(tenantId: string): Promise<TenantSettings> {
  if (isDemo()) return demoSettings;
  requireParse();
  // No tenant (e.g. a super admin, who owns no store) — never persist a placeholder row
  if (!tenantId) {
    return { tenantId: '', ...DEFAULT_SETTINGS };
  }
  const result = await findSettingsRow(tenantId);
  if (result) {
    return {
      tenantId: result.get('tenantId'),
      storeName: result.get('storeName'),
      logoUrl: result.get('logoUrl'),
      instagramLink: result.get('instagramLink'),
      whatsappGroupLink: result.get('whatsappGroupLink'),
      mandatoryCustomerName: result.get('mandatoryCustomerName') || false,
      mandatoryCustomerNumber: result.get('mandatoryCustomerNumber') || false,
      mandatoryNotes: result.get('mandatoryNotes') || false,
      invoicePrefix: result.get('invoicePrefix') || 'INV-',
      currentInvoiceNumber: result.get('currentInvoiceNumber') || 1000,
      lowStockThreshold: result.get('lowStockThreshold') || 10,
      enableGST: result.get('enableGST') || false,
      gstRate: result.get('gstRate') || 0,
      gstNumber: result.get('gstNumber'),
      loyaltyPointsPer100: result.get('loyaltyPointsPer100') || 1
    };
  }

  // No settings row yet — create defaults on the server so future updates persist
  const SettingsObj = Parse.Object.extend('TenantSettings');
  const settings = new SettingsObj();
  const defaults: TenantSettings = {
    tenantId,
    ...DEFAULT_SETTINGS
  };
  Object.entries(defaults).forEach(([k, v]) => settings.set(k, v));
  await settings.save();
  return defaults;
}

export async function updateTenantSettings(settings: TenantSettings): Promise<void> {
  requireParse();
  if (!settings.tenantId) {
    throw new Error('Cannot save settings without a store. Please sign in as a store owner.');
  }
  // Same row-selection rule as the read, so a save always lands where the next read looks
  let parseSettings = await findSettingsRow(settings.tenantId);
  if (!parseSettings) {
    const SettingsObj = Parse.Object.extend('TenantSettings');
    parseSettings = new SettingsObj();
    parseSettings!.set('tenantId', settings.tenantId);
  }
  parseSettings!.set('storeName', settings.storeName);
  parseSettings!.set('logoUrl', settings.logoUrl || '');
  parseSettings!.set('instagramLink', settings.instagramLink || '');
  parseSettings!.set('whatsappGroupLink', settings.whatsappGroupLink || '');
  parseSettings!.set('mandatoryCustomerName', settings.mandatoryCustomerName);
  parseSettings!.set('mandatoryCustomerNumber', settings.mandatoryCustomerNumber);
  parseSettings!.set('mandatoryNotes', settings.mandatoryNotes);
  parseSettings!.set('invoicePrefix', settings.invoicePrefix);
  parseSettings!.set('currentInvoiceNumber', settings.currentInvoiceNumber);
  parseSettings!.set('lowStockThreshold', settings.lowStockThreshold);
  parseSettings!.set('enableGST', settings.enableGST);
  parseSettings!.set('gstRate', settings.gstRate);
  parseSettings!.set('gstNumber', settings.gstNumber || '');
  parseSettings!.set('loyaltyPointsPer100', settings.loyaltyPointsPer100);
  await parseSettings!.save();

  // Keep the Tenant record's display fields in sync
  try {
    const tenantQuery = new Parse.Query('Tenant');
    const tenant = await tenantQuery.get(settings.tenantId);
    tenant.set('name', settings.storeName);
    tenant.set('logoUrl', settings.logoUrl || '');
    tenant.set('instagramLink', settings.instagramLink || '');
    tenant.set('whatsappGroupLink', settings.whatsappGroupLink || '');
    await tenant.save();
  } catch (e) {
    console.warn('Could not sync store name to Tenant record:', e);
  }
}

// INVENTORY (SKUs)
export async function getSKUs(tenantId: string): Promise<SKU[]> {
  if (isDemo()) return demoSKUs;
  requireParse();
  const query = new Parse.Query('SKU');
  query.equalTo('tenantId', tenantId);
  query.descending('createdAt');
  query.limit(1000);
  const parseSkus = await query.find();
  return parseSkus.map(s => ({
    id: s.id,
    tenantId: s.get('tenantId'),
    skuCode: s.get('skuCode'),
    category: s.get('category'),
    price: s.get('price'),
    stockQty: s.get('stockQty'),
    qrPayload: s.get('skuCode'),
    createdAt: s.get('createdAt') || new Date(),
    updatedAt: s.get('updatedAt') || new Date()
  }));
}

export async function addOrIncrementSKU(
  tenantId: string,
  categoryInput: string,
  price: number,
  qty: number
): Promise<SKU> {
  requireParse();
  const category = categoryInput.trim();
  const skuCode = (category.replace(/\s+/g, '').toUpperCase() + price).replace(/[^A-Z0-9]/g, '');

  const query = new Parse.Query('SKU');
  query.equalTo('tenantId', tenantId);
  query.equalTo('skuCode', skuCode);
  let skuObj: any;

  try {
    skuObj = await query.first();

    if (skuObj) {
      skuObj.increment('stockQty', qty);
      await skuObj.save();
    } else {
      const SKUClass = Parse.Object.extend('SKU');
      skuObj = new SKUClass();
      skuObj.set('tenantId', tenantId);
      skuObj.set('skuCode', skuCode);
      skuObj.set('category', category);
      skuObj.set('price', price);
      skuObj.set('stockQty', qty);
      await skuObj.save();
    }
  } catch (error: any) {
    if (error?.code === 209) {
      localStorage.removeItem(CURRENT_USER_KEY);
      window.dispatchEvent(new Event('billing-session-expired'));
      throw new Error('Your session expired. Please sign in again, then retry.');
    }
    throw error;
  }

  return {
    id: skuObj!.id,
    tenantId,
    skuCode,
    category,
    price,
    stockQty: skuObj!.get('stockQty'),
    qrPayload: skuCode,
    createdAt: skuObj!.get('createdAt') || new Date(),
    updatedAt: skuObj!.get('updatedAt') || new Date()
  };
}

export async function adjustStock(skuId: string, qtyChange: number): Promise<number> {
  requireParse();
  const query = new Parse.Query('SKU');
  const skuObj = await query.get(skuId);
  const newQty = Math.max(0, (skuObj.get('stockQty') || 0) + qtyChange);
  skuObj.set('stockQty', newQty);
  await skuObj.save();
  return newQty;
}

export async function bulkImportSKUs(tenantId: string, skusToImport: Array<{ category: string, price: number, stockQty: number }>): Promise<number> {
  let importedCount = 0;
  for (const item of skusToImport) {
    if (item.category && item.price >= 0 && item.stockQty >= 0) {
      await addOrIncrementSKU(tenantId, item.category, item.price, item.stockQty);
      importedCount++;
    }
  }
  return importedCount;
}

// CUSTOMERS / CRM & UDHAR LEDGER
export async function getCustomers(tenantId: string): Promise<Customer[]> {
  if (isDemo()) return demoCustomers;
  requireParse();
  const query = new Parse.Query('Customer');
  query.equalTo('tenantId', tenantId);
  query.descending('lastVisitDate');
  query.limit(1000);
  const parseCustomers = await query.find();
  return parseCustomers.map(c => ({
    id: c.id,
    tenantId: c.get('tenantId'),
    name: c.get('name'),
    phoneNumber: c.get('phoneNumber'),
    totalVisits: c.get('totalVisits') || 0,
    totalSpend: c.get('totalSpend') || 0,
    lastVisitDate: c.get('lastVisitDate') || new Date(),
    loyaltyPoints: c.get('loyaltyPoints') || 0,
    creditBalance: c.get('creditBalance') || 0
  }));
}

export async function getCreditTransactions(tenantId: string, customerId: string): Promise<CreditTransaction[]> {
  if (isDemo()) {
    return demoCredits
      .filter(transaction => transaction.tenantId === tenantId && transaction.customerId === customerId)
      .map(transaction => ({ ...transaction }));
  }
  requireParse();
  const query = new Parse.Query('CreditTransaction');
  query.equalTo('tenantId', tenantId);
  query.equalTo('customerId', customerId);
  query.ascending('createdAt');
  const parseCredits = await query.find();
  return parseCredits.map(cr => ({
    id: cr.id,
    tenantId: cr.get('tenantId'),
    customerId: cr.get('customerId'),
    type: cr.get('type'),
    amount: cr.get('amount'),
    note: cr.get('note'),
    createdAt: cr.get('createdAt') || new Date()
  }));
}

export async function addCreditTransaction(
  tenantId: string,
  customerId: string,
  type: 'charge' | 'repayment',
  amount: number,
  note?: string
): Promise<void> {
  if (isDemo()) {
    const customer = demoCustomers.find(item => item.id === customerId && item.tenantId === tenantId);
    if (!customer) throw new Error('Customer not found.');

    const delta = type === 'charge' ? amount : -amount;
    customer.creditBalance = Math.max(0, customer.creditBalance + delta);
    demoCredits.unshift({
      id: `tx_${Date.now()}`,
      tenantId,
      customerId,
      type,
      amount,
      note: note || '',
      createdAt: new Date()
    });
    return;
  }
  requireParse();
  const CTClass = Parse.Object.extend('CreditTransaction');
  const ct = new CTClass();
  ct.set('tenantId', tenantId);
  ct.set('customerId', customerId);
  ct.set('type', type);
  ct.set('amount', amount);
  ct.set('note', note || '');
  await ct.save();

  const query = new Parse.Query('Customer');
  const customer = await query.get(customerId);
  const currentBal = customer.get('creditBalance') || 0;
  const delta = type === 'charge' ? amount : -amount;
  customer.set('creditBalance', Math.max(0, currentBal + delta));
  await customer.save();
}

// INVOICES & BILLING
export async function createInvoice(
  tenantId: string,
  invoiceData: {
    lineItems: LineItem[];
    customerName?: string;
    customerNumber?: string;
    notes?: string;
    subtotal: number;
    discount: number;
    total: number;
    gstAmount?: number;
    payments: { method: 'cash' | 'upi' | 'card'; amount: number }[];
    staffUserId: string;
    staffUserName: string;
    isEstimate?: boolean;
    useLoyaltyPoints?: number;
    addToUdhar?: number;
  }
): Promise<CreatedInvoice> {
  requireParse();
  // Most installs have no Cloud Code deployed. Try it once; if it isn't there,
  // stop asking and go straight to the direct path for every later sale.
  if (cloudCreateInvoiceAvailable === false) {
    return await directCreateInvoice(tenantId, invoiceData);
  }
  try {
    // Prefer the atomic Cloud Code function (race-condition safe on the server).
    // Bounded, so a stalled request can never freeze the checkout button.
    const response = await withTimeout(
      Parse.Cloud.run('createInvoice', { tenantId, ...invoiceData }),
      15000,
      "Cloud Code 'createInvoice' timed out"
    );
    cloudCreateInvoiceAvailable = true;
    return response;
  } catch (e: any) {
    // Cloud Code not deployed yet — process the transaction directly against Back4App
    cloudCreateInvoiceAvailable = false;
    console.warn("Cloud Code 'createInvoice' unavailable, processing directly:", e?.message);
    return await directCreateInvoice(tenantId, invoiceData);
  }
}

// Direct (non-Cloud-Code) transaction against Back4App:
// validates & deducts stock, assigns the invoice number, updates the customer record.
async function directCreateInvoice(tenantId: string, invoiceData: any): Promise<CreatedInvoice> {
  // 1. Settings: fetch prefix and reserve the invoice number.
  // Uses the same row-selection rule as Store Settings, so the prefix and counter
  // read here are the ones the owner actually configured.
  let parseSettings = await withTimeout(
    findSettingsRow(tenantId),
    20000,
    'Could not reach Back4App while loading store settings. Check your internet connection and try again.'
  );

  // Self-heal instead of dead-ending the sale if the settings row is missing
  if (!parseSettings) {
    if (!tenantId) throw new Error('This account has no store attached, so it cannot create bills.');
    const SettingsObj = Parse.Object.extend('TenantSettings');
    parseSettings = new SettingsObj();
    parseSettings!.set('tenantId', tenantId);
    Object.entries(DEFAULT_SETTINGS).forEach(([k, v]) => parseSettings!.set(k, v));
    await parseSettings!.save();
  }

  const invoicePrefix = parseSettings.get('invoicePrefix') || 'INV-';
  const nextNum = parseSettings.get('currentInvoiceNumber') || 1000;
  const invoiceNumberStr = `${invoicePrefix}${nextNum}`;
  const loyaltyPointsPer100 = parseSettings.get('loyaltyPointsPer100') || 1;

  // 2. If not an estimate, validate and deduct stock
  if (!invoiceData.isEstimate) {
    const skuQuery = new Parse.Query('SKU');
    skuQuery.equalTo('tenantId', tenantId);
    skuQuery.containedIn('skuCode', invoiceData.lineItems.map((li: LineItem) => li.skuCode));
    const skuObjs = await withTimeout(
      skuQuery.find(),
      20000,
      'Could not reach Back4App while checking stock. Check your internet connection and try again.'
    );

    for (const item of invoiceData.lineItems) {
      const sku = skuObjs.find(s => s.get('skuCode') === item.skuCode);
      if (!sku) {
        throw new Error(`SKU Code ${item.skuCode} not found in inventory.`);
      }
      if ((sku.get('stockQty') || 0) < item.qty) {
        throw new Error(`Insufficient stock for ${sku.get('category')} (Requested: ${item.qty}, Available: ${sku.get('stockQty')})`);
      }
    }

    for (const item of invoiceData.lineItems) {
      const sku = skuObjs.find(s => s.get('skuCode') === item.skuCode);
      if (sku) {
        sku.increment('stockQty', -item.qty);
      }
    }
    await withTimeout(
      Parse.Object.saveAll(skuObjs),
      20000,
      'Could not reach Back4App while updating stock. Check your internet connection and try again.'
    );
  }

  // 3. Save the invoice
  const InvoiceClass = Parse.Object.extend('Invoice');
  const invoice = new InvoiceClass();
  invoice.set('tenantId', tenantId);
  invoice.set('invoiceNumber', invoiceNumberStr);
  invoice.set('lineItems', invoiceData.lineItems);
  invoice.set('customerName', invoiceData.customerName || '');
  invoice.set('customerNumber', invoiceData.customerNumber || '');
  invoice.set('notes', invoiceData.notes || '');
  invoice.set('subtotal', invoiceData.subtotal);
  invoice.set('discount', invoiceData.discount || 0);
  invoice.set('total', invoiceData.total);
  invoice.set('gstAmount', invoiceData.gstAmount || 0);
  invoice.set('payments', invoiceData.payments);
  invoice.set('staffUserId', invoiceData.staffUserId);
  invoice.set('staffUserName', invoiceData.staffUserName);
  invoice.set('isEstimate', invoiceData.isEstimate || false);
  const savedInvoice = await withTimeout(
    invoice.save(),
    20000,
    'Could not reach Back4App while saving the invoice. Check your internet connection and try again.'
  );

  // From here the sale is recorded. The steps below are bookkeeping: each is
  // bounded so the cashier is never left on a spinner, and any failure is returned
  // as a warning the UI shows, rather than being swallowed into the console.
  const warnings: string[] = [];

  // 4. Advance the invoice counter (must finish before the next bill, or numbers repeat)
  try {
    parseSettings.increment('currentInvoiceNumber');
    await withTimeout(parseSettings.save(), 15000, 'Invoice counter update timed out');
  } catch (e) {
    console.error('Invoice saved, but the invoice counter could not be advanced:', e);
    warnings.push(
      `The next invoice number could not be advanced. Open Store Settings and set "Next Invoice Number" to ${nextNum + 1} before the next sale, or the number ${invoiceNumberStr} may repeat.`
    );
  }

  // 5. Customer record: visits, spend, loyalty, udhar
  const phone = (invoiceData.customerNumber || '').trim();
  if (phone) {
    const spendAmount = invoiceData.isEstimate ? 0 : invoiceData.total;
    const addedPoints = invoiceData.isEstimate ? 0 : Math.floor(spendAmount / 100) * loyaltyPointsPer100;
    const redeemedPoints = invoiceData.useLoyaltyPoints || 0;
    const udhar = invoiceData.addToUdhar && invoiceData.addToUdhar > 0 ? invoiceData.addToUdhar : 0;
    let customerId: string | null = null;

    try {
      customerId = await withTimeout(
        (async () => {
          const custQuery = new Parse.Query('Customer');
          custQuery.equalTo('tenantId', tenantId);
          custQuery.equalTo('phoneNumber', phone);
          const existing = await custQuery.first();

          if (existing) {
            // Server-side atomic increments: two counters billing the same customer at
            // once both land, instead of the second overwriting the first.
            if (!invoiceData.isEstimate) existing.increment('totalVisits');
            if (spendAmount) existing.increment('totalSpend', spendAmount);
            if (addedPoints - redeemedPoints !== 0) existing.increment('loyaltyPoints', addedPoints - redeemedPoints);
            if (udhar) existing.increment('creditBalance', udhar);
            existing.set('lastVisitDate', new Date());
            const currentName = (existing.get('name') || '').toLowerCase();
            if (invoiceData.customerName && (!currentName || currentName === 'customer' || currentName === 'walk-in customer')) {
              existing.set('name', invoiceData.customerName);
            }
            await existing.save();
            return existing.id;
          }

          const CustomerClass = Parse.Object.extend('Customer');
          const created = new CustomerClass();
          created.set('tenantId', tenantId);
          created.set('name', invoiceData.customerName || 'Walk-in Customer');
          created.set('phoneNumber', phone);
          created.set('totalVisits', invoiceData.isEstimate ? 0 : 1);
          created.set('totalSpend', spendAmount);
          created.set('lastVisitDate', new Date());
          created.set('loyaltyPoints', Math.max(0, addedPoints - redeemedPoints));
          created.set('creditBalance', udhar);
          await created.save();
          return created.id;
        })(),
        12000,
        'Customer record update timed out'
      );
    } catch (e) {
      console.error('Invoice saved, but the customer record could not be updated:', e);
      warnings.push(
        `Bill saved, but ${invoiceData.customerName || phone}'s visit, spend and loyalty points could not be confirmed. Check Customer CRM — the update may still have gone through.`
      );
    }

    // Udhar is money owed, so it gets its own explicit warning if it can't be recorded
    if (udhar) {
      if (!customerId) {
        warnings.push(
          `The udhar (credit) of ₹${udhar.toLocaleString('en-IN')} could not be confirmed on the customer's ledger. Check Customer CRM before adding it again.`
        );
      } else {
        try {
          const CTClass = Parse.Object.extend('CreditTransaction');
          const ct = new CTClass();
          ct.set('tenantId', tenantId);
          ct.set('customerId', customerId);
          ct.set('type', 'charge');
          ct.set('amount', udhar);
          ct.set('note', `Remaining balance charged to Udhar for Invoice ${invoiceNumberStr}`);
          await withTimeout(ct.save(), 12000, 'Udhar ledger entry timed out');
        } catch (e) {
          console.error('Invoice saved, but the udhar ledger entry could not be written:', e);
          warnings.push(
            `The customer's balance includes the ₹${udhar.toLocaleString('en-IN')} udhar, but its ledger entry for ${invoiceNumberStr} could not be confirmed. Check Customer CRM.`
          );
        }
      }
    }
  }

  return {
    id: savedInvoice.id,
    tenantId,
    invoiceNumber: invoiceNumberStr,
    lineItems: invoiceData.lineItems,
    customerName: invoiceData.customerName,
    customerNumber: invoiceData.customerNumber,
    notes: invoiceData.notes,
    subtotal: invoiceData.subtotal,
    discount: invoiceData.discount,
    total: invoiceData.total,
    gstAmount: invoiceData.gstAmount,
    payments: invoiceData.payments,
    createdAt: savedInvoice.get('createdAt') || new Date(),
    staffUserId: invoiceData.staffUserId,
    staffUserName: invoiceData.staffUserName,
    isEstimate: invoiceData.isEstimate,
    warnings
  };
}

/**
 * Corrects the customer details on an existing bill.
 *
 * Line items and amounts are deliberately not editable: they are tied to stock
 * that has already moved and to totals already added to the customer's history.
 * To change what was sold, delete the invoice (restoring stock) and bill again.
 */
export async function updateInvoiceDetails(
  invoiceId: string,
  updates: { customerName?: string; customerNumber?: string; notes?: string }
): Promise<Invoice> {
  requireParse();
  const invoice = await new Parse.Query('Invoice').get(invoiceId);
  invoice.set('customerName', updates.customerName?.trim() || '');
  invoice.set('customerNumber', updates.customerNumber?.trim() || '');
  invoice.set('notes', updates.notes?.trim() || '');
  const saved = await withTimeout(invoice.save(), 20000, 'Could not reach Back4App while saving the invoice.');

  return {
    id: saved.id,
    tenantId: saved.get('tenantId'),
    invoiceNumber: saved.get('invoiceNumber'),
    lineItems: saved.get('lineItems') || [],
    customerName: saved.get('customerName'),
    customerNumber: saved.get('customerNumber'),
    notes: saved.get('notes'),
    subtotal: saved.get('subtotal'),
    discount: saved.get('discount') || 0,
    total: saved.get('total'),
    gstAmount: saved.get('gstAmount') || 0,
    payments: saved.get('payments') || [],
    createdAt: saved.get('createdAt') || new Date(),
    staffUserId: saved.get('staffUserId'),
    staffUserName: saved.get('staffUserName') || 'Staff',
    isEstimate: saved.get('isEstimate') || false
  };
}

/**
 * Deletes a bill. When `restoreStock` is set, the sold quantities go back into
 * inventory and the customer's spend, visit count and loyalty points are rolled
 * back, so cancelling a sale leaves the books consistent.
 */
export async function deleteInvoice(
  invoiceId: string,
  options: { restoreStock: boolean } = { restoreStock: true }
): Promise<{ stockRestored: number; customerAdjusted: boolean }> {
  requireParse();
  const invoice = await new Parse.Query('Invoice').get(invoiceId);
  const tenantId = invoice.get('tenantId');
  const lineItems: LineItem[] = invoice.get('lineItems') || [];
  const isEstimate = invoice.get('isEstimate') || false;
  const total = invoice.get('total') || 0;
  const customerNumber = (invoice.get('customerNumber') || '').trim();

  let stockRestored = 0;
  let customerAdjusted = false;

  // An estimate never moved stock, so there is nothing to give back
  if (options.restoreStock && !isEstimate && lineItems.length > 0) {
    try {
      const skuQuery = new Parse.Query('SKU');
      skuQuery.equalTo('tenantId', tenantId);
      skuQuery.containedIn('skuCode', lineItems.map(li => li.skuCode));
      const skus = await skuQuery.find();
      for (const item of lineItems) {
        const sku = skus.find((s: any) => s.get('skuCode') === item.skuCode);
        if (sku) {
          sku.increment('stockQty', item.qty);
          stockRestored += item.qty;
        }
      }
      if (skus.length) await Parse.Object.saveAll(skus);
    } catch (e) {
      console.error('Could not restore stock for the deleted invoice:', e);
      stockRestored = 0;
    }
  }

  // Roll back the customer's running totals
  if (!isEstimate && customerNumber) {
    try {
      const custQuery = new Parse.Query('Customer');
      custQuery.equalTo('tenantId', tenantId);
      custQuery.equalTo('phoneNumber', customerNumber);
      const customer = await custQuery.first();
      if (customer) {
        const settings = await findSettingsRow(tenantId);
        const perHundred = settings?.get('loyaltyPointsPer100') || 1;
        const pointsEarned = Math.floor(total / 100) * perHundred;

        customer.set('totalVisits', Math.max(0, (customer.get('totalVisits') || 0) - 1));
        customer.set('totalSpend', Math.max(0, (customer.get('totalSpend') || 0) - total));
        customer.set('loyaltyPoints', Math.max(0, (customer.get('loyaltyPoints') || 0) - pointsEarned));
        await customer.save();
        customerAdjusted = true;
      }
    } catch (e) {
      console.error('Could not roll back the customer totals:', e);
    }
  }

  await invoice.destroy();
  return { stockRestored, customerAdjusted };
}

export async function getInvoices(tenantId: string): Promise<Invoice[]> {
  if (isDemo()) return demoInvoices;
  requireParse();
  const query = new Parse.Query('Invoice');
  query.equalTo('tenantId', tenantId);
  query.descending('createdAt');
  query.limit(1000);
  const parseInvoices = await query.find();
  return parseInvoices.map(i => ({
    id: i.id,
    tenantId: i.get('tenantId'),
    invoiceNumber: i.get('invoiceNumber'),
    lineItems: i.get('lineItems') || [],
    customerName: i.get('customerName'),
    customerNumber: i.get('customerNumber'),
    notes: i.get('notes'),
    subtotal: i.get('subtotal'),
    discount: i.get('discount') || 0,
    total: i.get('total'),
    gstAmount: i.get('gstAmount') || 0,
    payments: i.get('payments') || [],
    createdAt: i.get('createdAt') || new Date(),
    staffUserId: i.get('staffUserId'),
    staffUserName: i.get('staffUserName') || 'Staff',
    isEstimate: i.get('isEstimate') || false
  }));
}

// SUPER ADMIN (CROSS-TENANT)
export async function superGetAllTenants(): Promise<Array<Tenant & { skuCount: number, invoiceCount: number }>> {
  if (isDemo()) {
    return [{ ...demoTenant, skuCount: demoSKUs.length, invoiceCount: demoInvoices.length }];
  }
  requireParse();
  const tenantQuery = new Parse.Query('Tenant');
  tenantQuery.limit(1000);
  const parseTenants = await tenantQuery.find();

  const tenantsResult = await Promise.all(parseTenants.map(async (t) => {
    const skuQ = new Parse.Query('SKU');
    skuQ.equalTo('tenantId', t.id);
    const invQ = new Parse.Query('Invoice');
    invQ.equalTo('tenantId', t.id);
    const [skuCount, invoiceCount] = await Promise.all([skuQ.count(), invQ.count()]);

    return { ...mapTenant(t), skuCount, invoiceCount };
  }));

  return tenantsResult;
}

export async function superUpdateTenantStatus(tenantId: string, status: TenantStatus): Promise<void> {
  requireParse();
  const query = new Parse.Query('Tenant');
  const tenant = await query.get(tenantId);
  tenant.set('status', status);
  await tenant.save();
}

/**
 * Provisions a complete store: Tenant record, default settings, the owner's login
 * account, and the subscription window (null expiry = unlimited).
 */
export async function superCreateTenant(params: {
  name: string;
  ownerEmail: string;
  ownerPassword: string;
  ownerFullName: string;
  subscriptionExpiresAt: Date | null;
}): Promise<Tenant> {
  requireParse();
  const { name, ownerPassword, ownerFullName, subscriptionExpiresAt } = params;
  const ownerEmail = params.ownerEmail.trim().toLowerCase();

  // Fail early on a duplicate login so we don't leave an orphaned tenant behind
  const existingUser = new Parse.Query(Parse.User);
  existingUser.equalTo('username', ownerEmail);
  if (await existingUser.first()) {
    throw new Error(`The email "${ownerEmail}" is already registered to another account.`);
  }

  // 1. Tenant
  const TenantClass = Parse.Object.extend('Tenant');
  const tenant = new TenantClass();
  tenant.set('name', name);
  tenant.set('status', 'active');
  tenant.set('ownerEmail', ownerEmail);
  tenant.set('subscriptionExpiresAt', subscriptionExpiresAt);
  const saved = await tenant.save();

  // 2. Default settings
  const SettingsObj = Parse.Object.extend('TenantSettings');
  const settings = new SettingsObj();
  settings.set('tenantId', saved.id);
  settings.set('storeName', name);
  settings.set('mandatoryCustomerName', false);
  settings.set('mandatoryCustomerNumber', false);
  settings.set('mandatoryNotes', false);
  settings.set('invoicePrefix', name.substring(0, 3).toUpperCase() + '-');
  settings.set('currentInvoiceNumber', 1000);
  settings.set('lowStockThreshold', 10);
  settings.set('enableGST', false);
  settings.set('gstRate', 0);
  settings.set('loyaltyPointsPer100', 1);
  await settings.save();

  // 3. Owner login — roll the tenant back if the account can't be created
  try {
    await preservingSession(async () => {
      const owner = new Parse.User();
      owner.setUsername(ownerEmail);
      owner.setPassword(ownerPassword);
      owner.setEmail(ownerEmail);
      owner.set('fullName', ownerFullName || name + ' Owner');
      owner.set('role', 'owner');
      owner.set('tenantId', saved.id);
      owner.set('status', 'active');
      return await owner.signUp();
    });
  } catch (e: any) {
    await Promise.allSettled([saved.destroy(), settings.destroy()]);
    throw new Error(e.message || 'Failed to create the owner account.');
  }

  return mapTenant(saved);
}

/** Rename a store — updates the Tenant record and its settings together. */
export async function superUpdateTenant(tenantId: string, updates: { name: string }): Promise<void> {
  requireParse();
  const name = updates.name.trim();
  if (!name) throw new Error('The store name cannot be empty.');

  const tenant = await new Parse.Query('Tenant').get(tenantId);
  tenant.set('name', name);
  await tenant.save();

  const settingsQuery = new Parse.Query('TenantSettings');
  settingsQuery.equalTo('tenantId', tenantId);
  const settings = await settingsQuery.first();
  if (settings) {
    settings.set('storeName', name);
    await settings.save();
  }
}

/** Delete every row of `className` belonging to a tenant, in batches. */
async function destroyAllForTenant(className: string, tenantId: string): Promise<number> {
  let removed = 0;
  // Loop because a query returns at most 1000 rows at a time
  for (;;) {
    const query = new Parse.Query(className);
    query.equalTo('tenantId', tenantId);
    query.limit(1000);
    const batch = await query.find();
    if (batch.length === 0) return removed;
    await Parse.Object.destroyAll(batch);
    removed += batch.length;
  }
}

/**
 * Permanently deletes a store and everything inside it: inventory, customers,
 * credit ledger, invoices, settings, and the tenant record itself.
 *
 * Login accounts are attempted too, but Back4App's default _User permissions hide
 * other users from the browser, so they usually cannot be enumerated or destroyed
 * here. `usersFullyRemoved` reports whether that succeeded. Either way the accounts
 * are dead ends: login() refuses any user whose tenant no longer exists.
 */
export async function superDeleteTenant(tenantId: string): Promise<{
  removed: Record<string, number>;
  usersFullyRemoved: boolean;
}> {
  requireParse();
  const removed: Record<string, number> = {};

  // Child data first, so nothing is left pointing at a missing tenant
  for (const className of ['Invoice', 'CreditTransaction', 'Customer', 'SKU', 'TenantSettings']) {
    removed[className] = await destroyAllForTenant(className, tenantId);
  }

  // Login accounts — normally invisible to the client, so treat any failure as expected
  let usersFullyRemoved = false;
  try {
    const userQuery = new Parse.Query(Parse.User);
    userQuery.equalTo('tenantId', tenantId);
    const users = await userQuery.find();
    let failures = 0;
    for (const u of users) {
      try {
        await u.destroy();
        removed['User'] = (removed['User'] || 0) + 1;
      } catch (e) {
        failures++;
      }
    }
    // Only claim success when we actually saw and removed at least one account
    usersFullyRemoved = failures === 0 && users.length > 0;
  } catch (e) {
    usersFullyRemoved = false;
  }

  // Finally the tenant itself
  const tenant = await new Parse.Query('Tenant').get(tenantId);
  await tenant.destroy();

  return { removed, usersFullyRemoved };
}

/** Set or extend a store's subscription. Pass null for unlimited. */
export async function superUpdateTenantSubscription(tenantId: string, expiresAt: Date | null): Promise<void> {
  requireParse();
  const query = new Parse.Query('Tenant');
  const tenant = await query.get(tenantId);
  tenant.set('subscriptionExpiresAt', expiresAt);
  await tenant.save();
}
