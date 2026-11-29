package app.ateqo.finance;

import android.content.Intent;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    private static volatile boolean pendingCloudRecord = false;

    public static boolean consumePendingCloudRecordFlag() {
        boolean val = pendingCloudRecord;
        pendingCloudRecord = false;
        return val;
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(AteqoOverlayPlugin.class);
        super.onCreate(savedInstanceState);
        captureCloudIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        captureCloudIntent(intent);
    }

    private void captureCloudIntent(Intent intent) {
        if (intent != null && intent.getBooleanExtra(AteqoCloudReminderService.EXTRA_OPEN_RECORD, false)) {
            pendingCloudRecord = true;
            intent.removeExtra(AteqoCloudReminderService.EXTRA_OPEN_RECORD);
        }
    }
}
