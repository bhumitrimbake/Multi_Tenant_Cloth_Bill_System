import { Tenant, TenantSettings, SKU, Invoice, Customer, User, CreditTransaction } from './types';

export const demoTenant: Tenant = {
  id: 'tenant_duvion_01',
  name: 'Duvion Apparels',
  logoUrl: '',
  instagramLink: 'https://instagram.com/duvionapparels',
  whatsappGroupLink: 'https://chat.whatsapp.com/duvionvip',
  status: 'active',
  createdAt: new Date('2026-01-15T10:00:00Z'),
  ownerEmail: 'owner@duvion.com',
  subscriptionExpiresAt: new Date('2027-12-31T23:59:59Z')
};

export const demoOwnerUser: User = {
  id: 'user_owner_01',
  tenantId: 'tenant_duvion_01',
  username: 'bhumit@duvion.com',
  role: 'owner',
  fullName: 'Bhumit Rimbake',
  status: 'active',
  createdAt: new Date('2026-01-15T10:00:00Z')
};

export const demoSuperAdminUser: User = {
  id: 'user_super_01',
  tenantId: '',
  username: 'admin@platform.com',
  role: 'super_admin',
  fullName: 'System Administrator',
  status: 'active',
  createdAt: new Date('2026-01-01T10:00:00Z')
};

export const demoSettings: TenantSettings = {
  tenantId: 'tenant_duvion_01',
  storeName: 'Duvion Apparels',
  logoUrl: '',
  instagramLink: 'https://instagram.com/duvionapparels',
  whatsappGroupLink: 'https://chat.whatsapp.com/duvionvip',
  mandatoryCustomerName: true,
  mandatoryCustomerNumber: true,
  mandatoryNotes: false,
  invoicePrefix: 'DUV-',
  currentInvoiceNumber: 1048,
  lowStockThreshold: 10,
  enableGST: true,
  gstRate: 12,
  gstNumber: '27AABCT3518Q1Z9',
  loyaltyPointsPer100: 2
};

export const demoSKUs: SKU[] = [
  {
    id: 'sku_1',
    tenantId: 'tenant_duvion_01',
    skuCode: 'SHIRT899',
    category: 'Shirt',
    price: 899,
    stockQty: 42,
    qrPayload: 'SHIRT899',
    createdAt: new Date('2026-02-01'),
    updatedAt: new Date('2026-03-01')
  },
  {
    id: 'sku_2',
    tenantId: 'tenant_duvion_01',
    skuCode: 'JEANS1499',
    category: 'Jeans',
    price: 1499,
    stockQty: 28,
    qrPayload: 'JEANS1499',
    createdAt: new Date('2026-02-01'),
    updatedAt: new Date('2026-03-01')
  },
  {
    id: 'sku_3',
    tenantId: 'tenant_duvion_01',
    skuCode: 'TSHIRT499',
    category: 'T-Shirt',
    price: 499,
    stockQty: 85,
    qrPayload: 'TSHIRT499',
    createdAt: new Date('2026-02-05'),
    updatedAt: new Date('2026-03-01')
  },
  {
    id: 'sku_4',
    tenantId: 'tenant_duvion_01',
    skuCode: 'KURTA1299',
    category: 'Kurta',
    price: 1299,
    stockQty: 6, // Low stock!
    qrPayload: 'KURTA1299',
    createdAt: new Date('2026-02-10'),
    updatedAt: new Date('2026-03-01')
  },
  {
    id: 'sku_5',
    tenantId: 'tenant_duvion_01',
    skuCode: 'TROUSER1199',
    category: 'Trouser',
    price: 1199,
    stockQty: 19,
    qrPayload: 'TROUSER1199',
    createdAt: new Date('2026-02-12'),
    updatedAt: new Date('2026-03-01')
  },
  {
    id: 'sku_6',
    tenantId: 'tenant_duvion_01',
    skuCode: 'BLAZER3499',
    category: 'Blazer',
    price: 3499,
    stockQty: 4, // Low stock!
    qrPayload: 'BLAZER3499',
    createdAt: new Date('2026-01-20'),
    updatedAt: new Date('2026-03-01')
  },
  {
    id: 'sku_7',
    tenantId: 'tenant_duvion_01',
    skuCode: 'JACKET2499',
    category: 'Jacket',
    price: 2499,
    stockQty: 15,
    qrPayload: 'JACKET2499',
    createdAt: new Date('2026-01-25'),
    updatedAt: new Date('2026-03-01')
  }
];

