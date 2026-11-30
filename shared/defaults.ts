import type { AppSettings, Category, PayrollKind, Wallet, Workspace } from "./types";

const SEED_TIME = "2026-01-01T00:00:00.000Z";

export const PAYROLL_KIND_LABELS: Record<PayrollKind, string> = {
  salary: "مرتب",
  advance: "سلفة",
  bonus: "حافز",
  gift: "هدية",
  deduction: "خصم",
};

export const INCOME_SOURCE_LABELS = {
  profit: "مكسب ومبيعات",
  debt_return: "فلوس ديون راجعة",
  project: "دخل مشروع",
} as const;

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
    name: "البيت",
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
    color: "#147A5E",
    isDefault: true,
    isCapitalProject: true,
    capitalAmount: 0,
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
    color: "#147A5E",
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
    color: "#1B668E",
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
    color: "#BD3C4B",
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
    color: "#5C4FB3",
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
    color: "#C98212",
    isDefault: true,
    createdAt: SEED_TIME,
  },
];

export const DEFAULT_CATEGORIES: Category[] = [
  // === Expense Tree Roots (البيت، المحل، صدقة، زكاة) ===
  { id: "cat-tree-home", name: "البيت", icon: "Home", color: "#C98212", kind: "expense", workspaceScope: "family", isDefault: true },
  { id: "cat-tree-shop", name: "المحل", icon: "Store", color: "#147A5E", kind: "expense", workspaceScope: "shop", isDefault: true },
  { id: "cat-tree-sadaqah", name: "صدقة", icon: "HeartHandshake", color: "#367A4B", kind: "expense", workspaceScope: "all", isDefault: true },
  { id: "cat-tree-zakah", name: "زكاة", icon: "Coins", color: "#5C4FB3", kind: "expense", workspaceScope: "all", isDefault: true },

  // === البيت Branches ===
  { id: "cat-tree-home-veg", name: "خضار", icon: "Carrot", color: "#367A4B", kind: "expense", workspaceScope: "family", parentId: "cat-tree-home", isDefault: true },
  { id: "cat-tree-home-fun", name: "ترفيه", icon: "Sparkles", color: "#5C4FB3", kind: "expense", workspaceScope: "family", parentId: "cat-tree-home", isDefault: true },
  { id: "cat-tree-home-delivery", name: "توصيل", icon: "Truck", color: "#1B668E", kind: "expense", workspaceScope: "family", parentId: "cat-tree-home", isDefault: true },
  { id: "cat-groceries", name: "طلبات البيت والسوبر ماركت", icon: "ShoppingCart", color: "#157A4B", kind: "expense", workspaceScope: "family", parentId: "cat-tree-home", isDefault: true },
  { id: "cat-bills", name: "فواتير وكهرباء ومياه", icon: "Zap", color: "#B45309", kind: "expense", workspaceScope: "all", parentId: "cat-tree-home", isDefault: true },
  { id: "cat-education", name: "تعليم ودروس", icon: "GraduationCap", color: "#1D648A", kind: "expense", workspaceScope: "family", parentId: "cat-tree-home", isDefault: true },
  { id: "cat-kids", name: "مصاريف أولاد", icon: "Users", color: "#2E7D5B", kind: "expense", workspaceScope: "family", parentId: "cat-tree-home", isDefault: true },
  { id: "cat-maintenance", name: "صيانة وإصلاح", icon: "Wrench", color: "#A85520", kind: "expense", workspaceScope: "all", parentId: "cat-tree-home", isDefault: true },
  { id: "cat-health", name: "صحة وأدوية", icon: "HeartPulse", color: "#C23B48", kind: "expense", workspaceScope: "all", parentId: "cat-tree-home", isDefault: true },

  // === المحل Branches ===
  { id: "cat-tree-shop-ops", name: "مصاريف تشغيل", icon: "Wrench", color: "#B85928", kind: "expense", workspaceScope: "shop", parentId: "cat-tree-shop", isDefault: true },
  { id: "cat-goods", name: "بضاعة ومشتريات المحل", icon: "Package", color: "#16423C", kind: "expense", workspaceScope: "shop", parentId: "cat-tree-shop", isDefault: true },
  { id: "cat-tree-shop-payroll", name: "قبض عمالة", icon: "Users", color: "#8A3F6B", kind: "expense", workspaceScope: "shop", parentId: "cat-tree-shop", isDefault: true },
  { id: "cat-rent", name: "إيجار", icon: "Building2", color: "#8B5E3C", kind: "expense", workspaceScope: "all", parentId: "cat-tree-shop", isDefault: true },

  // === General / Legacy Expense Categories ===
  { id: "cat-food", name: "أكل وشرب", icon: "Utensils", color: "#B87D28", kind: "expense", workspaceScope: "all", parentId: "cat-tree-home", isDefault: true },
  { id: "cat-transport", name: "مواصلات وبنزين", icon: "Car", color: "#1D648A", kind: "expense", workspaceScope: "all", isDefault: true },
  { id: "cat-installments", name: "أقساط وجمعيات", icon: "CalendarClock", color: "#6D4C7D", kind: "expense", workspaceScope: "all", isDefault: true },
  { id: "cat-wages", name: "رواتب وعمالة", icon: "Users", color: "#7C4D6B", kind: "expense", workspaceScope: "shop", parentId: "cat-tree-shop", isDefault: true },
  { id: "cat-coffee", name: "قهوة وخروجات", icon: "Coffee", color: "#9A6324", kind: "expense", workspaceScope: "personal", isDefault: true },
  { id: "cat-other-exp", name: "مصاريف أخرى", icon: "MoreHorizontal", color: "#6B675E", kind: "expense", workspaceScope: "all", isDefault: true },

  // === Income categories (مكسب، ديون راجعة، دخل مشروع) ===
  { id: "cat-sales", name: "مكسب ومبيعات المحل", icon: "TrendingUp", color: "#147A5E", kind: "income", workspaceScope: "shop", isDefault: true },
  { id: "cat-inc-car", name: "دخل العربية الشغالة", icon: "Car", color: "#1B668E", kind: "income", workspaceScope: "car", isDefault: true },
  { id: "cat-inc-debt-return", name: "فلوس ديون راجعة", icon: "HandCoins", color: "#C98212", kind: "income", workspaceScope: "all", isDefault: true },
  { id: "cat-inc-project", name: "دخل مشروع إضافي", icon: "Briefcase", color: "#5C4FB3", kind: "income", workspaceScope: "all", isDefault: true },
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
