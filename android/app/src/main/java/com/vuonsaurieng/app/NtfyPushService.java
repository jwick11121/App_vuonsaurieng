package com.vuonsaurieng.app;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.net.Uri;
import android.os.Build;
import android.os.IBinder;
import android.os.SystemClock;
import androidx.core.app.NotificationCompat;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.atomic.AtomicBoolean;
import org.json.JSONObject;

public class NtfyPushService extends Service {

    public static final String PREFS_NAME = "vuon_ntfy_prefs";
    public static final String KEY_TOPIC = "topic";
    public static final String KEY_SERVER_URL = "serverUrl";
    public static final String KEY_ENABLED = "enabled";
    public static final String KEY_LAST_ID = "lastId";
    public static final String KEY_LAST_MSG_AT = "lastMessageAt";
    public static final String KEY_LAST_ERROR = "lastError";
    public static final String DEFAULT_SERVER_URL = "https://ntfy.sh";

    private static final String SERVICE_CHANNEL_ID = "ntfy_service_channel";
    private static final String ALERT_CHANNEL_ID = "ntfy_push_alerts_v2";
    private static final String LEGACY_ALERT_CHANNEL_ID = "ntfy_push_alerts";
    private static final int SERVICE_NOTIFICATION_ID = 1100;

    public static volatile boolean isServiceRunning = false;

    private final AtomicBoolean workerShouldRun = new AtomicBoolean(false);
    private Thread workerThread;
    private volatile HttpURLConnection activeConn;
    private String activeTopic = "";
    private String activeServer = DEFAULT_SERVER_URL;

    @Override
    public void onCreate() {
        super.onCreate();
        createNotificationChannels();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        boolean enabled = prefs.getBoolean(KEY_ENABLED, false);
        String topic = sanitizeTopic(prefs.getString(KEY_TOPIC, ""));
        String serverUrl = sanitizeServerUrl(prefs.getString(KEY_SERVER_URL, DEFAULT_SERVER_URL));

        if (!enabled || topic.isEmpty()) {
            stopWorker();
            isServiceRunning = false;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                stopForeground(STOP_FOREGROUND_REMOVE);
            } else {
                stopForeground(true);
            }
            stopSelf();
            return START_NOT_STICKY;
        }

        startAsForeground(buildServiceNotification(topic));
        isServiceRunning = true;

        if (workerThread != null
                && workerThread.isAlive()
                && topic.equals(activeTopic)
                && serverUrl.equals(activeServer)) {
            return START_STICKY;
        }

