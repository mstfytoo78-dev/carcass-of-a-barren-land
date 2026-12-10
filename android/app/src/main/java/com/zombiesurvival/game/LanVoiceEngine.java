package com.zombiesurvival.game;

import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.AudioTrack;
import android.media.MediaRecorder;
import android.media.audiofx.AcousticEchoCanceler;
import android.media.audiofx.AutomaticGainControl;
import android.media.audiofx.NoiseSuppressor;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.wifi.WifiManager;
import android.util.Base64;

import org.json.JSONObject;

import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Enumeration;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.CopyOnWriteArraySet;
import java.util.concurrent.LinkedBlockingQueue;

/**
 * Native Android Dual-Purpose Engine for «جيفة القحل»:
 * 1) Zero-Internet LAN Auto-Discovery (UDP 45911) + Direct Low-Latency State/Invite/Chat/Voice UDP (45912)
 *    Works on ANY Wi-Fi router or Android Mobile Hotspot — WITH OR WITHOUT INTERNET!
 * 2) Hardware-Accelerated G.711 u-law 8kHz Voice Chat (AudioRecord + Async AudioTrack + AEC/NS/AGC + Dead-Mic Watchdog)
 *    Streams directly over LAN UDP (<20ms) AND emits compact Base64 chunks for Online WebRTC/Relay!
 */
public class LanVoiceEngine {

    public static final int DISCOVERY_PORT = 45911;
    public static final int DATA_PORT = 45912;
    private static final int VOICE_RATE = 8000;
    private static final int VOICE_FRAME_SAMPLES = 320; // 40ms @ 8kHz = 320 bytes u-law (8 KB/s!)
    private static final int DEAD_MIC_PROBE_FRAMES = 18; // ~720ms probe to detect silent ROM AudioSources

    public interface Listener {
        void onLanPeer(String ip, String beaconJson);
        void onLanPacket(String ip, String packetJson);
        void onLocalVoiceChunk(String b64Mulaw, int level);
        void onPeerSpeaking(String senderId);
    }

    private final Context ctx;
    private final Listener listener;

    private volatile boolean lanRunning = false;
    private volatile String beaconJson = "";
    private volatile String localPlayerId = "JQ-100001";
    private final Set<String> voiceLanTargets = new CopyOnWriteArraySet<>();
    private volatile boolean voiceSendOnline = false;

    private DatagramSocket discoveryRxSocket = null;
    private DatagramSocket dataSocket = null;
    private WifiManager.MulticastLock multicastLock = null;

    // Voice capture & non-blocking async playback
    private volatile boolean micEnabled = false;
    private volatile boolean speakerEnabled = true;
    private volatile float speakerVolume = 1.0f;
    private volatile int activeMicSourceIdx = 0;
    private AudioRecord audioRecord = null;
    private AcousticEchoCanceler echoCanceler = null;
    private NoiseSuppressor noiseSuppressor = null;
    private AutomaticGainControl autoGain = null;
    private AudioTrack audioTrack = null;
    private final Object trackLock = new Object();
    private final LinkedBlockingQueue<short[]> playQueue = new LinkedBlockingQueue<>(18);
    private volatile boolean playThreadRunning = false;
    // Acoustic echo-ducking & anti-squeal feedback protection state
    private volatile long lastRemotePlayMs = 0L;
    private volatile float remotePlayEnv = 0f;
    private float hpPrevIn = 0f;
    private float hpPrevOut = 0f;
    private float lpPrevOut = 0f;
    private float smoothGain = 1.15f;

    public LanVoiceEngine(Context ctx, Listener listener) {
        this.ctx = ctx.getApplicationContext();
        this.listener = listener;
    }

    public void setLocalPlayerId(String id) {
        if (id != null && !id.trim().isEmpty()) {
            this.localPlayerId = id.trim();
        }
    }

