package app.ateqo.finance;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "AteqoOverlay")
public class AteqoOverlayPlugin extends Plugin {

    @PluginMethod
    public void canDrawOverlays(PluginCall call) {
        boolean granted = Build.VERSION.SDK_INT < Build.VERSION_CODES.M
            || Settings.canDrawOverlays(getContext());
        JSObject ret = new JSObject();
        ret.put("granted", granted);
        call.resolve(ret);
    }

    @PluginMethod
    public void requestOverlayPermission(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M || Settings.canDrawOverlays(getContext())) {
            JSObject ret = new JSObject();
            ret.put("opened", false);
            ret.put("alreadyGranted", true);
            call.resolve(ret);
            return;
        }

        final String pkg = getContext().getPackageName();
        final Runnable launcher = () -> {
            boolean opened = false;
            Intent[] candidates = new Intent[] {
                new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + pkg)),
                new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION),
                new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + pkg))
            };

            for (Intent intent : candidates) {
                try {
                    if (getActivity() != null) {
                        getActivity().startActivity(intent);
                    } else {
                        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        getContext().startActivity(intent);
                    }
                    opened = true;
                    break;
                } catch (Exception ignored) {
                }
            }

            JSObject ret = new JSObject();
            ret.put("opened", opened);
            ret.put("alreadyGranted", false);
            call.resolve(ret);
        };

        if (getActivity() != null) {
            getActivity().runOnUiThread(launcher);
        } else {
            launcher.run();
        }
    }

    @PluginMethod
    public void showCloudReminderNow(PluginCall call) {
        boolean granted = Build.VERSION.SDK_INT < Build.VERSION_CODES.M
            || Settings.canDrawOverlays(getContext());
        if (!granted) {
            JSObject ret = new JSObject();
            ret.put("ok", false);
            ret.put("permissionRequired", true);
            call.resolve(ret);
            return;
        }

        String title = call.getString("title", "صرفت حاجة الساعة دي؟");
        String body = call.getString("body", "قولي بصوتك أو صوّر الفاتورة وأنا أسجّلها فوراً.");
        long delayMs = call.getInt("delayMs", 0);

        if (delayMs > 0) {
            AteqoReminderReceiver.scheduleTestOverlay(getContext(), delayMs, title, body);
        } else {
            Intent svc = new Intent(getContext(), AteqoCloudReminderService.class);
            svc.putExtra(AteqoCloudReminderService.EXTRA_TITLE, title);
            svc.putExtra(AteqoCloudReminderService.EXTRA_BODY, body);
            getContext().startService(svc);
        }

        JSObject ret = new JSObject();
        ret.put("ok", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void scheduleCloudReminders(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", true));
        int intervalHours = call.getInt("intervalHours", 1);
        boolean quietHours = Boolean.TRUE.equals(call.getBoolean("quietHoursEnabled", false));

        SharedPreferences prefs = getContext().getSharedPreferences(
            AteqoReminderReceiver.PREFS_NAME,
            Context.MODE_PRIVATE
        );
        prefs.edit()
            .putBoolean(AteqoReminderReceiver.KEY_ENABLED, enabled)
            .putInt(AteqoReminderReceiver.KEY_INTERVAL_HOURS, intervalHours)
            .putBoolean(AteqoReminderReceiver.KEY_QUIET_HOURS, quietHours)
            .apply();

        if (enabled) {
            AteqoReminderReceiver.scheduleNextFromPrefs(getContext());
        } else {
            AteqoReminderReceiver.cancelScheduled(getContext());
        }

        JSObject ret = new JSObject();
        ret.put("ok", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void consumeLaunchRecordFlag(PluginCall call) {
        boolean openRecord = MainActivity.consumePendingCloudRecordFlag();
        JSObject ret = new JSObject();
        ret.put("openRecord", openRecord);
        call.resolve(ret);
    }
}
