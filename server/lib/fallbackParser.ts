import { randomUUID } from "node:crypto";
import type {
  AIParseContextPayload,
  AIParseResponse,
  ParsedDraftTransaction,
  TransactionType,
} from "../../shared/types.js";

const ARABIC_INDIC_MAP: Record<string, string> = {
  "٠": "0",
  "١": "1",
  "٢": "2",
  "٣": "3",
  "٤": "4",
  "٥": "5",
  "٦": "6",
  "٧": "7",
  "٨": "8",
  "٩": "9",
  "۰": "0",
  "۱": "1",
  "۲": "2",
  "۳": "3",
  "۴": "4",
  "۵": "5",
  "۶": "6",
  "۷": "7",
  "۸": "8",
  "۹": "9",
  "٫": ".",
  "٬": "",
};

/** Normalize Arabic-Indic digits and punctuation to Western digits. */
export function normalizeArabicDigits(input: string): string {
  return input.replace(/[٠-٩۰-۹٫٬]/g, (ch) => ARABIC_INDIC_MAP[ch] ?? ch);
}

const HUNDREDS_WORDS: Array<[RegExp, number]> = [
  [/(?:تسعمي[ةه]|تسعمائ[ةه])/g, 900],
  [/(?:تمنمي[ةه]|ثمنمي[ةه]|ثمانمائ[ةه]|تمانمي[ةه])/g, 800],
  [/(?:سبعمي[ةه]|سبعمائ[ةه])/g, 700],
  [/(?:ستمي[ةه]|ستمائ[ةه])/g, 600],
  [/(?:خمسمي[ةه]|خمسمائ[ةه])/g, 500],
  [/(?:ربعمي[ةه]|اربعمي[ةه]|أربعمي[ةه]|أربعمائ[ةه])/g, 400],
  [/(?:تلاتمي[ةه]|تلتمي[ةه]|ثلاثمي[ةه]|ثلاثمائ[ةه])/g, 300],
  [/(?:ميتين|مئتين|مائتين)/g, 200],
  [/(?:^|\s)(?:مي[ةه]|مئ[ةه]|مائ[ةه])(?=\s|$|و)/g, 100],
];

const TENS_WORDS: Array<[RegExp, number]> = [
  [/(?:^|\s)تسعين(?=\s|$)/g, 90],
  [/(?:^|\s)(?:تمانين|ثمانين)(?=\s|$)/g, 80],
  [/(?:^|\s)سبعين(?=\s|$)/g, 70],
  [/(?:^|\s)ستين(?=\s|$)/g, 60],
  [/(?:^|\s)خمسين(?=\s|$)/g, 50],
  [/(?:^|\s)(?:أربعين|اربعين)(?=\s|$)/g, 40],
  [/(?:^|\s)(?:تلاتين|ثلاثين)(?=\s|$)/g, 30],
  [/(?:^|\s)عشرين(?=\s|$)/g, 20],
];

const TEENS_AND_UNITS: Array<[RegExp, number]> = [
  [/(?:^|\s)(?:تسعتاشر|تسعة عشر)(?=\s|$)/g, 19],
  [/(?:^|\s)(?:تمنتاشر|ثمانية عشر)(?=\s|$)/g, 18],
  [/(?:^|\s)(?:سبعتاشر|سبعة عشر)(?=\s|$)/g, 17],
  [/(?:^|\s)(?:ستاشر|ستة عشر)(?=\s|$)/g, 16],
  [/(?:^|\s)(?:خمستاشر|خمسطاشر|خمسة عشر)(?=\s|$)/g, 15],
  [/(?:^|\s)(?:اربعتاشر|أربعتاشر|أربعة عشر)(?=\s|$)/g, 14],
  [/(?:^|\s)(?:تلتاشر|تلاتاشر|ثلاثة عشر)(?=\s|$)/g, 13],
  [/(?:^|\s)(?:اتناشر|اثنا عشر|إثنا عشر)(?=\s|$)/g, 12],
  [/(?:^|\s)(?:حداشر|أحد عشر)(?=\s|$)/g, 11],
  [/(?:^|\s)(?:عشر[ةه])(?=\s|$)/g, 10],
  [/(?:^|\s)(?:تسع[ةه])(?=\s|$)/g, 9],
  [/(?:^|\s)(?:تماني[ةه]|ثماني[ةه])(?=\s|$)/g, 8],
  [/(?:^|\s)(?:سبع[ةه])(?=\s|$)/g, 7],
  [/(?:^|\s)(?:ست[ةه])(?=\s|$)/g, 6],
  [/(?:^|\s)(?:خمس[ةه])(?=\s|$)/g, 5],
  [/(?:^|\s)(?:أربع[ةه]|اربع[ةه])(?=\s|$)/g, 4],
  [/(?:^|\s)(?:تلات[ةه]|ثلاث[ةه])(?=\s|$)/g, 3],
];

