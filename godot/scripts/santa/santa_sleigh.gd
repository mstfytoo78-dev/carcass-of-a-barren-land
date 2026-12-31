# SantaSleigh V1.0.0
# By Jv Perm
# 03-19-2000
extends Node3D
class_name SantaSleigh

# The flying sleigh: eight shadow reindeer in pairs, gifts stacked behind the
# seat. It faces +z. `gallop` drives the legs while it flies.

const SEAT := Vector3(0.0, 0.25, -0.5)

var gallop: float = 1.0
var _t := 0.0
var _legs: Array = [] # [hip, knee, phase]
var _heads: Array[Node3D] = []
var _bells: AudioStreamPlayer3D

var _hide: StandardMaterial3D
var _hide_light: StandardMaterial3D
var _antler: StandardMaterial3D
var _eye: StandardMaterial3D
var _red: StandardMaterial3D
var _gold: StandardMaterial3D
var _leather: StandardMaterial3D
var _green: StandardMaterial3D
var _white: StandardMaterial3D

func build(game = null) -> void:
	_hide = SantaCastle.mk_mat(Color(0.17, 0.11, 0.08), 0.95)
	_hide_light = SantaCastle.mk_mat(Color(0.52, 0.45, 0.40), 0.95)
	_antler = SantaCastle.mk_mat(Color(0.70, 0.62, 0.46), 0.7)
	_eye = SantaCastle.mk_mat(Color(1.0, 0.12, 0.04), 0.4, 0.0, 3.2)
	_red = SantaCastle.mk_mat(Color(0.50, 0.02, 0.04), 0.45, 0.2)
	_gold = SantaCastle.mk_mat(Color(0.90, 0.68, 0.22), 0.3, 0.8, 0.25)
	_leather = SantaCastle.mk_mat(Color(0.10, 0.05, 0.03), 0.8)
	_green = SantaCastle.mk_mat(Color(0.05, 0.34, 0.16), 0.6)
	_white = SantaCastle.mk_mat(Color(0.93, 0.93, 0.95), 0.8)
	_build_sleigh()
	for row in 4:
		for side in [-1.0, 1.0]:
			_reindeer(Vector3(side * 1.05, -0.6, 3.6 + row * 2.6), row * 1.3 + side * 0.5)
	for side in [-1.0, 1.0]:
		_rod(Vector3(side * 0.95, 0.75, 1.3), Vector3(side * 0.55, 0.75, 11.4), 0.025, _leather)
		_rod(Vector3(side * 0.95, 0.6, 1.3), Vector3(side * 1.05, 0.4, 11.4), 0.02, _leather)
	_bells = AudioStreamPlayer3D.new()
	var stream: AudioStreamOggVorbis = load("res://assets/audio/santa/bells.ogg")
	if stream != null:
		stream.loop = true
		_bells.stream = stream
	_bells.unit_size = 30.0
	_bells.max_distance = 400.0
	_bells.volume_db = game.settings.get_sfx_db(0.0) if game != null and game.settings != null else 0.0
	add_child(_bells)
	MeshMerge.merge(self)

func ring(flag: bool) -> void:
	gallop = 1.0 if flag else 0.0
	if _bells == null:
		return
	if flag and not _bells.playing:
		_bells.play()
	elif not flag:
		_bells.stop()

func _part(parent: Node3D, mesh: Mesh, mat: Material, pos: Vector3, rot: Vector3 = Vector3.ZERO) -> void:
	var mi := MeshInstance3D.new()
	mi.mesh = mesh
	mi.material_override = mat
	mi.position = pos
	mi.rotation = rot
	parent.add_child(mi)

func _box(parent: Node3D, size: Vector3, mat: Material, pos: Vector3, rot: Vector3 = Vector3.ZERO) -> void:
	var m := BoxMesh.new()
	m.size = size
	_part(parent, m, mat, pos, rot)

func _ball(parent: Node3D, r: float, mat: Material, pos: Vector3) -> void:
	var m := SphereMesh.new()
	m.radius = r
	m.height = r * 2.0
	m.radial_segments = 10
	m.rings = 5
	_part(parent, m, mat, pos)

