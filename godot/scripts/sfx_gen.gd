extends Node
class_name SfxGen

# Hybrid Real-Audio + Procedural 16-bit PCM Sound Engine with 3D Spatial Audio (v1.8.2.B)
# - Real converted .ogg recordings from assets/sfx/ (zombie_voice, flesh_blood, flesh_tear, flesh_bone_tear)
# - Separate Vehicle & Engine volume slider + 3D Directional Spatial Audio Pool (AudioStreamPlayer3D)
# - Survival SFX: chop wood, mine stone, craft, pickup, eat/drink, door open, achievement fanfare!

const MIX_RATE: int = 22050
var settings: GameSettings = null

var _streams: Dictionary = {}
var _players: Array[AudioStreamPlayer] = []
var _stop_timers: Array[float] = []
var _next_player: int = 0

var _players_3d: Array[AudioStreamPlayer3D] = []
var _stop_timers_3d: Array[float] = []
var _next_player_3d: int = 0

var _engine_player: AudioStreamPlayer
var _rng := RandomNumberGenerator.new()

func _ready() -> void:
	_rng.seed = 42077
	for i in range(16):
		var p := AudioStreamPlayer.new()
		add_child(p)
		_players.append(p)
		_stop_timers.append(0.0)

	for j in range(10):
		var p3 := AudioStreamPlayer3D.new()
		p3.max_distance = 75.0
		p3.unit_size = 6.5
		p3.attenuation_model = AudioStreamPlayer3D.ATTENUATION_INVERSE_DISTANCE
		add_child(p3)
		_players_3d.append(p3)
		_stop_timers_3d.append(0.0)

	_engine_player = AudioStreamPlayer.new()
	_engine_player.volume_db = -80.0
	add_child(_engine_player)

	_build_all_sounds()
	_load_real_ogg_recordings()

func _process(delta: float) -> void:
	for i in range(_stop_timers.size()):
		if _stop_timers[i] > 0.0:
			_stop_timers[i] -= delta
			if _stop_timers[i] <= 0.0 and _players[i].playing:
				_players[i].stop()
	for j in range(_stop_timers_3d.size()):
		if _stop_timers_3d[j] > 0.0:
			_stop_timers_3d[j] -= delta
			if _stop_timers_3d[j] <= 0.0 and _players_3d[j].playing:
				_players_3d[j].stop()

func set_settings(s: GameSettings) -> void:
	settings = s

func _load_real_ogg_recordings() -> void:
	var ogg_map: Dictionary = {
		"zombie": "res://assets/sfx/zombie_voice.ogg",
		"flesh_blood": "res://assets/sfx/flesh_blood.ogg",
		"flesh_tear": "res://assets/sfx/flesh_tear.ogg",
		"flesh_bone": "res://assets/sfx/flesh_bone_tear.ogg",
	}
	for k in ogg_map.keys():
		var path: String = str(ogg_map[k])
		if ResourceLoader.exists(path):
			var res: Resource = ResourceLoader.load(path)
			if res is AudioStream:
				_streams[k] = res

func _make_wav(samples: PackedFloat32Array, loop_mode: bool = false) -> AudioStreamWAV:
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
	if loop_mode:
		wav.loop_mode = AudioStreamWAV.LOOP_FORWARD
		wav.loop_begin = 0
		wav.loop_end = n
	return wav

