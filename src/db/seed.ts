import {
  DEFAULT_CATEGORIES,
  DEFAULT_SETTINGS,
  DEFAULT_WALLETS,
  DEFAULT_WORKSPACES,
} from "@shared/defaults";
import { toLocalDateISO, toMonthKey } from "./calculations";
import { db } from "./dexie";
import { ateqoRepo } from "./repository";

let seedPromise: Promise<void> | null = null;

/**
 * Idempotent first-run seeding.
 * Fresh installs start clean with 0 transactions and built-in workspaces, wallets, categories, and settings.
 */
export function ensureDatabaseSeeded(): Promise<void> {
  if (!seedPromise) {
    seedPromise = (async () => {
      const [wsCount, walCount, catCount, settings] = await Promise.all([
        db.workspaces.count(),
        db.wallets.count(),
        db.categories.count(),
        db.settings.get("singleton"),
      ]);

      await db.transaction(
        "rw",
        [db.workspaces, db.wallets, db.categories, db.transactions, db.settings],
        async () => {
          if (wsCount === 0) {
            await db.workspaces.bulkPut(DEFAULT_WORKSPACES);
          } else {
            // Non-destructive upgrade: keep workspace bar clean by archiving unused ws-car
            const existingCar = await db.workspaces.get("ws-car");
            if (existingCar && !existingCar.archived) {
              const carTxCount = await db.transactions.where("workspaceId").equals("ws-car").count();
              if (carTxCount === 0) {
                await db.workspaces.update("ws-car", { archived: true });
                if (settings?.activeWorkspaceId === "ws-car") {
                  await db.settings.update("singleton", { activeWorkspaceId: "all" });
                }
              }
            }
          }
          if (walCount === 0) {
            await db.wallets.bulkPut(DEFAULT_WALLETS);
          }
          if (catCount === 0) {
            await db.categories.bulkPut(DEFAULT_CATEGORIES);
          } else {
            // Non-destructive upgrade: add any new expense-tree & income categories without overwriting user edits
            const existingCats = new Set((await db.categories.toArray()).map((c) => c.id));
            const missingCats = DEFAULT_CATEGORIES.filter((c) => !existingCats.has(c.id));
            if (missingCats.length > 0) {
              await db.categories.bulkPut(missingCats);
            }
            // Attach parentId on built-in child categories if missing
            for (const def of DEFAULT_CATEGORIES) {
              if (def.parentId && existingCats.has(def.id)) {
                const cur = await db.categories.get(def.id);
                if (cur && !cur.parentId) {
                  await db.categories.update(def.id, { parentId: def.parentId });
                }
              }
            }
          }
          if (!settings) {
            await db.settings.put(DEFAULT_SETTINGS);
          }
        }
      );
    })().catch((err) => {
      seedPromise = null;
      throw err;
    });
  }
  return seedPromise;
}

function daysAgoISO(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString();
}

function daysFromNowDate(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return toLocalDateISO(d);
}

/**
 * Optional helper that loads realistic Egyptian personal/family/shop sample data
 * so users can explore charts, debts ("كشف حساب"), budgets, and recurring items immediately.
 */