# A tapered limb from one point to another.
func _rod(a: Vector3, b: Vector3, r: float, mat: Material, parent: Node3D = null, tip: float = -1.0) -> void:
	var m := CylinderMesh.new()
	m.bottom_radius = r
	m.top_radius = r if tip < 0.0 else tip
	m.height = a.distance_to(b)
	m.radial_segments = 7
	m.rings = 1
	var up := (b - a).normalized()
	var x := up.cross(Vector3.RIGHT if absf(up.x) < 0.9 else Vector3.FORWARD).normalized()
	var mi := MeshInstance3D.new()
	mi.mesh = m
	mi.material_override = mat
	mi.transform = Transform3D(Basis(x, up, x.cross(up)), (a + b) * 0.5)
	(parent if parent != null else self).add_child(mi)

func _build_sleigh() -> void:
	_box(self, Vector3(1.9, 0.16, 3.0), _red, Vector3(0.0, 0.1, -0.2))
	for side in [-1.0, 1.0]:
		var x: float = side * 0.98
		_box(self, Vector3(0.1, 0.62, 2.3), _red, Vector3(x, 0.48, -0.35))
		_box(self, Vector3(0.14, 0.09, 2.35), _gold, Vector3(x, 0.82, -0.35))
		# Curled front and swept-up back of each side panel.
		for k in 5:
			var a: float = k * 0.33
			_box(self, Vector3(0.11, 0.5 - k * 0.05, 0.3), _red, Vector3(x, 0.55 + sin(a) * 0.55, 0.85 + k * 0.17), Vector3(-a, 0.0, 0.0))
			_box(self, Vector3(0.11, 0.55, 0.3), _red, Vector3(x, 0.62 + k * 0.19, -1.45 - k * 0.11), Vector3(-0.5, 0.0, 0.0))
		# Gold runners curling up at the nose.
		var path: Array[Vector3] = [Vector3(x, -0.45, -2.1), Vector3(x, -0.6, -1.5), Vector3(x, -0.6, 0.9), Vector3(x, -0.45, 1.6), Vector3(x, -0.1, 2.05), Vector3(x, 0.3, 2.15), Vector3(x, 0.55, 1.9), Vector3(x, 0.45, 1.65)]
		for k in path.size() - 1:
			_rod(path[k], path[k + 1], 0.075, _gold)
			_ball(self, 0.075, _gold, path[k + 1])
		for z in [-1.2, 0.6]:
			_rod(Vector3(x, -0.6, z), Vector3(x * 0.9, 0.05, z), 0.06, _gold)
	_box(self, Vector3(1.9, 1.3, 0.14), _red, Vector3(0.0, 0.75, -1.55), Vector3(-0.18, 0.0, 0.0))
	_box(self, Vector3(2.0, 0.12, 0.2), _gold, Vector3(0.0, 1.4, -1.68))
	_box(self, Vector3(1.9, 0.7, 0.12), _red, Vector3(0.0, 0.5, 1.0), Vector3(0.35, 0.0, 0.0))
	var rng := RandomNumberGenerator.new()
	rng.seed = 25
	var wraps: Array = [_red, _green, _white, _gold]
	for i in 16:
		var s: float = rng.randf_range(0.34, 0.66)
		var p := Vector3(rng.randf_range(-0.7, 0.7), 0.5 + (i / 6) * 0.45, rng.randf_range(-2.5, -1.85))
		var ry: float = rng.randf() * PI
		var w: int = i % 4
		_box(self, Vector3(s, s, s), wraps[w], p, Vector3(0.0, ry, 0.0))
		_box(self, Vector3(s * 1.04, s * 1.04, s * 0.16), _gold if w != 3 else _red, p, Vector3(0.0, ry, 0.0))
	_box(self, Vector3(1.9, 0.14, 1.3), _red, Vector3(0.0, 0.1, -2.2))

