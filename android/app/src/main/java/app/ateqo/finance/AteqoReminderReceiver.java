package app.ateqo.finance;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.provider.Settings;
import java.util.Calendar;

/**
 * Fires on scheduled intervals (and reschedules after device reboot) to show
 * "بوت العتيق" cloud overlay right in the middle of the screen even when Ateqo is closed.
 */
public class AteqoReminderReceiver extends BroadcastReceiver {

    public static final String PREFS_NAME = "ateqo_cloud_reminder_prefs";
    public static final String KEY_ENABLED = "enabled";
    public static final String KEY_INTERVAL_HOURS = "interval_hours";
    public static final String KEY_QUIET_HOURS = "quiet_hours";
    public static final String ACTION_TRIGGER_CLOUD = "app.ateqo.finance.ACTION_TRIGGER_CLOUD";
    public static final int ALARM_REQUEST_CODE = 7741;
    public static final int TEST_REQUEST_CODE = 7742;

    private static final String[] TITLES = new String[] {
        "صرفت حاجة الساعة دي؟",
        "بوت العتيق بيسألك",
        "راجع جيبك والدرج دلوقتي",
        "دفترك مظبوط الساعة دي؟"
    };

    private static final String[] BODIES = new String[] {
        "قولي بصوتك أو صوّر الفاتورة وأنا أسجّلها فوراً قبل ما تنسى.",
        "في أي مصروف، مبيعات، أو آجل جديد؟ دوس آه وسجّله في ثانيتين.",
        "لو دفعت حاجة كاش أو انستاباي أو فودافون كاش، سجّلها دلوقتي.",
        "دوس آه وسجّل أي حركة جديدة، أو دوس لأ لو مصرفتش حاجة."
    };

    @Override
    public void onReceive(Context context, Intent intent) {
        String action = intent != null ? intent.getAction() : null;
        if (Intent.ACTION_BOOT_COMPLETED.equals(action)) {
            scheduleNextFromPrefs(context);
            return;
        }

        boolean isTest = intent != null && intent.getBooleanExtra("is_test", false);
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        boolean enabled = prefs.getBoolean(KEY_ENABLED, true);
        boolean quietHours = prefs.getBoolean(KEY_QUIET_HOURS, false);

        if (!isTest) {
            // Always schedule the next alarm first so reminders never stop
            scheduleNextFromPrefs(context);
            if (!enabled) return;
            if (quietHours && isInQuietHours()) return;
        }

        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M || Settings.canDrawOverlays(context)) {
            int idx = (int) (Math.abs(System.currentTimeMillis() / 1000) % TITLES.length);
            String title = intent != null && intent.getStringExtra(AteqoCloudReminderService.EXTRA_TITLE) != null
                ? intent.getStringExtra(AteqoCloudReminderService.EXTRA_TITLE)
                : TITLES[idx];
            String body = intent != null && intent.getStringExtra(AteqoCloudReminderService.EXTRA_BODY) != null
                ? intent.getStringExtra(AteqoCloudReminderService.EXTRA_BODY)
                : BODIES[idx];

            Intent svc = new Intent(context, AteqoCloudReminderService.class);
            svc.putExtra(AteqoCloudReminderService.EXTRA_TITLE, title);
            svc.putExtra(AteqoCloudReminderService.EXTRA_BODY, body);
            try {
                context.startService(svc);
            } catch (Exception ignored) {
            }
        }
    }

    private static boolean isInQuietHours() {
        int hour = Calendar.getInstance().get(Calendar.HOUR_OF_DAY);
        return hour >= 23 || hour < 8;
    }

    public static void scheduleNextFromPrefs(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        boolean enabled = prefs.getBoolean(KEY_ENABLED, false);
        int intervalHours = Math.max(1, Math.min(3, prefs.getInt(KEY_INTERVAL_HOURS, 1)));
        if (!enabled) {
            cancelScheduled(context);
            return;
        }
        long triggerAt = System.currentTimeMillis() + (long) intervalHours * 60L * 60L * 1000L;
        scheduleAt(context, triggerAt, ALARM_REQUEST_CODE, false, null, null);
    }

    public static void scheduleTestOverlay(Context context, long delayMs, String title, String body) {
        long triggerAt = System.currentTimeMillis() + Math.max(500L, delayMs);
        scheduleAt(context, triggerAt, TEST_REQUEST_CODE, true, title, body);
    }

    private static void scheduleAt(
        Context context,
        long triggerAtMillis,
        int requestCode,
        boolean isTest,
        String title,
        String body
    ) {
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;

        Intent intent = new Intent(context, AteqoReminderReceiver.class);
        intent.setAction(ACTION_TRIGGER_CLOUD);
        intent.putExtra("is_test", isTest);
        if (title != null) intent.putExtra(AteqoCloudReminderService.EXTRA_TITLE, title);
        if (body != null) intent.putExtra(AteqoCloudReminderService.EXTRA_BODY, body);

        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent pi = PendingIntent.getBroadcast(context, requestCode, intent, flags);

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMillis, pi);
            } else {
                am.setExact(AlarmManager.RTC_WAKEUP, triggerAtMillis, pi);
            }
        } catch (SecurityException e) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMillis, pi);
            } else {
                am.set(AlarmManager.RTC_WAKEUP, triggerAtMillis, pi);
            }
        }
    }

    public static void cancelScheduled(Context context) {
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        Intent intent = new Intent(context, AteqoReminderReceiver.class);
        intent.setAction(ACTION_TRIGGER_CLOUD);
        int flags = PendingIntent.FLAG_NO_CREATE;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent pi = PendingIntent.getBroadcast(context, ALARM_REQUEST_CODE, intent, flags);
        if (pi != null) {
            am.cancel(pi);
            pi.cancel();
        }
    }
}
