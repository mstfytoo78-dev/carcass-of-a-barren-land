# ReloadAnim V1.0.0
# By Jv Perm
# 03-19-2000
extends RefCounted
class_name ReloadAnim

# Each gun is reloaded its own way. A track is a list of keys over 0..1; the rig
# asks where the hands and the loose parts are at any moment in between.

const SEATED := 0 # magazine in the gun
const IN_HAND := 1 # follows the left hand
const GONE := 2 # dropped or not yet drawn
const FALL := 3 # slides out on its own

const TILT := Vector3(0.28, 0.0, -0.32)
const DROP := Vector3(0.0, -0.06, 0.0)

# Where the magazine is held, in weapon space (-Z forward).
static func hold_point(wep_id: String) -> Vector3:
	match wep_id:
		"m4": return Vector3(0.0, -0.11, -0.11)
		"rifle": return Vector3(0.0, -0.13, -0.17)
		"m60": return Vector3(0.0, -0.09, -0.14)
		"pistol": return Vector3(0.0, -0.10, 0.02)
		"sniper": return Vector3(0.0, -0.07, -0.10)
		"shotgun": return Vector3(0.0, -0.03, -0.08)
		"flare_gun": return Vector3(0.0, 0.07, -0.04)
	return Vector3.ZERO

static func _point(wep_id: String, key: String, sk: Dictionary) -> Vector3:
	var hold := hold_point(wep_id)
	match key:
		"grip_l": return sk["grip_l"]
		"grip_r": return sk["grip_r"]
		"mag", "port", "breech": return hold
		"mag_low": return hold + Vector3(0.0, -0.10, 0.01)
		"bolt":
			match wep_id:
				"m4": return Vector3(-0.032, 0.025, -0.08)
				"rifle": return Vector3(0.035, 0.065, -0.12)
				"m60": return Vector3(0.045, 0.062, -0.07)
				"sniper": return Vector3(0.040, 0.055, 0.04)
				"pistol": return Vector3(-0.022, 0.085, 0.06)
		"bolt_back":
			match wep_id:
				"rifle": return Vector3(0.035, 0.065, -0.03)
				"m60": return Vector3(0.045, 0.062, 0.04)
				"sniper": return Vector3(0.045, 0.085, 0.13)
				"pistol": return Vector3(-0.022, 0.085, 0.11)
		"tray": return Vector3(0.0, 0.11, -0.13)
		"cover": return Vector3(0.0, 0.135, 0.06)
		"pump": return sk["grip_l"]
		"pump_back": return (sk["grip_l"] as Vector3) + Vector3(0.0, 0.0, 0.09)
	return sk["grip_l"]

const COVER_HINGE := Vector3(0.0, 0.09, -0.21)
const BREAK_HINGE := Vector3(0.0, 0.045, -0.04)

static func _hinged(hinge: Vector3, angle: float) -> Transform3D:
	var b := Basis(Vector3.RIGHT, angle)
	return Transform3D(b, hinge - b * hinge)

static func _k(u: float, l: String, o: Dictionary = {}) -> Dictionary:
	var d := {"u": u, "l": l, "r": "grip_r", "mag": SEATED, "rot": TILT, "pos": DROP,
		"bolt": 0.0, "pump": 0.0, "cover": 0.0, "open": 0.0, "fall": 0.0, "arrow": true}
	d.merge(o, true)
	return d

static func _rest(u: float) -> Dictionary:
	return _k(u, "grip_l", {"rot": Vector3.ZERO, "pos": Vector3.ZERO})

