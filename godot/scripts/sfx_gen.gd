extends Node
class_name SfxGen

# Procedural 16-bit PCM WAV Sound Engine for Zombie Dayjur (Godot 4 + Jolt Physics)
# Zero external codec dependencies — crisp, punchy gunfire, explosions, impacts & zombie growls on all Android devices.

const MIX_RATE: int = 22050
var _streams: Dictionary = {}
var _players: Array[AudioStreamPlayer] = []
var _next_player: int = 0
var _rng := RandomNumberGenerator.new()

func _ready() -> void:
	_rng.seed = 42077
	for i in range(14):
		var p := AudioStreamPlayer.new()
		add_child(p)
		_players.append(p)
	_build_all_sounds()

func _make_wav(samples: PackedFloat32Array) -> AudioStreamWAV:
	var n: int = samples.size()
	var bytes := PackedByteArray()
	bytes.resize(n * 2)
	for i in range(n):
		var v: int = clampi(int(samples[i] * 32767.0), -32767, 32767)
		bytes[i * 2] = v & 0xFF
		bytes[i * 2 + 1] = (v >> 8) & 0xFF
	var wav := AudioStreamWAV.new()
	wav.format = AudioStreamWAV.FORMAT_16_BITS
	wav.mix_rate = MIX_RATE
	wav.stereo = false
	wav.data = bytes
	return wav

func _build_all_sounds() -> void:
	_streams["m4"] = _gen_shot(0.16, 175.0, 58.0, 0.72)
	_streams["akm"] = _gen_shot(0.20, 145.0, 44.0, 0.85)
	_streams["sniper"] = _gen_shot(0.38, 120.0, 32.0, 0.96)
	_streams["shotgun"] = _gen_shot(0.30, 110.0, 34.0, 0.95)
	_streams["pistol"] = _gen_shot(0.13, 240.0, 82.0, 0.65)
	_streams["axe"] = _gen_swing(0.18)
	_streams["roll"] = _gen_swing(0.28)
	_streams["explosion"] = _gen_explosion(0.95)
	_streams["hit"] = _gen_tone(0.06, 880.0, 520.0, 0.45)
	_streams["headshot"] = _gen_tone(0.11, 1420.0, 980.0, 0.65)
	_streams["ui_click"] = _gen_tone(0.045, 760.0, 1080.0, 0.28)
	_streams["reload"] = _gen_reload(0.22)
	_streams["zombie"] = _gen_growl(0.45)
	_streams["hurt"] = _gen_tone(0.16, 210.0, 95.0, 0.65)
	_streams["build"] = _gen_shot(0.11, 130.0, 70.0, 0.50)
	_streams["grenade_bounce"] = _gen_tone(0.07, 460.0, 290.0, 0.40)

func _gen_shot(dur: float, f0: float, f1: float, gain: float) -> AudioStreamWAV:
	var n: int = int(dur * MIX_RATE)
	var buf := PackedFloat32Array()
	buf.resize(n)
	var phase: float = 0.0
	var lp: float = 0.0
	for i in range(n):
		var t: float = float(i) / float(MIX_RATE)
		var u: float = t / dur
		var env: float = exp(-u * 9.5)
		var freq: float = lerpf(f0, f1, clampf(u * 2.2, 0.0, 1.0))
		phase += TAU * freq / float(MIX_RATE)
		var noise: float = _rng.randf_range(-1.0, 1.0)
		lp = lerpf(lp, noise, 0.35 if u < 0.25 else 0.14)
		var crack: float = noise * exp(-u * 28.0) * 0.85
		var body: float = sin(phase) * exp(-u * 12.0) * 0.65
		var s: float = (lp * env * 0.85 + crack + body) * gain
		buf[i] = clampf(tanh(s * 1.4), -1.0, 1.0)
	return _make_wav(buf)