    public void startLan(String initialBeaconJson) {
        if (initialBeaconJson != null) this.beaconJson = initialBeaconJson;
        if (lanRunning) return;
        lanRunning = true;

        try {
            WifiManager wm = (WifiManager) ctx.getSystemService(Context.WIFI_SERVICE);
            if (wm != null) {
                multicastLock = wm.createMulticastLock("jeefat_lan_lock");
                multicastLock.setReferenceCounted(false);
                multicastLock.acquire();
            }
        } catch (Throwable ignored) {}

        new Thread(this::runDiscoveryRxLoop, "jq-lan-disc-rx").start();
        new Thread(this::runDataRxLoop, "jq-lan-data-rx").start();
        new Thread(this::runBeaconTxLoop, "jq-lan-beacon-tx").start();
    }

    public void updateBeacon(String json) {
        if (json != null) this.beaconJson = json;
    }

    public void stopLan() {
        lanRunning = false;
        try { if (discoveryRxSocket != null) discoveryRxSocket.close(); } catch (Throwable ignored) {}
        try { if (dataSocket != null) dataSocket.close(); } catch (Throwable ignored) {}
        discoveryRxSocket = null;
        dataSocket = null;
        try {
            if (multicastLock != null && multicastLock.isHeld()) multicastLock.release();
        } catch (Throwable ignored) {}
        multicastLock = null;
    }

    public void sendLanPacket(final String targetIp, final String json) {
        if (targetIp == null || targetIp.trim().isEmpty() || json == null) return;
        new Thread(() -> sendUdpBytes(targetIp.trim(), DATA_PORT, json.getBytes(StandardCharsets.UTF_8)), "jq-lan-tx").start();
    }

    public void broadcastLanPacket(final String ipsCsv, final String json) {
        if (ipsCsv == null || ipsCsv.trim().isEmpty() || json == null) return;
        final byte[] payload = json.getBytes(StandardCharsets.UTF_8);
        final String[] ips = ipsCsv.split(",");
        new Thread(() -> {
            for (String ip : ips) {
                String clean = ip.trim();
                if (!clean.isEmpty()) sendUdpBytes(clean, DATA_PORT, payload);
            }
        }, "jq-lan-bcast").start();
    }

    private void sendUdpBytes(String ip, int port, byte[] data) {
        try {
            DatagramSocket sock = dataSocket;
            InetAddress addr = InetAddress.getByName(ip);
            DatagramPacket pkt = new DatagramPacket(data, data.length, addr, port);
            if (sock != null && !sock.isClosed()) {
                sock.send(pkt);
            } else {
                try (DatagramSocket tmp = new DatagramSocket()) {
                    tmp.setBroadcast(true);
                    tmp.send(pkt);
                }
            }
        } catch (Throwable ignored) {}
    }

    private Set<String> getLocalIpv4Set() {
        Set<String> out = new HashSet<>();
        try {
            Enumeration<NetworkInterface> ifaces = NetworkInterface.getNetworkInterfaces();
            if (ifaces == null) return out;
            for (NetworkInterface nif : Collections.list(ifaces)) {
                if (!nif.isUp() || nif.isLoopback()) continue;
                for (InterfaceAddress ia : nif.getInterfaceAddresses()) {
                    InetAddress addr = ia.getAddress();
                    if (addr instanceof Inet4Address) {
                        out.add(addr.getHostAddress());
                    }
                }
            }
        } catch (Throwable ignored) {}
        return out;
    }

    private List<InetAddress> getBroadcastTargets() {
        List<InetAddress> targets = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        try {
            Enumeration<NetworkInterface> ifaces = NetworkInterface.getNetworkInterfaces();
            if (ifaces != null) {
                for (NetworkInterface nif : Collections.list(ifaces)) {
                    if (!nif.isUp() || nif.isLoopback()) continue;
                    for (InterfaceAddress ia : nif.getInterfaceAddresses()) {
                        InetAddress b = ia.getBroadcast();
                        if (b instanceof Inet4Address && seen.add(b.getHostAddress())) {
                            targets.add(b);
                        }
                    }
                }
            }
        } catch (Throwable ignored) {}
        try {
            if (seen.add("255.255.255.255")) {
                targets.add(InetAddress.getByName("255.255.255.255"));
            }
        } catch (Throwable ignored) {}
        return targets;
    }

