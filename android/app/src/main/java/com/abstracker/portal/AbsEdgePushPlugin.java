package com.abstracker.portal;

import android.content.Context;
import android.content.SharedPreferences;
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

    public static void storePendingNavigation(Context ctx, String view, String roomId) {
        if (ctx == null || view == null || view.isEmpty()) return;
        ctx.getSharedPreferences(EdgeSyncWorker.PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_PENDING_VIEW, view)
            .putString(KEY_PENDING_ROOM, roomId != null ? roomId : "")
            .apply();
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
        Long lastSeen = call.getData().has("lastSeenMs")
            ? call.getLong("lastSeenMs", System.currentTimeMillis())
            : System.currentTimeMillis();

        if (edgeUrl == null || edgeUrl.isEmpty() || deviceToken == null || deviceToken.isEmpty()) {
            call.reject("Missing edgeUrl or deviceToken");
            return;
        }

        Context ctx = getContext();
        SharedPreferences prefs =
            ctx.getSharedPreferences(EdgeSyncWorker.PREFS_NAME, Context.MODE_PRIVATE);
        prefs
            .edit()
            .putString(EdgeSyncWorker.KEY_EDGE_URL, edgeUrl)
            .putString(EdgeSyncWorker.KEY_DEVICE_TOKEN, deviceToken)
            .putLong(EdgeSyncWorker.KEY_LAST_SEEN_MS, lastSeen)
            .apply();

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

        JSObject out = new JSObject();
        out.put("ok", true);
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
}
