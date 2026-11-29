import { Capacitor, registerPlugin } from "@capacitor/core";
import {
  LocalNotifications,
  type LocalNotificationSchema,
} from "@capacitor/local-notifications";

interface AteqoOverlayPluginInterface {
  canDrawOverlays(): Promise<{ granted: boolean }>;
  requestOverlayPermission(): Promise<{ opened: boolean; alreadyGranted?: boolean }>;
  showCloudReminderNow(options?: {
    title?: string;
    body?: string;
    delayMs?: number;
  }): Promise<{ ok: boolean; permissionRequired?: boolean }>;
  scheduleCloudReminders(options: {
    enabled: boolean;
    intervalHours: number;
    quietHoursEnabled: boolean;
  }): Promise<{ ok: boolean }>;
  consumeLaunchRecordFlag(): Promise<{ openRecord: boolean }>;
}

const AteqoOverlay = registerPlugin<AteqoOverlayPluginInterface>("AteqoOverlay");

export const HOURLY_CHANNEL_ID = "ateqo_hourly_heads_up_v2";
export const HOURLY_ACTION_TYPE_ID = "ATEQO_SPEND_CHECK_V2";
const REMINDER_STORAGE_KEY = "ateqo.hourlyReminderConfig.v1";
const PENDING_REMINDER_KEY = "ateqo.pendingMessengerReminder.v1";
const LAST_CHECKIN_AT_KEY = "ateqo.lastReminderCheckInAt.v1";
const REMINDER_ID_BASE = 4100;
const REMINDER_SLOT_COUNT = 24;
const TEST_NOTIFICATION_ID = 4999;

export interface HourlyReminderConfig {
  enabled: boolean;
  intervalHours: 1 | 2 | 3;
  quietHoursEnabled: boolean; // skips 23:00 -> 07:59 when true
}

export interface PendingMessengerReminder {
  active: boolean;
  notificationId?: number;
  title: string;
  body: string;
  triggeredAt: string;
  autoExpandRecord?: boolean;
}

export const DEFAULT_REMINDER_CONFIG: HourlyReminderConfig = {
  enabled: true,
  intervalHours: 1,
  quietHoursEnabled: false,
};

const REMINDER_MESSAGES: Array<{ title: string; body: string }> = [
  {
    title: "صرفت حاجة الساعة دي؟",
    body: "دوس آه وسجّلها بصوتك أو بصورة الفاتورة في ثانيتين، أو دوس لأ لو مصرفتش حاجة.",
  },
  {
    title: "تذكير عتيقو السريع",
    body: "في أي مصروف، مبيعات، أو آجل جديد؟ دوس آه وسجّله، أو دوس لأ عشان يختفي.",
  },
  {
    title: "راجع جيبك والدرج دلوقتي",
    body: "دفعت حاجة كاش أو انستاباي أو فودافون كاش؟ دوس آه وسجّلها أو لأ لو مفيش.",
  },
  {
    title: "دفترك مظبوط الساعة دي؟",
    body: "دوس آه وسجّل أي حركة جديدة عشان حساباتك تفضل دقيقة، أو لأ لو مصرفتش.",
  },
];

export function isNativeAndroid(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android";
}

export function isNativeApp(): boolean {
  return Capacitor.isNativePlatform();
}

export function isCloudOverlayPluginAvailable(): boolean {
  return isNativeAndroid() && Capacitor.isPluginAvailable("AteqoOverlay");
}

export async function canDrawCloudOverlay(): Promise<boolean> {
  if (!isCloudOverlayPluginAvailable()) return false;
  try {
    const res = await AteqoOverlay.canDrawOverlays();
    return Boolean(res?.granted);
  } catch {
    return false;
  }
}