export async function loadEgyptianDemoData(): Promise<void> {
  await ensureDatabaseSeeded();
  const month = toMonthKey();

  // Set realistic opening balances
  await Promise.all([
    ateqoRepo.updateWallet("wal-cash", { openingBalance: 3500 }),
    ateqoRepo.updateWallet("wal-drawer", { openingBalance: 6200 }),
    ateqoRepo.updateWallet("wal-vodafone", { openingBalance: 2450 }),
    ateqoRepo.updateWallet("wal-instapay", { openingBalance: 8500 }),
    ateqoRepo.updateWallet("wal-bank", { openingBalance: 15000 }),
  ]);

  // Transactions across Personal, Family, and Shop
  await ateqoRepo.addTransaction({
    type: "income",
    amount: 4800,
    workspaceId: "ws-shop",
    walletId: "wal-drawer",
    categoryId: "cat-sales",
    categoryName: "مبيعات المحل",
    note: "إيراد مبيعات اليوم في المحل",
    source: "voice",
    occurredAt: daysAgoISO(0),
  });

  await ateqoRepo.addTransaction({
    type: "expense",
    amount: 1850,
    workspaceId: "ws-shop",
    walletId: "wal-drawer",
    categoryId: "cat-goods",
    categoryName: "بضاعة ومشتريات المحل",
    note: "توريد بضاعة جديدة للمحل",
    source: "voice",
    occurredAt: daysAgoISO(1),
  });

  await ateqoRepo.addTransaction({
    type: "expense",
    amount: 640,
    workspaceId: "ws-family",
    walletId: "wal-cash",
    categoryId: "cat-groceries",
    categoryName: "طلبات البيت والسوبر ماركت",
    note: "خضار وفاكهة وطلبات البيت من السوق",
    source: "voice",
    occurredAt: daysAgoISO(1),
  });

  await ateqoRepo.addTransaction({
    type: "expense",
    amount: 320,
    workspaceId: "ws-shop",
    walletId: "wal-vodafone",
    categoryId: "cat-bills",
    categoryName: "فواتير وكهرباء ومياه",
    note: "شحن كارت كهرباء المحل",
    source: "text",
    occurredAt: daysAgoISO(2),
  });

  await ateqoRepo.addTransaction({
    type: "expense",
    amount: 145,
    workspaceId: "ws-personal",
    walletId: "wal-cash",
    categoryId: "cat-coffee",
    categoryName: "قهوة وخروجات",
    note: "قهوة وفطار مع الصحاب",
    source: "voice",
    occurredAt: daysAgoISO(2),
  });

  await ateqoRepo.addTransaction({
    type: "expense",
    amount: 450,
    workspaceId: "ws-personal",
    walletId: "wal-instapay",
    categoryId: "cat-transport",
    categoryName: "مواصلات وبنزين",
    note: "تفويل بنزين العربية",
    source: "manual",
    occurredAt: daysAgoISO(3),
  });

  await ateqoRepo.addTransaction({
    type: "income",
    amount: 12000,
    workspaceId: "ws-personal",
    walletId: "wal-bank",
    categoryId: "cat-salary",
    categoryName: "مرتب ودخل ثابت",
    note: "تحويل المرتب الشهري",
    source: "manual",
    occurredAt: daysAgoISO(5),
  });

  // Transfer from drawer to InstaPay
  await ateqoRepo.addTransfer({
    amount: 2000,
    fromWalletId: "wal-drawer",
    toWalletId: "wal-instapay",
    workspaceId: "ws-shop",
    note: "إيداع من الدرج لحساب انستاباي",
    occurredAt: daysAgoISO(1),
  });

  // Debts & partial settlement (Shop & Personal)
  const { debt: saidDebt } = await ateqoRepo.createDebt({
    workspaceId: "ws-shop",
    counterpartyName: "الحاج سعيد",
    counterpartyPhone: "01012345678",
    direction: "receivable",
    amount: 1500,
    description: "بضاعة آجل من المحل",
    walletId: "wal-drawer",
    affectsWallet: false,
    occurredAt: daysAgoISO(4),
    source: "voice",
  });

  await ateqoRepo.settleDebt({
    debtId: saidDebt.id,
    amount: 600,
    walletId: "wal-drawer",
    note: "دفعة أولى كاش في الدرج",
    settledAt: daysAgoISO(1),
  });

  await ateqoRepo.createDebt({
    workspaceId: "ws-shop",
    counterpartyName: "المورد علي",
    counterpartyPhone: "01198765432",
    direction: "payable",
    amount: 2200,
    description: "باقي فاتورة توريد الأسبوع",
    walletId: "wal-drawer",
    affectsWallet: false,
    occurredAt: daysAgoISO(2),
    source: "text",
  });

  await ateqoRepo.createDebt({
    workspaceId: "ws-personal",
    counterpartyName: "محمود صاحبي",
    direction: "receivable",
    amount: 500,
    description: "سلفة كاش",
    walletId: "wal-cash",
    affectsWallet: true,
    occurredAt: daysAgoISO(3),
    source: "voice",
  });

  // Monthly Budgets
  await ateqoRepo.upsertBudget({
    month,
    workspaceId: "ws-family",
    categoryId: "cat-groceries",
    limitAmount: 3000,
    warningThreshold: 0.8,
  });

  await ateqoRepo.upsertBudget({
    month,
    workspaceId: "ws-personal",
    categoryId: "cat-coffee",
    limitAmount: 600,
    warningThreshold: 0.8,
  });

  await ateqoRepo.upsertBudget({
    month,
    workspaceId: "ws-shop",
    limitAmount: 5000,
    warningThreshold: 0.8,
  });

  // Recurring items (overdue, due soon, upcoming)
  await ateqoRepo.createRecurringItem({
    title: "إيجار المحل",
    type: "expense",
    amount: 3500,
    workspaceId: "ws-shop",
    walletId: "wal-drawer",
    categoryId: "cat-rent",
    cadence: "monthly",
    dueDay: 1,
    nextDueDate: daysFromNowDate(2),
    isActive: true,
    notes: "إيجار المحل الشهري",
  });

  await ateqoRepo.createRecurringItem({
    title: "فاتورة النت المنزلي",
    type: "expense",
    amount: 310,
    workspaceId: "ws-family",
    walletId: "wal-vodafone",
    categoryId: "cat-bills",
    cadence: "monthly",
    dueDay: 15,
    nextDueDate: daysFromNowDate(-1),
    isActive: true,
  });

  await ateqoRepo.createRecurringItem({
    title: "قسط الجمعية",
    type: "expense",
    amount: 1000,
    workspaceId: "ws-personal",
    walletId: "wal-instapay",
    categoryId: "cat-installments",
    cadence: "monthly",
    dueDay: 25,
    nextDueDate: daysFromNowDate(10),
    isActive: true,
  });
}
