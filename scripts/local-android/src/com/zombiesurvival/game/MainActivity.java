package com.zombiesurvival.game;

import android.accounts.AccountManager;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.ActivityManager;
import android.app.Dialog;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.res.AssetFileDescriptor;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.Display;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

public class MainActivity extends Activity {

    private static final String UPDATE_CHANNEL_ID = "jeefat_updates";
    private static final int FILE_CHOOSER_REQ = 902;
    private static final int GOOGLE_PICK_REQ = 903;
    private static final int VOICE_PERM_REQ = 904;
    private WebView webView;
    private Dialog authDialog = null;
    private volatile boolean downloadCancelled = false;
    private volatile boolean downloadActive = false;
    private File pendingInstallApk = null;
    private ValueCallback<Uri[]> fileChooserCallback = null;
    private LanVoiceEngine lanVoice = null;
    private volatile String pendingJoinUrl = "";
    private volatile boolean pendingMicStart = false;

    private class AndroidBridge {
        @JavascriptInterface
        public void exitApp() {
            runOnUiThread(() -> finishAffinity());
        }

        @JavascriptInterface
        public void setTargetFps(final int fps) {
            runOnUiThread(() -> applyDisplayRefreshRate(fps));
        }

        @JavascriptInterface
        public void trimMemory() {
            runOnUiThread(() -> {
                try {
                    if (webView != null) webView.clearCache(false);
                } catch (Throwable ignored) {}
            });
            try { System.gc(); } catch (Throwable ignored) {}
        }

        @JavascriptInterface
        public String getMemoryInfo() {
            try {
                ActivityManager am = (ActivityManager) getSystemService(ACTIVITY_SERVICE);
                if (am != null) {
                    ActivityManager.MemoryInfo mi = new ActivityManager.MemoryInfo();
                    am.getMemoryInfo(mi);
                    long availMb = mi.availMem / (1024L * 1024L);
                    long totalMb = mi.totalMem / (1024L * 1024L);
                    return "{\"availMb\":" + availMb + ",\"totalMb\":" + totalMb + ",\"lowMem\":" + mi.lowMemory + "}";
                }
            } catch (Throwable ignored) {}
            return "";
        }

        @JavascriptInterface
        public String getAppVersion() {
            try {
                PackageInfo pi = getPackageManager().getPackageInfo(getPackageName(), 0);
                return pi.versionName != null ? pi.versionName : "1.7.9.9";
            } catch (Throwable e) {
                return "1.7.9.9";
            }
        }

        @JavascriptInterface
        public void startNativeAuth(final String provider) {
            if (provider == null) return;
            final String p = provider.trim().toLowerCase();
            runOnUiThread(() -> {
                if ("google".equals(p)) {
                    launchGoogleAccountPicker();
                } else if ("discord".equals(p)) {
                    openAuthBrowserDialog("discord", "https://discord.com/login", "تسجيل الدخول عبر Discord");
                } else if ("github".equals(p)) {
                    openAuthBrowserDialog("github", "https://github.com/login", "تسجيل الدخول عبر GitHub");
                } else {
                    emitNativeAuthResult(p, "", "", "", false, "مزود غير مدعوم");
                }
            });
        }

        @JavascriptInterface
        public boolean saveAccountBackup(final String key, final String json) {
            if (key == null || json == null) return false;
            String safeKey = key.replaceAll("[^a-zA-Z0-9_-]", "");
            if (safeKey.isEmpty()) return false;
            boolean ok = false;
            try {
                getSharedPreferences("jeefat_accounts", MODE_PRIVATE)
                        .edit().putString(safeKey, json).apply();
                ok = true;
            } catch (Throwable ignored) {}
            try {
                File dir = new File(getFilesDir(), "accounts");
                if (!dir.exists()) dir.mkdirs();
                FileOutputStream fos = new FileOutputStream(new File(dir, safeKey + ".json"));
                fos.write(json.getBytes(StandardCharsets.UTF_8));
                fos.close();
                ok = true;
            } catch (Throwable ignored) {}
            try {
                File docs = android.os.Environment.getExternalStoragePublicDirectory(
                        android.os.Environment.DIRECTORY_DOCUMENTS);
                File pubDir = new File(new File(docs, "JeefatAlQahl"), "accounts");
                if (!pubDir.exists()) pubDir.mkdirs();
                FileOutputStream fos = new FileOutputStream(new File(pubDir, safeKey + ".json"));
                fos.write(json.getBytes(StandardCharsets.UTF_8));
                fos.close();
                ok = true;
            } catch (Throwable ignored) {}
            return ok;
        }

        @JavascriptInterface
        public String loadAccountBackup(final String key) {
            if (key == null) return "";
            String safeKey = key.replaceAll("[^a-zA-Z0-9_-]", "");
            if (safeKey.isEmpty()) return "";
            String best = "";
            long bestXp = -1;
            long bestTs = -1;
            String[] candidates = new String[3];
            try {
                candidates[0] = getSharedPreferences("jeefat_accounts", MODE_PRIVATE).getString(safeKey, "");
            } catch (Throwable ignored) {}
            try {
                File f = new File(new File(getFilesDir(), "accounts"), safeKey + ".json");
                if (f.isFile()) candidates[1] = readStreamUtf8(new FileInputStream(f));
            } catch (Throwable ignored) {}
            try {
                File docs = android.os.Environment.getExternalStoragePublicDirectory(
                        android.os.Environment.DIRECTORY_DOCUMENTS);
                File f = new File(new File(new File(docs, "JeefatAlQahl"), "accounts"), safeKey + ".json");
                if (f.isFile()) candidates[2] = readStreamUtf8(new FileInputStream(f));
            } catch (Throwable ignored) {}
            for (String c : candidates) {
                if (c == null || !c.trim().startsWith("{")) continue;
                try {
                    JSONObject obj = new JSONObject(c);
                    JSONObject ach = obj.optJSONObject("achievements");
                    long xp = ach != null ? ach.optLong("xp", 0) : 0;
                    long ts = obj.optLong("updatedAt", 0);
                    if (best.isEmpty() || xp > bestXp || (xp == bestXp && ts > bestTs)) {
                        best = c;
                        bestXp = xp;
                        bestTs = ts;
                    }
                } catch (Throwable ignored) {}
            }
            return best;
        }

        @JavascriptInterface
        public String cloudSyncRequest(final String apiUrl, final String method,
                                       final String token, final String body) {
            if (apiUrl == null || !apiUrl.startsWith("https://api.github.com/")) return "";
            HttpURLConnection conn = null;
            try {
                URL url = new URL(apiUrl);
                conn = (HttpURLConnection) url.openConnection();
                String m = (method != null && !method.isEmpty()) ? method.toUpperCase() : "GET";
                try {
                    conn.setRequestMethod(m);
                } catch (Throwable patchErr) {
                    conn.setRequestMethod("POST");
                    conn.setRequestProperty("X-HTTP-Method-Override", m);
                }
                conn.setConnectTimeout(8000);
                conn.setReadTimeout(10000);
                conn.setRequestProperty("Accept", "application/vnd.github+json");
                conn.setRequestProperty("User-Agent", "JeefatAlQahl-Android/" + getAppVersion());
                if (token != null && !token.isEmpty()) {
                    conn.setRequestProperty("Authorization", "Bearer " + token);
                }
                if (body != null && !body.isEmpty() && !"GET".equals(m)) {
                    conn.setDoOutput(true);
                    conn.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                    byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
                    conn.getOutputStream().write(bytes);
                    conn.getOutputStream().flush();
                }
                int code = conn.getResponseCode();
                if (code >= 200 && code < 300) {
                    return readStreamUtf8(conn.getInputStream());
                }
                return "";
            } catch (Throwable ignored) {
                return "";
            } finally {
                if (conn != null) conn.disconnect();
            }
        }