func _build_all_sounds() -> void:
	_streams["m4"] = _gen_shot(0.16, 175.0, 58.0, 0.72)
	_streams["akm"] = _gen_shot(0.20, 145.0, 44.0, 0.85)
	_streams["sniper"] = _gen_shot(0.38, 120.0, 32.0, 0.96)
	_streams["shotgun"] = _gen_shot(0.32, 108.0, 32.0, 0.96)
	_streams["pistol"] = _gen_shot(0.13, 240.0, 82.0, 0.65)
	_streams["axe"] = _gen_swing(0.18)
	_streams["roll"] = _gen_swing(0.28)
	_streams["explosion"] = _gen_explosion(0.95)
	_streams["hit"] = _gen_tone(0.06, 880.0, 520.0, 0.45)
	_streams["headshot"] = _gen_tone(0.11, 1420.0, 980.0, 0.65)
	_streams["ui_click"] = _gen_tone(0.045, 760.0, 1080.0, 0.28)
	_streams["reload"] = _gen_reload(0.22)
	_streams["fuel"] = _gen_glug(0.6)
	# Reload handling: [start, pitch Hz, loudness, decay] knocks plus a metal scrape.
	_streams["heart"] = _gen_thumps(0.5, [[0.0, 62.0, 0.95], [0.19, 50.0, 0.65]])
	_streams["thud"] = _gen_mech(0.4, [[0.0, 75.0, 0.95, 16.0], [0.03, 140.0, 0.45, 34.0]])
	_streams["mag_out"] = _gen_mech(0.20, [[0.0, 2100.0, 0.55, 140.0], [0.07, 420.0, 0.40, 60.0]], Vector2(0.01, 0.12))
	_streams["mag_in"] = _gen_mech(0.22, [[0.0, 520.0, 0.50, 70.0], [0.08, 1500.0, 0.75, 110.0]], Vector2(0.0, 0.07))
	_streams["rack"] = _gen_mech(0.34, [[0.0, 1300.0, 0.55, 90.0], [0.17, 900.0, 0.85, 75.0], [0.19, 2600.0, 0.4, 130.0]], Vector2(0.02, 0.15))
	_streams["latch"] = _gen_mech(0.14, [[0.0, 2400.0, 0.65, 150.0], [0.04, 1100.0, 0.4, 110.0]])
	_streams["shell"] = _gen_mech(0.14, [[0.0, 380.0, 0.55, 65.0], [0.035, 1700.0, 0.35, 160.0]])
	_streams["zombie"] = _gen_growl(0.45)
	_streams["scream"] = _gen_scream(0.85)
	_streams["spit"] = _gen_step(0.10, 0.52, 0.58)
	_streams["flesh_blood"] = _gen_step(0.11, 0.28, 0.55)
	_streams["flesh_tear"] = _gen_step(0.12, 0.42, 0.60)
	_streams["flesh_bone"] = _gen_shot(0.09, 320.0, 90.0, 0.62)
	_streams["hurt"] = _gen_tone(0.16, 210.0, 95.0, 0.65)
	_streams["build"] = _gen_shot(0.11, 130.0, 70.0, 0.50)
	_streams["grenade_bounce"] = _gen_tone(0.07, 460.0, 290.0, 0.40)
	_streams["step_concrete"] = _gen_step(0.08, 0.26, 0.42)
	_streams["step_grass"] = _gen_step(0.09, 0.16, 0.36)
	_streams["step_snow"] = _gen_step(0.10, 0.34, 0.38)
	_streams["step_sand"] = _gen_step(0.10, 0.20, 0.34)
	_streams["step_wood"] = _gen_tone(0.075, 190.0, 85.0, 0.42)
	_streams["chop"] = _gen_shot(0.10, 165.0, 75.0, 0.55)
	_streams["mine"] = _gen_tone(0.11, 1180.0, 620.0, 0.48)
	_streams["pickup"] = _gen_tone(0.10, 580.0, 960.0, 0.42)
	_streams["craft"] = _gen_tone(0.15, 440.0, 880.0, 0.45)
	_streams["eat"] = _gen_step(0.12, 0.38, 0.45)
	_streams["drink"] = _gen_tone(0.14, 340.0, 620.0, 0.36)
	_streams["door"] = _gen_tone(0.18, 160.0, 115.0, 0.48)
	_streams["achievement"] = _gen_fanfare(0.45)
	_engine_player.stream = _gen_engine_loop(0.55)

