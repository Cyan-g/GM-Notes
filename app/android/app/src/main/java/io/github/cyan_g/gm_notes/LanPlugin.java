package io.github.cyan_g.gm_notes;

import android.content.Context;
import android.net.ConnectivityManager;
import android.net.LinkAddress;
import android.net.LinkProperties;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.wifi.WifiManager;
import android.util.Base64;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.json.JSONObject;

/**
 * The phone's side of the local network, for what the web page can't do: plain HTTP to another device on the Wi-Fi
 * (the page's own origin is https, which may not call http), a server-sent event stream kept open, and the UDP
 * broadcast that finds a GM's session or a computer pairing. The phone only ever connects out; it runs no server.
 * What goes to the home network goes over the Wi-Fi (or Ethernet) itself: Android may send ordinary connections over
 * mobile data when it rates the Wi-Fi as weak, and from there the computer on the Wi-Fi can't be reached.
 */
@CapacitorPlugin(name = "Lan")
public class LanPlugin extends Plugin {
    private final Map<String, HttpURLConnection> streams = new ConcurrentHashMap<>();
    /** Whether the phone was on a local network at the last look (for the "network" event, sent when that changes). */
    private Boolean wasLocal = null;

    /** Tell the page when the phone joins or leaves a local network: device sync tries again on joining one. */
    @Override
    public void load() {
        try {
            ConnectivityManager cm = (ConnectivityManager) getContext().getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm == null) return;
            wasLocal = isLocal();
            cm.registerDefaultNetworkCallback(new ConnectivityManager.NetworkCallback() {
                @Override public void onAvailable(Network n) { changed(); }
                @Override public void onLost(Network n) { changed(); }
                @Override public void onCapabilitiesChanged(Network n, NetworkCapabilities nc) { changed(); }
            });
        } catch (Exception e) { /* no service: the page asks network() when it needs to */ }
    }
    private void changed() {
        boolean now = isLocal();
        if (wasLocal != null && wasLocal == now) return;
        wasLocal = now;
        JSObject m = new JSObject();
        m.put("local", now);
        notifyListeners("network", m);
    }
    /** On a local network: a Wi-Fi or Ethernet, or a VPN (Tailscale reaches a computer at home from anywhere). */
    private boolean isLocal() {
        if (localNetwork() != null) return true;
        try {
            ConnectivityManager cm = (ConnectivityManager) getContext().getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm == null) return true;
            for (Network n : cm.getAllNetworks()) {
                NetworkCapabilities nc = cm.getNetworkCapabilities(n);
                if (nc != null && nc.hasTransport(NetworkCapabilities.TRANSPORT_VPN)) return true;
            }
            return false;
        } catch (Exception e) { return true; } // can't tell: as if it were, so sync isn't stopped for nothing
    }

    /** { local }: whether the phone is on a local network now (Wi-Fi, Ethernet or a VPN), not mobile data alone. */
    @PluginMethod
    public void network(PluginCall call) {
        JSObject r = new JSObject();
        r.put("local", isLocal());
        call.resolve(r);
    }

    /** One HTTP request: { host, port, path, method?, headers?, body? (base64), timeout? (ms) } → { status, body (base64) }. */
    @PluginMethod
    public void request(final PluginCall call) {
        new Thread(() -> {
            HttpURLConnection c = null;
            try {
                c = open(call.getString("host"), call.getInt("port", 80), call.getString("path", "/"), call.getObject("headers"));
                c.setRequestMethod(call.getString("method", "GET"));
                c.setConnectTimeout(call.getInt("timeout", 8000));
                c.setReadTimeout(call.getInt("timeout", 8000));
                String body = call.getString("body");
                if (body != null) {
                    byte[] bytes = Base64.decode(body, Base64.DEFAULT);
                    c.setDoOutput(true);
                    c.setFixedLengthStreamingMode(bytes.length);
                    try (OutputStream o = c.getOutputStream()) { o.write(bytes); }
                }
                int status = c.getResponseCode();
                InputStream in = status >= 400 ? c.getErrorStream() : c.getInputStream();
                ByteArrayOutputStream all = new ByteArrayOutputStream();
                if (in != null) {
                    byte[] buf = new byte[16384];
                    int n;
                    while ((n = in.read(buf)) > 0) all.write(buf, 0, n);
                    in.close();
                }
                JSObject r = new JSObject();
                r.put("status", status);
                r.put("body", Base64.encodeToString(all.toByteArray(), Base64.NO_WRAP));
                call.resolve(r);
            } catch (Exception e) {
                call.reject(e.getMessage() == null ? e.toString() : e.getMessage());
            } finally {
                if (c != null) c.disconnect();
            }
        }).start();
    }

    /** Open an event stream: { id, host, port, path, headers? }. Events come as "stream" { id, event, data }; the end as "streamClosed" { id, status?, reason? (the refusal's text), error? }. */
    @PluginMethod
    public void openStream(final PluginCall call) {
        final String id = call.getString("id", "");
        call.resolve();
        new Thread(() -> {
            HttpURLConnection c = null;
            JSObject end = new JSObject();
            end.put("id", id);
            try {
                c = open(call.getString("host"), call.getInt("port", 80), call.getString("path", "/"), call.getObject("headers"));
                c.setConnectTimeout(8000);
                // the GM's app sends a ping every 25 s: silence for longer than that is a dead connection
                c.setReadTimeout(70000);
                streams.put(id, c);
                int status = c.getResponseCode();
                end.put("status", status);
                if (status == 200) {
                    JSObject open = new JSObject();
                    open.put("id", id);
                    notifyListeners("streamOpen", open);
                    try (BufferedReader r = new BufferedReader(new InputStreamReader(c.getInputStream(), StandardCharsets.UTF_8))) {
                        String ev = "", data = "", line;
                        while ((line = r.readLine()) != null) {
                            if (line.isEmpty()) {
                                if (!ev.isEmpty() || !data.isEmpty()) {
                                    JSObject m = new JSObject();
                                    m.put("id", id); m.put("event", ev); m.put("data", data);
                                    notifyListeners("stream", m);
                                }
                                ev = ""; data = "";
                            } else if (line.startsWith("event: ")) ev = line.substring(7);
                            else if (line.startsWith("data: ")) data = line.substring(6);
                        }
                    }
                } else {
                    // refused: the computer's reason ({ error } in JSON), so the phone can say why
                    InputStream es = c.getErrorStream();
                    if (es != null) try (BufferedReader r = new BufferedReader(new InputStreamReader(es, StandardCharsets.UTF_8))) {
                        StringBuilder b = new StringBuilder(); String line;
                        while ((line = r.readLine()) != null && b.length() < 2000) b.append(line);
                        try { end.put("reason", new JSObject(b.toString()).getString("error")); } catch (Exception ignored) { /* not JSON */ }
                    }
                }
            } catch (Exception e) {
                end.put("error", e.getMessage() == null ? e.toString() : e.getMessage());
            } finally {
                streams.remove(id);
                if (c != null) c.disconnect();
                notifyListeners("streamClosed", end);
            }
        }).start();
    }

    @PluginMethod
    public void closeStream(PluginCall call) {
        HttpURLConnection c = streams.remove(call.getString("id", ""));
        if (c != null) c.disconnect();
        call.resolve();
    }

    /**
     * Ask the local networks: { hello, port, ms? } sends `hello` as a UDP broadcast to `port` and collects the JSON answers
     * for `ms` → { found: [{ host, reply }] } (`reply` is the answer's JSON text).
     */
    @PluginMethod
    public void discover(final PluginCall call) {
        new Thread(() -> {
            WifiManager.MulticastLock lock = null;
            DatagramSocket sock = null;
            try {
                WifiManager wifi = (WifiManager) getContext().getApplicationContext().getSystemService(Context.WIFI_SERVICE);
                if (wifi != null) { lock = wifi.createMulticastLock("gm-notes"); lock.setReferenceCounted(false); lock.acquire(); }
                final String hello = call.getString("hello", "");
                final int port = call.getInt("port", 47100);
                final int ms = call.getInt("ms", 1500);
                sock = new DatagramSocket();
                Network local = localNetwork();
                if (local != null) { try { local.bindSocket(sock); } catch (Exception e) { /* the default network */ } }
                sock.setBroadcast(true);
                sock.setSoTimeout(200);
                byte[] msg = hello.getBytes(StandardCharsets.UTF_8);
                List<InetAddress> targets = new ArrayList<>();
                targets.add(InetAddress.getByName("255.255.255.255"));
                for (NetworkInterface ni : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                    if (!ni.isUp() || ni.isLoopback()) continue;
                    for (InterfaceAddress ia : ni.getInterfaceAddresses()) if (ia.getBroadcast() != null) targets.add(ia.getBroadcast());
                }
                long end = System.currentTimeMillis() + ms, nextAsk = 0;
                JSArray found = new JSArray();
                List<String> seen = new ArrayList<>();
                byte[] buf = new byte[4096];
                while (System.currentTimeMillis() < end) {
                    if (System.currentTimeMillis() >= nextAsk) {
                        for (InetAddress t : targets) { try { sock.send(new DatagramPacket(msg, msg.length, t, port)); } catch (Exception ignored) { } }
                        nextAsk = System.currentTimeMillis() + ms / 3;
                    }
                    try {
                        DatagramPacket p = new DatagramPacket(buf, buf.length);
                        sock.receive(p);
                        String reply = new String(p.getData(), 0, p.getLength(), StandardCharsets.UTF_8);
                        String key = p.getAddress().getHostAddress() + "|" + reply;
                        if (seen.contains(key)) continue;
                        seen.add(key);
                        JSObject f = new JSObject();
                        f.put("host", p.getAddress().getHostAddress());
                        f.put("reply", reply);
                        found.put(f);
                    } catch (java.net.SocketTimeoutException ignored) { }
                }
                JSObject r = new JSObject();
                r.put("found", found);
                call.resolve(r);
            } catch (Exception e) {
                call.reject(e.getMessage() == null ? e.toString() : e.getMessage());
            } finally {
                if (sock != null) sock.close();
                if (lock != null && lock.isHeld()) lock.release();
            }
        }).start();
    }

    /** The Wi-Fi (or Ethernet) network, not a VPN on it; null when there is none (then the phone's default network). */
    private Network localNetwork() {
        try {
            ConnectivityManager cm = (ConnectivityManager) getContext().getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm == null) return null;
            for (Network n : cm.getAllNetworks()) {
                NetworkCapabilities nc = cm.getNetworkCapabilities(n);
                if (nc == null || nc.hasTransport(NetworkCapabilities.TRANSPORT_VPN)) continue;
                if (nc.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) || nc.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)) return n;
            }
        } catch (Exception e) { /* no permission or no service: the default network */ }
        return null;
    }

    /** Whether a VPN is on (then a home address may be meant for the VPN, not the Wi-Fi the phone is on). */
    private boolean vpnOn() {
        try {
            ConnectivityManager cm = (ConnectivityManager) getContext().getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm == null) return false;
            for (Network n : cm.getAllNetworks()) {
                NetworkCapabilities nc = cm.getNetworkCapabilities(n);
                if (nc != null && nc.hasTransport(NetworkCapabilities.TRANSPORT_VPN)) return true;
            }
        } catch (Exception e) { /* no service: as without one */ }
        return false;
    }

    /** Whether an address is inside one of a network's own subnets (as its addresses and prefix lengths say). */
    private boolean onNetwork(Network n, InetAddress at) {
        try {
            ConnectivityManager cm = (ConnectivityManager) getContext().getSystemService(Context.CONNECTIVITY_SERVICE);
            LinkProperties lp = cm == null ? null : cm.getLinkProperties(n);
            if (lp == null) return true; // nothing known: the Wi-Fi, as before
            byte[] target = at.getAddress();
            for (LinkAddress la : lp.getLinkAddresses()) {
                byte[] own = la.getAddress().getAddress();
                if (own.length != target.length) continue;
                int bits = la.getPrefixLength(), i = 0;
                boolean same = true;
                for (; bits >= 8 && i < own.length; bits -= 8, i++) if (own[i] != target[i]) { same = false; break; }
                if (same && bits > 0 && i < own.length) { int mask = (0xff << (8 - bits)) & 0xff; same = (own[i] & mask) == (target[i] & mask); }
                if (same) return true;
            }
            return false;
        } catch (Exception e) { return true; }
    }

    private HttpURLConnection open(String host, int port, String path, JSObject headers) throws Exception {
        if (host == null || host.isEmpty()) throw new Exception("No address");
        URL url = new URL("http", host, port, path.startsWith("/") ? path : "/" + path);
        // a home-network address (192.168.x, 10.x …) over the Wi-Fi; with a VPN on, only one inside the Wi-Fi's own subnet
        // (a VPN home from another Wi-Fi carries the home's 192.168.x too, and goes the phone's usual way)
        InetAddress at = InetAddress.getByName(host);
        Network wifi = at.isSiteLocalAddress() || at.isLinkLocalAddress() ? localNetwork() : null;
        Network local = wifi != null && (!vpnOn() || onNetwork(wifi, at)) ? wifi : null;
        HttpURLConnection c = (HttpURLConnection) (local != null ? local.openConnection(url) : url.openConnection());
        c.setUseCaches(false);
        c.setInstanceFollowRedirects(false); // a device on the network can't send the stamped request on somewhere else
        if (headers != null) {
            Iterator<String> keys = headers.keys();
            while (keys.hasNext()) { String k = keys.next(); c.setRequestProperty(k, headers.getString(k)); }
        }
        return c;
    }
}
