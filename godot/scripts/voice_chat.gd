extends Node
class_name VoiceChat

# Squad Voice V1.0.0
# By Jv Perm
# 03-19-2000
#
# Push the mic button to talk: the phone's microphone is cut to 8 kHz u-law and
# sent through the room relay in 150 ms packets. The speaker button mutes it.

signal mic_denied

const RATE := 8000
const CHUNK := 1200
const GATE := 0.008 # quieter packets are not worth sending

var game = null
var mic_on := false
var speaker_on := true
var packets_sent := 0
var _capture: AudioEffectCapture = null
var _mic: AudioStreamPlayer = null
var _out: Dictionary = {} # player id -> AudioStreamPlayer
var _chunk := PackedByteArray()
var _step_at := 0.0
var _sum := 0.0
var _count := 0
var _energy := 0.0

func setup(g) -> void:
	game = g
	process_mode = Node.PROCESS_MODE_ALWAYS
	get_tree().on_request_permissions_result.connect(_on_permission)

func set_mic(on: bool) -> void:
	mic_on = on
	if not on:
		_stop()
		return
	# Android answers later through _on_permission when it has to ask.
	if OS.get_name() == "Android" and not OS.request_permission("RECORD_AUDIO"):
		return
	_start()

func set_speaker(on: bool) -> void:
	speaker_on = on
	if not on:
		for id in _out:
			(_out[id] as AudioStreamPlayer).stop()

func _on_permission(permission: String, granted: bool) -> void:
	if not permission.ends_with("RECORD_AUDIO") or not mic_on:
		return
	if granted:
		_start()
	else:
		mic_on = false
		mic_denied.emit()

func _start() -> void:
	if _mic != null:
		return
	var bus: int = AudioServer.get_bus_index("Mic")
	if bus < 0:
		AudioServer.add_bus()
		bus = AudioServer.bus_count - 1
		AudioServer.set_bus_name(bus, "Mic")
		AudioServer.set_bus_mute(bus, true) # never play my own voice back
		AudioServer.add_bus_effect(bus, AudioEffectCapture.new())
	_capture = AudioServer.get_bus_effect(bus, 0)
	_capture.clear_buffer()
	_mic = AudioStreamPlayer.new()
	_mic.stream = AudioStreamMicrophone.new()
	_mic.bus = "Mic"
	add_child(_mic)
	_mic.play()

func _stop() -> void:
	if _mic != null:
		_mic.stop()
		_mic.queue_free()
		_mic = null
	_chunk.clear()
	_energy = 0.0

func _process(_delta: float) -> void:
	if _mic == null or _capture == null:
		return
	var available: int = _capture.get_frames_available()
	if available <= 0:
		return
	var frames: PackedVector2Array = _capture.get_buffer(available)
	if game.cloud.has_friends():
		feed(frames, AudioServer.get_mix_rate())

func feed(frames: PackedVector2Array, rate: float) -> void:
	var step: float = rate / RATE
	for f in frames:
		_sum += (f.x + f.y) * 0.5
		_count += 1
		_step_at += 1.0
		if _step_at < step:
			continue
		_step_at -= step
		var v: float = _sum / _count
		_sum = 0.0
		_count = 0
		_energy += v * v
		_chunk.append(encode(v))
		if _chunk.size() >= CHUNK:
			if _energy / CHUNK > GATE * GATE:
				game.cloud.send_room({"t": "vc", "id": game.cloud.my_id(), "d": Marshalls.raw_to_base64(_chunk)})
				packets_sent += 1
			_chunk.clear()
			_energy = 0.0

static func encode(v: float) -> int:
	var m: float = log(1.0 + 255.0 * minf(1.0, absf(v))) / log(256.0)
	return (0 if v >= 0.0 else 128) + roundi(m * 127.0)

static func decode(b: int) -> float:
	var s: float = (pow(256.0, float(b & 127) / 127.0) - 1.0) / 255.0
	return s if b < 128 else -s

func receive(id: String, data: String) -> void:
	if not speaker_on or data.is_empty() or data.length() > 8000:
		return
	var bytes: PackedByteArray = Marshalls.base64_to_raw(data)
	if not _out.has(id):
		var player := AudioStreamPlayer.new()
		var gen := AudioStreamGenerator.new()
		gen.mix_rate = RATE
		gen.buffer_length = 0.8
		player.stream = gen
		add_child(player)
		_out[id] = player
	var out: AudioStreamPlayer = _out[id]
	if not out.playing:
		out.play()
	var playback: AudioStreamGeneratorPlayback = out.get_stream_playback()
	var frames := PackedVector2Array()
	frames.resize(bytes.size())
	for i in bytes.size():
		var v: float = decode(bytes[i])
		frames[i] = Vector2(v, v)
	if playback != null and playback.can_push_buffer(frames.size()):
		playback.push_buffer(frames)
