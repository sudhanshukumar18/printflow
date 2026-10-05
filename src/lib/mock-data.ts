/* =============================================
   PrintFlow — Data Models & Baseline Defaults
   Clean defaults with zero fake orders/notifications
   ============================================= */

import type {
  User,
  PrintCenter,
  PrintOrder,
  OrderItem,
  PricingRule,
  Service,
  Notification,
  DashboardAnalytics,
} from "./types";

// ── Default Users (clean templates) ──
export const DEMO_USERS: User[] = [
  {
    id: "customer_guest",
    fullName: "Guest Customer",
    email: "customer@printflow.com",
    phone: "",
    role: "CUSTOMER",
    printCenterId: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: "owner_admin",
    fullName: "sudhanshu kumar",
    email: "sudhanshu18k@gmail.com",
    phone: "+91 98765 12345",
    role: "ADMIN",
    printCenterId: "center_001",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
];

// ── Print Center Configuration ──
export const DEMO_PRINT_CENTER: PrintCenter = {
  id: "center_001",
  ownerId: "owner_admin",
  name: "QuickPrint Hub",
  address: "Shop 12, University Road, Near Gate 3",
  phone: "+91 98765 12345",
  status: "ACTIVE",
  createdAt: "2026-08-15T10:00:00Z",
  updatedAt: "2026-08-15T10:00:00Z",
};

// ── Default Rate Card (Pricing Rules) ──
export const DEMO_PRICING_RULES: PricingRule[] = [
  { id: "pr_1", printCenterId: "center_001", paperSize: "A4", colorMode: "BW", price: 1, unit: "PER_PAGE", active: true, createdAt: "2026-08-15T10:00:00Z", updatedAt: "2026-08-15T10:00:00Z" },
  { id: "pr_2", printCenterId: "center_001", paperSize: "A4", colorMode: "COLOR", price: 5, unit: "PER_PAGE", active: true, createdAt: "2026-08-15T10:00:00Z", updatedAt: "2026-08-15T10:00:00Z" },
  { id: "pr_3", printCenterId: "center_001", paperSize: "A3", colorMode: "BW", price: 3, unit: "PER_PAGE", active: true, createdAt: "2026-08-15T10:00:00Z", updatedAt: "2026-08-15T10:00:00Z" },
  { id: "pr_4", printCenterId: "center_001", paperSize: "A3", colorMode: "COLOR", price: 10, unit: "PER_PAGE", active: true, createdAt: "2026-08-15T10:00:00Z", updatedAt: "2026-08-15T10:00:00Z" },
  { id: "pr_5", printCenterId: "center_001", paperSize: "A5", colorMode: "BW", price: 0.75, unit: "PER_PAGE", active: true, createdAt: "2026-08-15T10:00:00Z", updatedAt: "2026-08-15T10:00:00Z" },
  { id: "pr_6", printCenterId: "center_001", paperSize: "A5", colorMode: "COLOR", price: 4, unit: "PER_PAGE", active: true, createdAt: "2026-08-15T10:00:00Z", updatedAt: "2026-08-15T10:00:00Z" },
  { id: "pr_7", printCenterId: "center_001", paperSize: "LEGAL", colorMode: "BW", price: 1.5, unit: "PER_PAGE", active: true, createdAt: "2026-08-15T10:00:00Z", updatedAt: "2026-08-15T10:00:00Z" },
  { id: "pr_8", printCenterId: "center_001", paperSize: "LEGAL", colorMode: "COLOR", price: 6, unit: "PER_PAGE", active: true, createdAt: "2026-08-15T10:00:00Z", updatedAt: "2026-08-15T10:00:00Z" },
  { id: "pr_9", printCenterId: "center_001", paperSize: "LETTER", colorMode: "BW", price: 1.5, unit: "PER_PAGE", active: true, createdAt: "2026-08-15T10:00:00Z", updatedAt: "2026-08-15T10:00:00Z" },
  { id: "pr_10", printCenterId: "center_001", paperSize: "LETTER", colorMode: "COLOR", price: 6, unit: "PER_PAGE", active: true, createdAt: "2026-08-15T10:00:00Z", updatedAt: "2026-08-15T10:00:00Z" },
];

// ── Default Add-on Services ──
export const DEMO_SERVICES: Service[] = [
  { id: "svc_1", printCenterId: "center_001", name: "Spiral Binding", serviceType: "SPIRAL_BINDING", description: "Professional spiral binding", price: 20, active: true, createdAt: "2026-08-15T10:00:00Z", updatedAt: "2026-08-15T10:00:00Z" },
  { id: "svc_2", printCenterId: "center_001", name: "Comb Binding", serviceType: "COMB_BINDING", description: "Plastic comb binding", price: 25, active: true, createdAt: "2026-08-15T10:00:00Z", updatedAt: "2026-08-15T10:00:00Z" },
  { id: "svc_3", printCenterId: "center_001", name: "Tape Binding", serviceType: "TAPE_BINDING", description: "Tape binding", price: 15, active: true, createdAt: "2026-08-15T10:00:00Z", updatedAt: "2026-08-15T10:00:00Z" },
  { id: "svc_4", printCenterId: "center_001", name: "Stapling", serviceType: "STAPLING", description: "Corner or side stapling", price: 2, active: true, createdAt: "2026-08-15T10:00:00Z", updatedAt: "2026-08-15T10:00:00Z" },
  { id: "svc_5", printCenterId: "center_001", name: "Hole Punching", serviceType: "HOLE_PUNCHING", description: "2 or 4 hole punching", price: 3, active: true, createdAt: "2026-08-15T10:00:00Z", updatedAt: "2026-08-15T10:00:00Z" },
  { id: "svc_6", printCenterId: "center_001", name: "Folding", serviceType: "FOLDING", description: "Document folding", price: 5, active: true, createdAt: "2026-08-15T10:00:00Z", updatedAt: "2026-08-15T10:00:00Z" },
  { id: "svc_7", printCenterId: "center_001", name: "Lamination", serviceType: "LAMINATION", description: "A4 lamination", price: 10, active: true, createdAt: "2026-08-15T10:00:00Z", updatedAt: "2026-08-15T10:00:00Z" },
  { id: "svc_8", printCenterId: "center_001", name: "Scanning", serviceType: "SCANNING", description: "Document scanning", price: 5, active: false, createdAt: "2026-08-15T10:00:00Z", updatedAt: "2026-08-15T10:00:00Z" },
  { id: "svc_9", printCenterId: "center_001", name: "Passport Photo", serviceType: "PASSPORT_PHOTO", description: "Passport size photos", price: 30, active: true, createdAt: "2026-08-15T10:00:00Z", updatedAt: "2026-08-15T10:00:00Z" },
];

// ── Orders (Clean: 0 fake orders) ──
export const DEMO_ORDERS: PrintOrder[] = [];

// ── Order Items (Clean: 0 fake items) ──
export const DEMO_ORDER_ITEMS: OrderItem[] = [];

// ── Notifications (Clean: 0 fake notifications) ──
export const DEMO_NOTIFICATIONS: Notification[] = [];

// ── Baseline Analytics (starts at 0) ──
export const DEMO_ANALYTICS: DashboardAnalytics = {
  ordersToday: 0,
  revenueToday: 0,
  ordersThisWeek: 0,
  revenueThisWeek: 0,
  ordersThisMonth: 0,
  revenueThisMonth: 0,
  averageOrderValue: 0,
  mostPopularService: "None",
  mostPopularPaperSize: "A4",
  bwVsColorRatio: { bw: 0, color: 0 },
  peakOrderTime: "-",
  repeatCustomers: 0,
  statusCounts: {
    newOrders: 0,
    printing: 0,
    ready: 0,
    completed: 0,
  },
};
