package io.github.cyan_g.gm_notes;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.view.View;
import android.webkit.WebView;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;

/** What the web page can't see: the system's font size setting (the page scales its own text by it), how far the
 * camera's cutout reaches into the page on each side (the page keeps its content clear of it), and a new version:
 * its APK downloaded into the app's cache, checked, and handed to Android's installer (android/update.ts). And work
 * the page has going is kept running when the app leaves the screen (WorkService, android/backgroundWork.ts). */
@CapacitorPlugin(name = "System")
public class SystemPlugin extends Plugin {
    @PluginMethod
    public void fontScale(PluginCall call) {
        JSObject r = new JSObject();
        r.put("scale", (double) getContext().getResources().getConfiguration().fontScale);
        call.resolve(r);
    }

    /** The cutout beyond the page's margins (MainActivity gives margins only for system bars that show), in CSS px. */
    @PluginMethod
    public void cutout(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            View root = getActivity().getWindow().getDecorView();
            WindowInsetsCompat w = ViewCompat.getRootWindowInsets(root);
            float d = getContext().getResources().getDisplayMetrics().density;
            JSObject r = new JSObject();
            Insets c = w == null ? Insets.NONE : w.getInsets(WindowInsetsCompat.Type.displayCutout());
            Insets b = w == null ? Insets.NONE : w.getInsets(WindowInsetsCompat.Type.systemBars());
            r.put("left", Math.max(0, c.left - b.left) / d);
            r.put("right", Math.max(0, c.right - b.right) / d);
            call.resolve(r);
        });
    }

    /** Work is going (`text`, `done` of `total`): WorkService keeps the app running until doneWorking, with a
     * notification saying so; the page's renderer keeps its priority when the app isn't on screen. The first time,
     * Android 13+ asks to allow notifications (declined: the work still runs, the notification doesn't show). */
    @PluginMethod
    public void keepWorking(PluginCall call) {
        askNotificationsOnce();
        WorkService.show(getContext(), call.getString("text", ""), call.getInt("done", 0), call.getInt("total", 0));
        rendererKept(true);
        call.resolve();
    }

    /** The work is over: the notification goes and Android may pause the app again when it's not on screen. */
    @PluginMethod
    public void doneWorking(PluginCall call) {
        WorkService.stop(getContext());
        rendererKept(false);
        call.resolve();
    }

    /** A hidden WebView's page runs at a lower priority, which Android freezes with the app; while work runs it keeps the
     * app's priority (the foreground service's). */
    private void rendererKept(boolean keep) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        getActivity().runOnUiThread(() -> {
            WebView w = getBridge().getWebView();
            if (w != null) w.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, !keep);
        });
    }

    private void askNotificationsOnce() {
        if (Build.VERSION.SDK_INT < 33) return;
        if (ContextCompat.checkSelfPermission(getContext(), Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED) return;
        SharedPreferences prefs = getContext().getSharedPreferences("gm-notes", Context.MODE_PRIVATE);
        if (prefs.getBoolean("askedNotifications", false)) return;
        prefs.edit().putBoolean("askedNotifications", true).apply();
        getActivity().runOnUiThread(() -> ActivityCompat.requestPermissions(getActivity(), new String[] { Manifest.permission.POST_NOTIFICATIONS }, 47121));
    }

    /** Where a downloaded new version waits for the installer (the cache: Android may clear it, nothing is lost). */
    private File updateFile() { return new File(new File(getContext().getCacheDir(), "update"), "GM-Notes.apk"); }

    /** An APK left over from an update that has been installed since is deleted when the app starts; one still newer
     * than this app stays (Android may have restarted the app while the user allowed it to install updates). */
    @Override
    public void load() {
        File f = updateFile();
        if (!f.exists()) return;
        try {
            PackageManager pm = getContext().getPackageManager();
            PackageInfo apk = pm.getPackageArchiveInfo(f.getPath(), 0);
            PackageInfo mine = pm.getPackageInfo(getContext().getPackageName(), 0);
            if (apk != null && apk.getLongVersionCode() > mine.getLongVersionCode()) return;
        } catch (Exception e) { /* unreadable: deleted */ }
        f.delete();
    }

    /** Downloads a new version's APK ({ url, size }), telling "updateProgress" { percent } on the way, and checks it
     * before resolving: complete, this app, newer than the one installed, and signed with the same key (Android
     * refuses an update signed differently, with only "App not installed" to say why). */
    @PluginMethod
    public void downloadUpdate(PluginCall call) {
        String url = call.getString("url", "");
        long size = (long) (double) call.getDouble("size", 0.0);
        if (!url.startsWith("https://")) { call.reject("The download's address isn't an https address."); return; }
        new Thread(() -> {
            File f = updateFile();
            f.getParentFile().mkdirs();
            f.delete();
            try {
                HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
                c.setConnectTimeout(20000);
                c.setReadTimeout(30000);
                long total = size, done = 0;
                int shown = -1;
                try {
                    int status = c.getResponseCode();
                    if (status != 200) { call.reject("GitHub answered " + status + "."); return; }
                    if (total <= 0) total = c.getContentLengthLong();
                    try (InputStream in = c.getInputStream(); OutputStream out = new FileOutputStream(f)) {
                        byte[] buf = new byte[65536];
                        for (int n; (n = in.read(buf)) > 0; ) {
                            out.write(buf, 0, n);
                            done += n;
                            int percent = total > 0 ? (int) (100 * done / total) : 0;
                            if (percent != shown) {
                                shown = percent;
                                JSObject p = new JSObject();
                                p.put("percent", percent);
                                notifyListeners("updateProgress", p);
                            }
                        }
                    }
                } finally { c.disconnect(); }
                if (total > 0 && done != total) { f.delete(); call.reject("The download stopped early (" + done + " of " + total + " bytes). Try again."); return; }
                String wrong = checkApk(f);
                if (wrong != null) { f.delete(); call.reject(wrong); return; }
                call.resolve();
            } catch (Exception e) {
                f.delete();
                call.reject("The download failed: " + e.getMessage());
            }
        }).start();
    }

    /** What's wrong with a downloaded APK for updating this app, or null if nothing is. */
    private String checkApk(File f) throws PackageManager.NameNotFoundException {
        PackageManager pm = getContext().getPackageManager();
        PackageInfo apk = pm.getPackageArchiveInfo(f.getPath(), PackageManager.GET_SIGNING_CERTIFICATES);
        if (apk == null) return "The download is damaged. Try again.";
        PackageInfo mine = pm.getPackageInfo(getContext().getPackageName(), PackageManager.GET_SIGNING_CERTIFICATES);
        if (!getContext().getPackageName().equals(apk.packageName)) return "The download isn't GM Notes.";
        if (apk.getLongVersionCode() <= mine.getLongVersionCode()) return "The download isn't newer than this GM Notes.";
        if (apk.signingInfo != null && mine.signingInfo != null && !signers(apk).equals(signers(mine)))
            return "This GM Notes wasn't installed from a GitHub release (it's signed differently), so Android won't update it. Back up your worlds, uninstall it and install the download from GitHub.";
        return null;
    }

    private static Set<String> signers(PackageInfo p) {
        Set<String> s = new HashSet<>();
        for (Signature sig : p.signingInfo.getApkContentsSigners()) s.add(Arrays.toString(sig.toByteArray()));
        return s;
    }

    /** Opens Android's installer on the downloaded APK. If GM Notes may not install apps yet, opens the setting that
     * allows it instead and resolves { asked: true }: the page tries again when the app comes back. */
    @PluginMethod
    public void installUpdate(PluginCall call) {
        File f = updateFile();
        if (!f.exists()) { call.reject("The download is gone (Android may have cleared it). Download it again."); return; }
        JSObject r = new JSObject();
        if (!getContext().getPackageManager().canRequestPackageInstalls()) {
            getActivity().startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getContext().getPackageName())));
            r.put("asked", true);
            call.resolve(r);
            return;
        }
        Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", f);
        Intent i = new Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/vnd.android.package-archive")
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        getActivity().startActivity(i);
        r.put("asked", false);
        call.resolve(r);
    }

    /** Whether GM Notes may install apps (the setting installUpdate opens). */
    @PluginMethod
    public void canInstall(PluginCall call) {
        JSObject r = new JSObject();
        r.put("value", getContext().getPackageManager().canRequestPackageInstalls());
        call.resolve(r);
    }
}