static func _track(wep_id: String, shells: int) -> Array:
	match wep_id:
		"m4":
			return [_rest(0.0), _k(0.12, "mag"), _k(0.20, "mag", {"mag": IN_HAND}),
				_k(0.30, "mag_low", {"mag": IN_HAND}), _k(0.42, "pouch", {"mag": GONE}),
				_k(0.50, "pouch", {"mag": IN_HAND}), _k(0.66, "mag_low", {"mag": IN_HAND}),
				_k(0.72, "mag"), _k(0.86, "bolt"), _rest(1.0)]
		"rifle":
			return [_rest(0.0), _k(0.11, "mag"), _k(0.18, "mag", {"mag": IN_HAND}),
				_k(0.27, "mag_low", {"mag": IN_HAND}), _k(0.38, "pouch", {"mag": GONE}),
				_k(0.45, "pouch", {"mag": IN_HAND}), _k(0.59, "mag_low", {"mag": IN_HAND}),
				_k(0.65, "mag"), _k(0.74, "bolt"), _k(0.82, "bolt_back", {"bolt": 1.0}),
				_k(0.87, "bolt"), _rest(1.0)]
		"m60":
			var o := {"cover": 1.0}
			return [_rest(0.0), _k(0.08, "cover"), _k(0.16, "cover", o),
				_k(0.24, "mag", o), _k(0.30, "mag_low", {"cover": 1.0, "mag": IN_HAND}),
				_k(0.40, "pouch", {"cover": 1.0, "mag": GONE}), _k(0.46, "pouch", {"cover": 1.0, "mag": IN_HAND}),
				_k(0.55, "mag_low", {"cover": 1.0, "mag": IN_HAND}), _k(0.59, "mag", o),
				_k(0.65, "tray", o), _k(0.71, "cover", o), _k(0.77, "cover"),
				_k(0.83, "grip_l", {"r": "bolt"}), _k(0.90, "grip_l", {"r": "bolt_back", "bolt": 1.0}),
				_k(0.94, "grip_l", {"r": "bolt"}), _rest(1.0)]
		"sniper":
			return [_rest(0.0), _k(0.10, "grip_l", {"r": "bolt"}), _k(0.18, "grip_l", {"r": "bolt_back"}),
				_k(0.25, "mag", {"r": "bolt_back"}), _k(0.30, "mag", {"r": "bolt_back", "mag": IN_HAND}),
				_k(0.40, "pouch", {"r": "bolt_back", "mag": GONE}), _k(0.49, "pouch", {"r": "bolt_back", "mag": IN_HAND}),
				_k(0.62, "mag_low", {"r": "bolt_back", "mag": IN_HAND}), _k(0.68, "mag", {"r": "bolt_back"}),
				_k(0.76, "grip_l", {"r": "bolt_back"}), _k(0.86, "grip_l", {"r": "bolt"}), _rest(1.0)]
		"shotgun":
			var out: Array = [_rest(0.0)]
			var n := clampi(shells, 1, 6)
			var w := 0.70 / n
			for i in n:
				var a := 0.08 + i * w
				out.append(_k(a, "pouch", {"mag": IN_HAND}))
				out.append(_k(a + w * 0.65, "port", {"mag": IN_HAND}))
				out.append(_k(a + w * 0.85, "port", {"mag": GONE}))
			out.append_array([_k(0.81, "pump", {"mag": GONE}), _k(0.88, "pump_back", {"mag": GONE, "pump": 1.0}),
				_k(0.94, "pump", {"mag": GONE}), _rest(1.0)])
			return out
		"pistol":
			var up := Vector3(0.42, 0.0, -0.45)
			return [_rest(0.0), _k(0.08, "grip_l", {"rot": up, "mag": FALL}),
				_k(0.24, "pouch", {"rot": up, "mag": FALL, "fall": 1.0}), _k(0.30, "pouch", {"rot": up, "mag": IN_HAND}),
				_k(0.52, "mag_low", {"rot": up, "mag": IN_HAND}), _k(0.60, "mag", {"rot": up}),
				_k(0.72, "bolt"), _k(0.81, "bolt_back"), _k(0.86, "bolt"), _rest(1.0)]
		"flare_gun":
			var tip := Vector3(0.10, 0.0, -0.25)
			return [_rest(0.0), _k(0.10, "breech", {"rot": tip, "mag": GONE}),
				_k(0.20, "breech", {"rot": tip, "mag": GONE, "open": 1.0}),
				_k(0.28, "breech", {"rot": tip, "mag": IN_HAND, "open": 1.0}),
				_k(0.44, "pouch", {"rot": tip, "mag": GONE, "open": 1.0}),
				_k(0.52, "pouch", {"rot": tip, "mag": IN_HAND, "open": 1.0}),
				_k(0.70, "breech", {"rot": tip, "mag": GONE, "open": 1.0}),
				_k(0.80, "breech", {"rot": tip, "mag": GONE, "open": 1.0}),
				_k(0.89, "breech", {"rot": tip, "mag": GONE}), _rest(1.0)]
		"bow":
			var still := {"rot": Vector3.ZERO, "pos": Vector3.ZERO, "arrow": false}
			return [_k(0.0, "grip_l", still), _k(0.45, "grip_l", {"rot": Vector3.ZERO, "pos": Vector3.ZERO, "arrow": false, "r": "quiver"}),
				_rest(1.0)]
	return []

