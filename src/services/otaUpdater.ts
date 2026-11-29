import { Capacitor } from "@capacitor/core";
import { CapacitorUpdater, type BundleInfo } from "@capgo/capacitor-updater";
import { getApiBaseUrl } from "@/services/aiClient";

const APPLIED_VERSION_KEY = "ateqo.ota.appliedVersion.v1";

export interface OtaVersionManifest {
  version: string;
  url: string;
  checksum?: string;
  builtAt?: string;
  sizeBytes?: number;
}

export type OtaCheckResult =
  | { status: "not_native" }
  | { status: "up_to_date"; currentVersion: string }
  | { status: "updated"; version: string; appliedImmediately: boolean; bundle: BundleInfo }
  | { status: "error"; message: string };

let appReadyNotified = false;
let checkInFlight = false;

export async function notifyOtaAppReady(): Promise<void> {
  if (!Capacitor.isNativePlatform() || appReadyNotified) return;
  appReadyNotified = true;
  try {
    await CapacitorUpdater.notifyAppReady();
  } catch {
    // ignore if running on unsupported environment
  }
}

export async function getCurrentOtaVersion(): Promise<string> {
  if (!Capacitor.isNativePlatform()) {
    return "web";
  }
  try {
    const info = await CapacitorUpdater.current();
    if (info.bundle?.version && info.bundle.version !== "builtin") {
      return info.bundle.version;
    }
    return window.localStorage.getItem(APPLIED_VERSION_KEY) || info.native || "builtin";
  } catch {
    return window.localStorage.getItem(APPLIED_VERSION_KEY) || "builtin";
  }
}

export async function checkAndDownloadOtaUpdate(options?: {
  applyImmediately?: boolean;
}): Promise<OtaCheckResult> {
  if (!Capacitor.isNativePlatform()) {
    return { status: "not_native" };
  }

  if (checkInFlight) {
    return { status: "up_to_date", currentVersion: await getCurrentOtaVersion() };
  }

  checkInFlight = true;
  try {
    const baseUrl = getApiBaseUrl();
    if (!baseUrl) {
      return { status: "error", message: "رابط السيرفر غير مضبوط للتحديث التلقائي" };
    }

    const manifestUrl = `${baseUrl}/ota/version.json?t=${Date.now()}`;
    const response = await fetch(manifestUrl, { cache: "no-store" });
    if (!response.ok) {
      return { status: "error", message: `تعذر فحص التحديثات (${response.status})` };
    }

    const manifest = (await response.json()) as Partial<OtaVersionManifest>;
    if (!manifest.version || !manifest.url) {
      return { status: "error", message: "ملف التحديث غير مكتمل" };
    }

    const currentInfo = await CapacitorUpdater.current();
    const activeVersion =
      currentInfo.bundle?.version && currentInfo.bundle.version !== "builtin"
        ? currentInfo.bundle.version
        : window.localStorage.getItem(APPLIED_VERSION_KEY) || "";

    if (activeVersion === manifest.version) {
      return { status: "up_to_date", currentVersion: activeVersion };
    }

    const downloadUrl = manifest.url.startsWith("http")
      ? manifest.url
      : `${baseUrl}${manifest.url.startsWith("/") ? "" : "/"}${manifest.url}`;

    let bundle: BundleInfo;
    try {
      bundle = await CapacitorUpdater.download({
        url: downloadUrl,
        version: manifest.version,
        ...(manifest.checksum ? { checksum: manifest.checksum } : {}),
      });
    } catch {
      // Retry once with a cache-busting query param in case of a transient CDN/socket hiccup
      bundle = await CapacitorUpdater.download({
        url: `${downloadUrl}?v=${encodeURIComponent(manifest.version)}`,
        version: manifest.version,
        ...(manifest.checksum ? { checksum: manifest.checksum } : {}),
      });
    }

    window.localStorage.setItem(APPLIED_VERSION_KEY, manifest.version);

    if (options?.applyImmediately) {
      await CapacitorUpdater.set(bundle);
      return {
        status: "updated",
        version: manifest.version,
        appliedImmediately: true,
        bundle,
      };
    }

    // Queue for next app restart/background cleanly, and allow caller to apply immediately on tap
    await CapacitorUpdater.next(bundle);
    return {
      status: "updated",
      version: manifest.version,
      appliedImmediately: false,
      bundle,
    };
  } catch (err) {
    return {
      status: "error",
      message: err instanceof Error ? err.message : "تعذر تحميل التحديث التلقائي",
    };
  } finally {
    checkInFlight = false;
  }
}

export async function applyDownloadedBundleNow(bundle: BundleInfo): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  await CapacitorUpdater.set(bundle);
}