        // Async non-blocking HTTPS bridge for the Live Real-Players Rankings Server (zero UI stutter, zero CORS issues!)
        @JavascriptInterface
        public void rankingsServerRequest(final String reqId, final String reqUrl,
                                          final String method, final String body) {
            if (reqUrl == null || (!reqUrl.startsWith("https://ntfy.sh/")
                    && !reqUrl.startsWith("https://raw.githubusercontent.com/mstfytoo78-dev/"))) {
                emitRankServerResp(reqId, 0, "");
                return;
            }
            new Thread(() -> {
                HttpURLConnection conn = null;
                try {
                    URL url = new URL(reqUrl);
                    conn = (HttpURLConnection) url.openConnection();
                    String m = (method != null && !method.isEmpty()) ? method.toUpperCase() : "GET";
                    conn.setRequestMethod(m);
                    conn.setConnectTimeout(6000);
                    conn.setReadTimeout(8000);
                    conn.setRequestProperty("User-Agent", "JeefatAlQahl-Android/" + getAppVersion());
                    if ("POST".equals(m) && reqUrl.startsWith("https://ntfy.sh/")) {
                        conn.setRequestProperty("Cache", "yes");
                    }
                    if (body != null && !body.isEmpty() && !"GET".equals(m)) {
                        conn.setDoOutput(true);
                        conn.setRequestProperty("Content-Type", "text/plain; charset=utf-8");
                        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
                        conn.getOutputStream().write(bytes);
                        conn.getOutputStream().flush();
                    }
                    int code = conn.getResponseCode();
                    String resp = (code >= 200 && code < 300) ? readStreamUtf8(conn.getInputStream()) : "";
                    emitRankServerResp(reqId, code, resp);
                } catch (Throwable e) {
                    emitRankServerResp(reqId, 0, "");
                } finally {
                    if (conn != null) conn.disconnect();
                }
            }, "rank-sync").start();
        }

        @JavascriptInterface
        public void requestNotificationPermission() {
            runOnUiThread(() -> ensureNotificationPermission());
        }

        @JavascriptInterface
        public void showUpdateNotification(final String version, final String title, final String body) {
            runOnUiThread(() -> postUpdateNotification(version, title, body));
        }

        @JavascriptInterface
        public void checkGithubUpdate(final String apiUrl) {
            if (apiUrl == null || !apiUrl.startsWith("https://api.github.com/")) {
                emitUpdateCheck(0, "invalid_url");
                return;
            }
            new Thread(() -> {
                HttpURLConnection conn = null;
                try {
                    URL url = new URL(apiUrl);
                    conn = (HttpURLConnection) url.openConnection();
                    conn.setRequestMethod("GET");
                    conn.setConnectTimeout(10000);
                    conn.setReadTimeout(12000);
                    conn.setRequestProperty("Accept", "application/vnd.github+json");
                    conn.setRequestProperty("User-Agent", "JeefatAlQahl-Android/" + getAppVersion());
                    int code = conn.getResponseCode();
                    InputStream is = (code >= 200 && code < 300) ? conn.getInputStream() : conn.getErrorStream();
                    String body = readStreamUtf8(is);
                    emitUpdateCheck(code, body);
                } catch (Throwable e) {
                    emitUpdateCheck(-1, e.getMessage() != null ? e.getMessage() : "network_error");
                } finally {
                    if (conn != null) conn.disconnect();
                }
            }, "github-update-check").start();
        }

        private boolean isTrustedApkUrl(String u) {
            return u != null && (u.startsWith("https://github.com/")
                    || u.startsWith("https://api.github.com/repos/mstfytoo78-dev/")
                    || u.startsWith("https://objects.githubusercontent.com/")
                    || u.startsWith("https://release-assets.githubusercontent.com/"));
        }

        @JavascriptInterface
        public void downloadAndInstallUpdate(final String apkUrl, final String versionName) {
            downloadAndInstallUpdateWithApi(apkUrl, versionName, "");
        }

        @JavascriptInterface
        public void downloadAndInstallUpdateWithApi(final String apkUrl, final String versionName, final String apiAssetUrl) {
            if (downloadActive) return;
            final List<String> routes = new ArrayList<>();
            // Route 1: GitHub API Asset endpoint (api.github.com -> release-assets CDN), bypasses ISP throttling on github.com/140.82.121.4!
            if (isTrustedApkUrl(apiAssetUrl)) routes.add(apiAssetUrl);
            // Route 2: Standard GitHub release download URL
            if (isTrustedApkUrl(apkUrl) && !routes.contains(apkUrl)) routes.add(apkUrl);
            if (routes.isEmpty()) {
                emitUpdateProgress(0, 0, 0, "error", "رابط التنزيل غير موثوق");
                return;
            }
            downloadCancelled = false;
            downloadActive = true;
            new Thread(() -> runApkDownload(routes, versionName), "github-apk-download").start();
        }

        @JavascriptInterface
        public void cancelUpdateDownload() {
            downloadCancelled = true;
        }

        @JavascriptInterface
        public void openExternalUrl(final String url) {
            if (url == null || !url.startsWith("https://")) return;
            runOnUiThread(() -> {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
                } catch (Throwable ignored) {}
            });
        }

        // ---------- Native Android Share, Clipboard, Network Info & Deep Link Join ----------

        @JavascriptInterface
        public boolean copyToClipboard(final String text) {
            if (text == null) return false;
            try {
                runOnUiThread(() -> {
                    try {
                        ClipboardManager cm = (ClipboardManager) getSystemService(CLIPBOARD_SERVICE);
                        if (cm != null) {
                            cm.setPrimaryClip(ClipData.newPlainText("Zombie Dayjur", text));
                        }
                    } catch (Throwable ignored) {}
                });
                return true;
            } catch (Throwable e) {
                return false;
            }
        }

        @JavascriptInterface
        public void shareText(final String title, final String text) {
            if (text == null || text.trim().isEmpty()) return;
            runOnUiThread(() -> {
                try {
                    Intent send = new Intent(Intent.ACTION_SEND);
                    send.setType("text/plain");
                    send.putExtra(Intent.EXTRA_SUBJECT, title != null ? title : "Zombie Dayjur");
                    send.putExtra(Intent.EXTRA_TEXT, text);
                    startActivity(Intent.createChooser(send, title != null && !title.isEmpty() ? title : "مشاركة دعوة Zombie Dayjur"));
                } catch (Throwable ignored) {}
            });
        }

        @JavascriptInterface
        public String getNetworkInfo() {
            ensureLanVoiceEngine();
            return lanVoice != null ? lanVoice.getNetworkInfoJson() : "{\"online\":true,\"wifi\":false,\"hotspot\":false,\"localIp\":\"\"}";
        }

        @JavascriptInterface
        public String consumePendingJoinLink() {
            String u = pendingJoinUrl;
            pendingJoinUrl = "";
            return u != null ? u : "";
        }

