package com.vuonsaurieng.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import androidx.core.content.ContextCompat;

public class BootReceiver extends BroadcastReceiver {

    public static final String ACTION_RESTART_NTFY = "com.vuonsaurieng.app.RESTART_NTFY";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || context == null) {
            return;
        }
        String action = intent.getAction();
        if (!Intent.ACTION_BOOT_COMPLETED.equals(action)
                && !Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)
                && !ACTION_RESTART_NTFY.equals(action)) {
            return;
        }

        SharedPreferences prefs =
                context.getSharedPreferences(NtfyPushService.PREFS_NAME, Context.MODE_PRIVATE);
        boolean enabled = prefs.getBoolean(NtfyPushService.KEY_ENABLED, false);
        String topic = NtfyPushService.sanitizeTopic(
                prefs.getString(NtfyPushService.KEY_TOPIC, ""));

        if (enabled && !topic.isEmpty()) {
            Intent serviceIntent = new Intent(context, NtfyPushService.class);
            try {
                ContextCompat.startForegroundService(context, serviceIntent);
            } catch (Exception ignored) {
            }
        }
    }
}
