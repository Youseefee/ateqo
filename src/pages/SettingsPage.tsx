import { useCallback, useEffect, useRef, useState } from "react";
import {
  Archive,
  BellRing,
  Cpu,
  Database,
  Download,
  Layers,
  Mic,
  Moon,
  Pencil,
  RefreshCw,
  Sparkles,
  Tag,
  Upload,
} from "lucide-react";
import type { CategoryKind } from "@shared/types";
import {
  AnimCheckIcon,
  AnimPlusIcon,
  AnimSettingsIcon,
  AnimTrashIcon,
  AnimWalletIcon,
} from "@/components/ui/AnimatedIcons";
import { ateqoRepo } from "@/db/repository";
import { loadEgyptianDemoData } from "@/db/seed";
import { useAteqoData } from "@/hooks/useAteqoData";
import { checkApiHealth } from "@/services/aiClient";
import {
  canDrawCloudOverlay,
  type HourlyReminderConfig,
  isNativeAndroid,
  isNativeApp,
  loadReminderConfig,
  requestCloudOverlayPermission,
  sendTestCloudOverlay,
  sendTestHeadsUpNotification,
  syncHourlyReminders,
} from "@/services/hourlyReminders";
import {
  checkAndDownloadOtaUpdate,
  getCurrentOtaVersion,
} from "@/services/otaUpdater";
import { formatCurrency } from "@/utils/format";

export interface SettingsPageProps {
  onNotify: (msg: string) => void;
  onPreviewMessengerReminder?: () => void;
}

interface HealthState {
  loading: boolean;
  reachable: boolean;
  configured: boolean;
  model: string;
}

const ACCENT_SWATCHES = [
  "#16423C",
  "#B87D28",
  "#1D648A",
  "#C23B48",
  "#4D7C5B",
  "#8B5E3C",
  "#6B675E",
];

const KIND_LABELS: Record<CategoryKind, string> = {
  expense: "مصروف",
  income: "إيراد",
  both: "الكل",
};

