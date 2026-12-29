export type TenantStatus = 'active' | 'suspended';
export type UserRole = 'super_admin' | 'owner' | 'staff';

export interface Tenant {
  id: string;
  name: string;
  logoUrl?: string;
  instagramLink?: string;
  whatsappGroupLink?: string;
  status: TenantStatus;
  createdAt: Date;
  ownerEmail?: string;
  /** null / undefined = unlimited subscription (never expires) */
  subscriptionExpiresAt?: Date | null;
}

/** Subscription presets offered when provisioning or renewing a store */
export type SubscriptionPlan = '1m' | '3m' | '6m' | '1y' | 'unlimited' | 'custom';

export interface TenantSettings {
  tenantId: string;
  storeName: string;
  logoUrl?: string; // Stored file URL
  instagramLink?: string;
  whatsappGroupLink?: string;
  mandatoryCustomerName: boolean;
  mandatoryCustomerNumber: boolean;
  mandatoryNotes: boolean;
  invoicePrefix: string;
  currentInvoiceNumber: number;
  lowStockThreshold: number;
  enableGST: boolean;
  gstRate: number; // e.g. 18 for 18%
  gstNumber?: string;
  loyaltyPointsPer100: number; // e.g. 1 point per 100 spent
}

export interface SKU {
  id: string;
  tenantId: string;
  skuCode: string; // UPPERCASE(category)+price, e.g. SHIRT300
  category: string;
  price: number;
  stockQty: number;
  qrPayload: string; // SKU code
  createdAt: Date;
  updatedAt: Date;
}

export interface LineItem {
  skuCode: string;
  category: string;
  price: number;
  qty: number;
  note?: string;
}

export interface PaymentMethodAmount {
  method: 'cash' | 'upi' | 'card';
  amount: number;
}

export interface Invoice {
  id: string;
  tenantId: string;
  invoiceNumber: string; // Auto-incremented e.g. INV-1001
  lineItems: LineItem[];
  customerName?: string;
  customerNumber?: string;
  notes?: string;
  subtotal: number;
  discount: number; // Flat ₹ or percentage calculation
  total: number;
  gstAmount?: number;
  payments: PaymentMethodAmount[];
  createdAt: Date;
  staffUserId: string; // Who billed it
  staffUserName: string;
  isEstimate?: boolean; // If true, it doesn't deduct stock
}

/** What checkout returns: the saved bill plus any bookkeeping that could not be confirmed. */
export interface CreatedInvoice extends Invoice {
  warnings?: string[];
}

export interface Customer {
  id: string;
  tenantId: string;
  name: string;
  phoneNumber: string;
  totalVisits: number;
  totalSpend: number;
  lastVisitDate: Date;
  loyaltyPoints: number;
  creditBalance: number; // Udhar ledger balance (positive = they owe money)
}

export interface CreditTransaction {
  id: string;
  tenantId: string;
  customerId: string;
  type: 'charge' | 'repayment';
  amount: number;
  note?: string;
  createdAt: Date;
}

export interface User {
  id: string;
  tenantId: string; // Pointer to Tenant (empty for super_admin)
  username: string;
  role: UserRole;
  fullName: string;
  status: 'active' | 'suspended';
  createdAt: Date;
}

export interface DatabaseConfig {
  appId: string;
  jsKey: string;
  serverUrl: string;
  isConfigured: boolean;
}