func _reindeer(at: Vector3, phase: float) -> void:
	var d := Node3D.new()
	d.position = at
	add_child(d)
	_rod(Vector3(0.0, 0.95, -0.55), Vector3(0.0, 1.02, 0.45), 0.27, _hide, d, 0.33)
	_ball(d, 0.27, _hide, Vector3(0.0, 0.95, -0.55))
	_ball(d, 0.34, _hide, Vector3(0.0, 1.03, 0.45))
	_ball(d, 0.2, _hide_light, Vector3(0.0, 0.93, 0.66))
	_rod(Vector3(0.0, 1.1, 0.55), Vector3(0.0, 1.65, 0.93), 0.17, _hide, d, 0.11)
	_rod(Vector3(0.0, 1.0, -0.75), Vector3(0.0, 1.25, -0.98), 0.09, _hide_light, d, 0.01)
	_box(d, Vector3(0.62, 0.07, 0.1), _red, Vector3(0.0, 1.22, 0.4))
	_ball(d, 0.07, _gold, Vector3(0.0, 0.76, 0.72))

	var head := Node3D.new()
	head.position = Vector3(0.0, 1.7, 0.98)
	d.add_child(head)
	_heads.append(head)
	_ball(head, 0.17, _hide, Vector3.ZERO)
	_rod(Vector3(0.0, -0.02, 0.05), Vector3(0.0, -0.14, 0.4), 0.13, _hide, head, 0.07)
	_ball(head, 0.072, _leather, Vector3(0.0, -0.14, 0.41))
	for side in [-1.0, 1.0]:
		_ball(head, 0.04, _eye, Vector3(side * 0.12, 0.05, 0.1))
		_rod(Vector3(side * 0.12, 0.08, -0.02), Vector3(side * 0.3, 0.2, -0.08), 0.05, _hide, head, 0.008)
		var base := Vector3(side * 0.08, 0.13, 0.0)
		var mid := Vector3(side * 0.34, 0.5, -0.12)
		var end := Vector3(side * 0.4, 0.86, 0.06)
		_rod(base, mid, 0.04, _antler, head, 0.028)
		_rod(mid, end, 0.028, _antler, head, 0.006)
		_rod(base.lerp(mid, 0.5), Vector3(side * 0.18, 0.55, 0.16), 0.024, _antler, head, 0.004)
		_rod(mid, Vector3(side * 0.62, 0.68, -0.14), 0.024, _antler, head, 0.004)
		_rod(mid.lerp(end, 0.55), Vector3(side * 0.24, 0.88, -0.14), 0.018, _antler, head, 0.003)

	for front in [1.0, -1.0]:
		for side in [-1.0, 1.0]:
			var hip := Node3D.new()
			hip.position = Vector3(side * 0.2, 0.9, front * 0.44)
			d.add_child(hip)
			_rod(Vector3.ZERO, Vector3(0.0, -0.46, 0.0), 0.095, _hide, hip, 0.06)
			var knee := Node3D.new()
			knee.position = Vector3(0.0, -0.46, 0.0)
			hip.add_child(knee)
			_rod(Vector3.ZERO, Vector3(0.0, -0.4, 0.0), 0.055, _hide, knee, 0.038)
			_box(knee, Vector3(0.1, 0.1, 0.14), _leather, Vector3(0.0, -0.43, 0.02))
			_legs.append([hip, knee, phase + (0.0 if front > 0.0 else PI * 0.8) + side * 0.25, front])

func _process(delta: float) -> void:
	_t += delta
	for l in _legs:
		var ph: float = _t * 8.0 + float(l[2])
		(l[0] as Node3D).rotation.x = lerp_angle((l[0] as Node3D).rotation.x, -sin(ph) * 0.75 * gallop, minf(1.0, delta * 8.0))
		var bend: float = (maxf(0.0, cos(ph)) * 1.3 * gallop) * (1.0 if float(l[3]) > 0.0 else -1.0)
		(l[1] as Node3D).rotation.x = lerpf((l[1] as Node3D).rotation.x, bend, minf(1.0, delta * 8.0))
	for i in _heads.size():
		_heads[i].rotation.x = sin(_t * (8.0 if gallop > 0.5 else 1.3) + i) * (0.08 + gallop * 0.08)
