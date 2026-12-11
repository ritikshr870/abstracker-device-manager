package com.abstracker.portal;

import android.Manifest;
import android.annotation.SuppressLint;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import androidx.core.content.ContextCompat;
import androidx.work.Constraints;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.ExistingWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.OneTimeWorkRequest;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.concurrent.TimeUnit;

@CapacitorPlugin(name = "AbsEdgePush")
public class AbsEdgePushPlugin extends Plugin {

    private static final String WORK_PERIODIC = "abs_edge_periodic";
    private static final String WORK_ONCE = "abs_edge_once";
    private static final String KEY_PENDING_VIEW = "pending_nav_view";
    private static final String KEY_PENDING_ROOM = "pending_nav_room";
    private static final String KEY_PROMPTED_BATTERY = "prompted_battery_opt";

    public static void storePendingNavigation(Context ctx, String view, String roomId) {
        if (ctx == null || view == null || view.isEmpty()) return;
        ctx.getSharedPreferences(EdgeSyncWorker.PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_PENDING_VIEW, view)
            .putString(KEY_PENDING_ROOM, roomId != null ? roomId : "")
            .apply();
    }

    public static void ensureServiceRunning(Context ctx) {
        if (ctx == null) return;
        SharedPreferences prefs =
            ctx.getSharedPreferences(EdgeSyncWorker.PREFS_NAME, Context.MODE_PRIVATE);
        String edgeUrl = prefs.getString(EdgeSyncWorker.KEY_EDGE_URL, "");
        String token = prefs.getString(EdgeSyncWorker.KEY_DEVICE_TOKEN, "");
        if (edgeUrl == null || edgeUrl.isEmpty() || token == null || token.isEmpty()) return;
        enqueueWatchdog(ctx);
        AbsRealtimeService.scheduleDozeHeartbeat(ctx);
        if (!hasNotificationPermission(ctx)) return;

        try {
            ContextCompat.startForegroundService(ctx, new Intent(ctx, AbsRealtimeService.class));
        } catch (Exception ignored) {
        }
    }

    public static void enqueueWatchdog(Context ctx) {
        Constraints constraints = new Constraints.Builder()
            .setRequiredNetworkType(NetworkType.CONNECTED)
            .build();
        PeriodicWorkRequest periodic = new PeriodicWorkRequest.Builder(
            EdgeSyncWorker.class,
            15,
            TimeUnit.MINUTES
        )
            .setConstraints(constraints)
            .build();
        WorkManager.getInstance(ctx)
            .enqueueUniquePeriodicWork(WORK_PERIODIC, ExistingPeriodicWorkPolicy.UPDATE, periodic);
    }

    @PluginMethod
    public void consumePendingNavigation(PluginCall call) {
        SharedPreferences prefs =
            getContext().getSharedPreferences(EdgeSyncWorker.PREFS_NAME, Context.MODE_PRIVATE);
        String view = prefs.getString(KEY_PENDING_VIEW, "");
        String roomId = prefs.getString(KEY_PENDING_ROOM, "");
        if (view != null && !view.isEmpty()) {
            prefs.edit().remove(KEY_PENDING_VIEW).remove(KEY_PENDING_ROOM).apply();
        }
        JSObject out = new JSObject();
        out.put("view", view != null ? view : "");
        out.put("roomId", roomId != null ? roomId : "");
        call.resolve(out);
    }

    @PluginMethod
    public void saveConfig(PluginCall call) {
        String edgeUrl = call.getString("edgeUrl", "");
        String deviceToken = call.getString("deviceToken", "");
        Long lastSeenArg = call.getData().has("lastSeenMs")
            ? call.getLong("lastSeenMs", System.currentTimeMillis())
            : System.currentTimeMillis();

        if (edgeUrl == null || edgeUrl.isEmpty() || deviceToken == null || deviceToken.isEmpty()) {
            call.reject("Missing edgeUrl or deviceToken");
            return;
        }

        Context ctx = getContext();
        SharedPreferences prefs =
            ctx.getSharedPreferences(EdgeSyncWorker.PREFS_NAME, Context.MODE_PRIVATE);
        long prevLastSeen = prefs.getLong(EdgeSyncWorker.KEY_LAST_SEEN_MS, 0L);
        long nextLastSeen = Math.max(prevLastSeen, lastSeenArg != null ? lastSeenArg : 0L);

        prefs
            .edit()
            .putString(EdgeSyncWorker.KEY_EDGE_URL, edgeUrl)
            .putString(EdgeSyncWorker.KEY_DEVICE_TOKEN, deviceToken)
            .putLong(EdgeSyncWorker.KEY_LAST_SEEN_MS, nextLastSeen)
            .apply();

        ensureServiceRunning(ctx);

        JSObject out = new JSObject();
        out.put("ok", true);
        out.put("serviceRunning", AbsRealtimeService.isRunning());
        call.resolve(out);
    }