/**
 * Extracts a numeric EGP amount from an Egyptian Arabic clause.
 * Supports Western & Arabic-Indic digits, slang (`باكو`, `نص باكو`, `أرنب`, `ألف ونص`),
 * and spoken Egyptian Arabic numbers (`تلاتمية`, `ميتين وخمسين`, `ربع جنيه`, etc.).
 */
export function extractEgyptianAmount(rawClause: string): number | null {
  const clause = normalizeArabicDigits(rawClause)
    .replace(/,/g, "")
    .replace(/\s+/g, " ")
    .trim();

  // 1. Slang & special compound expressions
  if (/(?:^|\s)(?:أرنب|ارنب)(?=\s|$)/.test(clause)) {
    return 1_000_000;
  }
  if (/(?:نص|نصف)\s+باكو/.test(clause)) {
    return 500;
  }
  if (/(?:ربع)\s+باكو/.test(clause)) {
    return 250;
  }
  const bakuNum = clause.match(/(\d+(?:\.\d+)?)\s+باكو/);
  if (bakuNum) {
    return Number(bakuNum[1]) * 1000;
  }
  if (/(?:^|\s)باكو(?=\s|$)/.test(clause)) {
    return 1000;
  }

  // "ربع جنيه" / "نص جنيه" / "جنيه ونص" / "جنيه وربع"
  if (/جني[ةه]\s+ونص/.test(clause)) return 1.5;
  if (/جني[ةه]\s+وربع/.test(clause)) return 1.25;
  if (/(?:^|\s)ربع\s+جني[ةه]/.test(clause)) return 0.25;
  if (/(?:^|\s)(?:نص|نصف)\s+جني[ةه]/.test(clause)) return 0.5;

  // "N آلاف / تلاف / ألف" + optional "ونص / وربع"
  const numThousands = clause.match(
    /(\d+(?:\.\d+)?)\s*(?:آلاف|الاف|تلاف|ألف|الف)(?:\s*و\s*(نص|نصف|ربع|\d+))?/
  );
  if (numThousands) {
    let total = Number(numThousands[1]) * 1000;
    const extra = numThousands[2];
    if (extra === "نص" || extra === "نصف") total += 500;
    else if (extra === "ربع") total += 250;
    else if (extra && /^\d+$/.test(extra)) total += Number(extra);
    return total;
  }

  // Spoken thousands: "ألف ونص", "ألفين ونص", "تلات تلاف", "خمس تلاف"
  let wordTotal = 0;
  let matchedWord = false;

  if (/(?:ألفين|الفين)/.test(clause)) {
    wordTotal += 2000;
    matchedWord = true;
    if (/(?:ألفين|الفين)\s*و\s*(?:نص|نصف)/.test(clause)) wordTotal += 500;
    else if (/(?:ألفين|الفين)\s*و\s*ربع/.test(clause)) wordTotal += 250;
  } else if (/(?:تلات|تلت|ثلاث)\s*(?:تلاف|آلاف|الاف)/.test(clause)) {
    wordTotal += 3000;
    matchedWord = true;
  } else if (/(?:أربع|اربع)\s*(?:تلاف|آلاف|الاف)/.test(clause)) {
    wordTotal += 4000;
    matchedWord = true;
  } else if (/(?:خمس|خمسة)\s*(?:تلاف|آلاف|الاف)/.test(clause)) {
    wordTotal += 5000;
    matchedWord = true;
  } else if (/(?:ست|ستة)\s*(?:تلاف|آلاف|الاف)/.test(clause)) {
    wordTotal += 6000;
    matchedWord = true;
  } else if (/(?:سبع|سبعة)\s*(?:تلاف|آلاف|الاف)/.test(clause)) {
    wordTotal += 7000;
    matchedWord = true;
  } else if (/(?:تمن|تمان|ثمان)\s*(?:تلاف|آلاف|الاف)/.test(clause)) {
    wordTotal += 8000;
    matchedWord = true;
  } else if (/(?:تسع|تسعة)\s*(?:تلاف|آلاف|الاف)/.test(clause)) {
    wordTotal += 9000;
    matchedWord = true;
  } else if (/(?:عشر|عشرة)\s*(?:تلاف|آلاف|الاف)/.test(clause)) {
    wordTotal += 10000;
    matchedWord = true;
  } else if (/(?:^|\s)(?:ألف|الف)(?=\s|$|و)/.test(clause)) {
    wordTotal += 1000;
    matchedWord = true;
    if (/(?:ألف|الف)\s*و\s*(?:نص|نصف)/.test(clause)) wordTotal += 500;
    else if (/(?:ألف|الف)\s*و\s*ربع/.test(clause)) wordTotal += 250;
  }

  // Spoken hundreds
  for (const [rx, val] of HUNDREDS_WORDS) {
    rx.lastIndex = 0;
    if (rx.test(clause)) {
      wordTotal += val;
      matchedWord = true;
      break;
    }
  }

  // Spoken tens
  const clauseWithoutWaPrefix = clause.replace(/\s+و(?=[أإآابتثجحخدذرزسشصضطظعغفقكلمنهوي])/g, " ");
  for (const [rx, val] of TENS_WORDS) {
    rx.lastIndex = 0;
    if (rx.test(clauseWithoutWaPrefix)) {
      wordTotal += val;
      matchedWord = true;
      break;
    }
  }

  // Spoken teens or units (avoid matching if tens already matched unless it's a 1-9 unit with "و")
  for (const [rx, val] of TEENS_AND_UNITS) {
    rx.lastIndex = 0;
    if (rx.test(clauseWithoutWaPrefix)) {
      if (val >= 10 && wordTotal % 100 !== 0) continue;
      wordTotal += val;
      matchedWord = true;
      break;
    }
  }

  // Direct numeric match (prefer explicit digits if no thousands word combined with them)
  const digitMatch = clause.match(/(?:بـ\s*|ب\s*)?(\d+(?:\.\d+)?)/);
  if (digitMatch) {
    const num = Number(digitMatch[1]);
    if (Number.isFinite(num) && num > 0) {
      // Check if followed by "ونص" (e.g. "50 ونص")
      const after = clause.slice((digitMatch.index ?? 0) + digitMatch[0].length);
      if (/^\s*(?:جني[ةه]\s*)?و\s*(?:نص|نصف)/.test(after)) {
        return num + 0.5;
      }
      if (/^\s*(?:جني[ةه]\s*)?و\s*ربع/.test(after)) {
        return num + 0.25;
      }
      // If we matched a spoken thousand like "ألف و 200"
      if (matchedWord && wordTotal >= 1000 && num < 1000) {
        return wordTotal + num;
      }
      return num;
    }
  }

  if (matchedWord && wordTotal > 0) {
    return wordTotal;
  }

  return null;
}

