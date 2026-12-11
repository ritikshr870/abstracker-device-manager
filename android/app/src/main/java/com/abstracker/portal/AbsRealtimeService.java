package com.abstracker.portal;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkRequest;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;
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
import java.util.Collections;
import java.util.HashSet;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;
import okhttp3.WebSocket;
import okhttp3.WebSocketListener;
import org.json.JSONArray;
import org.json.JSONObject;

public class AbsRealtimeService extends Service {

    private static final String SYNC_CHANNEL_ID = "abstracker_live_sync";
    private static final int FOREGROUND_NOTIF_ID = 90210;
    public static final String ACTION_RESTART_REALTIME = "com.abstracker.portal.RESTART_REALTIME";

    private static volatile boolean running = false;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Handler heartbeatHandler = new Handler(Looper.getMainLooper());
    private final ExecutorService bgExecutor = Executors.newSingleThreadExecutor();
    private final Set<String> seenIds = Collections.synchronizedSet(new HashSet<>());
    private OkHttpClient client;
    private WebSocket activeSocket;
    private volatile boolean isSocketOpen = false;
    private volatile boolean isDestroyed = false;
    private int reconnectAttempt = 0;
    private ConnectivityManager connectivityManager;
    private ConnectivityManager.NetworkCallback networkCallback;

    public static boolean isRunning() {
        return running;
    }

    private final Runnable textPingRunnable = new Runnable() {
        @Override
        public void run() {
            WebSocket ws = activeSocket;
            if (ws != null && isSocketOpen) {
                try {
                    ws.send("ping");
                } catch (Exception ignored) {
                }
            }
            if (!isDestroyed) {
                heartbeatHandler.postDelayed(this, 25000L);
            }
        }
    };

    @Override
    public void onCreate() {
        super.onCreate();
        running = true;
        client = new OkHttpClient.Builder()
            .pingInterval(25, TimeUnit.SECONDS)
            .readTimeout(0, TimeUnit.MILLISECONDS)
            .connectTimeout(12, TimeUnit.SECONDS)
            .build();
        EdgeSyncWorker.ensureNotificationChannel(this);
        ensureSyncChannel();
        registerNetworkWatcher();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (!startForegroundSafe()) {
            stopSelf();
            return START_NOT_STICKY;
        }

        SharedPreferences prefs =
            getSharedPreferences(EdgeSyncWorker.PREFS_NAME, Context.MODE_PRIVATE);
        String edgeUrl = prefs.getString(EdgeSyncWorker.KEY_EDGE_URL, "");
        String deviceToken = prefs.getString(EdgeSyncWorker.KEY_DEVICE_TOKEN, "");

        if (edgeUrl == null || edgeUrl.isEmpty() || deviceToken == null || deviceToken.isEmpty()) {
            stopSelf();
            return START_NOT_STICKY;
        }

        if (!isSocketOpen) {
            connectSocket();
        } else {
            catchUpMissedAlerts();
        }
        scheduleDozeHeartbeat(this);
        return START_STICKY;
    }

    public static void scheduleDozeHeartbeat(Context ctx) {
        if (ctx == null) return;
        SharedPreferences prefs =
            ctx.getSharedPreferences(EdgeSyncWorker.PREFS_NAME, Context.MODE_PRIVATE);
        String token = prefs.getString(EdgeSyncWorker.KEY_DEVICE_TOKEN, "");
        if (token == null || token.isEmpty()) return;
        try {
            Intent hb = new Intent(ctx, BootReceiver.class);
            hb.setAction(ACTION_RESTART_REALTIME);
            PendingIntent pi = PendingIntent.getBroadcast(
                ctx,
                4042,
                hb,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );
            AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
            if (am != null) {
                am.setAndAllowWhileIdle(
                    AlarmManager.ELAPSED_REALTIME_WAKEUP,
                    SystemClock.elapsedRealtime() + 90_000L,
                    pi
                );
            }
        } catch (Exception ignored) {
        }
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        super.onTaskRemoved(rootIntent);
        SharedPreferences prefs =
            getSharedPreferences(EdgeSyncWorker.PREFS_NAME, Context.MODE_PRIVATE);
        String deviceToken = prefs.getString(EdgeSyncWorker.KEY_DEVICE_TOKEN, "");
        if (deviceToken == null || deviceToken.isEmpty()) return;

        // Schedule immediate service revival if OEM terminates task from Recents
        try {
            Intent restartIntent = new Intent(this, BootReceiver.class);
            restartIntent.setAction(ACTION_RESTART_REALTIME);
            PendingIntent pi = PendingIntent.getBroadcast(
                this,
                4041,
                restartIntent,
                PendingIntent.FLAG_ONE_SHOT | PendingIntent.FLAG_IMMUTABLE
            );
            AlarmManager am = (AlarmManager) getSystemService(Context.ALARM_SERVICE);
            if (am != null) {
                am.setAndAllowWhileIdle(
                    AlarmManager.ELAPSED_REALTIME_WAKEUP,
                    SystemClock.elapsedRealtime() + 2000L,
                    pi
                );
            }
        } catch (Exception ignored) {
        }

        try {
            Constraints constraints = new Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build();
            OneTimeWorkRequest kick = new OneTimeWorkRequest.Builder(EdgeSyncWorker.class)
                .setConstraints(constraints)
                .build();
            WorkManager.getInstance(this)
                .enqueueUniqueWork("abs_task_revive", ExistingWorkPolicy.REPLACE, kick);
        } catch (Exception ignored) {
        }
    }

