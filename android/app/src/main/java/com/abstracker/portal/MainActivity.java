package com.abstracker.portal;

import android.content.Intent;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(AbsEdgePushPlugin.class);
        super.onCreate(savedInstanceState);

        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        getWindow().setStatusBarColor(Color.TRANSPARENT);
        getWindow().setNavigationBarColor(Color.TRANSPARENT);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams lp = getWindow().getAttributes();
            lp.layoutInDisplayCutoutMode =
                WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(lp);
        }

        View rootView = findViewById(android.R.id.content);
        if (rootView != null) {
            rootView.setBackgroundColor(Color.parseColor("#FFFFFF"));
            ViewCompat.setOnApplyWindowInsetsListener(rootView, (v, insets) -> {
                Insets cutout = insets.getInsets(WindowInsetsCompat.Type.displayCutout());
                Insets ime = insets.getInsets(WindowInsetsCompat.Type.ime());
                int bottomPad = Math.max(cutout.bottom, ime.bottom);
                v.setPadding(cutout.left, cutout.top, cutout.right, bottomPad);
                return insets;
            });
        }

        applyFullscreenMode();
        dispatchNotificationIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        dispatchNotificationIntent(intent);
    }

    @Override
    public void onResume() {
        super.onResume();
        applyFullscreenMode();
        AbsEdgePushPlugin.ensureServiceRunning(this);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            applyFullscreenMode();
        }
    }

    private void dispatchNotificationIntent(Intent intent) {
        if (intent == null) return;
        String view = intent.getStringExtra("notifView");
        if (view == null || view.isEmpty()) return;
        String roomId = intent.getStringExtra("notifRoom");
        intent.removeExtra("notifView");
        intent.removeExtra("notifRoom");
        AbsEdgePushPlugin.storePendingNavigation(this, view, roomId);
        if (bridge == null) return;
        try {
            JSONObject payload = new JSONObject();
            payload.put("view", view);
            if (roomId != null && !roomId.isEmpty()) {
                payload.put("roomId", roomId);
            }
            bridge.eval(
                "window.dispatchEvent(new CustomEvent('abstrackerNotifNav',{detail:" + payload.toString() + "}))",
                null
            );
        } catch (Exception ignored) {
            // Pending navigation already saved safely in SharedPreferences
        }
    }

    private void applyFullscreenMode() {
        View decor = getWindow().getDecorView();
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(getWindow(), decor);
        if (controller != null) {
            controller.setSystemBarsBehavior(
                WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            );
            controller.hide(WindowInsetsCompat.Type.systemBars());
        }
    }
}