    private void runBeaconTxLoop() {
        try (DatagramSocket tx = new DatagramSocket()) {
            tx.setBroadcast(true);
            while (lanRunning) {
                String b = this.beaconJson;
                if (b != null && b.startsWith("{")) {
                    byte[] bytes = b.getBytes(StandardCharsets.UTF_8);
                    List<InetAddress> targets = getBroadcastTargets();
                    for (InetAddress addr : targets) {
                        try {
                            tx.send(new DatagramPacket(bytes, bytes.length, addr, DISCOVERY_PORT));
                        } catch (Throwable ignored) {}
                    }
                }
                try { Thread.sleep(1250); } catch (InterruptedException ignored) { break; }
            }
        } catch (Throwable ignored) {}
    }

    private void runDiscoveryRxLoop() {
        try {
            DatagramSocket sock = new DatagramSocket(null);
            sock.setReuseAddress(true);
            sock.setBroadcast(true);
            sock.bind(new InetSocketAddress(DISCOVERY_PORT));
            discoveryRxSocket = sock;

            byte[] buf = new byte[4096];
            while (lanRunning && !sock.isClosed()) {
                DatagramPacket pkt = new DatagramPacket(buf, buf.length);
                sock.receive(pkt);
                String senderIp = pkt.getAddress() != null ? pkt.getAddress().getHostAddress() : "";
                if (senderIp == null || senderIp.isEmpty() || getLocalIpv4Set().contains(senderIp)) continue;
                String msg = new String(pkt.getData(), pkt.getOffset(), pkt.getLength(), StandardCharsets.UTF_8).trim();
                if (msg.startsWith("{") && listener != null) {
                    listener.onLanPeer(senderIp, msg);
                }
            }
        } catch (Throwable ignored) {}
    }

    private void runDataRxLoop() {
        try {
            DatagramSocket sock = new DatagramSocket(null);
            sock.setReuseAddress(true);
            sock.setBroadcast(true);
            sock.bind(new InetSocketAddress(DATA_PORT));
            dataSocket = sock;

            byte[] buf = new byte[16384];
            long lastSpeakEmit = 0;
            while (lanRunning && !sock.isClosed()) {
                DatagramPacket pkt = new DatagramPacket(buf, buf.length);
                sock.receive(pkt);
                int len = pkt.getLength();
                int off = pkt.getOffset();
                if (len <= 0) continue;

                // Ultra-low-latency Binary Voice Frame: [4B "JQVO"][1B idLen][idBytes][u-law bytes]
                if (len > 6 && buf[off] == 'J' && buf[off + 1] == 'Q' && buf[off + 2] == 'V' && buf[off + 3] == 'O') {
                    int idLen = buf[off + 4] & 0xFF;
                    if (5 + idLen < len) {
                        String senderId = new String(buf, off + 5, idLen, StandardCharsets.UTF_8);
                        int audioOff = off + 5 + idLen;
                        int audioLen = len - (5 + idLen);
                        if (!senderId.equals(localPlayerId)) {
                            playMulawBytes(buf, audioOff, audioLen);
                            long now = System.currentTimeMillis();
                            if (listener != null && now - lastSpeakEmit > 160) {
                                lastSpeakEmit = now;
                                listener.onPeerSpeaking(senderId);
                            }
                        }
                    }
                    continue;
                }

                String senderIp = pkt.getAddress() != null ? pkt.getAddress().getHostAddress() : "";
                if (senderIp == null || senderIp.isEmpty()) continue;
                String msg = new String(buf, off, len, StandardCharsets.UTF_8).trim();
                if (msg.startsWith("{") && listener != null) {
                    listener.onLanPacket(senderIp, msg);
                }
            }
        } catch (Throwable ignored) {}
    }

    // ---------- Native Voice Engine (AudioRecord + AudioTrack + G.711 u-law) ----------

    public void setVoiceTargets(String lanIpsCsv, boolean sendOnline) {
        voiceLanTargets.clear();
        if (lanIpsCsv != null && !lanIpsCsv.trim().isEmpty()) {
            for (String ip : lanIpsCsv.split(",")) {
                String c = ip.trim();
                if (!c.isEmpty()) voiceLanTargets.add(c);
            }
        }
        this.voiceSendOnline = sendOnline;
    }

    public void setSpeakerEnabled(boolean enabled) {
        this.speakerEnabled = enabled;
    }