export async function requestCloudOverlayPermission(): Promise<{
  status: "opened" | "already_granted" | "needs_apk_update" | "error";
  message?: string;
}> {
  if (!isNativeAndroid()) {
    return { status: "error", message: "متاحة داخل تطبيق الأندرويد فقط" };
  }
  if (!Capacitor.isPluginAvailable("AteqoOverlay")) {
    return {
      status: "needs_apk_update",
      message:
        "محتاج تثبّت أحدث نسخة APK من GitHub Releases عشان صلاحية الظهور فوق التطبيقات تشتغل.",
    };
  }
  try {
    const res = await AteqoOverlay.requestOverlayPermission();
    if (res?.alreadyGranted) {
      return { status: "already_granted" };
    }
    if (res?.opened) {
      return { status: "opened" };
    }
    return {
      status: "error",
      message:
        "افتح إعدادات الموبايل ← التطبيقات ← عتيقو ← الظهور فوق التطبيقات الأخرى وفعّلها.",
    };
  } catch (err) {
    return {
      status: "error",
      message:
        err instanceof Error
          ? err.message
          : "تعذر فتح إعدادات الظهور فوق التطبيقات، فعّلها يدوياً من إعدادات الموبايل.",
    };
  }
}

export async function consumeCloudOverlayRecordLaunch(): Promise<boolean> {
  if (!isNativeAndroid()) return false;
  try {
    const res = await AteqoOverlay.consumeLaunchRecordFlag();
    return Boolean(res?.openRecord);
  } catch {
    return false;
  }
}

export async function sendTestCloudOverlay(delayMs = 3000): Promise<{
  ok: boolean;
  permissionRequired?: boolean;
  unsupported?: boolean;
}> {
  if (!isNativeAndroid()) {
    return { ok: false, unsupported: true };
  }
  try {
    const res = await AteqoOverlay.showCloudReminderNow({
      title: "صرفت حاجة الساعة دي؟",
      body: "بوت العتيق بيفكّرك — دوس آه وسجّلها بصوتك أو صوّر الفاتورة، أو دوس لأ لو مصرفتش.",
      delayMs,
    });
    return res;
  } catch {
    return { ok: false, unsupported: true };
  }
}

export function loadReminderConfig(): HourlyReminderConfig {
  try {
    const raw = window.localStorage.getItem(REMINDER_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_REMINDER_CONFIG };
    const parsed = JSON.parse(raw) as Partial<HourlyReminderConfig>;
    const interval =
      parsed.intervalHours === 1 || parsed.intervalHours === 2 || parsed.intervalHours === 3
        ? parsed.intervalHours
        : 1;
    return {
      enabled: typeof parsed.enabled === "boolean" ? parsed.enabled : true,
      intervalHours: interval,
      quietHoursEnabled: Boolean(parsed.quietHoursEnabled),
    };
  } catch {
    return { ...DEFAULT_REMINDER_CONFIG };
  }
}