        // ---------- Native Zero-Internet LAN Multiplayer (Wi-Fi Router & Phone Hotspot) ----------

        @JavascriptInterface
        public void setLocalPlayerId(final String id) {
            ensureLanVoiceEngine();
            if (lanVoice != null) lanVoice.setLocalPlayerId(id);
        }

        @JavascriptInterface
        public void lanStart(final String beaconJson) {
            ensureLanVoiceEngine();
            if (lanVoice != null) lanVoice.startLan(beaconJson);
        }

        @JavascriptInterface
        public void lanUpdateBeacon(final String beaconJson) {
            ensureLanVoiceEngine();
            if (lanVoice != null) lanVoice.updateBeacon(beaconJson);
        }

        @JavascriptInterface
        public void lanSend(final String targetIp, final String packetJson) {
            ensureLanVoiceEngine();
            if (lanVoice != null) lanVoice.sendLanPacket(targetIp, packetJson);
        }

        @JavascriptInterface
        public void lanBroadcast(final String ipsCsv, final String packetJson) {
            ensureLanVoiceEngine();
            if (lanVoice != null) lanVoice.broadcastLanPacket(ipsCsv, packetJson);
        }

        @JavascriptInterface
        public void lanStop() {
            if (lanVoice != null) lanVoice.stopLan();
        }

        // ---------- Native Real-Time Voice Chat (Microphone + Speaker, LAN UDP + Online) ----------

        @JavascriptInterface
        public void voiceSetTargets(final String lanIpsCsv, final boolean sendOnline) {
            ensureLanVoiceEngine();
            if (lanVoice != null) lanVoice.setVoiceTargets(lanIpsCsv, sendOnline);
        }

        @JavascriptInterface
        public void voiceSetSpeaker(final boolean enabled) {
            ensureLanVoiceEngine();
            if (lanVoice != null) lanVoice.setSpeakerEnabled(enabled);
        }

        @JavascriptInterface
        public void voiceSetVolume(final float vol) {
            ensureLanVoiceEngine();
            if (lanVoice != null) lanVoice.setSpeakerVolume(vol);
        }

        @JavascriptInterface
        public void voicePlayChunk(final String senderId, final String b64Mulaw) {
            ensureLanVoiceEngine();
            if (lanVoice != null) lanVoice.playBase64Mulaw(senderId, b64Mulaw);
        }