    public void setSpeakerVolume(float vol) {
        float v = Math.max(0f, Math.min(1f, vol));
        this.speakerVolume = v;
        synchronized (trackLock) {
            if (audioTrack != null) {
                try { audioTrack.setVolume(v); } catch (Throwable ignored) {}
            }
        }
    }

    // Prefer MIC/VOICE_RECOGNITION first so Android NEVER forces earpiece/call mode or proximity black-screen (e.g., during WhatsApp calls)
    private static final int[] MIC_SOURCES = new int[]{
            MediaRecorder.AudioSource.MIC,
            MediaRecorder.AudioSource.VOICE_RECOGNITION,
            MediaRecorder.AudioSource.DEFAULT,
            MediaRecorder.AudioSource.VOICE_COMMUNICATION
    };

    private AudioRecord openMicSource(int startIdx) {
        int minBuf = AudioRecord.getMinBufferSize(
                VOICE_RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT);
        int bufSize = Math.max(minBuf, VOICE_FRAME_SAMPLES * 6);
        for (int i = startIdx; i < MIC_SOURCES.length; i++) {
            try {
                AudioRecord cand = new AudioRecord(
                        MIC_SOURCES[i], VOICE_RATE,
                        AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, bufSize);
                if (cand.getState() == AudioRecord.STATE_INITIALIZED) {
                    activeMicSourceIdx = i;
                    attachAudioEffects(cand);
                    return cand;
                }
                cand.release();
            } catch (Throwable ignored) {}
        }
        return null;
    }

    private void attachAudioEffects(AudioRecord rec) {
        releaseAudioEffects();
        try {
            int sid = rec.getAudioSessionId();
            if (AcousticEchoCanceler.isAvailable()) {
                echoCanceler = AcousticEchoCanceler.create(sid);
                if (echoCanceler != null) echoCanceler.setEnabled(true);
            }
            if (NoiseSuppressor.isAvailable()) {
                noiseSuppressor = NoiseSuppressor.create(sid);
                if (noiseSuppressor != null) noiseSuppressor.setEnabled(true);
            }
            if (AutomaticGainControl.isAvailable()) {
                autoGain = AutomaticGainControl.create(sid);
                // Keep hardware AGC OFF so it never pumps room/speaker echo into a feedback squeal
                if (autoGain != null) autoGain.setEnabled(false);
            }
        } catch (Throwable ignored) {}
    }

    private void releaseAudioEffects() {
        try { if (echoCanceler != null) echoCanceler.release(); } catch (Throwable ignored) {}
        try { if (noiseSuppressor != null) noiseSuppressor.release(); } catch (Throwable ignored) {}
        try { if (autoGain != null) autoGain.release(); } catch (Throwable ignored) {}
        echoCanceler = null;
        noiseSuppressor = null;
        autoGain = null;
    }

    public boolean startMic() {
        if (micEnabled) return true;
        try {
            AudioRecord rec = openMicSource(0);
            if (rec == null) return false;
            audioRecord = rec;
            micEnabled = true;
            rec.startRecording();
            new Thread(this::runMicCaptureLoop, "jq-voice-cap").start();
            return true;
        } catch (Throwable e) {
            stopMic();
            return false;
        }
    }

    public void stopMic() {
        micEnabled = false;
        releaseAudioEffects();
        try {
            if (audioRecord != null) {
                try { audioRecord.stop(); } catch (Throwable ignored) {}
                audioRecord.release();
            }
        } catch (Throwable ignored) {}
        audioRecord = null;
    }

