package com.vuonsaurieng.app;

import android.annotation.SuppressLint;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "NtfyPush")
public class NtfyPushPlugin extends Plugin {

    @PluginMethod
    public void configure(PluginCall call) {
        Context context = getContext();
        String topic = NtfyPushService.sanitizeTopic(call.getString("topic", ""));
        String serverUrl = NtfyPushService.sanitizeServerUrl(
                call.getString("serverUrl", NtfyPushService.DEFAULT_SERVER_URL));
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false)) && !topic.isEmpty();

        SharedPreferences prefs =
                context.getSharedPreferences(NtfyPushService.PREFS_NAME, Context.MODE_PRIVATE);
        String oldTopic = NtfyPushService.sanitizeTopic(
                prefs.getString(NtfyPushService.KEY_TOPIC, ""));
        SharedPreferences.Editor editor = prefs.edit()
                .putString(NtfyPushService.KEY_TOPIC, topic)
                .putString(NtfyPushService.KEY_SERVER_URL, serverUrl)
                .putBoolean(NtfyPushService.KEY_ENABLED, enabled);
        if (!topic.equals(oldTopic)) {
            editor.remove(NtfyPushService.KEY_LAST_ID)
                    .putString(NtfyPushService.KEY_LAST_ERROR, "");
        }
        editor.apply();

        Intent serviceIntent = new Intent(context, NtfyPushService.class);
        if (enabled) {
            try {
                ContextCompat.startForegroundService(context, serviceIntent);
            } catch (Exception e) {
                prefs.edit()
                        .putString(NtfyPushService.KEY_LAST_ERROR, e.getMessage())
                        .apply();
            }
        } else {
            context.stopService(serviceIntent);
        }

        call.resolve(buildStatusObject(context));
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        call.resolve(buildStatusObject(getContext()));
    }

    @SuppressLint("BatteryLife")
    @PluginMethod
    public void requestIgnoreBatteryOptimization(PluginCall call) {
        Context context = getContext();
        boolean launched = false;

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && getActivity() != null) {
            try {
                PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
                if (pm == null || !pm.isIgnoringBatteryOptimizations(context.getPackageName())) {
                    Intent intent = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
                    intent.setData(Uri.parse("package:" + context.getPackageName()));
                    getActivity().startActivity(intent);
                    launched = true;
                }
            } catch (Exception e) {
                try {
                    Intent fallback = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
                    getActivity().startActivity(fallback);
                    launched = true;
                } catch (Exception ignored) {
                }
            }
        }

        JSObject res = buildStatusObject(context);
        res.put("launched", launched);
        call.resolve(res);
    }

    private JSObject buildStatusObject(Context context) {
        SharedPreferences prefs =
                context.getSharedPreferences(NtfyPushService.PREFS_NAME, Context.MODE_PRIVATE);
        boolean ignoringBattery = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
            if (pm != null) {
                ignoringBattery = pm.isIgnoringBatteryOptimizations(context.getPackageName());
            }
        }

        JSObject out = new JSObject();
        out.put("topic", prefs.getString(NtfyPushService.KEY_TOPIC, ""));
        out.put("enabled", prefs.getBoolean(NtfyPushService.KEY_ENABLED, false));
        out.put("running", NtfyPushService.isServiceRunning);
        out.put("ignoringBattery", ignoringBattery);
        out.put("lastMessageAt", prefs.getLong(NtfyPushService.KEY_LAST_MSG_AT, 0L));
        out.put("lastError", prefs.getString(NtfyPushService.KEY_LAST_ERROR, ""));
        return out;
    }
}
