package com.abstracker.portal;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import androidx.core.content.ContextCompat;

public class BootReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null || intent == null) return;
        String action = intent.getAction();
        if (
            !Intent.ACTION_BOOT_COMPLETED.equals(action) &&
            !Intent.ACTION_MY_PACKAGE_REPLACED.equals(action) &&
            !AbsRealtimeService.ACTION_RESTART_REALTIME.equals(action)
        ) {
            return;
        }

        SharedPreferences prefs =
            context.getSharedPreferences(EdgeSyncWorker.PREFS_NAME, Context.MODE_PRIVATE);
        String token = prefs.getString(EdgeSyncWorker.KEY_DEVICE_TOKEN, "");
        if (token == null || token.isEmpty()) return;

        AbsEdgePushPlugin.enqueueWatchdog(context);
        try {
            ContextCompat.startForegroundService(
                context,
                new Intent(context, AbsRealtimeService.class)
            );
        } catch (Exception ignored) {
            // WorkManager watchdog recovers cleanly if OEM blocks background FGS start
        }
    }
}
