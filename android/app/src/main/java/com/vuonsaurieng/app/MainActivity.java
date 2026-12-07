package com.vuonsaurieng.app;

import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Bundle;
import androidx.core.content.ContextCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(NtfyPushPlugin.class);
        super.onCreate(savedInstanceState);

        SharedPreferences prefs =
                getSharedPreferences(NtfyPushService.PREFS_NAME, MODE_PRIVATE);
        boolean enabled = prefs.getBoolean(NtfyPushService.KEY_ENABLED, false);
        String topic = NtfyPushService.sanitizeTopic(
                prefs.getString(NtfyPushService.KEY_TOPIC, ""));
        if (enabled && !topic.isEmpty()) {
            try {
                ContextCompat.startForegroundService(
                        this, new Intent(this, NtfyPushService.class));
            } catch (Exception ignored) {
            }
        }
    }
}
