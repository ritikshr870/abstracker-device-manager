package com.abstracker.portal;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.PowerManager;
import androidx.core.content.ContextCompat;
import androidx.work.Constraints;
import androidx.work.ExistingWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.OneTimeWorkRequest;
import androidx.work.WorkManager;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URI;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONObject;

public class BootReceiver extends BroadcastReceiver {

    private static final ExecutorService IO_EXEC = Executors.newSingleThreadExecutor();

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

        final Context appCtx = context.getApplicationContext();
        SharedPreferences prefs =
            appCtx.getSharedPreferences(EdgeSyncWorker.PREFS_NAME, Context.MODE_PRIVATE);
        final String edgeUrl = prefs.getString(EdgeSyncWorker.KEY_EDGE_URL, "");
        final String token = prefs.getString(EdgeSyncWorker.KEY_DEVICE_TOKEN, "");
        if (edgeUrl == null || edgeUrl.isEmpty() || token == null || token.isEmpty()) return;

        AbsEdgePushPlugin.enqueueWatchdog(appCtx);
        AbsRealtimeService.scheduleDozeHeartbeat(appCtx);

        try {
            ContextCompat.startForegroundService(
                appCtx,
                new Intent(appCtx, AbsRealtimeService.class)
            );
        } catch (Exception ignored) {
            Constraints constraints = new Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build();
            OneTimeWorkRequest catchUp = new OneTimeWorkRequest.Builder(EdgeSyncWorker.class)
                .setConstraints(constraints)
                .build();
            WorkManager.getInstance(appCtx).enqueueUniqueWork(
                "abs_doze_catchup",
                ExistingWorkPolicy.REPLACE,
                catchUp
            );
        }

        // Pull missed background alerts directly inside receiver so Doze/OEM FGS blocks never delay delivery
        final PendingResult pending = goAsync();
        IO_EXEC.execute(() -> {
            PowerManager.WakeLock wl = null;
            HttpURLConnection conn = null;
            try {
                PowerManager pm = (PowerManager) appCtx.getSystemService(Context.POWER_SERVICE);
                if (pm != null) {
                    wl = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "abstracker:doze_pull");
                    wl.acquire(10000L);
                }
                long since = prefs.getLong(EdgeSyncWorker.KEY_LAST_SEEN_MS, 0L);
                URL url = URI.create(edgeUrl + "/api/push/apk-feed?since=" + since).toURL();
                conn = (HttpURLConnection) url.openConnection();
                conn.setRequestMethod("GET");
                conn.setConnectTimeout(7000);
                conn.setReadTimeout(7000);
                conn.setRequestProperty("Authorization", "Device " + token);
                if (conn.getResponseCode() == 200) {
                    BufferedReader reader = new BufferedReader(new InputStreamReader(conn.getInputStream()));
                    StringBuilder sb = new StringBuilder();
                    String line;
                    while ((line = reader.readLine()) != null) sb.append(line);
                    reader.close();

                    JSONObject json = new JSONObject(sb.toString());
                    long serverTimeMs = json.optLong("serverTimeMs", System.currentTimeMillis());
                    JSONArray items = json.optJSONArray("items");
                    if (items != null && items.length() > 0) {
                        int limit = Math.min(items.length(), 6);
                        for (int i = 0; i < limit; i++) {
                            JSONObject item = items.optJSONObject(i);
                            if (item == null) continue;
                            EdgeSyncWorker.showAlertNotification(
                                appCtx,
                                item.optString("id", String.valueOf(System.currentTimeMillis() + i)),
                                item.optString("title", "ABSTracker Alert"),
                                item.optString("body", "New real-time update."),
                                item.optString("view", "devices"),
                                item.optString("roomId", "")
                            );
                        }
                    }
                    prefs.edit().putLong(EdgeSyncWorker.KEY_LAST_SEEN_MS, Math.max(since, serverTimeMs)).apply();
                }
            } catch (Exception ignored) {
            } finally {
                if (conn != null) conn.disconnect();
                if (wl != null && wl.isHeld()) {
                    try {
                        wl.release();
                    } catch (Exception ignored) {
                    }
                }
                pending.finish();
            }
        });
    }
}