export const demoCustomers: Customer[] = [
  {
    id: 'cust_1',
    tenantId: 'tenant_duvion_01',
    name: 'Aarav Sharma',
    phoneNumber: '9820112345',
    totalVisits: 8,
    totalSpend: 14250,
    lastVisitDate: new Date('2026-10-21'),
    loyaltyPoints: 285,
    creditBalance: 1200 // Udhar balance
  },
  {
    id: 'cust_2',
    tenantId: 'tenant_duvion_01',
    name: 'Priya Patel',
    phoneNumber: '9892098765',
    totalVisits: 5,
    totalSpend: 8990,
    lastVisitDate: new Date('2026-10-22'),
    loyaltyPoints: 179,
    creditBalance: 0
  },
  {
    id: 'cust_3',
    tenantId: 'tenant_duvion_01',
    name: 'Rohan Mehta',
    phoneNumber: '9769054321',
    totalVisits: 12,
    totalSpend: 24600,
    lastVisitDate: new Date('2026-10-23'),
    loyaltyPoints: 492,
    creditBalance: 3500 // Udhar balance
  },
  {
    id: 'cust_4',
    tenantId: 'tenant_duvion_01',
    name: 'Ananya Iyer',
    phoneNumber: '9167812390',
    totalVisits: 3,
    totalSpend: 5490,
    lastVisitDate: new Date('2026-10-18'),
    loyaltyPoints: 109,
    creditBalance: 0
  }
];

export const demoInvoices: Invoice[] = [
  {
    id: 'inv_1047',
    tenantId: 'tenant_duvion_01',
    invoiceNumber: 'DUV-1047',
    customerName: 'Rohan Mehta',
    customerNumber: '9769054321',
    subtotal: 3897,
    discount: 300,
    total: 3597,
    gstAmount: 385.39,
    payments: [
      { method: 'upi', amount: 2000 },
      { method: 'cash', amount: 1597 }
    ],
    createdAt: new Date('2026-10-23T14:30:00Z'),
    staffUserId: 'user_owner_01',
    staffUserName: 'Bhumit Rimbake',
    lineItems: [
      { skuCode: 'SHIRT899', category: 'Shirt', price: 899, qty: 1 },
      { skuCode: 'JEANS1499', category: 'Jeans', price: 1499, qty: 2 }
    ]
  },
  {
    id: 'inv_1046',
    tenantId: 'tenant_duvion_01',
    invoiceNumber: 'DUV-1046',
    customerName: 'Priya Patel',
    customerNumber: '9892098765',
    subtotal: 1798,
    discount: 0,
    total: 1798,
    gstAmount: 192.64,
    payments: [{ method: 'card', amount: 1798 }],
    createdAt: new Date('2026-10-23T11:15:00Z'),
    staffUserId: 'user_staff_01',
    staffUserName: 'Staff Counter 1',
    lineItems: [
      { skuCode: 'KURTA1299', category: 'Kurta', price: 1299, qty: 1 },
      { skuCode: 'TSHIRT499', category: 'T-Shirt', price: 499, qty: 1 }
    ]
  },
  {
    id: 'inv_1045',
    tenantId: 'tenant_duvion_01',
    invoiceNumber: 'DUV-1045',
    customerName: 'Aarav Sharma',
    customerNumber: '9820112345',
    subtotal: 4998,
    discount: 500,
    total: 4498,
    gstAmount: 481.93,
    payments: [{ method: 'upi', amount: 4498 }],
    createdAt: new Date('2026-10-22T17:45:00Z'),
    staffUserId: 'user_owner_01',
    staffUserName: 'Bhumit Rimbake',
    lineItems: [
      { skuCode: 'BLAZER3499', category: 'Blazer', price: 3499, qty: 1 },
      { skuCode: 'SHIRT899', category: 'Shirt', price: 899, qty: 1 },
      { skuCode: 'TSHIRT499', category: 'T-Shirt', price: 499, qty: 1 }
    ]
  }
];

export const demoCredits: CreditTransaction[] = [
  {
    id: 'tx_1',
    tenantId: 'tenant_duvion_01',
    customerId: 'cust_3',
    type: 'charge',
    amount: 5000,
    note: 'Festival purchase balance',
    createdAt: new Date('2026-10-10')
  },
  {
    id: 'tx_2',
    tenantId: 'tenant_duvion_01',
    customerId: 'cust_3',
    type: 'repayment',
    amount: 1500,
    note: 'GPay payment received',
    createdAt: new Date('2026-10-16')
  }
];