func _gen_mech(dur: float, knocks: Array, scrape: Vector2 = Vector2.ZERO) -> AudioStreamWAV:
	var n: int = int(dur * MIX_RATE)
	var buf := PackedFloat32Array()
	buf.resize(n)
	var lp: float = 0.0
	for i in n:
		var t: float = float(i) / MIX_RATE
		var noise: float = _rng.randf_range(-1.0, 1.0)
		var v: float = 0.0
		for k in knocks:
			var since: float = t - float(k[0])
			if since >= 0.0:
				v += (noise * 0.55 + sin(TAU * float(k[1]) * since) * 0.45) * float(k[2]) * exp(-since * float(k[3]))
		if t > scrape.x and t < scrape.y:
			lp = lerpf(lp, noise, 0.35)
			v += lp * 0.22
		buf[i] = clampf(v, -1.0, 1.0)
	return _make_wav(buf)

# Low soft knocks, as [start, pitch Hz, loudness].
func _gen_thumps(dur: float, beats: Array) -> AudioStreamWAV:
	var n: int = int(dur * MIX_RATE)
	var buf := PackedFloat32Array()
	buf.resize(n)
	for i in n:
		var t: float = float(i) / MIX_RATE
		var v: float = 0.0
		for b in beats:
			var since: float = t - float(b[0])
			if since >= 0.0:
				v += sin(TAU * float(b[1]) * since) * float(b[2]) * exp(-since * 20.0) * minf(1.0, since * 200.0)
		buf[i] = clampf(v, -1.0, 1.0)
	return _make_wav(buf)

# Petrol pouring into a tank: a run of rising bubbles over a soft hiss.
func _gen_glug(dur: float) -> AudioStreamWAV:
	var n: int = int(dur * MIX_RATE)
	var buf := PackedFloat32Array()
	buf.resize(n)
	var ph: float = 0.0
	var lp: float = 0.0
	for i in n:
		var t: float = float(i) / MIX_RATE
		var g: float = fmod(t, 0.2) / 0.2
		ph += TAU * lerpf(140.0, 330.0, g) / MIX_RATE
		lp = lerpf(lp, _rng.randf_range(-1.0, 1.0), 0.14)
		buf[i] = sin(ph) * sin(PI * g) * 0.32 + lp * 0.2
	return _make_wav(buf)

func _gen_fanfare(dur: float) -> AudioStreamWAV:
	var n: int = int(dur * MIX_RATE)
	var buf := PackedFloat32Array()
	buf.resize(n)
	var ph1: float = 0.0
	var ph2: float = 0.0
	for i in range(n):
		var u: float = float(i) / float(n)
		var f: float = 523.25 if u < 0.30 else (659.25 if u < 0.60 else 783.99)
		ph1 += TAU * f / float(MIX_RATE)
		ph2 += TAU * (f * 1.5) / float(MIX_RATE)
		var env: float = sin(minf(1.0, u * 12.0) * PI * 0.5) * exp(-maxf(0.0, u - 0.55) * 4.5)
		buf[i] = clampf((sin(ph1) * 0.65 + sin(ph2) * 0.28) * env * 0.55, -1.0, 1.0)
	return _make_wav(buf)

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

func _gen_step(dur: float, lp_k: float, gain: float) -> AudioStreamWAV:
	var n: int = int(dur * MIX_RATE)
	var buf := PackedFloat32Array()
	buf.resize(n)
	var lp: float = 0.0
	for i in range(n):
		var u: float = float(i) / float(n)
		var env: float = sin(u * PI) * exp(-u * 5.0)
		lp = lerpf(lp, _rng.randf_range(-1.0, 1.0), lp_k)
		buf[i] = clampf(lp * env * gain * 1.5, -1.0, 1.0)
	return _make_wav(buf)

func _gen_engine_loop(dur: float) -> AudioStreamWAV:
	var n: int = int(dur * MIX_RATE)
	var buf := PackedFloat32Array()
	buf.resize(n)
	var cycles: float = 28.0
	for i in range(n):
		var ph: float = TAU * cycles * float(i) / float(n)
		var s: float = sin(ph) * 0.45 + sin(ph * 2.0) * 0.28 + sin(ph * 3.0) * 0.14 + sin(ph * 0.5) * 0.22
		buf[i] = clampf(tanh(s * 1.2) * 0.42, -1.0, 1.0)
	return _make_wav(buf, true)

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