export function SettingsPage({ onNotify, onPreviewMessengerReminder }: SettingsPageProps) {
  const { workspaces, wallets, walletBalances, categories, settings } = useAteqoData();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Health state
  const [health, setHealth] = useState<HealthState>({
    loading: true,
    reachable: false,
    configured: false,
    model: "",
  });

  // Add workspace form
  const [newWsName, setNewWsName] = useState("");
  const [newWsColor, setNewWsColor] = useState(ACCENT_SWATCHES[2]);

  // Add wallet form
  const [newWalName, setNewWalName] = useState("");
  const [newWalOpening, setNewWalOpening] = useState("0");
  const [newWalColor, setNewWalColor] = useState(ACCENT_SWATCHES[0]);

  // Add category form
  const [newCatName, setNewCatName] = useState("");
  const [newCatKind, setNewCatKind] = useState<CategoryKind>("expense");
  const [newCatColor, setNewCatColor] = useState(ACCENT_SWATCHES[1]);

  // Inline edit opening balance
  const [editingWalletId, setEditingWalletId] = useState<string | null>(null);
  const [editingOpeningVal, setEditingOpeningVal] = useState("");

  // Danger zone confirm
  const [confirmReset, setConfirmReset] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  // Hourly heads-up reminder settings
  const [reminderConfig, setReminderConfig] = useState<HourlyReminderConfig>(() =>
    loadReminderConfig()
  );
  const [testingNotification, setTestingNotification] = useState(false);
  const [overlayGranted, setOverlayGranted] = useState<boolean>(false);

  useEffect(() => {
    if (!isNativeAndroid()) return;
    const refreshOverlay = () => {
      void canDrawCloudOverlay().then(setOverlayGranted);
    };
    refreshOverlay();
    document.addEventListener("visibilitychange", refreshOverlay);
    return () => document.removeEventListener("visibilitychange", refreshOverlay);
  }, []);

  // OTA Live Update state
  const [otaVersion, setOtaVersion] = useState<string>("");
  const [checkingOta, setCheckingOta] = useState(false);

  useEffect(() => {
    void getCurrentOtaVersion().then(setOtaVersion);
  }, []);

  const handleCheckOtaNow = async () => {
    if (checkingOta) return;
    setCheckingOta(true);
    try {
      const res = await checkAndDownloadOtaUpdate({ applyImmediately: true });
      if (res.status === "not_native") {
        onNotify("التحديث التلقائي متاح داخل تطبيق الأندرويد (APK)");
      } else if (res.status === "up_to_date") {
        onNotify("أنت على أحدث نسخة من عتيقو بالفعل");
      } else if (res.status === "updated") {
        onNotify(`تم تحميل وتطبيق التحديث (${res.version})`);
      } else {
        onNotify(res.message);
      }
    } finally {
      setCheckingOta(false);
    }
  };

  const checkHealth = useCallback(async () => {
    setHealth((prev) => ({ ...prev, loading: true }));
    try {
      const json = await checkApiHealth({ timeoutMs: 5000 });
      setHealth({
        loading: false,
        reachable: Boolean(json.ok),
        configured: Boolean(json.ai?.configured),
        model: json.ai?.model || "gemini-3-flash-preview",
      });
    } catch {
      setHealth({
        loading: false,
        reachable: false,
        configured: false,
        model: "وضع محلي (احتياطي)",
      });
    }
  }, []);

  const updateReminder = async (patch: Partial<HourlyReminderConfig>) => {
    const next: HourlyReminderConfig = { ...reminderConfig, ...patch };
    setReminderConfig(next);
    const res = await syncHourlyReminders(next, { requestPermissionIfNeeded: true });
    if (res.permissionDenied) {
      const disabled = { ...next, enabled: false };
      setReminderConfig(disabled);
      await syncHourlyReminders(disabled, { requestPermissionIfNeeded: false });
      onNotify("يرجى السماح بصلاحية الإشعارات من إعدادات الموبايل لتفعيل التذكير المنبثق");
      return;
    }
    if (!next.enabled) {
      onNotify("تم إيقاف تذكير المصاريف المنبثق");
      return;
    }
    const intervalLabel =
      next.intervalHours === 1
        ? "كل ساعة"
        : next.intervalHours === 2
          ? "كل ساعتين"
          : "كل 3 ساعات";
    onNotify(`تم تفعيل الإشعار المنبثق (${intervalLabel})`);
  };

  const handleEnableCloudOverlay = async () => {
    const res = await requestCloudOverlayPermission();
    if (res.status === "already_granted") {
      setOverlayGranted(true);
      onNotify("صلاحية السحابة فوق التطبيقات مفعّلة بالفعل ✓");
    } else if (res.status === "opened") {
      onNotify("فعّل «السماح بالظهور فوق التطبيقات الأخرى» لـ عتيقو وارجع تاني");
    } else {
      onNotify(
        res.message ||
          "محتاج تثبّت أحدث نسخة APK أو تفعّل «الظهور فوق التطبيقات الأخرى» من إعدادات الموبايل"
      );
    }
  };

  const handleTestReminder = async () => {
    if (testingNotification) return;
    setTestingNotification(true);
    try {
      if (isNativeAndroid()) {
        const cloud = await sendTestCloudOverlay(3000);
        if (cloud.ok) {
          onNotify("اخرج للشاشة الرئيسية دلوقتي — سحابة «بوت العتيق» هتظهرلك في نص الشاشة خلال 3 ثواني!");
          return;
        }
        if (cloud.permissionRequired) {
          await handleEnableCloudOverlay();
          return;
        }
      }
      const res = await sendTestHeadsUpNotification();
      if (res.mode === "native") {
        onNotify("هيظهرلك إشعار منبثق خلال 3 ثواني! جرب تخرج للشاشة الرئيسية.");
      } else if (res.mode === "web") {
        onNotify("تم إرسال إشعار تجريبي على المتصفح");
      } else if (res.mode === "denied") {
        onNotify("صلاحية الإشعارات مرفوضة، فعّلها من إعدادات الجهاز");
      } else {
        onNotify("المتصفح الحالي لا يدعم الإشعارات");
      }
    } finally {
      setTestingNotification(false);
    }
  };

  useEffect(() => {
    void checkHealth();
  }, [checkHealth]);

  const handleToggleAutoSave = async () => {
    const next = !settings.autoSaveVoice;
    await ateqoRepo.updateSettings({ autoSaveVoice: next });
    onNotify(
      next
        ? "تم تفعيل الحفظ التلقائي الفوري للصوت مع إمكانية التراجع"
        : "تم التبديل لكارت المراجعة قبل الحفظ"
    );
  };

  const handleDefaultWalletChange = async (walletId: string) => {
    await ateqoRepo.updateSettings({ defaultWalletId: walletId });
    const name = wallets.find((w) => w.id === walletId)?.name ?? "المحفظة";
    onNotify(`تم تعيين "${name}" كمحفظة افتراضية`);
  };

  const handleAddWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newWsName.trim()) return;
    const trimmed = newWsName.trim();
    await ateqoRepo.createWorkspace({
      name: trimmed,
      color: newWsColor,
      icon: "Briefcase",
    });
    setNewWsName("");
    onNotify(`تم إضافة مساحة "${trimmed}"`);
  };

  const handleArchiveWorkspace = async (id: string, name: string) => {
    await ateqoRepo.archiveWorkspace(id, true);
    if (settings.activeWorkspaceId === id) {
      await ateqoRepo.setActiveWorkspace("all");
    }
    onNotify(`تم أرشفة مساحة "${name}"`);
  };

  const handleAddWallet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newWalName.trim()) return;
    const trimmed = newWalName.trim();
    const opening = Number(newWalOpening) || 0;
    await ateqoRepo.createWallet({
      name: trimmed,
      openingBalance: opening,
      color: newWalColor,
      type: "custom",
    });
    setNewWalName("");
    setNewWalOpening("0");
    onNotify(`تم إضافة محفظة "${trimmed}"`);
  };

  const handleSaveOpeningBalance = async (walletId: string) => {
    const num = Number(editingOpeningVal);
    if (!Number.isFinite(num)) return;
    await ateqoRepo.updateWallet(walletId, { openingBalance: num });
    setEditingWalletId(null);
    onNotify("تم تحديث الرصيد الافتتاحي للمحفظة");
  };

  const handleArchiveWallet = async (id: string, name: string) => {
    await ateqoRepo.archiveWallet(id, true);
    onNotify(`تم أرشفة محفظة "${name}"`);
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    const trimmed = newCatName.trim();
    await ateqoRepo.createCategory({
      name: trimmed,
      kind: newCatKind,
      color: newCatColor,
      icon: "Tag",
      workspaceScope: "all",
    });
    setNewCatName("");
    onNotify(`تم إضافة تصنيف "${trimmed}"`);
  };

  const handleExportBackup = async () => {
    setBusyAction("export");
    try {
      const payload = await ateqoRepo.exportBackup();
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: "application/json;charset=utf-8",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `ateqo-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      onNotify("تم تنزيل النسخة الاحتياطية (JSON) بنجاح");
    } catch {
      onNotify("تعذر تصدير النسخة الاحتياطية");
    } finally {
      setBusyAction(null);
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusyAction("import");
    try {
      const text = await file.text();
      await ateqoRepo.importBackup(text);
      onNotify("تم استيراد النسخة الاحتياطية بنجاح!");
    } catch (err) {
      onNotify(
        err instanceof Error
          ? "فشل استيراد الملف: تأكد إنه نسخة احتياطية صالحة من عتيقو"
          : "ملف النسخة الاحتياطية غير صالح"
      );
    } finally {
      setBusyAction(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleLoadDemo = async () => {
    setBusyAction("demo");
    try {
      await loadEgyptianDemoData();
      onNotify("تم تحميل بيانات تجريبية مصرية (شخصي، العيلة، المحل)");
    } catch {
      onNotify("فشل تحميل البيانات التجريبية");
    } finally {
      setBusyAction(null);
    }
  };

  const handleResetAll = async () => {
    setBusyAction("reset");
    try {
      await ateqoRepo.resetAllData();
      setConfirmReset(false);
      onNotify("تم مسح كل البيانات والرجوع للوضع الافتراضي");
    } catch {
      onNotify("حصلت مشكلة أثناء مسح البيانات");
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 pb-8">
      {/* Header */}
      <div className="flex items-center gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-brand-soft text-brand">
          <AnimSettingsIcon size={22} active />
        </div>
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">الإعدادات</h1>
          <p className="mt-0.5 text-[13px] text-ink-muted">
            خصص مساحاتك، محافظك، طريقة التسجيل بالصوت، والنسخ الاحتياطي لبياناتك
          </p>
        </div>
      </div>

      {/* 1. Preferences & Voice AI (Grouped Section) */}
      <section className="ateqo-card divide-y divide-border/70 overflow-hidden">
        {/* AI Status Row */}
        <div className="flex items-center justify-between gap-3 p-5">
          <div className="flex min-w-0 items-center gap-3">
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                health.reachable && health.configured
                  ? "bg-income-soft text-income"
                  : "bg-warning-soft text-warning"
              }`}
            >
              <Cpu className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-[15px] font-bold text-ink">حالة الذكاء الاصطناعي (الصوت)</h2>
              <p className="mt-0.5 text-[13px] text-ink-muted">
                {health.loading
                  ? "جاري فحص الاتصال..."
                  : health.reachable && health.configured
                    ? `متصل بنجاح · النموذج: ${health.model}`
                    : health.reachable
                      ? `الخادم يعمل بوضع التحليل الاحتياطي (${health.model})`
                      : "الخادم غير متاح حالياً، التحليل المحلي الاحتياطي جاهز"}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2.5">
            <span
              className={`text-[13px] font-semibold ${
                health.reachable && health.configured ? "text-income" : "text-warning"
              }`}
            >
              {health.loading
                ? "فحص..."
                : health.reachable && health.configured
                  ? "متصل"
                  : "وضع احتياطي"}
            </span>
            <button
              type="button"
              onClick={checkHealth}
              aria-label="تحديث الحالة"
              className="ateqo-transition flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-canvas text-ink-muted hover:border-border-strong hover:text-ink"
            >
              <RefreshCw className={`h-4 w-4 ${health.loading ? "animate-spin" : ""}`} />
            </button>
          </div>
        </div>

        {/* Voice Auto-save Toggle Row */}
        <div className="flex items-center justify-between gap-4 p-5">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand">
              <Mic className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-[15px] font-bold text-ink">طريقة حفظ التسجيل الصوتي</h2>
              <p className="mt-0.5 text-[13px] text-ink-muted">
                {settings.autoSaveVoice
                  ? "الحفظ التلقائي الفوري مع زرار تراجع سريع"
                  : "عرض كارت مراجعة وتعديل قبل الحفظ (موصى به)"}
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={settings.autoSaveVoice}
            aria-label="تفعيل الحفظ التلقائي للصوت"
            onClick={handleToggleAutoSave}
            dir="ltr"
            className={`ateqo-transition relative inline-flex h-7 w-12 shrink-0 items-center rounded-full p-1 ${
              settings.autoSaveVoice ? "bg-brand" : "bg-border-strong"
            }`}
          >
            <span
              className={`h-5 w-5 rounded-full bg-surface shadow-[0_1px_3px_rgba(26,25,22,0.2)] transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                settings.autoSaveVoice ? "translate-x-5" : "translate-x-0"
              }`}
            />
          </button>
        </div>

        {/* Hourly Heads-Up Expense Reminder Row */}
        <div className="space-y-4 p-5">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
                <BellRing className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-[15px] font-bold text-ink">تذكير المصاريف المنبثق (ستايل ماسنجر)</h2>
                <p className="mt-0.5 text-[13px] text-ink-muted">
                  إشعار ثابت بستايل ماسنجر مش بيروح غير لو دوست «آه» وسجّلت أو دوست «لأ، مصرفتش»
                </p>
              </div>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={reminderConfig.enabled}
              aria-label="تفعيل تذكير المصاريف المنبثق"
              onClick={() => void updateReminder({ enabled: !reminderConfig.enabled })}
              dir="ltr"
              className={`ateqo-transition relative inline-flex h-7 w-12 shrink-0 items-center rounded-full p-1 ${
                reminderConfig.enabled ? "bg-brand" : "bg-border-strong"
              }`}
            >
              <span
                className={`h-5 w-5 rounded-full bg-surface shadow-[0_1px_3px_rgba(26,25,22,0.2)] transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  reminderConfig.enabled ? "translate-x-5" : "translate-x-0"
                }`}
              />
            </button>
          </div>

          {reminderConfig.enabled && (
            <div className="space-y-3 pt-1">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <span className="text-[13px] font-semibold text-ink-muted">تكرار التذكير</span>
                <div
                  role="radiogroup"
                  aria-label="تكرار التذكير"
                  className="inline-flex rounded-xl border border-border/70 bg-surface-muted p-1"
                >
                  {(
                    [
                      { hours: 1, label: "كل ساعة" },
                      { hours: 2, label: "كل ساعتين" },
                      { hours: 3, label: "كل 3 ساعات" },
                    ] as const
                  ).map((opt) => {
                    const active = reminderConfig.intervalHours === opt.hours;
                    return (
                      <button
                        key={opt.hours}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => void updateReminder({ intervalHours: opt.hours })}
                        className={`ateqo-transition whitespace-nowrap rounded-lg px-3 py-1.5 text-[13px] font-semibold ${
                          active
                            ? "bg-surface text-ink shadow-[0_1px_4px_rgba(26,25,22,0.08)]"
                            : "text-ink-muted hover:text-ink"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 rounded-xl bg-canvas px-3.5 py-2.5">
                <div className="flex items-center gap-2 text-[13px] text-ink-muted">
                  <Moon className="h-4 w-4 text-ink-subtle" />
                  <span>وضع الهدوء ليلاً (11 مساءً إلى 8 صباحاً)</span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={reminderConfig.quietHoursEnabled}
                  aria-label="تفعيل وضع الهدوء ليلاً"
                  onClick={() =>
                    void updateReminder({
                      quietHoursEnabled: !reminderConfig.quietHoursEnabled,
                    })
                  }
                  dir="ltr"
                  className={`ateqo-transition relative inline-flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 ${
                    reminderConfig.quietHoursEnabled ? "bg-brand" : "bg-border-strong"
                  }`}
                >
                  <span
                    className={`h-5 w-5 rounded-full bg-surface shadow-[0_1px_3px_rgba(26,25,22,0.2)] transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                      reminderConfig.quietHoursEnabled ? "translate-x-5" : "translate-x-0"
                    }`}
                  />
                </button>
              </div>
            </div>
          )}

          {isNativeAndroid() && (
            <div className="flex items-center justify-between gap-3 rounded-xl bg-canvas px-3.5 py-2.5 border border-border/70">
              <div className="min-w-0">
                <p className="text-[13px] font-bold text-ink">
                  سحابة «بوت العتيق» فوق التطبيقات (برا عتيقو)
                </p>
                <p className="text-[12px] text-ink-muted">
                  {overlayGranted
                    ? "مفعّلة ✓ — هتظهر في نص الشاشة حتى لو قافل التطبيق"
                    : "فعّل الصلاحية عشان السحابة تظهر فوق أي تطبيق تاني"}
                </p>
              </div>
              {!overlayGranted ? (
                <button
                  type="button"
                  onClick={() => void handleEnableCloudOverlay()}
                  className="shrink-0 rounded-xl bg-accent px-3 py-1.5 text-[12px] font-bold text-white cursor-pointer active:scale-95 ateqo-transition"
                >
                  تفعيل
                </button>
              ) : (
                <span className="shrink-0 rounded-full bg-income-soft px-2.5 py-1 text-[11px] font-bold text-income">
                  مفعّلة
                </span>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2">
            {onPreviewMessengerReminder && (
              <button
                type="button"
                onClick={onPreviewMessengerReminder}
                className="ateqo-transition inline-flex items-center gap-2 rounded-xl bg-brand px-4 py-2 text-[13px] font-bold text-[#FAF9F5] hover:bg-brand-hover cursor-pointer"
              >
                <BellRing className="h-4 w-4" />
                <span>معاينة سحابة العتيق الآن</span>
              </button>
            )}
            <button
              type="button"
              disabled={testingNotification}
              onClick={() => void handleTestReminder()}
              className="ateqo-transition inline-flex items-center gap-2 rounded-xl bg-brand-soft px-4 py-2 text-[13px] font-semibold text-brand hover:bg-brand hover:text-[#FAF9F5] disabled:opacity-50 cursor-pointer"
            >
              <BellRing className="h-4 w-4" />
              <span>{testingNotification ? "جاري الإرسال..." : "جرّب السحابة برا التطبيق (3 ثواني)"}</span>
            </button>
          </div>
        </div>

        {/* OTA Auto-Update Row */}
        <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand">
              <Download className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-[15px] font-bold text-ink">التحديث التلقائي للتطبيق</h2>
              <p className="mt-0.5 text-[13px] text-ink-muted">
                {isNativeApp()
                  ? `التطبيق يفحص التحديثات أوتوماتيك بدون إعادة تثبيت APK · الإصدار: ${otaVersion || "builtin"}`
                  : "عند التثبيت على أندرويد، تنزل التحديثات تلقائياً من السيرفر بدون تحميل APK جديد"}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={checkingOta}
            onClick={() => void handleCheckOtaNow()}
            className="ateqo-transition inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-border bg-canvas px-4 py-2 text-[13px] font-semibold text-ink hover:border-brand hover:text-brand disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${checkingOta ? "animate-spin" : ""}`} />
            <span>{checkingOta ? "جاري الفحص..." : "فحص التحديثات الآن"}</span>
          </button>
        </div>

        {/* Default Wallet Selector Row */}
        <div className="p-5">
          <label className="mb-2.5 block text-[13px] font-semibold text-ink-muted">
            المحفظة الافتراضية للمعاملات الجديدة
          </label>
          <div
            role="radiogroup"
            aria-label="المحفظة الافتراضية"
            className="flex flex-wrap gap-1.5 rounded-xl border border-border/70 bg-surface-muted p-1"
          >
            {wallets.map((w) => {
              const active = settings.defaultWalletId === w.id;
              return (
                <button
                  key={w.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => handleDefaultWalletChange(w.id)}
                  className={`ateqo-transition flex-1 rounded-lg px-3 py-2 text-[13px] ${
                    active
                      ? "bg-surface font-bold text-brand shadow-[0_1px_3px_rgba(26,25,22,0.08)]"
                      : "font-medium text-ink-muted hover:text-ink"
                  }`}
                >
                  {w.name}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* 2. Wallets Management (Grouped Section) */}
      <section className="ateqo-card divide-y divide-border/70 overflow-hidden">
        <div className="flex items-center gap-3 p-5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-transfer-soft text-transfer">
            <AnimWalletIcon size={20} active />
          </div>
          <div>
            <h2 className="text-[15px] font-bold text-ink">إدارة المحافظ والأرصدة الافتتاحية</h2>
            <p className="text-[13px] text-ink-muted">عدّل الرصيد الافتتاحي أو أضف محفظة جديدة</p>
          </div>
        </div>

        {walletBalances.map(({ wallet, balance }) => {
          const isEditing = editingWalletId === wallet.id;
          return (
            <div
              key={wallet.id}
              className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: wallet.color }}
                  />
                  <span className="text-[15px] font-bold text-ink">{wallet.name}</span>
                </div>
                <p className="mt-0.5 text-[13px] text-ink-muted tabular-nums">
                  الرصيد الحالي:{" "}
                  <span className="font-bold text-income">{formatCurrency(balance)}</span> ·
                  الافتتاحي: {formatCurrency(wallet.openingBalance)}
                </p>
              </div>

              <div className="flex items-center gap-1.5">
                {isEditing ? (
                  <>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="any"
                      value={editingOpeningVal}
                      onChange={(e) => setEditingOpeningVal(e.target.value)}
                      className="ateqo-transition w-28 rounded-xl border border-brand bg-canvas px-3 py-1.5 text-[13px] font-bold text-ink tabular-nums outline-none focus:bg-surface"
                    />
                    <button
                      type="button"
                      onClick={() => handleSaveOpeningBalance(wallet.id)}
                      className="ateqo-transition group flex h-9 w-9 items-center justify-center rounded-xl bg-brand text-[#FAF9F5] hover:bg-brand-hover"
                      aria-label="حفظ"
                    >
                      <AnimCheckIcon size={16} />
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingWalletId(wallet.id);
                      setEditingOpeningVal(String(wallet.openingBalance));
                    }}
                    className="ateqo-transition inline-flex items-center gap-1.5 rounded-xl border border-border bg-canvas px-3 py-1.5 text-[13px] font-semibold text-ink-muted hover:border-border-strong hover:text-ink"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    <span>الافتتاحي</span>
                  </button>
                )}

                {!wallet.isDefault && (
                  <button
                    type="button"
                    onClick={() => handleArchiveWallet(wallet.id, wallet.name)}
                    className="ateqo-transition flex h-9 w-9 items-center justify-center rounded-xl text-ink-muted hover:bg-expense-soft hover:text-expense"
                    aria-label="أرشفة المحفظة"
                  >
                    <Archive className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
          );
        })}

        {/* Add Custom Wallet */}
        <form onSubmit={handleAddWallet} className="space-y-3 bg-canvas/50 p-5">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <input
              type="text"
              value={newWalName}
              onChange={(e) => setNewWalName(e.target.value)}
              placeholder="اسم المحفظة الجديدة"
              className="ateqo-transition rounded-xl border border-border bg-surface px-3.5 py-2.5 text-[15px] text-ink outline-none focus:border-brand sm:col-span-2"
            />
            <input
              type="number"
              inputMode="decimal"
              step="any"
              value={newWalOpening}
              onChange={(e) => setNewWalOpening(e.target.value)}
              placeholder="رصيد افتتاحي"
              className="ateqo-transition rounded-xl border border-border bg-surface px-3.5 py-2.5 text-[15px] text-ink tabular-nums outline-none focus:border-brand"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="text-[13px] text-ink-muted">اللون:</span>
              {ACCENT_SWATCHES.map((color) => (
                <button
                  key={color}
                  type="button"
                  onClick={() => setNewWalColor(color)}
                  className={`ateqo-transition h-5 w-5 rounded-full ${
                    newWalColor === color
                      ? "ring-2 ring-brand ring-offset-2 ring-offset-surface"
                      : "opacity-80 hover:opacity-100"
                  }`}
                  style={{ backgroundColor: color }}
                  aria-label={`اختيار لون ${color}`}
                />
              ))}
            </div>
            <button
              type="submit"
              className="ateqo-transition group inline-flex items-center gap-1.5 rounded-xl bg-brand-soft px-4 py-2 text-[13px] font-bold text-brand hover:bg-brand hover:text-white"
            >
              <AnimPlusIcon size={15} />
              <span>إضافة محفظة</span>
            </button>
          </div>
        </form>
      </section>

      {/* 3. Workspaces Management (Grouped Section) */}
      <section className="ateqo-card divide-y divide-border/70 overflow-hidden">
        <div className="flex items-center gap-3 p-5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
            <Layers className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-[15px] font-bold text-ink">إدارة المساحات</h2>
            <p className="text-[13px] text-ink-muted">
              افصل مصاريفك الشخصية عن العيلة والمحل أو أي مشروع
            </p>
          </div>
        </div>

        {workspaces.map((ws) => (
          <div key={ws.id} className="flex items-center justify-between gap-3 px-5 py-3.5">
            <div className="flex items-center gap-2.5">
              <span
                className="h-3 w-3 shrink-0 rounded-full"
                style={{ backgroundColor: ws.color }}
              />
              <span className="text-[15px] font-bold text-ink">{ws.name}</span>
              {ws.isDefault && (
                <span className="text-[13px] font-medium text-ink-muted">· أساسية</span>
              )}
            </div>

            {!ws.isDefault && (
              <button
                type="button"
                onClick={() => handleArchiveWorkspace(ws.id, ws.name)}
                className="ateqo-transition inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[13px] font-semibold text-ink-muted hover:bg-expense-soft hover:text-expense"
              >
                <Archive className="h-4 w-4" />
                <span>أرشفة</span>
              </button>
            )}
          </div>
        ))}

        {/* Add Custom Workspace */}
        <form onSubmit={handleAddWorkspace} className="space-y-3 bg-canvas/50 p-5">
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={newWsName}
              onChange={(e) => setNewWsName(e.target.value)}
              placeholder="اسم مساحة جديدة (مثال: العربية، المشروع التاني)"
              className="ateqo-transition flex-1 rounded-xl border border-border bg-surface px-3.5 py-2.5 text-[15px] text-ink outline-none focus:border-brand"
            />
            <button
              type="submit"
              className="ateqo-transition group inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-brand-soft px-4 py-2.5 text-[13px] font-bold text-brand hover:bg-brand hover:text-white"
            >
              <AnimPlusIcon size={15} />
              <span>إضافة</span>
            </button>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[13px] text-ink-muted">اللون:</span>
            {ACCENT_SWATCHES.map((color) => (
              <button
                key={color}
                type="button"
                onClick={() => setNewWsColor(color)}
                className={`ateqo-transition h-5 w-5 rounded-full ${
                  newWsColor === color
                    ? "ring-2 ring-brand ring-offset-2 ring-offset-surface"
                    : "opacity-80 hover:opacity-100"
                }`}
                style={{ backgroundColor: color }}
                aria-label={`اختيار لون ${color}`}
              />
            ))}
          </div>
        </form>
      </section>

      {/* 4. Categories Management (Grouped Section) */}
      <section className="ateqo-card divide-y divide-border/70 overflow-hidden">
        <div className="flex items-center justify-between gap-3 p-5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand">
              <Tag className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-[15px] font-bold text-ink">التصنيفات</h2>
              <p className="text-[13px] text-ink-muted">
                تصنيفات الإيرادات والمصاريف المستخدمة في التنظيم والتقارير
              </p>
            </div>
          </div>
          <span className="text-[13px] font-semibold text-ink-muted tabular-nums">
            {categories.length} تصنيف
          </span>
        </div>

        <div className="max-h-64 divide-y divide-border/60 overflow-y-auto">
          {categories.map((cat) => (
            <div
              key={cat.id}
              className="flex items-center justify-between gap-2 px-5 py-3"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: cat.color }}
                />
                <span className="truncate text-[15px] font-medium text-ink">{cat.name}</span>
              </div>
              <span className="shrink-0 text-[13px] text-ink-muted">{KIND_LABELS[cat.kind]}</span>
            </div>
          ))}
        </div>

        {/* Add Custom Category */}
        <form onSubmit={handleAddCategory} className="space-y-3 bg-canvas/50 p-5">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <input
              type="text"
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              placeholder="اسم تصنيف جديد (مثال: دروس، صيانة)"
              className="ateqo-transition rounded-xl border border-border bg-surface px-3.5 py-2.5 text-[15px] text-ink outline-none focus:border-brand sm:col-span-2"
            />
            <select
              value={newCatKind}
              onChange={(e) => setNewCatKind(e.target.value as CategoryKind)}
              className="ateqo-transition rounded-xl border border-border bg-surface px-3.5 py-2.5 text-[15px] text-ink outline-none focus:border-brand"
            >
              <option value="expense">مصروف</option>
              <option value="income">إيراد</option>
              <option value="both">إيراد ومصروف</option>
            </select>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="text-[13px] text-ink-muted">اللون:</span>
              {ACCENT_SWATCHES.map((color) => (
                <button
                  key={color}
                  type="button"
                  onClick={() => setNewCatColor(color)}
                  className={`ateqo-transition h-5 w-5 rounded-full ${
                    newCatColor === color
                      ? "ring-2 ring-brand ring-offset-2 ring-offset-surface"
                      : "opacity-80 hover:opacity-100"
                  }`}
                  style={{ backgroundColor: color }}
                  aria-label={`اختيار لون ${color}`}
                />
              ))}
            </div>
            <button
              type="submit"
              className="ateqo-transition group inline-flex items-center gap-1.5 rounded-xl bg-brand-soft px-4 py-2 text-[13px] font-bold text-brand hover:bg-brand hover:text-white"
            >
              <AnimPlusIcon size={15} />
              <span>إضافة تصنيف</span>
            </button>
          </div>
        </form>
      </section>

      {/* 5. Data & Backup (Grouped Section) */}
      <section className="ateqo-card divide-y divide-border/70 overflow-hidden">
        <div className="flex items-center gap-3 p-5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-income-soft text-income">
            <Database className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-[15px] font-bold text-ink">البيانات والنسخ الاحتياطي</h2>
            <p className="text-[13px] text-ink-muted">
              بياناتك محفوظة محلياً على جهازك، واحتفظ بنسخة احتياطية في أي وقت
            </p>
          </div>
        </div>

        <div className="space-y-3 p-5">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={handleExportBackup}
              className="ateqo-transition flex items-center justify-center gap-2 rounded-xl border border-border bg-canvas px-4 py-3 text-[13px] font-bold text-ink hover:border-brand/40 hover:bg-brand-soft/60 hover:text-brand disabled:opacity-50"
            >
              <Download className="h-4 w-4" />
              <span>تصدير نسخة احتياطية (JSON)</span>
            </button>

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => fileInputRef.current?.click()}
              className="ateqo-transition flex items-center justify-center gap-2 rounded-xl border border-border bg-canvas px-4 py-3 text-[13px] font-bold text-ink hover:border-accent/50 hover:bg-accent-soft/70 hover:text-accent disabled:opacity-50"
            >
              <Upload className="h-4 w-4" />
              <span>استيراد نسخة احتياطية (JSON)</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleImportFile}
              className="hidden"
            />
          </div>

          <button
            type="button"
            disabled={busyAction !== null}
            onClick={handleLoadDemo}
            className="ateqo-transition flex w-full items-center justify-center gap-2 rounded-xl border border-accent/35 bg-accent-soft px-4 py-3 text-[13px] font-bold text-warning hover:bg-accent/15 disabled:opacity-50"
          >
            <Sparkles className="h-4 w-4" />
            <span>
              {busyAction === "demo" ? "جاري التحميل..." : "تحميل بيانات تجريبية مصرية"}
            </span>
          </button>
        </div>

        {/* Guarded Reset Row */}
        <div className="p-5">
          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="ateqo-transition group flex w-full items-center justify-center gap-2 rounded-xl border border-expense/30 bg-expense-soft px-4 py-2.5 text-[13px] font-bold text-expense hover:bg-expense hover:text-white"
            >
              <AnimTrashIcon size={16} />
              <span>مسح كل البيانات</span>
            </button>
          ) : (
            <div className="space-y-3 rounded-xl bg-expense-soft/75 p-4">
              <p className="text-[13px] font-bold text-expense">
                متأكد إنك عايز تمسح كل المعاملات والديون والميزانيات نهائياً؟
              </p>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  disabled={busyAction === "reset"}
                  onClick={handleResetAll}
                  className="ateqo-transition flex-1 rounded-xl bg-expense py-2.5 text-[13px] font-bold text-white hover:opacity-90 disabled:opacity-50"
                >
                  {busyAction === "reset" ? "جاري المسح..." : "أيوة، امسح الكل"}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="ateqo-transition flex-1 rounded-xl border border-border bg-surface py-2.5 text-[13px] font-bold text-ink hover:bg-surface-muted"
                >
                  إلغاء
                </button>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

export default SettingsPage;