/** Resolve relative Egyptian Arabic date references against clientNowISO. */
export function resolveRelativeDate(clause: string, clientNowISO: string): string {
  const base = new Date(clientNowISO);
  if (Number.isNaN(base.getTime())) {
    return new Date().toISOString();
  }

  const normalized = normalizeArabicDigits(clause);
  let daysOffset = 0;

  if (/(?:أول|اول)\s*(?:امبارح|إمبارح|أمس|امس)/.test(normalized)) {
    daysOffset = -2;
  } else if (/(?:امبارح|إمبارح|أمس|امس|البارح)/.test(normalized)) {
    daysOffset = -1;
  } else if (/من\s*يومين/.test(normalized)) {
    daysOffset = -2;
  } else if (/من\s*(?:تلات|ثلاث|3)\s*(?:أيام|ايام)/.test(normalized)) {
    daysOffset = -3;
  } else if (/من\s*(\d+)\s*(?:أيام|ايام|يوم)/.test(normalized)) {
    const m = normalized.match(/من\s*(\d+)\s*(?:أيام|ايام|يوم)/);
    if (m) daysOffset = -Math.min(Number(m[1]), 365);
  } else if (/(?:الأسبوع|الاسبوع)\s*(?:اللي|اللى)\s*فات/.test(normalized)) {
    daysOffset = -7;
  }

  if (daysOffset !== 0) {
    base.setUTCDate(base.getUTCDate() + daysOffset);
  }

  return base.toISOString();
}