func _gen_scream(dur: float) -> AudioStreamWAV:
	var n: int = int(dur * MIX_RATE)
	var buf := PackedFloat32Array()
	buf.resize(n)
	var phase: float = 0.0
	for i in range(n):
		var u: float = float(i) / float(n)
		var env: float = sin(clampf(u / 0.12, 0.0, 1.0) * PI * 0.5) * sin(clampf((1.0 - u) / 0.55, 0.0, 1.0) * PI * 0.5)
		var freq: float = 340.0 + sin(u * TAU * 7.0) * 60.0 + u * 540.0
		phase += TAU * freq / float(MIX_RATE)
		var grit: float = sin(phase) + 0.5 * sin(phase * 2.01) + 0.35 * _rng.randf_range(-1.0, 1.0)
		buf[i] = clampf(grit * env * 0.75, -1.0, 1.0)
	return _make_wav(buf)

func update_engine(active: bool, speed_kmh: float) -> void:
	if _engine_player == null:
		return
	if not active:
		if _engine_player.playing:
			_engine_player.stop()
		return
	var base_db: float = lerpf(-15.0, -5.0, clampf(speed_kmh / 75.0, 0.0, 1.0))
	_engine_player.volume_db = settings.get_vehicle_db(base_db) if settings != null else base_db
	_engine_player.pitch_scale = lerpf(0.78, 1.95, clampf(speed_kmh / 85.0, 0.0, 1.0))
	if not _engine_player.playing:
		_engine_player.play()

func play(sound_name: String, vol_db: float = -4.0, pitch_jitter: float = 0.06) -> void:
	if not _streams.has(sound_name) or _players.is_empty():
		return
	var idx: int = _next_player
	var p: AudioStreamPlayer = _players[idx]
	_next_player = (_next_player + 1) % _players.size()
	p.stream = _streams[sound_name]
	p.volume_db = settings.get_sfx_db(vol_db) if settings != null else vol_db
	p.pitch_scale = 1.0 + _rng.randf_range(-pitch_jitter, pitch_jitter)
	if sound_name == "zombie" and p.stream is AudioStreamOggVorbis:
		var clip_len: float = p.stream.get_length()
		var start_sec: float = _rng.randf_range(0.0, maxf(0.0, clip_len - 1.8)) if clip_len > 2.2 else 0.0
		_stop_timers[idx] = 1.55
		p.play(start_sec)
	else:
		_stop_timers[idx] = 0.0
		p.play()

# True 3D Directional Spatial Audio (AudioStreamPlayer3D when settings.audio_3d is ON!)
func play_at(sound_name: String, world_pos: Vector3, vol_db: float = -2.0, pitch_jitter: float = 0.08) -> void:
	if settings != null and not settings.audio_3d:
		play(sound_name, vol_db - 2.0, pitch_jitter)
		return
	if not _streams.has(sound_name) or _players_3d.is_empty():
		return
	var idx: int = _next_player_3d
	var p3: AudioStreamPlayer3D = _players_3d[idx]
	_next_player_3d = (_next_player_3d + 1) % _players_3d.size()
	p3.global_position = world_pos
	p3.stream = _streams[sound_name]
	var db_val: float = settings.get_ambient_db(vol_db) if (settings != null and sound_name == "zombie") else (settings.get_sfx_db(vol_db) if settings != null else vol_db)
	p3.volume_db = db_val
	p3.pitch_scale = 1.0 + _rng.randf_range(-pitch_jitter, pitch_jitter)
	if sound_name == "zombie" and p3.stream is AudioStreamOggVorbis:
		var clip_len: float = p3.stream.get_length()
		var start_sec: float = _rng.randf_range(0.0, maxf(0.0, clip_len - 1.8)) if clip_len > 2.2 else 0.0
		_stop_timers_3d[idx] = 1.55
		p3.play(start_sec)
	else:
		_stop_timers_3d[idx] = 0.0
		p3.play()

func play_gore(is_headshot: bool = false) -> void:
	if is_headshot:
		play("flesh_bone", -3.5, 0.10)
	else:
		play("flesh_blood" if _rng.randf() < 0.5 else "flesh_tear", -4.5, 0.12)