func _gen_explosion(dur: float) -> AudioStreamWAV:
	var n: int = int(dur * MIX_RATE)
	var buf := PackedFloat32Array()
	buf.resize(n)
	var lp: float = 0.0
	var lp2: float = 0.0
	var phase: float = 0.0
	for i in range(n):
		var t: float = float(i) / float(MIX_RATE)
		var u: float = t / dur
		var env: float = pow(1.0 - u, 1.7)
		var freq: float = lerpf(85.0, 24.0, u)
		phase += TAU * freq / float(MIX_RATE)
		var noise: float = _rng.randf_range(-1.0, 1.0)
		lp = lerpf(lp, noise, 0.12)
		lp2 = lerpf(lp2, lp, 0.08)
		var boom: float = sin(phase) * exp(-u * 4.5) * 0.85
		var s: float = (lp2 * 1.6 + boom + noise * exp(-u * 18.0) * 0.5) * env * 0.95
		buf[i] = clampf(tanh(s * 1.5), -1.0, 1.0)
	return _make_wav(buf)

func _gen_swing(dur: float) -> AudioStreamWAV:
	var n: int = int(dur * MIX_RATE)
	var buf := PackedFloat32Array()
	buf.resize(n)
	var lp: float = 0.0
	for i in range(n):
		var u: float = float(i) / float(n)
		var env: float = sin(u * PI)
		var noise: float = _rng.randf_range(-1.0, 1.0)
		lp = lerpf(lp, noise, 0.08 + u * 0.22)
		buf[i] = clampf(lp * env * 0.75, -1.0, 1.0)
	return _make_wav(buf)

func _gen_tone(dur: float, f0: float, f1: float, gain: float) -> AudioStreamWAV:
	var n: int = int(dur * MIX_RATE)
	var buf := PackedFloat32Array()
	buf.resize(n)
	var phase: float = 0.0
	for i in range(n):
		var u: float = float(i) / float(n)
		var freq: float = lerpf(f0, f1, u)
		phase += TAU * freq / float(MIX_RATE)
		var env: float = exp(-u * 7.5)
		buf[i] = clampf(sin(phase) * env * gain, -1.0, 1.0)
	return _make_wav(buf)

func _gen_reload(dur: float) -> AudioStreamWAV:
	var n: int = int(dur * MIX_RATE)
	var buf := PackedFloat32Array()
	buf.resize(n)
	for i in range(n):
		var u: float = float(i) / float(n)
		var click1: float = exp(-absf(u - 0.15) * 65.0)
		var click2: float = exp(-absf(u - 0.72) * 55.0)
		var noise: float = _rng.randf_range(-1.0, 1.0)
		buf[i] = clampf(noise * (click1 * 0.5 + click2 * 0.65), -1.0, 1.0)
	return _make_wav(buf)

func _gen_growl(dur: float) -> AudioStreamWAV:
	var n: int = int(dur * MIX_RATE)
	var buf := PackedFloat32Array()
	buf.resize(n)
	var phase: float = 0.0
	for i in range(n):
		var u: float = float(i) / float(n)
		var env: float = sin(u * PI) * 0.55
		var freq: float = 78.0 + sin(u * TAU * 4.5) * 14.0 - u * 18.0
		phase += TAU * freq / float(MIX_RATE)
		var grit: float = sin(phase) + 0.45 * sin(phase * 2.03) + 0.25 * _rng.randf_range(-1.0, 1.0)
		buf[i] = clampf(grit * env * 0.6, -1.0, 1.0)
	return _make_wav(buf)

func play(sound_name: String, vol_db: float = -4.0, pitch_jitter: float = 0.06) -> void:
	if not _streams.has(sound_name) or _players.is_empty():
		return
	var p: AudioStreamPlayer = _players[_next_player]
	_next_player = (_next_player + 1) % _players.size()
	p.stream = _streams[sound_name]
	p.volume_db = vol_db
	p.pitch_scale = 1.0 + _rng.randf_range(-pitch_jitter, pitch_jitter)
	p.play()
