package io.github.cyan_g.gm_notes;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;

/**
 * Keeps the app running while work it has started is still going (a sync catching up, a world or its pictures being
 * copied, a publish taken in, an update downloading), so switching apps or turning the screen off doesn't stop it
 * half-way: Android freezes an app soon after it leaves the screen unless a foreground service with a notification
 * says it's busy. The notification says what's running, with its progress, and goes when the work is done; nothing new
 * starts in the background (the page starts and stops this through SystemPlugin.keepWorking / doneWorking). While it
 * runs, the CPU and the Wi-Fi stay awake with the screen off.
 */
public class WorkService extends Service {
    static final String CHANNEL = "work";
    static final int ID = 47120;
    static final String TEXT = "text", DONE = "done", TOTAL = "total";

    private PowerManager.WakeLock cpu;
    private WifiManager.WifiLock wifi;

    /** The running service (none: not running); its notification is updated in place, since starting a foreground
     * service again isn't allowed once the app is in the background. */
    private static volatile WorkService running;

    /** Starts the service, or updates its notification: `text` what's running, `done` of `total` (total 0: no count). */
    static void show(Context c, String text, int done, int total) {
        WorkService s = running;
        if (s != null) { s.update(text, done, total); return; }
        Intent i = new Intent(c, WorkService.class).putExtra(TEXT, text).putExtra(DONE, done).putExtra(TOTAL, total);
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) c.startForegroundService(i); else c.startService(i);
        } catch (Exception e) { /* not allowed now (the app is already in the background): the work goes on as before */ }
    }

    static void stop(Context c) { running = null; c.stopService(new Intent(c, WorkService.class)); }

    private void update(String text, int done, int total) {
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        try { nm.notify(ID, notification(text == null || text.isEmpty() ? "Working…" : text, done, total)); } catch (Exception e) { /* no permission: hidden */ }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String text = intent == null ? null : intent.getStringExtra(TEXT);
        int done = intent == null ? 0 : intent.getIntExtra(DONE, 0), total = intent == null ? 0 : intent.getIntExtra(TOTAL, 0);
        Notification n = notification(text == null || text.isEmpty() ? "Working…" : text, done, total);
        try {
            ServiceCompat.startForeground(this, ID, n, Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q ? ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC : 0);
        } catch (Exception e) { stopSelf(); return START_NOT_STICKY; }
        running = this;
        hold();
        // killed with the app: not restarted on its own (the page starts it again when there's work)
        return START_NOT_STICKY;
    }

    private Notification notification(String text, int done, int total) {
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && nm.getNotificationChannel(CHANNEL) == null) {
            NotificationChannel ch = new NotificationChannel(CHANNEL, "Syncing and downloads", NotificationManager.IMPORTANCE_LOW);
            ch.setDescription("Shown while GM Notes finishes a sync or a download in the background");
            ch.setShowBadge(false);
            nm.createNotificationChannel(ch);
        }
        Intent open = new Intent(this, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
        PendingIntent tap = PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        NotificationCompat.Builder b = new NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle("GM Notes")
            .setContentText(text)
            .setContentIntent(tap)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setCategory(NotificationCompat.CATEGORY_PROGRESS)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE);
        if (total > 0) b.setProgress(total, Math.min(done, total), false); else b.setProgress(0, 0, true);
        return b.build();
    }

    /** The CPU and the Wi-Fi stay awake while the work runs (with the screen off they'd sleep in a while); 30 minutes at
     * most, the service ends sooner when the work is done. */
    private void hold() {
        if (cpu == null) {
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            cpu = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "GMNotes:work");
            cpu.setReferenceCounted(false);
        }
        cpu.acquire(30 * 60 * 1000L);
        if (wifi == null) {
            WifiManager wm = (WifiManager) getApplicationContext().getSystemService(Context.WIFI_SERVICE);
            if (wm != null) {
                wifi = wm.createWifiLock(Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q ? WifiManager.WIFI_MODE_FULL_LOW_LATENCY : WifiManager.WIFI_MODE_FULL_HIGH_PERF, "GMNotes:work");
                wifi.setReferenceCounted(false);
            }
        }
        if (wifi != null && !wifi.isHeld()) wifi.acquire();
    }

    @Override
    public void onDestroy() {
        running = null;
        if (cpu != null && cpu.isHeld()) cpu.release();
        if (wifi != null && wifi.isHeld()) wifi.release();
        super.onDestroy();
    }

    /** Android 15 ends a data-sync service after 6 hours in a day: the work is let go (Android may pause the app). */
    @Override
    public void onTimeout(int startId, int fgsType) { stopSelf(); }

    @Override
    public IBinder onBind(Intent intent) { return null; }
}
