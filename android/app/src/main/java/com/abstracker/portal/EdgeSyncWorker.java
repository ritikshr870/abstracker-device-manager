package com.abstracker.portal;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.os.Build;
import androidx.annotation.NonNull;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URI;
import java.net.URL;
import java.util.Collections;
import java.util.HashSet;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;

public class EdgeSyncWorker extends Worker {

    public static final String PREFS_NAME = "abs_edge_push";
    public static final String KEY_EDGE_URL = "edge_url";
    public static final String KEY_DEVICE_TOKEN = "device_token";
    public static final String KEY_LAST_SEEN_MS = "last_seen_ms";
    public static final String CHANNEL_ID = "abstracker_alerts";
    private static final Set<String> SHOWN_ALERT_IDS = Collections.synchronizedSet(new HashSet<>());

    public EdgeSyncWorker(@NonNull Context context, @NonNull WorkerParameters params) {
        super(context, params);
    }

    @SuppressLint("MissingPermission")
    @NonNull
    @Override
    public Result doWork() {
        Context ctx = getApplicationContext();
        SharedPreferences prefs = ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String edgeUrl = prefs.getString(KEY_EDGE_URL, "");
        String deviceToken = prefs.getString(KEY_DEVICE_TOKEN, "");
        long lastSeenMs = prefs.getLong(KEY_LAST_SEEN_MS, 0L);

        if (edgeUrl.isEmpty() || deviceToken.isEmpty()) {
            return Result.success();
        }

        // Keep realtime foreground socket alive whenever watchdog runs
        AbsEdgePushPlugin.ensureServiceRunning(ctx);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED) {
                return Result.success();
            }
        }

        HttpURLConnection conn = null;
        try {
            String endpoint = edgeUrl + "/api/push/apk-feed?since=" + lastSeenMs;
            URL url = URI.create(endpoint).toURL();
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("GET");
            conn.setConnectTimeout(10000);
            conn.setReadTimeout(10000);
            conn.setRequestProperty("Authorization", "Device " + deviceToken);
            conn.setRequestProperty("Accept", "application/json");

            int code = conn.getResponseCode();
            if (code == 401 || code == 403) {
                prefs.edit().remove(KEY_DEVICE_TOKEN).apply();
                return Result.success();
            }
            if (code < 200 || code >= 300) {
                return Result.retry();
            }

            BufferedReader reader = new BufferedReader(new InputStreamReader(conn.getInputStream()));
            StringBuilder sb = new StringBuilder();
            String line;
            while ((line = reader.readLine()) != null) {
                sb.append(line);
            }
            reader.close();

            JSONObject json = new JSONObject(sb.toString());
            long serverTimeMs = json.optLong("serverTimeMs", System.currentTimeMillis());
            JSONArray items = json.optJSONArray("items");

            if (items != null && items.length() > 0) {
                int limit = Math.min(items.length(), 6);
                for (int i = 0; i < limit; i++) {
                    JSONObject item = items.optJSONObject(i);
                    if (item == null) continue;
                    showAlertNotification(
                        ctx,
                        item.optString("id", String.valueOf(System.currentTimeMillis() + i)),
                        item.optString("title", "ABSTracker Alert"),
                        item.optString("body", "New team update received."),
                        item.optString("view", "devices"),
                        item.optString("roomId", "")
                    );
                }
            }

            prefs.edit().putLong(KEY_LAST_SEEN_MS, Math.max(lastSeenMs, serverTimeMs)).apply();
            return Result.success();
        } catch (Exception ex) {
            return Result.retry();
        } finally {
            if (conn != null) {
                conn.disconnect();
            }
        }
    }

    @SuppressLint("MissingPermission")
    public static void showAlertNotification(
        Context ctx,
        String itemId,
        String title,
        String body,
        String view,
        String roomId
    ) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED) {
                return;
            }
        }

        if (itemId != null && !itemId.isEmpty()) {
            if (SHOWN_ALERT_IDS.contains(itemId)) {
                return;
            }
            if (SHOWN_ALERT_IDS.size() > 300) {
                SHOWN_ALERT_IDS.clear();
            }
            SHOWN_ALERT_IDS.add(itemId);
        }

        ensureNotificationChannel(ctx);
        NotificationManager nm =
            (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        Bitmap largeIcon = null;
        int mipId = ctx.getResources().getIdentifier("ic_launcher", "mipmap", ctx.getPackageName());
        if (mipId != 0) {
            largeIcon = BitmapFactory.decodeResource(ctx.getResources(), mipId);
        }
        int smallIconId = ctx.getResources().getIdentifier("ic_stat_abstracker", "drawable", ctx.getPackageName());
        if (smallIconId == 0) {
            smallIconId = android.R.drawable.ic_dialog_info;
        }

        Intent launchIntent = new Intent(ctx, MainActivity.class);
        launchIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        launchIntent.putExtra("notifView", view != null && !view.isEmpty() ? view : "devices");
        if (roomId != null && !roomId.isEmpty()) {
            launchIntent.putExtra("notifRoom", roomId);
        }

        int notifId = itemId.hashCode() & 0x7fffffff;
        PendingIntent pi = PendingIntent.getActivity(
            ctx,
            notifId,
            launchIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        NotificationCompat.Builder builder = new NotificationCompat.Builder(ctx, CHANNEL_ID)
            .setSmallIcon(smallIconId)
            .setColor(Color.parseColor("#E11D48"))
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setDefaults(NotificationCompat.DEFAULT_ALL)
            .setAutoCancel(true)
            .setContentIntent(pi);

        if (largeIcon != null) {
            builder.setLargeIcon(largeIcon);
        }

        nm.notify(notifId, builder.build());
    }

    public static void ensureNotificationChannel(Context ctx) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm =
            (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        if (nm.getNotificationChannel(CHANNEL_ID) != null) return;

        NotificationChannel channel = new NotificationChannel(
            CHANNEL_ID,
            "ABSTracker Messages & Alerts",
            NotificationManager.IMPORTANCE_HIGH
        );
        channel.setDescription("Zero-latency team chat messages and fleet notifications");
        channel.enableVibration(true);
        channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        nm.createNotificationChannel(channel);
    }
}