const CLAUSE_STARTER_VERBS =
  "(?:دفعت|جبت|اشتريت|صرفت|بعت|قبضت|استلمت|حولت|نقلت|سحبت|أودعت|اودعت|سلفت|اديت|أديت|استلفت|اخدت|أخدت|خدت|خد|سددت|سدد|دفع|شحنت|ركبت|أكلت|اكلت|الحاج|الحاجة|الأستاذ|الاستاذ|عم|أم|ام|أبو|ابو|المورد|الزبون|المعلم|صاحبي|أخويا|اخويا|عليا|عليّ|ليا|ليّ)";

/** Split a multi-transaction Egyptian Arabic sentence into individual clauses. */
export function splitIntoClauses(rawText: string): string[] {
  const cleaned = rawText.trim();
  if (!cleaned) return [];

  // Step 1: Split on explicit strong separators
  const primaryParts = cleaned
    .split(/(?:\r?\n|[؛;،,]|(?:\s+وكمان\s+)|(?:\s+وبعدين\s+)|(?:\s+وبرضو\s+))/)
    .map((s) => s.trim())
    .filter(Boolean);

  const result: string[] = [];
  const starterRegex = new RegExp(`\\s+و(?=${CLAUSE_STARTER_VERBS}(?:\\s|$))`, "g");

  for (const part of primaryParts) {
    const subParts = part
      .split(starterRegex)
      .map((s) => s.trim())
      .filter(Boolean);
    for (const sub of subParts) {
      result.push(sub);
    }
  }

  return result;
}

function detectWallet(
  clause: string,
  context?: AIParseContextPayload
): { walletHint: string; toWalletHint?: string } {
  const lower = clause.toLowerCase();

  const matchSingleWallet = (segment: string): string | null => {
    const segLower = segment.toLowerCase();
    // Check longest wallet names first (e.g. "فودافون كاش" before "كاش")
    if (context?.wallets?.length) {
      const sortedWallets = [...context.wallets].sort(
        (a, b) => (b.name?.length ?? 0) - (a.name?.length ?? 0)
      );
      for (const w of sortedWallets) {
        if (w.name && segment.includes(w.name)) {
          return w.type || w.name;
        }
      }
    }
    if (/(?:انستاباي|إنستاباي|انستا\s*باي|instapay)/.test(segLower)) return "instapay";
    if (/(?:فودافون\s*كاش|فودافون|فودا|محفظ[ةه])/.test(segLower)) return "vodafone_cash";
    if (/(?:الدرج|درج)/.test(segLower)) return "drawer";
    if (/(?:البنك|بنك|فيزا|كارت|حساب\s*بنكي|atm)/.test(segLower)) return "bank";
    if (/(?:كاش|نقدي|جيبي|جيب)/.test(segLower)) return "cash";
    return null;
  };

  // Check for transfer "من X لـ/إلى/على Y"
  const transferMatch = clause.match(/من\s+(.+?)\s+(?:لـ|ل|إلى|الى|على|علي)\s+(.+)/);
  if (transferMatch) {
    const fromW = matchSingleWallet(transferMatch[1]);
    const toW = matchSingleWallet(transferMatch[2]);
    if (fromW && toW && fromW !== toW) {
      return { walletHint: fromW, toWalletHint: toW };
    }
  }

  const single = matchSingleWallet(lower);
  if (single) return { walletHint: single };

  // Infer drawer for shop if nothing explicit
  if (/(?:المحل|للمحل|الدرج)/.test(clause)) {
    return { walletHint: "drawer" };
  }

  return { walletHint: "cash" };
}