    private boolean startForegroundSafe() {
        try {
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
                .setContentTitle("ABSTracker Instant Alerts")
                .setContentText("Connected for background messages & device updates")
                .setPriority(NotificationCompat.PRIORITY_MIN)
                .setOngoing(true)
                .setSilent(true)
                .setContentIntent(pi)
                .build();

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                try {
                    startForeground(
                        FOREGROUND_NOTIF_ID,
                        notif,
                        ServiceInfo.FOREGROUND_SERVICE_TYPE_REMOTE_MESSAGING
                    );
                } catch (Exception rmEx) {
                    startForeground(
                        FOREGROUND_NOTIF_ID,
                        notif,
                        ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC
                    );
                }
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(
                    FOREGROUND_NOTIF_ID,
                    notif,
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC
                );
            } else {
                startForeground(FOREGROUND_NOTIF_ID, notif);
            }
            return true;
        } catch (Exception ex) {
            try {
                if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
                    startForeground(FOREGROUND_NOTIF_ID, new NotificationCompat.Builder(this, SYNC_CHANNEL_ID)
                        .setSmallIcon(android.R.drawable.ic_dialog_info)
                        .setContentTitle("ABSTracker")
                        .setPriority(NotificationCompat.PRIORITY_MIN)
                        .build());
                    return true;
                }
            } catch (Exception ignored) {
            }
            return false;
        }
    }

    private void registerNetworkWatcher() {
        try {
            connectivityManager =
                (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
            if (connectivityManager == null) return;
            networkCallback = new ConnectivityManager.NetworkCallback() {
                @Override
                public void onAvailable(@NonNull Network network) {
                    if (!isDestroyed && !isSocketOpen) {
                        handler.post(() -> connectSocket());
                    }
                }
            };
            connectivityManager.registerNetworkCallback(
                new NetworkRequest.Builder().build(),
                networkCallback
            );
        } catch (Exception ignored) {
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
            isSocketOpen = false;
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
                    isSocketOpen = true;
                    heartbeatHandler.removeCallbacks(textPingRunnable);
                    heartbeatHandler.postDelayed(textPingRunnable, 25000L);
                    catchUpMissedAlerts();
                }

                @Override
                public void onMessage(WebSocket webSocket, String text) {
                    if ("pong".equals(text)) return;
                    try {
                        JSONObject msg = new JSONObject(text);
                        String type = msg.optString("type");

                        if ("inbox_sync".equals(type)) {
                            long clearedMs = msg.optLong("clearedBeforeMs", 0L);
                            if (clearedMs > 0L) {
                                long prev = prefs.getLong(EdgeSyncWorker.KEY_LAST_SEEN_MS, 0L);
                                prefs.edit().putLong(EdgeSyncWorker.KEY_LAST_SEEN_MS, Math.max(prev, clearedMs)).apply();
                            }
                            return;
                        }

                        if (!"alert".equals(type)) return;
                        JSONObject alert = msg.optJSONObject("alert");
                        if (alert == null) return;
                        String id = alert.optString("id", String.valueOf(System.currentTimeMillis()));
                        if (seenIds.contains(id)) return;
                        seenIds.add(id);
                        if (seenIds.size() > 250) {
                            seenIds.clear();
                            seenIds.add(id);
                        }

                        long createdMs = System.currentTimeMillis();
                        long prevSeen = prefs.getLong(EdgeSyncWorker.KEY_LAST_SEEN_MS, 0L);
                        prefs.edit().putLong(EdgeSyncWorker.KEY_LAST_SEEN_MS, Math.max(prevSeen, createdMs)).apply();

                        acquireBriefWakeLock();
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
                    isSocketOpen = false;
                    heartbeatHandler.removeCallbacks(textPingRunnable);
                    scheduleReconnect();
                }

                @Override
                public void onFailure(WebSocket webSocket, Throwable t, @Nullable Response response) {
                    isSocketOpen = false;
                    heartbeatHandler.removeCallbacks(textPingRunnable);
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

    private void catchUpMissedAlerts() {
        bgExecutor.execute(() -> {
            SharedPreferences prefs =
                getSharedPreferences(EdgeSyncWorker.PREFS_NAME, Context.MODE_PRIVATE);
            String edgeUrl = prefs.getString(EdgeSyncWorker.KEY_EDGE_URL, "");
            String deviceToken = prefs.getString(EdgeSyncWorker.KEY_DEVICE_TOKEN, "");
            long lastSeenMs = prefs.getLong(EdgeSyncWorker.KEY_LAST_SEEN_MS, System.currentTimeMillis());
            if (edgeUrl == null || edgeUrl.isEmpty() || deviceToken == null || deviceToken.isEmpty()) {
                return;
            }
            HttpURLConnection conn = null;
            try {
                URL url = URI.create(edgeUrl + "/api/push/apk-feed?since=" + lastSeenMs).toURL();
                conn = (HttpURLConnection) url.openConnection();
                conn.setRequestMethod("GET");
                conn.setConnectTimeout(8000);
                conn.setReadTimeout(8000);
                conn.setRequestProperty("Authorization", "Device " + deviceToken);
                if (conn.getResponseCode() != 200) return;

                BufferedReader reader = new BufferedReader(new InputStreamReader(conn.getInputStream()));
                StringBuilder sb = new StringBuilder();
                String line;
                while ((line = reader.readLine()) != null) sb.append(line);
                reader.close();

                JSONObject json = new JSONObject(sb.toString());
                long serverTimeMs = json.optLong("serverTimeMs", System.currentTimeMillis());
                JSONArray items = json.optJSONArray("items");
                if (items != null && items.length() > 0) {
                    int limit = Math.min(items.length(), 5);
                    for (int i = 0; i < limit; i++) {
                        JSONObject item = items.optJSONObject(i);
                        if (item == null) continue;
                        String id = item.optString("id", String.valueOf(System.currentTimeMillis() + i));
                        if (seenIds.contains(id)) continue;
                        seenIds.add(id);
                        EdgeSyncWorker.showAlertNotification(
                            AbsRealtimeService.this,
                            id,
                            item.optString("title", "ABSTracker Alert"),
                            item.optString("body", "New update received."),
                            item.optString("view", "devices"),
                            item.optString("roomId", "")
                        );
                    }
                }
                prefs.edit().putLong(EdgeSyncWorker.KEY_LAST_SEEN_MS, Math.max(lastSeenMs, serverTimeMs)).apply();
            } catch (Exception ignored) {
            } finally {
                if (conn != null) conn.disconnect();
            }
        });
    }

    private void acquireBriefWakeLock() {
        try {
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            if (pm == null) return;
            PowerManager.WakeLock wl = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "abstracker:alert_wake");
            wl.acquire(3500L);
        } catch (Exception ignored) {
        }
    }

    private void scheduleReconnect() {
        if (isDestroyed) return;
        reconnectAttempt = Math.min(reconnectAttempt + 1, 5);
        long delayMs = (long) Math.min(20000L, Math.pow(2, reconnectAttempt) * 1000L);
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
        running = false;
        isDestroyed = true;
        isSocketOpen = false;
        handler.removeCallbacksAndMessages(null);
        heartbeatHandler.removeCallbacksAndMessages(null);
        if (connectivityManager != null && networkCallback != null) {
            try {
                connectivityManager.unregisterNetworkCallback(networkCallback);
            } catch (Exception ignored) {
            }
        }
        if (activeSocket != null) {
            try {
                activeSocket.close(1000, "destroyed");
            } catch (Exception ignored) {
            }
            activeSocket = null;
        }
        bgExecutor.shutdownNow();
        super.onDestroy();
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
