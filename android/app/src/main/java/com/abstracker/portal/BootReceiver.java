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
        AbsRealtimeService.scheduleDozeHeartbeat(context);
        try {
            ContextCompat.startForegroundService(
                context,
                new Intent(context, AbsRealtimeService.class)
            );
        } catch (Exception ignored) {
            // WorkManager watchdog recovers cleanly if OEM blocks background FGS start
            androidx.work.Constraints constraints = new androidx.work.Constraints.Builder()
                .setRequiredNetworkType(androidx.work.NetworkType.CONNECTED)
                .build();
            androidx.work.OneTimeWorkRequest catchUp =
                new androidx.work.OneTimeWorkRequest.Builder(EdgeSyncWorker.class)
                    .setConstraints(constraints)
                    .build();
            androidx.work.WorkManager.getInstance(context).enqueueUniqueWork(
                "abs_doze_catchup",
                androidx.work.ExistingWorkPolicy.REPLACE,
                catchUp
            );
        }
    }
}