function detectWorkspace(clause: string, context?: AIParseContextPayload): string {
  // Check custom workspaces first
  if (context?.workspaces?.length) {
    for (const ws of context.workspaces) {
      if (
        ws.slug !== "personal" &&
        ws.slug !== "family" &&
        ws.slug !== "shop" &&
        ws.name &&
        clause.includes(ws.name)
      ) {
        return ws.slug || ws.id;
      }
    }
  }

  if (
    /(?:المحل|للمحل|محل|بضاع[ةه]|المورد|مورد|الزبون|زبون|مبيعات|الدرج|درج|عمال[ةه]|صنايعي|توريد|جمل[ةه])/.test(
      clause
    )
  ) {
    return "shop";
  }

  if (
    /(?:البيت|للبيت|العيل[ةه]|الأسرة|الاسر[ةه]|خضار|فاكه[ةه]|سوبر\s*ماركت|لحم[ةه]|فراخ|تموين|مدارس|دروس|الأولاد|الاولاد|العيال|مراتي|بقال[ةه])/.test(
      clause
    )
  ) {
    return "family";
  }

  if (/(?:شخصي|لنفسي|قهو[ةه]|خروج[ةه]|أوبر|اوبر|مرتب|فريلانس)/.test(clause)) {
    return "personal";
  }

  if (
    context?.activeWorkspaceId &&
    context.activeWorkspaceId !== "all" &&
    context.workspaces?.length
  ) {
    const active = context.workspaces.find((w) => w.id === context.activeWorkspaceId);
    if (active) return active.slug || active.id;
  }

  return "personal";
}

function detectTypeAndDebt(
  clause: string,
  hasTransferWallets: boolean
): { type: TransactionType; affectsWallet?: boolean } {
  // Transfer
  if (
    hasTransferWallets ||
    /(?:حولت|تحويل|نقلت|سحبت\s+من.*(?:حطيت|لـ|إلى|على))/.test(clause)
  ) {
    return { type: "transfer" };
  }

  // Debt settlements
  if (/(?:سددلي|سدد\s*لي|ردلي|رد\s*لي|سداد\s*من|دفعلي\s*من|دفع\s*اللي\s*عليه)/.test(clause)) {
    return { type: "debt_settlement_in" };
  }
  if (/(?:سددت|سديت|رديت\s*(?:اللي|لـ)|دفعت\s*اللي\s*عليا)/.test(clause)) {
    return { type: "debt_settlement_out" };
  }

  // Debt payable ("عليّ لـ...")
  if (
    /(?:عليا\s*ل|عليّ\s*ل|استلفت|خدت\s*سلف|أخدت\s*سلف|خدت\s*بضاع[ةه].*(?:آجل|اجل|على\s*الحساب)|اشتريت.*(?:آجل|اجل|على\s*الحساب)|دين\s*عليا|(?:آجل|اجل)\s*من\s*(?:المورد|الحاج))/.test(
      clause
    )
  ) {
    const isGoodsCredit = /(?:بضاع[ةه]|اشتريت|توريد|على\s*الحساب)/.test(clause);
    return { type: "debt_payable", affectsWallet: !isGoodsCredit };
  }

  // Debt receivable ("ليّ عند...")
  if (
    /(?:سلفت|سلف\s*ل|ليا\s*عند|ليّ\s*عند|عليه\s*ليا|(?:خد|أخد|اخد)\s*(?:بضاع[ةه]|مني)?.*(?:آجل|اجل|شكك|على\s*الحساب)|بعتل[هـ].*(?:آجل|اجل)|(?:آجل|اجل|شكك|على\s*الحساب))/.test(
      clause
    )
  ) {
    const isGoodsCredit = /(?:بضاع[ةه]|بعت|على\s*الحساب|شكك)/.test(clause);
    return { type: "debt_receivable", affectsWallet: !isGoodsCredit };
  }

  // Income
  if (
    /(?:بعت|مبيعات|قبضت|مرتب|راتب|إيراد|ايراد|دخل|استلمت|جالي|تحصيل|كسبت|فريلانس|شغل\s*إضافي|عمول[ةه])/.test(
      clause
    )
  ) {
    return { type: "income" };
  }

  return { type: "expense" };
}