# [moment, sound] pairs for one reload.
static func events(wep_id: String, shells: int) -> Array:
	match wep_id:
		"m4": return [[0.19, "mag_out"], [0.70, "mag_in"], [0.86, "latch"]]
		"rifle": return [[0.17, "mag_out"], [0.63, "mag_in"], [0.78, "rack"]]
		"m60": return [[0.10, "latch"], [0.27, "mag_out"], [0.57, "mag_in"], [0.75, "latch"], [0.85, "rack"]]
		"sniper": return [[0.11, "rack"], [0.28, "mag_out"], [0.66, "mag_in"], [0.79, "rack"]]
		"pistol": return [[0.09, "mag_out"], [0.59, "mag_in"], [0.80, "rack"]]
		"flare_gun": return [[0.12, "latch"], [0.30, "shell"], [0.69, "shell"], [0.86, "latch"]]
		"bow": return [[0.5, "shell"]]
		"shotgun":
			var out: Array = []
			var n := clampi(shells, 1, 6)
			for i in n:
				out.append([0.08 + (i + 0.68) * 0.70 / n, "shell"])
			out.append([0.84, "rack"])
			return out
	return [[0.1, "reload"]]

static func sample(wep_id: String, u: float, shells: int) -> Dictionary:
	if u <= 0.0:
		return {}
	var keys := _track(wep_id, shells)
	if keys.is_empty():
		return {}
	var i := 0
	while i < keys.size() - 2 and u >= float(keys[i + 1]["u"]):
		i += 1
	var a: Dictionary = keys[i]
	var b: Dictionary = keys[i + 1]
	var t := smoothstep(0.0, 1.0, clampf((u - float(a["u"])) / maxf(0.001, float(b["u"]) - float(a["u"])), 0.0, 1.0))
	var s := {"la": a["l"], "lb": b["l"], "ra": a["r"], "rb": b["r"], "t": t, "mag": a["mag"], "arrow": a["arrow"]}
	for f in ["bolt", "pump", "cover", "open", "fall"]:
		s[f] = lerpf(a[f], b[f], t)
	s["rot"] = (a["rot"] as Vector3).lerp(b["rot"], t)
	s["pos"] = (a["pos"] as Vector3).lerp(b["pos"], t)
	return s

static func _at(wep_id: String, key: String, s: Dictionary, sk: Dictionary, xf: Transform3D, pouch: Vector3, quiver: Vector3) -> Vector3:
	match key:
		"pouch": return pouch
		"quiver": return quiver
		"cover": return xf * (_hinged(COVER_HINGE, -0.95 * float(s["cover"])) * _point(wep_id, key, sk))
	return xf * _point(wep_id, key, sk)

# Hand target in the arm space; side is "l" or "r".
static func hand(wep_id: String, side: String, s: Dictionary, sk: Dictionary, xf: Transform3D, pouch: Vector3, quiver: Vector3) -> Vector3:
	var a := _at(wep_id, s[side + "a"], s, sk, xf, pouch, quiver)
	var b := _at(wep_id, s[side + "b"], s, sk, xf, pouch, quiver)
	return a.lerp(b, s["t"])

# Moves the loose parts of a weapon model; an empty sample puts everything back.
static func pose_parts(parts: Dictionary, wep_id: String, s: Dictionary, xf: Transform3D, hand_l: Vector3) -> void:
	if parts.is_empty():
		return
	var mag: Node3D = parts.get("Mag")
	if mag != null:
		var state: int = s.get("mag", SEATED)
		var prop: bool = mag.get_meta("prop", false)
		mag.visible = state != GONE and not (prop and state == SEATED)
		match state:
			IN_HAND: mag.position = xf.affine_inverse() * hand_l - hold_point(wep_id)
			FALL: mag.position = Vector3(0.0, -0.7, 0.05) * float(s["fall"]) * float(s["fall"])
			_: mag.position = Vector3.ZERO
	var bolt: Node3D = parts.get("Bolt")
	if bolt != null:
		bolt.position = Vector3(0.0, 0.0, (0.085 if wep_id == "rifle" else 0.11) * float(s.get("bolt", 0.0)))
	var pump: Node3D = parts.get("Pump")
	if pump != null:
		pump.position = Vector3(0.0, 0.0, 0.09 * float(s.get("pump", 0.0)))
	var cover: Node3D = parts.get("Cover")
	if cover != null:
		cover.transform = _hinged(COVER_HINGE, -0.95 * float(s.get("cover", 0.0)))
	var brk: Node3D = parts.get("Break")
	if brk != null:
		brk.transform = _hinged(BREAK_HINGE, -0.65 * float(s.get("open", 0.0)))
	var arrow: Node3D = parts.get("Arrow")
	if arrow != null:
		arrow.visible = s.get("arrow", true)
