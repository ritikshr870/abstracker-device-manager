package com.abstracker.portal;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;
import java.util.Collections;
import java.util.HashSet;
import java.util.Set;
import java.util.concurrent.TimeUnit;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;
import okhttp3.WebSocket;
import okhttp3.WebSocketListener;
import org.json.JSONObject;

public class AbsRealtimeService extends Service {

    private static final String SYNC_CHANNEL_ID = "abstracker_live_sync";
    private static final int FOREGROUND_NOTIF_ID = 90210;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Set<String> seenIds = Collections.synchronizedSet(new HashSet<>());
    private OkHttpClient client;
    private WebSocket activeSocket;
    private volatile boolean isDestroyed = false;
    private int reconnectAttempt = 0;

    @Override
    public void onCreate() {
        super.onCreate();
        client = new OkHttpClient.Builder()
            .pingInterval(25, TimeUnit.SECONDS)
            .readTimeout(0, TimeUnit.MILLISECONDS)
            .connectTimeout(12, TimeUnit.SECONDS)
            .build();
        EdgeSyncWorker.ensureNotificationChannel(this);
        ensureSyncChannel();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        startForegroundSafe();

        SharedPreferences prefs =
            getSharedPreferences(EdgeSyncWorker.PREFS_NAME, Context.MODE_PRIVATE);
        String edgeUrl = prefs.getString(EdgeSyncWorker.KEY_EDGE_URL, "");
        String deviceToken = prefs.getString(EdgeSyncWorker.KEY_DEVICE_TOKEN, "");

        if (edgeUrl == null || edgeUrl.isEmpty() || deviceToken == null || deviceToken.isEmpty()) {
            stopSelf();
            return START_NOT_STICKY;
        }

        connectSocket();
        return START_STICKY;
    }

    private void startForegroundSafe() {
        int smallIconId =
            getResources().getIdentifier("ic_stat_abstracker", "drawable", getPackageName());
        if (smallIconId == 0) {
            smallIconId = android.R.drawable.ic_dialog_info;
        }

        Intent launch = new Intent(this, MainActivity.class);
        PendingIntent pi = PendingIntent.getActivity(
            this,
            0,
            launch,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Notification notif = new NotificationCompat.Builder(this, SYNC_CHANNEL_ID)
            .setSmallIcon(smallIconId)
            .setContentTitle("ABSTracker Live Sync")
            .setContentText("Connected for instant messages & device alerts")
            .setPriority(NotificationCompat.PRIORITY_MIN)
            .setOngoing(true)
            .setSilent(true)
            .setContentIntent(pi)
            .build();

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(
                FOREGROUND_NOTIF_ID,
                notif,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC
            );
        } else {
            startForeground(FOREGROUND_NOTIF_ID, notif);
        }
    }

    private synchronized void connectSocket() {
        if (isDestroyed) return;
        SharedPreferences prefs =
            getSharedPreferences(EdgeSyncWorker.PREFS_NAME, Context.MODE_PRIVATE);
        String edgeUrl = prefs.getString(EdgeSyncWorker.KEY_EDGE_URL, "");
        String deviceToken = prefs.getString(EdgeSyncWorker.KEY_DEVICE_TOKEN, "");
        if (edgeUrl == null || edgeUrl.isEmpty() || deviceToken == null || deviceToken.isEmpty()) {
            return;
        }

        if (activeSocket != null) {
            try {
                activeSocket.close(1000, "reconnect");
            } catch (Exception ignored) {
            }
            activeSocket = null;
        }

        String wsBase = edgeUrl
            .replaceFirst("^https://", "wss://")
            .replaceFirst("^http://", "ws://");
        String wsUrl = wsBase + "/api/push/ws?token=" + Uri.encode(deviceToken) + "&clientId=android-svc";

        Request req = new Request.Builder().url(wsUrl).build();
        activeSocket = client.newWebSocket(
            req,
            new WebSocketListener() {
                @Override
                public void onOpen(WebSocket webSocket, Response response) {
                    reconnectAttempt = 0;
                }

                @Override
                public void onMessage(WebSocket webSocket, String text) {
                    if ("pong".equals(text)) return;
                    try {
                        JSONObject msg = new JSONObject(text);
                        if (!"alert".equals(msg.optString("type"))) return;
                        JSONObject alert = msg.optJSONObject("alert");
                        if (alert == null) return;
                        String id = alert.optString("id", String.valueOf(System.currentTimeMillis()));
                        if (seenIds.contains(id)) return;
                        seenIds.add(id);
                        if (seenIds.size() > 250) {
                            seenIds.clear();
                            seenIds.add(id);
                        }

                        prefs.edit().putLong(EdgeSyncWorker.KEY_LAST_SEEN_MS, System.currentTimeMillis()).apply();

                        EdgeSyncWorker.showAlertNotification(
                            AbsRealtimeService.this,
                            id,
                            alert.optString("title", "ABSTracker Alert"),
                            alert.optString("body", "New real-time update."),
                            alert.optString("view", "devices"),
                            alert.optString("roomId", "")
                        );
                    } catch (Exception ignored) {
                        // Ignore non-JSON keepalive frames
                    }
                }

                @Override
                public void onClosed(WebSocket webSocket, int code, String reason) {
                    scheduleReconnect();
                }

                @Override
                public void onFailure(WebSocket webSocket, Throwable t, @Nullable Response response) {
                    if (response != null && (response.code() == 401 || response.code() == 403)) {
                        prefs.edit().remove(EdgeSyncWorker.KEY_DEVICE_TOKEN).apply();
                        stopSelf();
                        return;
                    }
                    scheduleReconnect();
                }
            }
        );
    }

    private void scheduleReconnect() {
        if (isDestroyed) return;
        reconnectAttempt = Math.min(reconnectAttempt + 1, 5);
        long delayMs = (long) Math.min(30000L, Math.pow(2, reconnectAttempt) * 1000L);
        handler.removeCallbacksAndMessages(null);
        handler.postDelayed(this::connectSocket, delayMs);
    }

    private void ensureSyncChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm =
            (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        if (nm.getNotificationChannel(SYNC_CHANNEL_ID) != null) return;

        NotificationChannel ch = new NotificationChannel(
            SYNC_CHANNEL_ID,
            "ABSTracker Background Connection",
            NotificationManager.IMPORTANCE_MIN
        );
        ch.setDescription("Keeps zero-latency background notifications active");
        ch.setShowBadge(false);
        nm.createNotificationChannel(ch);
    }

    @Override
    public void onDestroy() {
        isDestroyed = true;
        handler.removeCallbacksAndMessages(null);
        if (activeSocket != null) {
            try {
                activeSocket.close(1000, "destroyed");
            } catch (Exception ignored) {
            }
            activeSocket = null;
        }
        super.onDestroy();
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