    private void runMicCaptureLoop() {
        short[] pcm = new short[VOICE_FRAME_SAMPLES];
        byte[] mulaw = new byte[VOICE_FRAME_SAMPLES];
        // 280ms smooth batch for Online/WebRTC/Relay (~2.2KB u-law -> zero gaps, low latency!)
        byte[] onlineBatch = new byte[VOICE_FRAME_SAMPLES * 7];
        int batchFill = 0;
        int silentFrames = 0;
        // Dead-mic watchdog: if selected ROM AudioSource outputs pure silence for ~1.1s, switch automatically!
        int probeFrames = 0;
        int probeMaxAbs = 0;

        while (micEnabled && audioRecord != null) {
            int read;
            try {
                read = audioRecord.read(pcm, 0, pcm.length);
            } catch (Throwable e) {
                break;
            }
            if (read <= 0) continue;

            // Pass 1: Measure raw mic amplitude & apply 120Hz HPF + gentle anti-squeal LPF
            long rawSumSq = 0;
            int frameMaxAbs = 0;
            float[] filtered = new float[read];
            for (int i = 0; i < read; i++) {
                float x = (float) pcm[i];
                int rawAbs = Math.abs((int) pcm[i]);
                if (rawAbs > frameMaxAbs) frameMaxAbs = rawAbs;
                float hp = 0.89f * (hpPrevOut + x - hpPrevIn);
                hpPrevIn = x;
                hpPrevOut = hp;
                float lp = lpPrevOut + 0.62f * (hp - lpPrevOut);
                lpPrevOut = lp;
                filtered[i] = lp;
                rawSumSq += (long) (lp * lp);
            }

            // Pass 2: Smooth bounded auto-leveler (max 1.55x) + Echo-Ducking while remote speaker is active
            double frameRmsRaw = Math.sqrt((double) rawSumSq / read);
            long sinceRemote = System.currentTimeMillis() - lastRemotePlayMs;
            boolean remoteActive = sinceRemote >= 0 && sinceRemote < 220L && remotePlayEnv > 350f;
            float targetGain = 1.18f;
            if (frameRmsRaw > 450.0) {
                targetGain = (float) Math.max(0.55, Math.min(1.55, 3400.0 / frameRmsRaw));
            }
            smoothGain = smoothGain * 0.86f + targetGain * 0.14f;
            float duck = 1.0f;
            if (remoteActive) {
                if (frameRmsRaw < Math.max(1200.0, remotePlayEnv * 0.65)) {
                    duck = 0.12f;
                } else {
                    duck = 0.55f;
                }
            }
            float effGain = smoothGain * duck;

            long sumSq = 0;
            for (int i = 0; i < read; i++) {
                float norm = (filtered[i] * effGain) / 24000.0f;
                float limited = (float) Math.tanh(norm) * 24000.0f;
                short s = (short) Math.max(-30000, Math.min(30000, Math.round(limited)));
                sumSq += (long) s * s;
                mulaw[i] = linearToMulaw(s);
            }

            if (probeFrames < DEAD_MIC_PROBE_FRAMES) {
                probeFrames++;
                if (frameMaxAbs > probeMaxAbs) probeMaxAbs = frameMaxAbs;
                if (probeFrames == DEAD_MIC_PROBE_FRAMES && probeMaxAbs <= 4 && activeMicSourceIdx + 1 < MIC_SOURCES.length) {
                    // Hardware HAL returned pure silence on this AudioSource -> auto-failover to next source!
                    try {
                        AudioRecord old = audioRecord;
                        AudioRecord nextRec = openMicSource(activeMicSourceIdx + 1);
                        if (nextRec != null) {
                            audioRecord = nextRec;
                            nextRec.startRecording();
                            try { old.stop(); old.release(); } catch (Throwable ignored) {}
                            probeFrames = 0;
                            probeMaxAbs = 0;
                            continue;
                        }
                    } catch (Throwable ignored) {}
                }
            }

            int rms = (int) Math.min(100, Math.sqrt((double) sumSq / read) / 85.0);
            int gatePeak = remoteActive ? 900 : 240;
            boolean activeSpeech = (rms >= (remoteActive ? 5 : 2)) && (frameMaxAbs >= gatePeak);
            if (activeSpeech) silentFrames = 0;
            else silentFrames++;

            // Keep 6 trailing frames (240ms) after speech ends so words NEVER clip!
            boolean shouldTransmit = activeSpeech || silentFrames <= 6;

            if (shouldTransmit && !voiceLanTargets.isEmpty()) {
                byte[] idBytes = localPlayerId.getBytes(StandardCharsets.UTF_8);
                int idLen = Math.min(idBytes.length, 32);
                byte[] pkt = new byte[5 + idLen + read];
                pkt[0] = 'J'; pkt[1] = 'Q'; pkt[2] = 'V'; pkt[3] = 'O';
                pkt[4] = (byte) idLen;
                System.arraycopy(idBytes, 0, pkt, 5, idLen);
                System.arraycopy(mulaw, 0, pkt, 5 + idLen, read);
                for (String ip : voiceLanTargets) {
                    sendUdpBytes(ip, DATA_PORT, pkt);
                }
            }

            if (voiceSendOnline && shouldTransmit) {
                int copy = Math.min(read, onlineBatch.length - batchFill);
                System.arraycopy(mulaw, 0, onlineBatch, batchFill, copy);
                batchFill += copy;
                if (batchFill >= onlineBatch.length) {
                    String b64 = Base64.encodeToString(onlineBatch, 0, batchFill, Base64.NO_WRAP);
                    batchFill = 0;
                    if (listener != null) listener.onLocalVoiceChunk(b64, Math.max(rms, 1));
                }
            } else if (voiceSendOnline && batchFill > 0 && silentFrames == 7) {
                // Flush remaining speech tail cleanly
                String b64 = Base64.encodeToString(onlineBatch, 0, batchFill, Base64.NO_WRAP);
                batchFill = 0;
                if (listener != null) listener.onLocalVoiceChunk(b64, Math.max(rms, 1));
            } else if (listener != null && activeSpeech && !voiceSendOnline && (silentFrames == 0)) {
                listener.onLocalVoiceChunk("", Math.max(rms, 1));
            }
        }
    }