    @PluginMethod
    public void updateLastSeen(PluginCall call) {
        long ms = call.getData().has("lastSeenMs")
            ? call.getLong("lastSeenMs", System.currentTimeMillis())
            : System.currentTimeMillis();
        SharedPreferences prefs =
            getContext().getSharedPreferences(EdgeSyncWorker.PREFS_NAME, Context.MODE_PRIVATE);
        long prev = prefs.getLong(EdgeSyncWorker.KEY_LAST_SEEN_MS, 0L);
        prefs.edit().putLong(EdgeSyncWorker.KEY_LAST_SEEN_MS, Math.max(prev, ms)).apply();
        JSObject out = new JSObject();
        out.put("ok", true);
        call.resolve(out);
    }

    @SuppressLint("BatteryLife")
    @PluginMethod
    public void requestBackgroundPermissions(PluginCall call) {
        Context ctx = getContext();
        ensureServiceRunning(ctx);
        boolean force = Boolean.TRUE.equals(call.getBoolean("force", false));
        boolean ignoring = isBatteryOptimizationIgnored(ctx);

        if (!ignoring && getActivity() != null) {
            SharedPreferences prefs =
                ctx.getSharedPreferences(EdgeSyncWorker.PREFS_NAME, Context.MODE_PRIVATE);
            boolean alreadyPrompted = prefs.getBoolean(KEY_PROMPTED_BATTERY, false);
            if (force || !alreadyPrompted) {
                prefs.edit().putBoolean(KEY_PROMPTED_BATTERY, true).apply();
                try {
                    Intent intent = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
                    intent.setData(Uri.parse("package:" + ctx.getPackageName()));
                    getActivity().startActivity(intent);
                } catch (Exception ex) {
                    try {
                        Intent fallback = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
                        getActivity().startActivity(fallback);
                    } catch (Exception ignored) {
                    }
                }
            }
        }

        JSObject out = new JSObject();
        out.put("batteryUnrestricted", isBatteryOptimizationIgnored(ctx));
        out.put("serviceRunning", AbsRealtimeService.isRunning());
        out.put("notificationsGranted", hasNotificationPermission(ctx));
        call.resolve(out);
    }

    @PluginMethod
    public void getBackgroundStatus(PluginCall call) {
        Context ctx = getContext();
        JSObject out = new JSObject();
        out.put("batteryUnrestricted", isBatteryOptimizationIgnored(ctx));
        out.put("serviceRunning", AbsRealtimeService.isRunning());
        out.put("notificationsGranted", hasNotificationPermission(ctx));
        call.resolve(out);
    }

    @PluginMethod
    public void clearConfig(PluginCall call) {
        Context ctx = getContext();
        ctx
            .getSharedPreferences(EdgeSyncWorker.PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .clear()
            .apply();

        ctx.stopService(new Intent(ctx, AbsRealtimeService.class));
        WorkManager wm = WorkManager.getInstance(ctx);
        wm.cancelUniqueWork(WORK_PERIODIC);
        wm.cancelUniqueWork(WORK_ONCE);

        JSObject out = new JSObject();
        out.put("ok", true);
        call.resolve(out);
    }

    @PluginMethod
    public void triggerSyncNow(PluginCall call) {
        Context ctx = getContext();
        ensureServiceRunning(ctx);
        Constraints constraints = new Constraints.Builder()
            .setRequiredNetworkType(NetworkType.CONNECTED)
            .build();
        OneTimeWorkRequest once = new OneTimeWorkRequest.Builder(EdgeSyncWorker.class)
            .setConstraints(constraints)
            .build();
        WorkManager.getInstance(ctx)
            .enqueueUniqueWork(WORK_ONCE, ExistingWorkPolicy.REPLACE, once);

        JSObject out = new JSObject();
        out.put("ok", true);
        call.resolve(out);
    }

    private static boolean hasNotificationPermission(Context ctx) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return true;
        return ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS)
            == PackageManager.PERMISSION_GRANTED;
    }

    private static boolean isBatteryOptimizationIgnored(Context ctx) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return true;
        PowerManager pm = (PowerManager) ctx.getSystemService(Context.POWER_SERVICE);
        return pm != null && pm.isIgnoringBatteryOptimizations(ctx.getPackageName());
    }
}
