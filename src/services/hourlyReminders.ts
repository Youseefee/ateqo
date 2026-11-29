import { Capacitor } from "@capacitor/core";
import {
  LocalNotifications,
  type LocalNotificationSchema,
} from "@capacitor/local-notifications";

export const HOURLY_CHANNEL_ID = "ateqo_hourly_heads_up";
export const HOURLY_ACTION_TYPE_ID = "ATEQO_SPEND_CHECK";
const REMINDER_STORAGE_KEY = "ateqo.hourlyReminderConfig.v1";
const REMINDER_ID_BASE = 4100;
const REMINDER_SLOT_COUNT = 24;
const TEST_NOTIFICATION_ID = 4999;

export interface HourlyReminderConfig {
  enabled: boolean;
  intervalHours: 1 | 2 | 3;
  quietHoursEnabled: boolean; // skips 23:00 -> 07:59 when true
}

export const DEFAULT_REMINDER_CONFIG: HourlyReminderConfig = {
  enabled: true,
  intervalHours: 1,
  quietHoursEnabled: false,
};

const REMINDER_MESSAGES: Array<{ title: string; body: string }> = [
  {
    title: "صرفت حاجة الساعة دي؟",
    body: "افتح عتيقو وسجّل مصاريفك بصوتك في ثانيتين قبل ما تنسى.",
  },
  {
    title: "تذكير عتيقو السريع",
    body: "في أي مصروف، مبيعات، أو آجل جديد؟ قولي بالعامية وأنا أسجّله.",
  },
  {
    title: "راجع جيبك والدرج دلوقتي",
    body: "لو دفعت حاجة كاش أو انستاباي أو فودافون كاش، سجّلها في عتيقو.",
  },
  {
    title: "دفترك مظبوط الساعة دي؟",
    body: "دوس وسجّل أي حركة جديدة عشان حساباتك تفضل دقيقة.",
  },
];

export function isNativeAndroid(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android";
}

export function isNativeApp(): boolean {
  return Capacitor.isNativePlatform();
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

async function ensureHeadsUpChannelAndActions(): Promise<void> {
  if (!isNativeApp()) return;

  if (isNativeAndroid()) {
    await LocalNotifications.createChannel({
      id: HOURLY_CHANNEL_ID,
      name: "تذكير المصاريف المنبثق",
      description: "إشعارات منبثقة على الشاشة الرئيسية لتذكيرك بتسجيل مصاريفك",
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
            id: "record_now",
            title: "سجّل دلوقتي",
            foreground: true,
          },
          {
            id: "nothing_spent",
            title: "مصرفتش حاجة",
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
      channelId: HOURLY_CHANNEL_ID,
      actionTypeId: HOURLY_ACTION_TYPE_ID,
      smallIcon: "ic_stat_ateqo",
      iconColor: "#16423C",
      sound: "default",
      autoCancel: true,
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
  const granted = await requestReminderPermissions();
  if (!granted) {
    return { ok: false, mode: "denied" };
  }

  if (isNativeApp()) {
    await ensureHeadsUpChannelAndActions();
    await LocalNotifications.cancel({
      notifications: [{ id: TEST_NOTIFICATION_ID }],
    });
    await LocalNotifications.schedule({
      notifications: [
        {
          id: TEST_NOTIFICATION_ID,
          title: "صرفت حاجة الساعة دي؟",
          body: "ده شكل إشعار عتيقو المنبثق اللي هيظهرلك على الشاشة الرئيسية كل ساعة.",
          channelId: HOURLY_CHANNEL_ID,
          actionTypeId: HOURLY_ACTION_TYPE_ID,
          smallIcon: "ic_stat_ateqo",
          iconColor: "#16423C",
          sound: "default",
          autoCancel: true,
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
    new Notification("صرفت حاجة الساعة دي؟", {
      body: "ده تذكير عتيقو السريع. على تطبيق الأندرويد هيظهر كإشعار منبثق فوق الشاشة.",
      icon: "/icon.svg",
      dir: "rtl",
      lang: "ar",
    });
    return { ok: true, mode: "web" };
  }

  return { ok: false, mode: "unsupported" };
}

export async function attachReminderActionListener(
  onRecordNow: () => void
): Promise<() => void> {
  if (!isNativeApp()) {
    return () => {};
  }

  const handle = await LocalNotifications.addListener(
    "localNotificationActionPerformed",
    (event) => {
      if (event.actionId === "nothing_spent") {
        return;
      }
      if (event.actionId === "record_now" || event.actionId === "tap") {
        onRecordNow();
      }
    }
  );

  return () => {
    void handle.remove();
  };
}