        startWorker(serverUrl, topic);
        return START_STICKY;
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        boolean enabled = prefs.getBoolean(KEY_ENABLED, false);
        String topic = sanitizeTopic(prefs.getString(KEY_TOPIC, ""));
        if (enabled && !topic.isEmpty()) {
            scheduleRestart(getApplicationContext());
        }
        super.onTaskRemoved(rootIntent);
    }

    @Override
    public void onDestroy() {
        isServiceRunning = false;
        stopWorker();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    public static void scheduleRestart(Context context) {
        try {
            Intent restartIntent = new Intent(context, BootReceiver.class);
            restartIntent.setAction(BootReceiver.ACTION_RESTART_NTFY);
            PendingIntent pi = PendingIntent.getBroadcast(
                    context,
                    2025,
                    restartIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
            if (am != null) {
                am.set(
                        AlarmManager.ELAPSED_REALTIME_WAKEUP,
                        SystemClock.elapsedRealtime() + 1500,
                        pi);
            }
        } catch (Exception ignored) {
        }
    }

    private void startAsForeground(Notification notification) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startForeground(
                    SERVICE_NOTIFICATION_ID,
                    notification,
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_REMOTE_MESSAGING);
        } else {
            startForeground(SERVICE_NOTIFICATION_ID, notification);
        }
    }

    private void startWorker(String serverUrl, String topic) {
        stopWorker();
        activeServer = serverUrl;
        activeTopic = topic;
        workerShouldRun.set(true);

        workerThread = new Thread(
                () -> listenLoop(serverUrl, topic),
                "NtfyPushWorker-" + topic);
        workerThread.setDaemon(true);
        workerThread.start();
    }

    private void stopWorker() {
        workerShouldRun.set(false);
        HttpURLConnection conn = activeConn;
        activeConn = null;
        if (conn != null) {
            try {
                conn.disconnect();
            } catch (Exception ignored) {
            }
        }
        if (workerThread != null) {
            workerThread.interrupt();
            workerThread = null;
        }
    }

    private void listenLoop(String serverUrl, String topic) {
        long backoffMs = 3000L;
        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);

        while (workerShouldRun.get()) {
            HttpURLConnection conn = null;
            try {
                String encodedTopic = URLEncoder.encode(topic, StandardCharsets.UTF_8.name())
                        .replace("+", "%20");
                String lastId = prefs.getString(KEY_LAST_ID, "");
                StringBuilder urlBuilder = new StringBuilder(serverUrl)
                        .append("/")
                        .append(encodedTopic)
                        .append("/json");
                if (lastId != null && !lastId.isEmpty()) {
                    urlBuilder.append("?since=").append(URLEncoder.encode(lastId, StandardCharsets.UTF_8.name()));
                }

                URL url = new URL(urlBuilder.toString());
                conn = (HttpURLConnection) url.openConnection();
                conn.setRequestMethod("GET");
                conn.setConnectTimeout(15000);
                conn.setReadTimeout(75000);
                conn.setRequestProperty("Accept", "application/x-ndjson, application/json");
                activeConn = conn;

                int code = conn.getResponseCode();
                if (code < 200 || code >= 300) {
                    prefs.edit().putString(KEY_LAST_ERROR, "ntfy HTTP " + code).apply();
                    throw new IllegalStateException("HTTP " + code);
                }

                prefs.edit().putString(KEY_LAST_ERROR, "").apply();

                try (BufferedReader reader = new BufferedReader(
                        new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8))) {
                    String line;
                    while (workerShouldRun.get() && (line = reader.readLine()) != null) {
                        if (line.trim().isEmpty()) {
                            continue;
                        }
                        JSONObject json = new JSONObject(line);
                        String eventType = json.optString("event", "");
                        if ("open".equals(eventType) || "keepalive".equals(eventType)) {
                            backoffMs = 3000L;
                            continue;
                        }
                        if (!"message".equals(eventType)) {
                            continue;
                        }

                        backoffMs = 3000L;
                        String id = json.optString("id", "");
                        String prevId = prefs.getString(KEY_LAST_ID, "");
                        if (!id.isEmpty() && id.equals(prevId)) {
                            continue;
                        }

                        String title = json.optString("title", "").trim();
                        if (title.isEmpty()) {
                            title = "Vườn Sầu Riêng";
                        }
                        String message = json.optString("message", "").trim();
                        if (message.isEmpty()) {
                            continue;
                        }

                        prefs.edit()
                                .putString(KEY_LAST_ID, id)
                                .putLong(KEY_LAST_MSG_AT, System.currentTimeMillis())
                                .putString(KEY_LAST_ERROR, "")
                                .apply();

                        showPushNotification(id, title, message);
                    }
                }
            } catch (Exception e) {
                if (!workerShouldRun.get()) {
                    break;
                }
                prefs.edit()
                        .putString(
                                KEY_LAST_ERROR,
                                e.getMessage() != null ? e.getMessage() : "Mất kết nối ntfy")
                        .apply();
            } finally {
                activeConn = null;
                if (conn != null) {
                    try {
                        conn.disconnect();
                    } catch (Exception ignored) {
                    }
                }
            }

            if (!workerShouldRun.get()) {
                break;
            }
            try {
                Thread.sleep(backoffMs);
            } catch (InterruptedException ie) {
                if (!workerShouldRun.get()) {
                    break;
                }
            }
            backoffMs = Math.min(backoffMs * 2L, 30000L);
        }
    }

    private void showPushNotification(String eventId, String title, String message) {
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) {
            return;
        }

        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent contentIntent = PendingIntent.getActivity(
                this,
                3001,
                openIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        int notifId = eventId != null && !eventId.isEmpty()
                ? 3000 + (Math.abs(eventId.hashCode()) % 1000000)
                : (int) (3000 + (System.currentTimeMillis() % 1000000));

        Uri soundUri = getAlertSoundUri();
        Notification notification = new NotificationCompat.Builder(this, ALERT_CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_stat_durian)
                .setColor(0xFF235337)
                .setContentTitle(title)
                .setContentText(message)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(message))
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setCategory(NotificationCompat.CATEGORY_MESSAGE)
                .setSound(soundUri)
                .setDefaults(NotificationCompat.DEFAULT_VIBRATE | NotificationCompat.DEFAULT_LIGHTS)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setAutoCancel(true)
                .setContentIntent(contentIntent)
                .build();

        nm.notify(notifId, notification);
    }

    private Uri getAlertSoundUri() {
        return Uri.parse(
                ContentResolver.SCHEME_ANDROID_RESOURCE
                        + "://"
                        + getPackageName()
                        + "/"
                        + R.raw.alert_chime);
    }

    private Notification buildServiceNotification(String topic) {
        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent contentIntent = PendingIntent.getActivity(
                this,
                1101,
                openIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        return new NotificationCompat.Builder(this, SERVICE_CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_stat_durian)
                .setColor(0xFF235337)
                .setContentTitle("Vườn Sầu Riêng")
                .setContentText("Đang lắng nghe cảnh báo ntfy (" + topic + ")")
                .setPriority(NotificationCompat.PRIORITY_MIN)
                .setOngoing(true)
                .setSilent(true)
                .setContentIntent(contentIntent)
                .build();
    }

    private void createNotificationChannels() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            return;
        }
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) {
            return;
        }

        NotificationChannel serviceChannel = new NotificationChannel(
                SERVICE_CHANNEL_ID,
                "Dịch vụ nhận đẩy nền",
                NotificationManager.IMPORTANCE_MIN);
        serviceChannel.setDescription("Giữ kết nối nhận thông báo từ Raspberry Pi khi thoát app");
        serviceChannel.setShowBadge(false);
        nm.createNotificationChannel(serviceChannel);

        try {
            nm.deleteNotificationChannel(LEGACY_ALERT_CHANNEL_ID);
        } catch (Exception ignored) {
        }

        NotificationChannel alertChannel = new NotificationChannel(
                ALERT_CHANNEL_ID,
                "Cảnh báo đẩy từ Raspberry Pi",
                NotificationManager.IMPORTANCE_HIGH);
        alertChannel.setDescription("Thông báo mưa, gió giật và báo cáo sáng từ Raspberry Pi");
        alertChannel.enableVibration(true);
        alertChannel.enableLights(true);
        alertChannel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        AudioAttributes audioAttributes = new AudioAttributes.Builder()
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                .build();
        alertChannel.setSound(getAlertSoundUri(), audioAttributes);
        nm.createNotificationChannel(alertChannel);
    }

    public static String sanitizeTopic(String raw) {
        if (raw == null) {
            return "";
        }
        return raw.trim().replaceAll("[^a-zA-Z0-9._-]", "");
    }

    public static String sanitizeServerUrl(String raw) {
        if (raw == null || raw.trim().isEmpty()) {
            return DEFAULT_SERVER_URL;
        }
        String clean = raw.trim().replaceAll("/+$", "");
        if (clean.startsWith("https://") || clean.startsWith("http://")) {
            return clean;
        }
        return DEFAULT_SERVER_URL;
    }
}
