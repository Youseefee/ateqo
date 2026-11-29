import type { AppSettings, Category, Wallet, Workspace } from "./types";

const SEED_TIME = "2026-01-01T00:00:00.000Z";

export const DEFAULT_WORKSPACES: Workspace[] = [
  {
    id: "ws-personal",
    name: "شخصي",
    slug: "personal",
    icon: "User",
    color: "#16423C",
    isDefault: true,
    createdAt: SEED_TIME,
  },
  {
    id: "ws-family",
    name: "العيلة",
    slug: "family",
    icon: "Home",
    color: "#B87D28",
    isDefault: true,
    createdAt: SEED_TIME,
  },
  {
    id: "ws-shop",
    name: "المحل",
    slug: "shop",
    icon: "Store",
    color: "#1D648A",
    isDefault: true,
    createdAt: SEED_TIME,
  },
];

export const DEFAULT_WALLETS: Wallet[] = [
  {
    id: "wal-cash",
    name: "كاش",
    type: "cash",
    openingBalance: 0,
    currency: "EGP",
    icon: "Banknote",
    color: "#16423C",
    isDefault: true,
    createdAt: SEED_TIME,
  },
  {
    id: "wal-drawer",
    name: "الدرج",
    type: "drawer",
    openingBalance: 0,
    currency: "EGP",
    icon: "Archive",
    color: "#1D648A",
    isDefault: true,
    createdAt: SEED_TIME,
  },
  {
    id: "wal-vodafone",
    name: "فودافون كاش",
    type: "vodafone_cash",
    openingBalance: 0,
    currency: "EGP",
    icon: "Smartphone",
    color: "#C23B48",
    isDefault: true,
    createdAt: SEED_TIME,
  },
  {
    id: "wal-instapay",
    name: "انستاباي",
    type: "instapay",
    openingBalance: 0,
    currency: "EGP",
    icon: "Zap",
    color: "#6D4C7D",
    isDefault: true,
    createdAt: SEED_TIME,
  },
  {
    id: "wal-bank",
    name: "بنك",
    type: "bank",
    openingBalance: 0,
    currency: "EGP",
    icon: "Landmark",
    color: "#B87D28",
    isDefault: true,
    createdAt: SEED_TIME,
  },
];

export const DEFAULT_CATEGORIES: Category[] = [
  // Expense categories
  { id: "cat-food", name: "أكل وشرب", icon: "Utensils", color: "#B87D28", kind: "expense", workspaceScope: "all", isDefault: true },
  { id: "cat-groceries", name: "طلبات البيت والسوبر ماركت", icon: "ShoppingCart", color: "#157A4B", kind: "expense", workspaceScope: "family", isDefault: true },
  { id: "cat-transport", name: "مواصلات وبنزين", icon: "Car", color: "#1D648A", kind: "expense", workspaceScope: "all", isDefault: true },
  { id: "cat-bills", name: "فواتير وكهرباء ومياه", icon: "Zap", color: "#B45309", kind: "expense", workspaceScope: "all", isDefault: true },
  { id: "cat-rent", name: "إيجار", icon: "Building2", color: "#8B5E3C", kind: "expense", workspaceScope: "all", isDefault: true },
  { id: "cat-installments", name: "أقساط واشتراكات", icon: "CalendarClock", color: "#6D4C7D", kind: "expense", workspaceScope: "all", isDefault: true },
  { id: "cat-health", name: "صحة وأدوية", icon: "HeartPulse", color: "#C23B48", kind: "expense", workspaceScope: "all", isDefault: true },
  { id: "cat-education", name: "تعليم ودروس", icon: "GraduationCap", color: "#1D648A", kind: "expense", workspaceScope: "family", isDefault: true },
  { id: "cat-goods", name: "بضاعة ومشتريات المحل", icon: "Package", color: "#16423C", kind: "expense", workspaceScope: "shop", isDefault: true },
  { id: "cat-wages", name: "رواتب وعمالة", icon: "Users", color: "#7C4D6B", kind: "expense", workspaceScope: "shop", isDefault: true },
  { id: "cat-coffee", name: "قهوة وخروجات", icon: "Coffee", color: "#9A6324", kind: "expense", workspaceScope: "personal", isDefault: true },
  { id: "cat-other-exp", name: "مصاريف أخرى", icon: "MoreHorizontal", color: "#6B675E", kind: "expense", workspaceScope: "all", isDefault: true },

  // Income categories
  { id: "cat-sales", name: "مبيعات المحل", icon: "TrendingUp", color: "#157A4B", kind: "income", workspaceScope: "shop", isDefault: true },
  { id: "cat-salary", name: "مرتب ودخل ثابت", icon: "Briefcase", color: "#16423C", kind: "income", workspaceScope: "personal", isDefault: true },
  { id: "cat-freelance", name: "شغل إضافي", icon: "Sparkles", color: "#B87D28", kind: "income", workspaceScope: "personal", isDefault: true },
  { id: "cat-other-inc", name: "إيرادات أخرى", icon: "PlusCircle", color: "#4D7C5B", kind: "income", workspaceScope: "all", isDefault: true },
];

export const DEFAULT_SETTINGS: AppSettings = {
  id: "singleton",
  activeWorkspaceId: "all",
  defaultWalletId: "wal-cash",
  autoSaveVoice: false,
  currency: "EGP",
  updatedAt: SEED_TIME,
};