        @JavascriptInterface
        public boolean voiceSetMic(final boolean enabled) {
            ensureLanVoiceEngine();
            if (!enabled) {
                pendingMicStart = false;
                if (lanVoice != null) lanVoice.stopMic();
                emitVoiceMicState(false, "");
                return false;
            }
            if (checkSelfPermission("android.permission.RECORD_AUDIO") != PackageManager.PERMISSION_GRANTED) {
                pendingMicStart = true;
                runOnUiThread(() -> {
                    try {
                        requestPermissions(new String[]{"android.permission.RECORD_AUDIO"}, VOICE_PERM_REQ);
                    } catch (Throwable ignored) {}
                });
                return false;
            }
            boolean started = lanVoice != null && lanVoice.startMic();
            emitVoiceMicState(started, started ? "" : "تعذّر فتح الميكروفون");
            return started;
        }
    }

    private synchronized void ensureLanVoiceEngine() {
        if (lanVoice != null) return;
        lanVoice = new LanVoiceEngine(this, new LanVoiceEngine.Listener() {
            @Override
            public void onLanPeer(final String ip, final String beaconJson) {
                final String js = "if(window.__onLanPeer){window.__onLanPeer("
                        + JSONObject.quote(ip) + "," + JSONObject.quote(beaconJson) + ");}";
                runOnUiThread(() -> {
                    if (webView != null) webView.evaluateJavascript(js, null);
                });
            }

            @Override
            public void onLanPacket(final String ip, final String packetJson) {
                final String js = "if(window.__onLanPacket){window.__onLanPacket("
                        + JSONObject.quote(ip) + "," + JSONObject.quote(packetJson) + ");}";
                runOnUiThread(() -> {
                    if (webView != null) webView.evaluateJavascript(js, null);
                });
            }

            @Override
            public void onLocalVoiceChunk(final String b64Mulaw, final int level) {
                final String js = "if(window.__onLocalVoiceChunk){window.__onLocalVoiceChunk("
                        + JSONObject.quote(b64Mulaw != null ? b64Mulaw : "") + "," + level + ");}";
                runOnUiThread(() -> {
                    if (webView != null) webView.evaluateJavascript(js, null);
                });
            }

            @Override
            public void onPeerSpeaking(final String senderId) {
                final String js = "if(window.__onPeerSpeaking){window.__onPeerSpeaking("
                        + JSONObject.quote(senderId != null ? senderId : "") + ");}";
                runOnUiThread(() -> {
                    if (webView != null) webView.evaluateJavascript(js, null);
                });
            }
        });
    }

    private void emitVoiceMicState(final boolean active, final String errMsg) {
        final String js = "if(window.__onVoiceMicState){window.__onVoiceMicState("
                + active + "," + JSONObject.quote(errMsg != null ? errMsg : "") + ");}";
        runOnUiThread(() -> {
            if (webView != null) webView.evaluateJavascript(js, null);
        });
    }

    private void emitDeepLinkJoin(final String urlStr) {
        final String js = "if(window.__onDeepLinkJoin){window.__onDeepLinkJoin("
                + JSONObject.quote(urlStr != null ? urlStr : "") + ");}";
        runOnUiThread(() -> {
            if (webView != null) webView.evaluateJavascript(js, null);
        });
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == VOICE_PERM_REQ) {
            boolean granted = grantResults != null && grantResults.length > 0
                    && grantResults[0] == PackageManager.PERMISSION_GRANTED;
            if (granted && pendingMicStart) {
                pendingMicStart = false;
                ensureLanVoiceEngine();
                boolean started = lanVoice != null && lanVoice.startMic();
                emitVoiceMicState(started, started ? "" : "تعذّر تشغيل الميكروفون");
            } else {
                pendingMicStart = false;
                emitVoiceMicState(false, "تم رفض إذن الميكروفون");
            }
        }
        hideSystemBars();
    }

    private void ensureNotificationPermission() {
        try {
            if (Build.VERSION.SDK_INT >= 33) {
                if (checkSelfPermission("android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED) {
                    requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, 901);
                }
            }
        } catch (Throwable ignored) {}
    }

    private void postUpdateNotification(final String version, final String title, final String body) {
        try {
            if (Build.VERSION.SDK_INT >= 33
                    && checkSelfPermission("android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED) {
                requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, 901);
                return;
            }
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (nm == null) return;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                NotificationChannel ch = new NotificationChannel(
                        UPDATE_CHANNEL_ID, "تحديثات Zombie Dayjur", NotificationManager.IMPORTANCE_HIGH);
                ch.setDescription("إشعارات عند توفر إصدار جديد للعبة Zombie Dayjur");
                nm.createNotificationChannel(ch);
            }
            Intent openIntent = new Intent(this, MainActivity.class);
            openIntent.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            int pFlags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
                    ? (PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE)
                    : PendingIntent.FLAG_UPDATE_CURRENT;
            PendingIntent pi = PendingIntent.getActivity(this, 701, openIntent, pFlags);

            Notification.Builder nb = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                    ? new Notification.Builder(this, UPDATE_CHANNEL_ID)
                    : new Notification.Builder(this);
            nb.setSmallIcon(R.mipmap.ic_launcher)
                    .setContentTitle(title != null && !title.isEmpty() ? title : ("تحديث جديد v" + version))
                    .setContentText(body != null && !body.isEmpty() ? body : "اضغط لفتح اللعبة وتنزيل التحديث")
                    .setStyle(new Notification.BigTextStyle().bigText(body != null ? body : ""))
                    .setAutoCancel(true)
                    .setContentIntent(pi);
            nm.notify(1400, nb.build());
        } catch (Throwable ignored) {}
    }

    private void emitUpdateCheck(final int status, final String payload) {
        final String js = "if(window.__onUpdateCheckResult){window.__onUpdateCheckResult("
                + status + "," + JSONObject.quote(payload != null ? payload : "") + ");}";
        runOnUiThread(() -> {
            if (webView != null) webView.evaluateJavascript(js, null);
        });
    }

    private void emitUpdateProgress(final int pct, final long downloaded, final long total,
                                    final String state, final String msg) {
        final String js = "if(window.__onUpdateProgress){window.__onUpdateProgress("
                + pct + "," + downloaded + "," + total + ","
                + JSONObject.quote(state) + "," + JSONObject.quote(msg != null ? msg : "") + ");}";
        runOnUiThread(() -> {
            if (webView != null) webView.evaluateJavascript(js, null);
        });
    }

    private static String readStreamUtf8(InputStream is) throws IOException {
        if (is == null) return "";
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[4096];
        int n;
        while ((n = is.read(buf)) != -1) out.write(buf, 0, n);
        is.close();
        return new String(out.toByteArray(), StandardCharsets.UTF_8);
    }

    private void cleanOldUpdates() {
        try {
            File dir = new File(getCacheDir(), "updates");
            File[] files = dir.listFiles();
            if (files != null) {
                for (File f : files) {
                    if (f.isFile() && f.getName().endsWith(".apk")) f.delete();
                }
            }
        } catch (Throwable ignored) {}
    }

    private void runApkDownload(List<String> routes, String versionName) {
        File outFile = null;
        String lastErr = "خطأ في الاتصال";
        // Build up to 3 resilient attempts cycling across API CDN route & direct GitHub route!
        List<String> plan = new ArrayList<>();
        for (String r : routes) plan.add(r);
        if (plan.size() == 1) plan.add(routes.get(0));
        if (plan.size() < 3) plan.add(routes.get(0));

        try {
            File dir = new File(getCacheDir(), "updates");
            if (!dir.exists()) dir.mkdirs();
            cleanOldUpdates();
            String safeVer = (versionName != null ? versionName : "latest").replaceAll("[^0-9A-Za-z._-]", "");
            if (safeVer.isEmpty()) safeVer = "latest";
            outFile = new File(dir, "JeefatAlQahl-" + safeVer + ".apk");

            for (int attempt = 0; attempt < plan.size(); attempt++) {
                if (downloadCancelled) {
                    emitUpdateProgress(0, 0, 0, "cancelled", "تم إلغاء التنزيل");
                    return;
                }
                String startUrl = plan.get(attempt);
                boolean isApiRoute = startUrl.startsWith("https://api.github.com/");
                emitUpdateProgress(0, 0, 0, "downloading",
                        isApiRoute
                                ? ("جاري الاتصال عبر المسار السريع (محاولة " + (attempt + 1) + "/" + plan.size() + ")...")
                                : ("جاري الاتصال بخادم التحميل البديل (محاولة " + (attempt + 1) + "/" + plan.size() + ")..."));

                HttpURLConnection conn = null;
                try {
                    String curUrl = startUrl;
                    int redirects = 0;
                    int code;
                    while (true) {
                        URL u = new URL(curUrl);
                        conn = (HttpURLConnection) u.openConnection();
                        conn.setInstanceFollowRedirects(false);
                        conn.setConnectTimeout(25000);
                        conn.setReadTimeout(45000);
                        conn.setRequestProperty("User-Agent", "JeefatAlQahl-Android/1.6.2");
                        if (curUrl.startsWith("https://api.github.com/")) {
                            conn.setRequestProperty("Accept", "application/octet-stream");
                        } else {
                            conn.setRequestProperty("Accept", "*/*");
                        }
                        code = conn.getResponseCode();
                        if ((code == 301 || code == 302 || code == 303 || code == 307 || code == 308) && redirects < 10) {
                            String loc = conn.getHeaderField("Location");
                            conn.disconnect();
                            if (loc == null || loc.isEmpty()) throw new IOException("Redirect without Location");
                            curUrl = new URL(u, loc).toString();
                            redirects++;
                            continue;
                        }
                        break;
                    }
                    if (code < 200 || code >= 300) {
                        throw new IOException("HTTP " + code);
                    }

                    long total = conn.getContentLengthLong();
                    InputStream in = new BufferedInputStream(conn.getInputStream(), 32768);
                    FileOutputStream fos = new FileOutputStream(outFile);
                    byte[] buf = new byte[32768];
                    long done = 0;
                    long lastEmit = 0;
                    int n;
                    while ((n = in.read(buf)) != -1) {
                        if (downloadCancelled) {
                            fos.close();
                            in.close();
                            outFile.delete();
                            emitUpdateProgress(0, 0, total, "cancelled", "تم إلغاء التنزيل");
                            return;
                        }
                        fos.write(buf, 0, n);
                        done += n;
                        long now = System.currentTimeMillis();
                        if (now - lastEmit >= 120) {
                            lastEmit = now;
                            int pct = (total > 0) ? (int) Math.min(99, (done * 100L) / total) : 50;
                            emitUpdateProgress(pct, done, total, "downloading", "جاري التنزيل...");
                        }
                    }
                    fos.flush();
                    fos.close();
                    in.close();
                    conn.disconnect();
                    conn = null;

                    // Verify APK ZIP magic header (PK\x03\x04)
                    byte[] magic = new byte[4];
                    try (FileInputStream fis = new FileInputStream(outFile)) {
                        if (fis.read(magic) != 4 || magic[0] != 0x50 || magic[1] != 0x4B || magic[2] != 0x03 || magic[3] != 0x04) {
                            throw new IOException("ملف التحديث غير صالح");
                        }
                    }

                    emitUpdateProgress(100, done, total > 0 ? total : done, "installing", "اكتمل التنزيل! جاري فتح المثبّت...");
                    final File readyApk = outFile;
                    runOnUiThread(() -> requestInstallApk(readyApk));
                    return;
                } catch (Throwable e) {
                    if (conn != null) {
                        try { conn.disconnect(); } catch (Throwable ignored) {}
                    }
                    if (outFile.exists()) outFile.delete();
                    lastErr = e.getMessage() != null ? e.getMessage() : "تعذّر الاتصال بالخادم";
                    if (attempt + 1 < plan.size() && !downloadCancelled) {
                        emitUpdateProgress(0, 0, 0, "downloading", "تعذّر المسار الأول — جاري التبديل تلقائياً لمسار آخر...");
                        try { Thread.sleep(600); } catch (InterruptedException ignored) {}
                    }
                }
            }
            emitUpdateProgress(0, 0, 0, "error", "فشل تنزيل التحديث (جرّب زر التنزيل عبر المتصفح بالأسفل): " + lastErr);
        } finally {
            downloadActive = false;
        }
    }

    private void requestInstallApk(File apkFile) {
        if (apkFile == null || !apkFile.isFile()) return;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !getPackageManager().canRequestPackageInstalls()) {
            pendingInstallApk = apkFile;
            emitUpdateProgress(100, apkFile.length(), apkFile.length(), "permission",
                    "اسمح بتثبيت التطبيقات من «Zombie Dayjur» ثم اضغط رجوع لإكمال التثبيت تلقائياً");
            try {
                Intent permIntent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:" + getPackageName()));
                startActivity(permIntent);
            } catch (Throwable e) {
                emitUpdateProgress(100, apkFile.length(), apkFile.length(), "error", "يرجى تفعيل إذن تثبيت التطبيقات من الإعدادات");
            }
            return;
        }
        launchApkInstaller(apkFile);
    }

    private void launchApkInstaller(File apkFile) {
        try {
            Uri uri = UpdateFileProvider.uriFor(apkFile);
            Intent intent = new Intent(Intent.ACTION_VIEW);
            intent.setDataAndType(uri, "application/vnd.android.package-archive");
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(intent);
        } catch (Throwable e) {
            emitUpdateProgress(0, 0, 0, "error", "تعذّر فتح مثبّت أندرويد: " + e.getMessage());
        }
    }

    @SuppressWarnings("deprecation")
    private void applyDisplayRefreshRate(int fps) {
        try {
            Display display = (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R)
                    ? getDisplay()
                    : getWindowManager().getDefaultDisplay();
            if (display == null) return;
            Display.Mode current = display.getMode();
            Display.Mode[] modes = display.getSupportedModes();
            if (modes == null || modes.length == 0) return;

            Display.Mode best = current;
            float bestRate = current.getRefreshRate();
            for (Display.Mode m : modes) {
                if (m.getPhysicalWidth() != current.getPhysicalWidth()
                        || m.getPhysicalHeight() != current.getPhysicalHeight()) continue;
                float r = m.getRefreshRate();
                if (fps <= 0) {
                    if (r > bestRate) { best = m; bestRate = r; }
                } else {
                    if (r >= fps - 1f && (bestRate < fps - 1f || r < bestRate)) {
                        best = m; bestRate = r;
                    } else if (bestRate < fps - 1f && r > bestRate) {
                        best = m; bestRate = r;
                    }
                }
            }
            WindowManager.LayoutParams lp = getWindow().getAttributes();
            lp.preferredDisplayModeId = best.getModeId();
            lp.preferredRefreshRate = best.getRefreshRate();
            getWindow().setAttributes(lp);
        } catch (Throwable ignored) {
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        cleanOldUpdates();

        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams lp = getWindow().getAttributes();
            lp.layoutInDisplayCutoutMode =
                    WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(lp);
        }

        webView = new WebView(this);
        webView.setLayerType(View.LAYER_TYPE_HARDWARE, null);
        webView.setBackgroundColor(0xFF0B1015);
        setContentView(webView);
        installImmersiveBarGuards();
        hideSystemBars();

        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);

        webView.addJavascriptInterface(new AndroidBridge(), "AndroidBridge");
        if (getIntent() != null && getIntent().getData() != null) {
            Uri initUri = getIntent().getData();
            if ("jeefatalqahl".equalsIgnoreCase(initUri.getScheme()) && "join".equalsIgnoreCase(initUri.getHost())) {
                pendingJoinUrl = initUri.toString();
            }
        }
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                runOnUiThread(() -> {
                    try {
                        request.grant(request.getResources());
                    } catch (Throwable ignored) {}
                });
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> cb, FileChooserParams params) {
                if (fileChooserCallback != null) fileChooserCallback.onReceiveValue(null);
                fileChooserCallback = cb;
                try {
                    Intent pick = new Intent(Intent.ACTION_GET_CONTENT);
                    pick.addCategory(Intent.CATEGORY_OPENABLE);
                    pick.setType("image/*");
                    startActivityForResult(Intent.createChooser(pick, "اختر صورة"), FILE_CHOOSER_REQ);
                    return true;
                } catch (Throwable e) {
                    fileChooserCallback = null;
                    return false;
                }
            }
        });
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (uri == null || !"game.local".equals(uri.getHost())) {
                    return super.shouldInterceptRequest(view, request);
                }
                String path = uri.getPath();
                if (path == null || path.isEmpty() || "/".equals(path)) {
                    path = "index.html";
                } else if (path.startsWith("/")) {
                    path = path.substring(1);
                }
                if (path.contains("..")) {
                    return notFound();
                }
                String assetPath = "www/" + path;
                String mime = mimeFor(path);
                String enc = isTextMime(mime) ? "UTF-8" : null;
                Map<String, String> headers = new HashMap<>();
                headers.put("Access-Control-Allow-Origin", "*");
                headers.put("Cache-Control", "no-cache");

                // Support HTTP Range (206 Partial Content) for audio/MP3 playback in Android WebView!
                if (mime.startsWith("audio/")) {
                    try {
                        AssetFileDescriptor afd = getAssets().openFd(assetPath);
                        long totalLen = afd.getLength();
                        String rangeHdr = null;
                        Map<String, String> reqHdrs = request.getRequestHeaders();
                        if (reqHdrs != null) {
                            rangeHdr = reqHdrs.get("Range");
                            if (rangeHdr == null) rangeHdr = reqHdrs.get("range");
                        }
                        headers.put("Accept-Ranges", "bytes");
                        if (rangeHdr != null && rangeHdr.startsWith("bytes=")) {
                            String spec = rangeHdr.substring(6).trim();
                            int comma = spec.indexOf(',');
                            if (comma >= 0) spec = spec.substring(0, comma).trim();
                            int dash = spec.indexOf('-');
                            long start = 0;
                            long end = totalLen - 1;
                            if (dash >= 0) {
                                String s0 = spec.substring(0, dash).trim();
                                String s1 = spec.substring(dash + 1).trim();
                                if (!s0.isEmpty()) start = Long.parseLong(s0);
                                if (!s1.isEmpty()) end = Long.parseLong(s1);
                            }
                            if (start < 0) start = 0;
                            if (end >= totalLen) end = totalLen - 1;
                            if (start > end) { afd.close(); return notFound(); }
                            long len = end - start + 1;
                            FileInputStream fis = afd.createInputStream();
                            long skipped = 0;
                            while (skipped < start) {
                                long sk = fis.skip(start - skipped);
                                if (sk <= 0) break;
                                skipped += sk;
                            }
                            headers.put("Content-Range", "bytes " + start + "-" + end + "/" + totalLen);
                            headers.put("Content-Length", String.valueOf(len));
                            return new WebResourceResponse(mime, null, 206, "Partial Content", headers, new BoundedInputStream(fis, len));
                        } else {
                            headers.put("Content-Length", String.valueOf(totalLen));
                            return new WebResourceResponse(mime, null, 200, "OK", headers, afd.createInputStream());
                        }
                    } catch (Throwable ignored) {
                        // Fall through to standard AssetManager.open() stream
                    }
                }

                try {
                    InputStream is = getAssets().open(assetPath);
                    return new WebResourceResponse(mime, enc, 200, "OK", headers, is);
                } catch (IOException e) {
                    return notFound();
                }
            }
        });

        webView.loadUrl("https://game.local/index.html");
    }

    private static class BoundedInputStream extends InputStream {
        private final InputStream in;
        private long remaining;
        BoundedInputStream(InputStream in, long len) { this.in = in; this.remaining = len; }
        @Override public int read() throws IOException {
            if (remaining <= 0) return -1;
            int b = in.read();
            if (b != -1) remaining--;
            return b;
        }
        @Override public int read(byte[] b, int off, int len) throws IOException {
            if (remaining <= 0) return -1;
            int toRead = (int) Math.min(len, remaining);
            int n = in.read(b, off, toRead);
            if (n > 0) remaining -= n;
            return n;
        }
        @Override public void close() throws IOException { in.close(); }
    }

    private WebResourceResponse notFound() {
        return new WebResourceResponse(
                "text/plain", "UTF-8", 404, "Not Found", null,
                new ByteArrayInputStream(new byte[0])
        );
    }

    private static boolean isTextMime(String mime) {
        return mime.startsWith("text/") || mime.equals("application/javascript")
                || mime.equals("application/json") || mime.equals("image/svg+xml");
    }

    private static String mimeFor(String path) {
        String p = path.toLowerCase();
        if (p.endsWith(".html") || p.endsWith(".htm")) return "text/html";
        if (p.endsWith(".js") || p.endsWith(".mjs")) return "application/javascript";
        if (p.endsWith(".css")) return "text/css";
        if (p.endsWith(".json")) return "application/json";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".jpg") || p.endsWith(".jpeg")) return "image/jpeg";
        if (p.endsWith(".webp")) return "image/webp";
        if (p.endsWith(".svg")) return "image/svg+xml";
        if (p.endsWith(".mp3")) return "audio/mpeg";
        if (p.endsWith(".ogg")) return "audio/ogg";
        if (p.endsWith(".wav")) return "audio/wav";
        if (p.endsWith(".m4a")) return "audio/mp4";
        if (p.endsWith(".glb")) return "model/gltf-binary";
        if (p.endsWith(".gltf")) return "model/gltf+json";
        if (p.endsWith(".wasm")) return "application/wasm";
        return "application/octet-stream";
    }

    private void emitRankServerResp(final String reqId, final int status, final String body) {
        final String js = "if(window.__onRankServerResp){window.__onRankServerResp("
                + JSONObject.quote(reqId != null ? reqId : "") + ","
                + status + ","
                + JSONObject.quote(body != null ? body : "") + ");}";
        runOnUiThread(() -> {
            if (webView != null) webView.evaluateJavascript(js, null);
        });
    }

    private void emitNativeAuthResult(final String provider, final String identifier, final String displayName,
                                      final String token, final boolean ok, final String errMsg) {
        final String js = "if(window.__onNativeAuthResult){window.__onNativeAuthResult("
                + JSONObject.quote(provider != null ? provider : "") + ","
                + JSONObject.quote(identifier != null ? identifier : "") + ","
                + JSONObject.quote(displayName != null ? displayName : "") + ","
                + JSONObject.quote(token != null ? token : "") + ","
                + (ok ? "true" : "false") + ","
                + JSONObject.quote(errMsg != null ? errMsg : "") + ");}";
        runOnUiThread(() -> {
            if (webView != null) webView.evaluateJavascript(js, null);
        });
    }

    private void launchGoogleAccountPicker() {
        closeAuthDialog();
        final Dialog dlg = new Dialog(this, android.R.style.Theme_Black_NoTitleBar_Fullscreen);
        dlg.requestWindowFeature(Window.FEATURE_NO_TITLE);
        authDialog = dlg;

        float dp = getResources().getDisplayMetrics().density;
        int p16 = (int) (16 * dp);
        int p12 = (int) (12 * dp);
        int p10 = (int) (10 * dp);

        LinearLayout backdrop = new LinearLayout(this);
        backdrop.setOrientation(LinearLayout.VERTICAL);
        backdrop.setGravity(Gravity.CENTER);
        backdrop.setBackgroundColor(Color.parseColor("#E6090F18"));
        backdrop.setPadding(p16, p16, p16, p16);

        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setPadding(p16, p16, p16, p16);
        android.graphics.drawable.GradientDrawable cardBg = new android.graphics.drawable.GradientDrawable();
        cardBg.setColor(Color.parseColor("#FFFFFF"));
        cardBg.setCornerRadius(18 * dp);
        card.setBackground(cardBg);

        TextView gLogo = new TextView(this);
        gLogo.setText("G");
        gLogo.setTextSize(28f);
        gLogo.setTypeface(android.graphics.Typeface.DEFAULT_BOLD);
        gLogo.setTextColor(Color.parseColor("#4285F4"));
        gLogo.setGravity(Gravity.CENTER);
        card.addView(gLogo);

        TextView title = new TextView(this);
        title.setText("تسجيل الدخول باستخدام Google");
        title.setTextSize(17f);
        title.setTypeface(android.graphics.Typeface.DEFAULT_BOLD);
        title.setTextColor(Color.parseColor("#111827"));
        title.setGravity(Gravity.CENTER);
        title.setPadding(0, (int) (4 * dp), 0, (int) (4 * dp));
        card.addView(title);

        TextView sub = new TextView(this);
        sub.setText("اختر حساب Google من جهازك أو أدخل بريدك لاستعادة حسابك القديم تلقائياً");
        sub.setTextSize(12.5f);
        sub.setTextColor(Color.parseColor("#4B5563"));
        sub.setGravity(Gravity.CENTER);
        sub.setPadding(0, 0, 0, p12);
        card.addView(sub);

        Button pickSysBtn = new Button(this);
        pickSysBtn.setText("📱 اختيار حساب Google من الجهاز");
        pickSysBtn.setTextColor(Color.WHITE);
        pickSysBtn.setAllCaps(false);
        android.graphics.drawable.GradientDrawable blueBg = new android.graphics.drawable.GradientDrawable();
        blueBg.setColor(Color.parseColor("#1A73E8"));
        blueBg.setCornerRadius(10 * dp);
        pickSysBtn.setBackground(blueBg);
        pickSysBtn.setPadding(p12, p10, p12, p10);
        pickSysBtn.setOnClickListener(v -> {
            closeAuthDialog();
            try {
                Intent intent = AccountManager.newChooseAccountIntent(
                        null, null, new String[]{"com.google"},
                        "اختر حساب Google للتسجيل في Zombie Dayjur",
                        null, null, null);
                startActivityForResult(intent, GOOGLE_PICK_REQ);
            } catch (Throwable e) {
                openAuthBrowserDialog("google", "https://accounts.google.com/", "تسجيل الدخول عبر Google");
            }
        });
        LinearLayout.LayoutParams btnLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        btnLp.bottomMargin = p10;
        card.addView(pickSysBtn, btnLp);

        android.widget.EditText emailInput = new android.widget.EditText(this);
        emailInput.setHint("name@gmail.com");
        emailInput.setInputType(android.text.InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS);
        emailInput.setTextColor(Color.parseColor("#111827"));
        emailInput.setHintTextColor(Color.parseColor("#9CA3AF"));
        emailInput.setSingleLine(true);
        android.graphics.drawable.GradientDrawable inpBg = new android.graphics.drawable.GradientDrawable();
        inpBg.setColor(Color.parseColor("#F3F4F6"));
        inpBg.setStroke((int) (1.2f * dp), Color.parseColor("#D1D5DB"));
        inpBg.setCornerRadius(10 * dp);
        emailInput.setBackground(inpBg);
        emailInput.setPadding(p12, p10, p12, p10);
        LinearLayout.LayoutParams inpLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        inpLp.bottomMargin = p10;
        card.addView(emailInput, inpLp);

        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        Button okBtn = new Button(this);
        okBtn.setText("✓ متابعة بالبريد");
        okBtn.setTextColor(Color.WHITE);
        okBtn.setAllCaps(false);
        android.graphics.drawable.GradientDrawable greenBg = new android.graphics.drawable.GradientDrawable();
        greenBg.setColor(Color.parseColor("#16A34A"));
        greenBg.setCornerRadius(10 * dp);
        okBtn.setBackground(greenBg);
        okBtn.setOnClickListener(v -> {
            String em = emailInput.getText() != null ? emailInput.getText().toString().trim().toLowerCase() : "";
            if (!em.contains("@") || em.length() < 5) {
                emailInput.setError("أدخل بريد Google صحيح");
                return;
            }
            closeAuthDialog();
            String nm = em.substring(0, em.indexOf('@'));
            emitNativeAuthResult("google", em, nm, "", true, "");
        });

        Button cancelBtn = new Button(this);
        cancelBtn.setText("✕ إلغاء");
        cancelBtn.setTextColor(Color.parseColor("#374151"));
        cancelBtn.setAllCaps(false);
        android.graphics.drawable.GradientDrawable grayBg = new android.graphics.drawable.GradientDrawable();
        grayBg.setColor(Color.parseColor("#E5E7EB"));
        grayBg.setCornerRadius(10 * dp);
        cancelBtn.setBackground(grayBg);
        cancelBtn.setOnClickListener(v -> {
            closeAuthDialog();
            emitNativeAuthResult("google", "", "", "", false, "تم إلغاء اختيار حساب Google");
        });

        LinearLayout.LayoutParams half1 = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
        half1.rightMargin = (int) (6 * dp);
        LinearLayout.LayoutParams half2 = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 0.7f);
        row.addView(okBtn, half1);
        row.addView(cancelBtn, half2);
        card.addView(row, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        int maxW = (int) Math.min(getResources().getDisplayMetrics().widthPixels * 0.88f, 430 * dp);
        backdrop.addView(card, new LinearLayout.LayoutParams(maxW, ViewGroup.LayoutParams.WRAP_CONTENT));
        dlg.setContentView(backdrop);
        dlg.setOnCancelListener(d -> emitNativeAuthResult("google", "", "", "", false, "تم إلغاء اختيار حساب Google"));
        dlg.show();
    }

    private class AuthBrowserBridge {
        private final String provider;
        private volatile boolean completed = false;
        AuthBrowserBridge(String provider) { this.provider = provider; }

        @JavascriptInterface
        public void complete(final String identifier, final String displayName, final String token) {
            if (completed || identifier == null || identifier.trim().isEmpty()) return;
            completed = true;
            runOnUiThread(() -> {
                closeAuthDialog();
                emitNativeAuthResult(provider, identifier.trim(),
                        displayName != null ? displayName.trim() : "",
                        token != null ? token.trim() : "", true, "");
            });
        }
    }

    private void closeAuthDialog() {
        try {
            if (authDialog != null) {
                authDialog.dismiss();
                authDialog = null;
            }
        } catch (Throwable ignored) {}
        hideSystemBars();
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void openAuthBrowserDialog(final String provider, final String startUrl, final String titleText) {
        closeAuthDialog();
        final Dialog dlg = new Dialog(this, android.R.style.Theme_Black_NoTitleBar_Fullscreen);
        dlg.requestWindowFeature(Window.FEATURE_NO_TITLE);
        authDialog = dlg;

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.parseColor("#0b121b"));

        LinearLayout bar = new LinearLayout(this);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setBackgroundColor(Color.parseColor("#111b27"));
        int pad = (int) (10 * getResources().getDisplayMetrics().density);
        bar.setPadding(pad, pad / 2, pad, pad / 2);

        TextView title = new TextView(this);
        title.setText("🔒 " + titleText);
        title.setTextColor(Color.WHITE);
        title.setTextSize(14f);
        LinearLayout.LayoutParams tlp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
        bar.addView(title, tlp);

        Button closeBtn = new Button(this);
        closeBtn.setText("✕ رجوع للعبة");
        closeBtn.setTextColor(Color.WHITE);
        closeBtn.setBackgroundColor(Color.parseColor("#dc2626"));
        closeBtn.setOnClickListener(v -> {
            closeAuthDialog();
            emitNativeAuthResult(provider, "", "", "", false, "تم إلغاء تسجيل الدخول");
        });
        bar.addView(closeBtn);
        root.addView(bar, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        final WebView awv = new WebView(this);
        WebSettings ws = awv.getSettings();
        ws.setJavaScriptEnabled(true);
        ws.setDomStorageEnabled(true);
        ws.setDatabaseEnabled(true);
        ws.setUseWideViewPort(true);
        ws.setLoadWithOverviewMode(true);
        String ua = ws.getUserAgentString();
        if (ua != null) {
            ws.setUserAgentString(ua.replace("; wv", "").replace("Version/4.0 ", ""));
        }
        try {
            CookieManager cm = CookieManager.getInstance();
            cm.setAcceptCookie(true);
            cm.setAcceptThirdPartyCookies(awv, true);
        } catch (Throwable ignored) {}

        final AuthBrowserBridge authCb = new AuthBrowserBridge(provider);
        awv.addJavascriptInterface(authCb, "AuthCallback");

        final Runnable injectProbe = () -> {
            if ("github".equals(provider)) {
                awv.evaluateJavascript(
                        "(function(){try{" +
                        "var m=document.querySelector('meta[name=\"user-login\"]');" +
                        "var u=m&&m.content?m.content.trim():'';" +
                        "if(u){" +
                        "  var nm=document.querySelector('meta[name=\"user-name\"]');" +
                        "  AuthCallback.complete(u,(nm&&nm.content)?nm.content.trim():u,'');" +
                        "}}catch(e){}})();", null);
            } else if ("discord".equals(provider)) {
                awv.evaluateJavascript(
                        "(function(){try{" +
                        "if(window.__dcProbeStarted)return;window.__dcProbeStarted=1;" +
                        "var tries=0;var iv=setInterval(function(){tries++;if(tries>40){clearInterval(iv);return;}" +
                        "try{" +
                        "  var rawTok=null;" +
                        "  try{rawTok=window.localStorage&&window.localStorage.getItem('token');}catch(e){}" +
                        "  if(!rawTok){try{var fr=document.createElement('iframe');fr.style.display='none';document.body.appendChild(fr);rawTok=fr.contentWindow.localStorage.getItem('token');fr.remove();}catch(e){}}" +
                        "  if(rawTok){var tok=rawTok.replace(/\"/g,'');" +
                        "    if(tok&&tok.length>20){clearInterval(iv);" +
                        "      fetch('https://discord.com/api/v9/users/@me',{headers:{Authorization:tok}})" +
                        "      .then(function(r){return r.json();})" +
                        "      .then(function(d){if(d&&d.username){AuthCallback.complete(d.username,d.global_name||d.username,'');}}).catch(function(){});return;}" +
                        "  }" +
                        "  var el=document.querySelector('[class*=\"panelTitleContainer\"],[class*=\"nameTag\"] [class*=\"username\"]');" +
                        "  if(el&&el.textContent&&el.textContent.trim().length>=2){clearInterval(iv);var un=el.textContent.trim();AuthCallback.complete(un,un,'');}" +
                        "}catch(e){}},650);" +
                        "}catch(e){}})();", null);
            } else if ("google".equals(provider)) {
                awv.evaluateJavascript(
                        "(function(){try{" +
                        "var txt=document.body?document.body.innerText:'';" +
                        "var m=txt.match(/[a-zA-Z0-9._%+-]+@gmail\\.com/i);" +
                        "if(m&&m[0]){AuthCallback.complete(m[0],m[0].split('@')[0],'');}" +
                        "}catch(e){}})();", null);
            }
        };

        awv.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri u = request != null ? request.getUrl() : null;
                if (u != null && "jeefatalqahl".equalsIgnoreCase(u.getScheme())) {
                    closeAuthDialog();
                    handleAuthDeepLinkUri(u);
                    return true;
                }
                return false;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                if (url == null) return;
                title.setText("🔒 " + titleText);
                if ("github".equals(provider) && url.startsWith("https://github.com/")
                        && !url.contains("/login") && !url.contains("/sessions")) {
                    injectProbe.run();
                } else if ("discord".equals(provider)
                        && (url.contains("discord.com/channels") || url.contains("discord.com/app") || url.contains("discord.com/discovery"))) {
                    injectProbe.run();
                } else if ("google".equals(provider) && url.contains("myaccount.google.com")) {
                    injectProbe.run();
                }
            }

            @Override
            public void doUpdateVisitedHistory(WebView view, String url, boolean isReload) {
                super.doUpdateVisitedHistory(view, url, isReload);
                if (url != null && "discord".equals(provider)
                        && (url.contains("discord.com/channels") || url.contains("discord.com/app"))) {
                    injectProbe.run();
                }
            }
        });

        root.addView(awv, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        dlg.setContentView(root);
        dlg.setOnDismissListener(d -> {
            try { awv.destroy(); } catch (Throwable ignored) {}
            hideSystemBars();
        });
        dlg.show();
        awv.loadUrl(startUrl);
    }

    private void handleAuthDeepLinkUri(Uri u) {
        if (u == null || !"jeefatalqahl".equalsIgnoreCase(u.getScheme())) return;
        if ("join".equalsIgnoreCase(u.getHost())) {
            pendingJoinUrl = u.toString();
            emitDeepLinkJoin(u.toString());
            return;
        }
        String prov = u.getQueryParameter("provider");
        String id = u.getQueryParameter("id");
        String name = u.getQueryParameter("name");
        String tok = u.getQueryParameter("token");
        if (prov != null && id != null && !id.trim().isEmpty()) {
            emitNativeAuthResult(prov.trim().toLowerCase(), id.trim(), name != null ? name.trim() : "", tok != null ? tok.trim() : "", true, "");
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (intent != null && intent.getData() != null) {
            handleAuthDeepLinkUri(intent.getData());
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == GOOGLE_PICK_REQ) {
            if (resultCode == RESULT_OK && data != null) {
                String email = data.getStringExtra(AccountManager.KEY_ACCOUNT_NAME);
                if (email != null && !email.trim().isEmpty()) {
                    String clean = email.trim();
                    String name = clean.contains("@") ? clean.substring(0, clean.indexOf('@')) : clean;
                    emitNativeAuthResult("google", clean, name, "", true, "");
                    return;
                }
            }
            emitNativeAuthResult("google", "", "", "", false, "تم إلغاء اختيار حساب Google");
            return;
        }
        if (requestCode == FILE_CHOOSER_REQ && fileChooserCallback != null) {
            Uri[] result = null;
            if (resultCode == RESULT_OK && data != null && data.getData() != null) {
                result = new Uri[]{ data.getData() };
            }
            fileChooserCallback.onReceiveValue(result);
            fileChooserCallback = null;
        }
        hideSystemBars();
    }

    @SuppressWarnings("deprecation")
    private void installImmersiveBarGuards() {
        try {
            Window w = getWindow();
            w.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            w.setStatusBarColor(Color.TRANSPARENT);
            w.setNavigationBarColor(Color.TRANSPARENT);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                w.setNavigationBarContrastEnforced(false);
            }
            final View decor = w.getDecorView();
            if (decor != null) {
                decor.setOnSystemUiVisibilityChangeListener(visibility -> {
                    if ((visibility & View.SYSTEM_UI_FLAG_HIDE_NAVIGATION) == 0
                            || (visibility & View.SYSTEM_UI_FLAG_FULLSCREEN) == 0) {
                        decor.postDelayed(this::hideSystemBars, 350);
                    }
                });
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    decor.setOnApplyWindowInsetsListener((v, insets) -> {
                        boolean navVis = insets.isVisible(WindowInsets.Type.navigationBars());
                        boolean imeVis = insets.isVisible(WindowInsets.Type.ime());
                        if (navVis && !imeVis) {
                            v.postDelayed(this::hideSystemBars, 650);
                        }
                        return v.onApplyWindowInsets(insets);
                    });
                }
            }
        } catch (Throwable ignored) {}
    }

    @SuppressWarnings("deprecation")
    private void hideSystemBars() {
        try {
            Window w = getWindow();
            w.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                w.setDecorFitsSystemWindows(false);
                WindowInsetsController c = w.getInsetsController();
                if (c != null) {
                    c.hide(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
                    c.setSystemBarsBehavior(
                            WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                }
            }
            View decor = w.getDecorView();
            if (decor != null) {
                decor.setSystemUiVisibility(
                        View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                                | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                                | View.SYSTEM_UI_FLAG_FULLSCREEN
                );
            }
        } catch (Throwable ignored) {}
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            hideSystemBars();
            if (webView != null) webView.postDelayed(this::hideSystemBars, 250);
        }
    }

    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() {
        if (webView != null) {
            webView.evaluateJavascript(
                    "if(window.__GAME && window.__GAME.ui && window.__GAME.started){" +
                            "if(window.__GAME.ui.craftOpen){window.__GAME.ui.toggleCraft(false);}" +
                            "else{window.__GAME.ui.togglePause();}" +
                            "}",
                    null
            );
        }
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (webView != null) {
            webView.evaluateJavascript("if(window.__GAME){window.__GAME.save();if(window.__GAME.audio){window.__GAME.audio.pauseApp();}}", null);
            webView.onPause();
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) {
            webView.onResume();
            webView.evaluateJavascript("if(window.__GAME && window.__GAME.audio){window.__GAME.audio.resumeApp();}", null);
        }
        hideSystemBars();
        // If user just granted "Install unknown apps" permission, auto-resume APK installer!
        if (pendingInstallApk != null && pendingInstallApk.isFile()) {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O || getPackageManager().canRequestPackageInstalls()) {
                File apk = pendingInstallApk;
                pendingInstallApk = null;
                emitUpdateProgress(100, apk.length(), apk.length(), "installing", "جاري فتح مثبّت التحديث...");
                launchApkInstaller(apk);
            }
        }
    }

    @Override
    protected void onDestroy() {
        downloadCancelled = true;
        if (lanVoice != null) {
            lanVoice.releaseAll();
            lanVoice = null;
        }
        if (webView != null) webView.destroy();
        super.onDestroy();
    }
}