function detectCategory(clause: string, type: TransactionType, workspaceHint?: string): string {
  if (type === "transfer") return "تحويل بين المحافظ";
  if (type === "debt_receivable" || type === "debt_payable") {
    return /(?:بضاع[ةه]|توريد)/.test(clause) ? "بضاعة ومشتريات المحل" : "ديون وآجل";
  }
  if (type === "debt_settlement_in" || type === "debt_settlement_out") {
    return "سداد ديون";
  }

  if (type === "income") {
    if (/(?:مبيعات|بعت|المحل|الدرج|مكسب)/.test(clause)) return "مكسب ومبيعات المحل";
    if (/(?:دين|ديون|راجع|سددلي)/.test(clause)) return "فلوس ديون راجعة";
    if (/(?:مرتب|راتب|قبض|معاش)/.test(clause)) return "مرتب ودخل ثابت";
    if (/(?:فريلانس|شغل\s*إضافي|عمول[ةه]|بونص)/.test(clause)) return "شغل إضافي";
    return "إيرادات أخرى";
  }

  const isShop =
    workspaceHint === "shop" ||
    /(?:المحل|للمحل|محل|الدرج)/.test(clause);

  // Expense categories (ordered from most specific to general)
  if (/(?:زكاه|زكاة)/.test(clause)) return "زكاة";
  if (/(?:صدق[ةه]|تبرع|لله)/.test(clause)) return "صدقة";
  if (/(?:كهربا|كهرباء|مي[ةه]|مياه|غاز|نت|انترنت|إنترنت|فاتور[ةه]|تليفون|باق[ةه]|شحن)/.test(clause)) {
    return "فواتير وكهرباء ومياه";
  }
  if (/(?:إيجار|ايجار)/.test(clause)) return "إيجار";
  if (/(?:قسط|أقساط|اقساط|اشتراك|جمعي[ةه]|التزام)/.test(clause)) return "أقساط وجمعيات";
  if (/(?:بضاع[ةه]|توريد|مشتريات\s*المحل|جمل[ةه]|كرتون[ةه])/.test(clause)) {
    return "بضاعة ومشتريات المحل";
  }
  if (/(?:يومي[ةه]|رواتب|عمال[ةه]|صنايعي|عامل|موظف|قبض\s*عمال)/.test(clause)) return "قبض عمالة";
  if (/(?:سباك[ةه]|صيان[ةه]|تصليح|إصلاح|اصلاح|كهربائي|نجار|تكييف|نظاف[ةه]|توضيب|لمب[ةه]|دهان|مصاريف\s*تشغيل|مصاريف\s*(?:ال)?محل)/.test(clause)) {
    return isShop ? "مصاريف تشغيل" : "صيانة وإصلاح";
  }
  if (/(?:درس|دروس|مدرس[ةه]|جامع[ةه]|حضان[ةه]|كتب|كورس|تعليم)/.test(clause)) return "تعليم ودروس";
  if (/(?:الأولاد|الاولاد|أولاد|اولاد|العيال|عيال|ابني|بنتي|مصروف\s*العيال)/.test(clause)) {
    return "مصاريف أولاد";
  }
  if (/(?:خضار|فاكه[ةه]|طماطم|بطاطس|بصل|خيار)/.test(clause)) return "خضار";
  if (/(?:سوبر\s*ماركت|بقال[ةه]|طلبات\s*البيت|لحم[ةه]|فراخ|عيش|لبن|جبن[ةه]|تموين)/.test(clause)) {
    return "طلبات البيت والسوبر ماركت";
  }
  if (/(?:توصيل|دليفري|شحن\s*طلبات)/.test(clause)) return "توصيل";
  if (/(?:ترفيه|ملاهي|سينما|فسح[ةه])/.test(clause)) return "ترفيه";
  if (/(?:مواصلات|بنزين|أوبر|اوبر|كريم|تاكسي|ميكروباص|مترو|تذكر[ةه]|عربي[ةه])/.test(clause)) {
    return "مواصلات وبنزين";
  }
  if (/(?:دكتور|صيدلي[ةه]|دوا|أدوي[ةه]|ادوي[ةه]|كشف|تحاليل|علاج)/.test(clause)) {
    return "صحة وأدوية";
  }
  if (/(?:قهو[ةه]|كافيه|خروج[ةه]|نسكافيه)/.test(clause)) return "قهوة وخروجات";
  if (/(?:أكل|اكل|غدا|عشا|فطار|ساندوتش|مطعم|كشري|فول|طعمي[ةه]|شاورما|شاي|بيبسي)/.test(clause)) {
    return "أكل وشرب";
  }
  if (isShop) return "مصاريف تشغيل";

  return "مصاريف أخرى";
}