export function saveReminderConfig(config: HourlyReminderConfig): void {
  try {
    window.localStorage.setItem(REMINDER_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // ignore storage quota errors
  }
}

export function loadPendingReminder(): PendingMessengerReminder | null {
  try {
    const raw = window.localStorage.getItem(PENDING_REMINDER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingMessengerReminder>;
    if (!parsed || !parsed.active) return null;
    return {
      active: true,
      notificationId: typeof parsed.notificationId === "number" ? parsed.notificationId : undefined,
      title: parsed.title || REMINDER_MESSAGES[0].title,
      body: parsed.body || REMINDER_MESSAGES[0].body,
      triggeredAt: parsed.triggeredAt || new Date().toISOString(),
      autoExpandRecord: Boolean(parsed.autoExpandRecord),
    };
  } catch {
    return null;
  }
}

export function savePendingReminder(reminder: PendingMessengerReminder | null): void {
  try {
    if (!reminder || !reminder.active) {
      window.localStorage.removeItem(PENDING_REMINDER_KEY);
      window.localStorage.setItem(LAST_CHECKIN_AT_KEY, String(Date.now()));
      return;
    }
    window.localStorage.setItem(PENDING_REMINDER_KEY, JSON.stringify(reminder));
  } catch {
    // ignore storage errors
  }
}

export function markReminderResolvedNow(): void {
  savePendingReminder(null);
}

export function getLastCheckInTimestamp(): number {
  try {
    const raw = window.localStorage.getItem(LAST_CHECKIN_AT_KEY);
    const num = Number(raw);
    if (Number.isFinite(num) && num > 0) return num;
  } catch {
    // ignore
  }
  const now = Date.now();
  try {
    window.localStorage.setItem(LAST_CHECKIN_AT_KEY, String(now));
  } catch {
    // ignore
  }
  return now;
}

export function isDueForForegroundCheckIn(config: HourlyReminderConfig): boolean {
  if (!config.enabled) return false;
  const now = new Date();
  const hour = now.getHours();
  if (config.quietHoursEnabled && (hour >= 23 || hour < 8)) {
    return false;
  }
  const elapsedMs = Date.now() - getLastCheckInTimestamp();
  const thresholdMs = config.intervalHours * 60 * 60 * 1000;
  return elapsedMs >= thresholdMs;
}

export function createMessengerReminderPayload(
  overrides?: Partial<PendingMessengerReminder>
): PendingMessengerReminder {
  const pick = REMINDER_MESSAGES[Math.floor(Math.random() * REMINDER_MESSAGES.length)];
  return {
    active: true,
    title: overrides?.title || pick.title,
    body: overrides?.body || pick.body,
    triggeredAt: overrides?.triggeredAt || new Date().toISOString(),
    notificationId: overrides?.notificationId,
    autoExpandRecord: Boolean(overrides?.autoExpandRecord),
  };
}

function isAteqoReminderNotificationId(id: number): boolean {
  return (
    id === TEST_NOTIFICATION_ID ||
    (id >= REMINDER_ID_BASE && id < REMINDER_ID_BASE + REMINDER_SLOT_COUNT)
  );
}

export async function dismissDeliveredReminderNotifications(
  specificId?: number
): Promise<void> {
  if (!isNativeApp()) return;
  try {
    if (typeof specificId === "number") {
      await LocalNotifications.removeDeliveredNotificationsById({ ids: [specificId] });
      return;
    }
    const delivered = await LocalNotifications.getDeliveredNotifications();
    const ids = delivered.notifications
      .map((n) => n.id)
      .filter((id) => isAteqoReminderNotificationId(id));
    if (ids.length > 0) {
      await LocalNotifications.removeDeliveredNotificationsById({ ids });
    }
  } catch {
    // ignore cleanup errors on unsupported platforms
  }
}

export async function findDeliveredReminderNotification(): Promise<PendingMessengerReminder | null> {
  if (!isNativeApp()) return null;
  try {
    const delivered = await LocalNotifications.getDeliveredNotifications();
    const match = delivered.notifications.find((n) => isAteqoReminderNotificationId(n.id));
    if (!match) return null;
    return {
      active: true,
      notificationId: match.id,
      title: match.title || REMINDER_MESSAGES[0].title,
      body: match.body || REMINDER_MESSAGES[0].body,
      triggeredAt: new Date().toISOString(),
      autoExpandRecord: false,
    };
  } catch {
    return null;
  }
}

async function ensureHeadsUpChannelAndActions(): Promise<void> {
  if (!isNativeApp()) return;

  if (isNativeAndroid()) {
    await LocalNotifications.createChannel({
      id: HOURLY_CHANNEL_ID,
      name: "تذكير المصاريف المنبثق (ثابت)",
      description: "إشعارات منبثقة بستايل ماسنجر تفضل ظاهرة لحد ما تسجّل أو تدوس لأ",
      importance: 5, // IMPORTANCE_MAX -> Heads-up pop-up banner + sound + vibration
      visibility: 1, // VISIBILITY_PUBLIC -> shows on lock screen too
      sound: "default",
      vibration: true,
      lights: true,
      lightColor: "#16423C",
    });
  }

  await LocalNotifications.registerActionTypes({
    types: [
      {
        id: HOURLY_ACTION_TYPE_ID,
        actions: [
          {
            id: "record_yes",
            title: "آه، سجّل دلوقتي",
            foreground: true,
          },
          {
            id: "record_no",
            title: "لأ، مصرفتش حاجة",
            foreground: false,
          },
        ],
      },
    ],
  });
}

export async function getNotificationPermissionState(): Promise<
  "granted" | "denied" | "prompt" | "unsupported"
> {
  if (isNativeApp()) {
    const status = await LocalNotifications.checkPermissions();
    if (status.display === "granted") return "granted";
    if (status.display === "denied") return "denied";
    return "prompt";
  }

  if (typeof window !== "undefined" && "Notification" in window) {
    if (Notification.permission === "granted") return "granted";
    if (Notification.permission === "denied") return "denied";
    return "prompt";
  }

  return "unsupported";
}

export async function requestReminderPermissions(): Promise<boolean> {
  if (isNativeApp()) {
    const current = await LocalNotifications.checkPermissions();
    if (current.display === "granted") return true;
    const requested = await LocalNotifications.requestPermissions();
    return requested.display === "granted";
  }

  if (typeof window !== "undefined" && "Notification" in window) {
    if (Notification.permission === "granted") return true;
    const result = await Notification.requestPermission();
    return result === "granted";
  }

  return false;
}

export async function cancelHourlyReminders(): Promise<void> {
  if (!isNativeApp()) return;
  const ids = Array.from({ length: REMINDER_SLOT_COUNT }, (_, i) => ({
    id: REMINDER_ID_BASE + i,
  }));
  await LocalNotifications.cancel({ notifications: ids });
}

function buildUpcomingSlots(config: HourlyReminderConfig, now: Date): Date[] {
  const slots: Date[] = [];
  const stepMs = config.intervalHours * 60 * 60 * 1000;
  let candidate = new Date(now.getTime() + stepMs);
  candidate.setSeconds(0, 0);

  let guard = 0;
  while (slots.length < REMINDER_SLOT_COUNT && guard < 120) {
    guard += 1;
    const hour = candidate.getHours();
    const inQuietHours = config.quietHoursEnabled && (hour >= 23 || hour < 8);
    if (!inQuietHours) {
      slots.push(new Date(candidate.getTime()));
    }
    candidate = new Date(candidate.getTime() + stepMs);
  }

  return slots;
}

export async function syncHourlyReminders(
  config: HourlyReminderConfig,
  options?: { requestPermissionIfNeeded?: boolean }
): Promise<{ ok: boolean; scheduledCount: number; permissionDenied?: boolean }> {
  saveReminderConfig(config);

  if (!isNativeApp()) {
    return { ok: true, scheduledCount: 0 };
  }

  await cancelHourlyReminders();

  if (isNativeAndroid()) {
    await AteqoOverlay.scheduleCloudReminders({
      enabled: config.enabled,
      intervalHours: config.intervalHours,
      quietHoursEnabled: config.quietHoursEnabled,
    }).catch(() => {
      // ignore on older APK builds
    });
  }

  if (!config.enabled) {
    return { ok: true, scheduledCount: 0 };
  }

  const permState = await getNotificationPermissionState();
  if (permState !== "granted") {
    if (!options?.requestPermissionIfNeeded) {
      return { ok: false, scheduledCount: 0, permissionDenied: true };
    }
    const granted = await requestReminderPermissions();
    if (!granted) {
      return { ok: false, scheduledCount: 0, permissionDenied: true };
    }
  }

  await ensureHeadsUpChannelAndActions();

  const slots = buildUpcomingSlots(config, new Date());
  const notifications: LocalNotificationSchema[] = slots.map((slot, index) => {
    const msg = REMINDER_MESSAGES[index % REMINDER_MESSAGES.length];
    return {
      id: REMINDER_ID_BASE + index,
      title: msg.title,
      body: msg.body,
      largeBody: msg.body,
      summaryText: "عتيقو · تذكير ثابت",
      channelId: HOURLY_CHANNEL_ID,
      actionTypeId: HOURLY_ACTION_TYPE_ID,
      smallIcon: "ic_stat_ateqo",
      iconColor: "#16423C",
      sound: "default",
      ongoing: true, // Cannot be swiped away until user taps Yes/No
      autoCancel: false,
      foreground: true, // Raises Android priority to PRIORITY_HIGH for heads-up banner
      schedule: {
        at: slot,
        allowWhileIdle: true,
      },
      extra: {
        kind: "hourly_spend_check",
      },
    };
  });

  await LocalNotifications.schedule({ notifications });
  return { ok: true, scheduledCount: notifications.length };
}

export async function sendTestHeadsUpNotification(): Promise<{
  ok: boolean;
  mode: "native" | "web" | "denied" | "unsupported";
}> {
  if (isNativeApp()) {
    const granted = await requestReminderPermissions();
    if (!granted) {
      return { ok: false, mode: "denied" };
    }

    await ensureHeadsUpChannelAndActions();
    await LocalNotifications.cancel({
      notifications: [{ id: TEST_NOTIFICATION_ID }],
    });
    await LocalNotifications.schedule({
      notifications: [
        {
          id: TEST_NOTIFICATION_ID,
          title: "صرفت حاجة الساعة دي؟",
          body: "الإشعار ده ثابت ومش هيروح غير لو دوست (آه، سجّل دلوقتي) أو (لأ، مصرفتش حاجة).",
          largeBody:
            "الإشعار ده ثابت زي ماسنجر ومش هيروح غير لو دوست (آه، سجّل دلوقتي) وسجّلت، أو دوست (لأ، مصرفتش حاجة).",
          summaryText: "عتيقو · إشعار منبثق ثابت",
          channelId: HOURLY_CHANNEL_ID,
          actionTypeId: HOURLY_ACTION_TYPE_ID,
          smallIcon: "ic_stat_ateqo",
          iconColor: "#16423C",
          sound: "default",
          ongoing: true,
          autoCancel: false,
          foreground: true,
          schedule: {
            at: new Date(Date.now() + 3000),
            allowWhileIdle: true,
          },
          extra: {
            kind: "hourly_spend_check_test",
          },
        },
      ],
    });
    return { ok: true, mode: "native" };
  }

  if (typeof window !== "undefined" && "Notification" in window) {
    const granted = await requestReminderPermissions();
    if (granted) {
      new Notification("صرفت حاجة الساعة دي؟", {
        body: "إشعار عتيقو المنبثق الثابت — دوس آه وسجّل أو لأ لو مصرفتش.",
        icon: "/icon.svg",
        dir: "rtl",
        lang: "ar",
        requireInteraction: true,
      });
    }
    return { ok: true, mode: granted ? "web" : "denied" };
  }

  return { ok: false, mode: "unsupported" };
}

export async function attachReminderActionListener(handlers: {
  onShowPopup: (reminder: PendingMessengerReminder) => void;
  onDeclined?: () => void;
}): Promise<() => void> {
  if (!isNativeApp()) {
    return () => {};
  }

  const receivedHandle = await LocalNotifications.addListener(
    "localNotificationReceived",
    (notification) => {
      if (!isAteqoReminderNotificationId(notification.id)) return;
      const payload: PendingMessengerReminder = {
        active: true,
        notificationId: notification.id,
        title: notification.title || REMINDER_MESSAGES[0].title,
        body: notification.body || REMINDER_MESSAGES[0].body,
        triggeredAt: new Date().toISOString(),
        autoExpandRecord: false,
      };
      savePendingReminder(payload);
      handlers.onShowPopup(payload);
    }
  );

  const actionHandle = await LocalNotifications.addListener(
    "localNotificationActionPerformed",
    (event) => {
      const notifId = event.notification.id;
      if (event.actionId === "record_no" || event.actionId === "nothing_spent") {
        markReminderResolvedNow();
        void dismissDeliveredReminderNotifications(notifId);
        handlers.onDeclined?.();
        return;
      }

      if (
        event.actionId === "record_yes" ||
        event.actionId === "record_now" ||
        event.actionId === "tap"
      ) {
        const payload: PendingMessengerReminder = {
          active: true,
          notificationId: notifId,
          title: event.notification.title || REMINDER_MESSAGES[0].title,
          body: event.notification.body || REMINDER_MESSAGES[0].body,
          triggeredAt: new Date().toISOString(),
          autoExpandRecord:
            event.actionId === "record_yes" || event.actionId === "record_now",
        };
        savePendingReminder(payload);
        handlers.onShowPopup(payload);
      }
    }
  );

  return () => {
    void receivedHandle.remove();
    void actionHandle.remove();
  };
}