    public void playBase64Mulaw(String senderId, String b64) {
        if (!speakerEnabled || b64 == null || b64.isEmpty()) return;
        try {
            byte[] raw = Base64.decode(b64, Base64.DEFAULT);
            if (raw != null && raw.length > 0) {
                playMulawBytes(raw, 0, raw.length);
                if (listener != null && senderId != null) listener.onPeerSpeaking(senderId);
            }
        } catch (Throwable ignored) {}
    }

    private void ensureAudioTrack() {
        synchronized (trackLock) {
            if (audioTrack != null) return;
            try {
                int minBuf = AudioTrack.getMinBufferSize(
                        VOICE_RATE, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_16BIT);
                AudioAttributes attrs = new AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_MEDIA)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                        .build();
                AudioFormat fmt = new AudioFormat.Builder()
                        .setSampleRate(VOICE_RATE)
                        .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                        .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                        .build();
                audioTrack = new AudioTrack.Builder()
                        .setAudioAttributes(attrs)
                        .setAudioFormat(fmt)
                        .setTransferMode(AudioTrack.MODE_STREAM)
                        .setBufferSizeInBytes(Math.max(minBuf, VOICE_FRAME_SAMPLES * 12))
                        .build();
                audioTrack.setVolume(0.78f);
                try { audioTrack.setVolume(speakerVolume); } catch (Throwable ignored) {}
                audioTrack.play();
            } catch (Throwable e) {
                audioTrack = null;
            }
        }
    }

    private void ensurePlayThread() {
        if (playThreadRunning) return;
        synchronized (trackLock) {
            if (playThreadRunning) return;
            playThreadRunning = true;
            new Thread(() -> {
                while (playThreadRunning) {
                    try {
                        short[] pcm = playQueue.take();
                        if (!speakerEnabled || pcm == null || pcm.length == 0) continue;
                        ensureAudioTrack();
                        synchronized (trackLock) {
                            if (audioTrack != null) {
                                audioTrack.write(pcm, 0, pcm.length);
                            }
                        }
                    } catch (InterruptedException ie) {
                        break;
                    } catch (Throwable ignored) {}
                }
            }, "jq-voice-play").start();
        }
    }

    private void playMulawBytes(byte[] mulaw, int off, int len) {
        if (!speakerEnabled || len <= 0) return;
        ensurePlayThread();
        short[] pcm = new short[len];
        long playSumSq = 0;
        for (int i = 0; i < len; i++) {
            float raw = (float) mulawToLinear(mulaw[off + i]);
            float limited = (float) Math.tanh((raw * 0.95f) / 24500.0f) * 24500.0f;
            short sv = (short) Math.max(-28000, Math.min(28000, Math.round(limited)));
            pcm[i] = sv;
            playSumSq += (long) sv * sv;
        }
        float playRms = (float) Math.sqrt((double) playSumSq / len);
        if (playRms > 180f) {
            lastRemotePlayMs = System.currentTimeMillis();
            remotePlayEnv = remotePlayEnv * 0.6f + playRms * 0.4f;
        } else {
            remotePlayEnv *= 0.85f;
        }
        // Non-blocking enqueue so WebView / UDP RX threads NEVER stall or cause frame stutter!
        while (!playQueue.offer(pcm)) {
            playQueue.poll();
        }
    }

    public void releaseAll() {
        stopMic();
        stopLan();
        playThreadRunning = false;
        playQueue.clear();
        synchronized (trackLock) {
            try {
                if (audioTrack != null) {
                    audioTrack.stop();
                    audioTrack.release();
                }
            } catch (Throwable ignored) {}
            audioTrack = null;
        }
    }

    // ---------- Network Info Helper (Online / Wi-Fi / Hotspot / Local IP) ----------

    public String getNetworkInfoJson() {
        boolean online = false;
        boolean wifi = false;
        boolean cellular = false;
        boolean hotspot = false;
        String localIp = "";

        try {
            ConnectivityManager cm = (ConnectivityManager) ctx.getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm != null) {
                Network net = cm.getActiveNetwork();
                if (net != null) {
                    NetworkCapabilities caps = cm.getNetworkCapabilities(net);
                    if (caps != null) {
                        wifi = caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI);
                        cellular = caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR);
                        online = caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
                    }
                }
            }
        } catch (Throwable ignored) {}

        try {
            Enumeration<NetworkInterface> ifaces = NetworkInterface.getNetworkInterfaces();
            if (ifaces != null) {
                for (NetworkInterface nif : Collections.list(ifaces)) {
                    if (!nif.isUp() || nif.isLoopback()) continue;
                    String n = nif.getName() != null ? nif.getName().toLowerCase() : "";
                    for (InterfaceAddress ia : nif.getInterfaceAddresses()) {
                        InetAddress addr = ia.getAddress();
                        if (addr instanceof Inet4Address) {
                            String ip = addr.getHostAddress();
                            if (ip == null) continue;
                            if (n.contains("ap") || n.contains("swlan") || n.contains("wlan1")
                                    || ip.startsWith("192.168.43.") || ip.startsWith("192.168.137.")) {
                                hotspot = true;
                                if (localIp.isEmpty()) localIp = ip;
                            } else if (n.startsWith("wlan") || ip.startsWith("192.168.") || ip.startsWith("10.")) {
                                if (localIp.isEmpty()) localIp = ip;
                            }
                        }
                    }
                }
            }
        } catch (Throwable ignored) {}

        try {
            JSONObject obj = new JSONObject();
            obj.put("online", online);
            obj.put("wifi", wifi);
            obj.put("cellular", cellular);
            obj.put("hotspot", hotspot);
            obj.put("localIp", localIp);
            return obj.toString();
        } catch (Throwable e) {
            return "{\"online\":" + online + ",\"wifi\":" + wifi + ",\"hotspot\":" + hotspot + ",\"localIp\":\"" + localIp + "\"}";
        }
    }

    // ---------- Standard ITU-T G.711 u-law 16-bit PCM <-> 8-bit Codec ----------

    private static byte linearToMulaw(short sample) {
        final int BIAS = 0x84;
        final int CLIP = 32635;
        int sign = (sample >> 8) & 0x80;
        int mag = sign != 0 ? -sample : sample;
        if (mag > CLIP) mag = CLIP;
        mag += BIAS;
        int exp = 7;
        for (int mask = 0x4000; (mag & mask) == 0 && exp > 0; exp--, mask >>= 1) {}
        int mant = (mag >> (exp + 3)) & 0x0F;
        return (byte) ~(sign | (exp << 4) | mant);
    }

    private static short mulawToLinear(byte uByte) {
        int u = (~uByte) & 0xFF;
        int sign = u & 0x80;
        int exp = (u >> 4) & 0x07;
        int mant = u & 0x0F;
        int sample = ((mant << 3) + 0x84) << exp;
        sample -= 0x84;
        return (short) (sign != 0 ? -sample : sample);
    }
}