const STOP_WORDS_AFTER_NAME = new Set([
  "خد",
  "أخد",
  "اخد",
  "دفع",
  "سدد",
  "اشترى",
  "جاء",
  "بضاعة",
  "بضاعه",
  "آجل",
  "اجل",
  "كاش",
  "عليه",
  "ليه",
  "مني",
  "من",
  "في",
  "على",
  "علي",
  "جنيه",
  "جنية",
  "بـ",
  "ب",
  "سلف",
]);

function extractCounterparty(clause: string): string | undefined {
  // Pattern 1: Honorific + 1-2 Arabic words
  const honorificMatch = clause.match(
    /(الحاج|الحاجة|الحاجه|الأستاذ|الاستاذ|عم|أم|ام|أبو|ابو|المورد|الزبون|المعلم|المهندس|الدكتور)\s+([\u0600-\u06FF]+)(?:\s+([\u0600-\u06FF]+))?/
  );
  if (honorificMatch) {
    const parts = [honorificMatch[1], honorificMatch[2]];
    if (honorificMatch[3] && !STOP_WORDS_AFTER_NAME.has(honorificMatch[3])) {
      parts.push(honorificMatch[3]);
    }
    return parts.join(" ").trim();
  }

  // Pattern 2: "سلفت <name>" / "عند <name>" / "عليا لـ <name>" / "استلفت من <name>"
  const prepMatch = clause.match(
    /(?:سلفت|عند|عليا\s+لـ?|عليّ\s+لـ?|استلفت\s+من|سددت\s+لـ?|سدد\s+لي\s+من)\s+([\u0600-\u06FF]+)/
  );
  if (prepMatch && !STOP_WORDS_AFTER_NAME.has(prepMatch[1])) {
    return prepMatch[1].trim();
  }

  return undefined;
}

/**
 * Deterministic Egyptian Arabic parser used when Gemini is unavailable or unconfigured.
 */
export function parseEgyptianArabicFallback(
  text: string,
  context?: AIParseContextPayload,
  modelLabel = "fallback-rules"
): AIParseResponse {
  const clientNowISO = context?.clientNowISO || new Date().toISOString();
  const clauses = splitIntoClauses(text);
  const drafts: ParsedDraftTransaction[] = [];

  for (const clause of clauses) {
    const amount = extractEgyptianAmount(clause);
    const { walletHint, toWalletHint } = detectWallet(clause, context);
    const { type, affectsWallet } = detectTypeAndDebt(clause, Boolean(toWalletHint));
    const workspaceHint = detectWorkspace(clause, context);
    const categoryName = detectCategory(clause, type, workspaceHint);
    const counterpartyName = extractCounterparty(clause);
    const occurredAt = resolveRelativeDate(clause, clientNowISO);

    const hasAmount = amount !== null && amount > 0;

    drafts.push({
      tempId: randomUUID(),
      type,
      amount: hasAmount ? amount : 0,
      currency: "EGP",
      workspaceHint,
      walletHint,
      ...(toWalletHint ? { toWalletHint } : {}),
      categoryName,
      ...(counterpartyName ? { counterpartyName } : {}),
      ...(affectsWallet !== undefined ? { affectsWallet } : {}),
      note: clause,
      occurredAt,
      confidence: hasAmount ? 0.72 : 0.35,
      needsClarification: !hasAmount,
      ...(hasAmount ? {} : { clarificationQuestion: "المبلغ كام بالظبط؟" }),
    });
  }

  let assistantReply: string;
  if (drafts.length === 0) {
    assistantReply = "مقدرتش أطلع معاملة من الكلام ده، جرب تكتب المبلغ والنوع تاني.";
  } else if (drafts.length === 1) {
    const d = drafts[0];
    assistantReply = d.needsClarification
      ? "فهمت تفاصيل المعاملة بس محتاج تأكد المبلغ قبل الحفظ."
      : `تم تجهيز معاملة بـ ${d.amount} جنيه (${d.categoryName}) بالتحليل السريع، راجعها واحفظها.`;
  } else {
    assistantReply = `تم تجهيز ${drafts.length} معاملات بالتحليل السريع، راجعهم قبل الحفظ.`;
  }

  return {
    ok: true,
    mode: "fallback",
    model: modelLabel,
    transcript: text.trim(),
    assistantReply,
    drafts,
  };
}
