# SantaCastle V1.0.0
# By Jv Perm
# 03-19-2000
extends Node3D
class_name SantaCastle

# The giant castle at the top of the northern pass. Local axes: the gate faces
# +z (south, down the road), the throne stands at -z.

const GATE_Z := 45.0
const THRONE := Vector3(0.0, 1.2, -38.6)

var _vis: Node3D
var _solid: StaticBody3D
var _doors: Array[Node3D] = []
var _door_t := 0.0
var _door_want := 0.0

var _stone: StandardMaterial3D
var _stone_dark: StandardMaterial3D
var _roof: StandardMaterial3D
var _snow: StandardMaterial3D
var _wood: StandardMaterial3D
var _gold: StandardMaterial3D
var _red: StandardMaterial3D
var _white: StandardMaterial3D
var _pine: StandardMaterial3D
var _glow_warm: StandardMaterial3D
var _glow_blue: StandardMaterial3D

static func world_origin() -> Vector3:
	return Vector3(WorldTerrain.CASTLE_X, WorldTerrain.CASTLE_H, WorldTerrain.CASTLE_Z)

static func mk_mat(col: Color, rough: float = 0.85, metal: float = 0.0, glow: float = 0.0) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = col
	m.roughness = rough
	m.metallic = metal
	if glow > 0.0:
		m.emission_enabled = true
		m.emission = col
		m.emission_energy_multiplier = glow
	return m

func build(detail: Texture2D) -> void:
	position = world_origin()
	_stone = mk_mat(Color(0.34, 0.36, 0.42), 0.95)
	_stone_dark = mk_mat(Color(0.20, 0.21, 0.26), 0.95)
	for m in [_stone, _stone_dark]:
		m.albedo_texture = detail
		m.uv1_triplanar = true
		m.uv1_world_triplanar = true
		m.uv1_scale = Vector3(0.22, 0.22, 0.22)
	_roof = mk_mat(Color(0.42, 0.05, 0.07), 0.6)
	_snow = mk_mat(Color(0.86, 0.89, 0.94), 0.8)
	_wood = mk_mat(Color(0.24, 0.13, 0.07), 0.8)
	_gold = mk_mat(Color(0.86, 0.66, 0.20), 0.35, 0.8)
	_red = mk_mat(Color(0.62, 0.04, 0.05), 0.55)
	_white = mk_mat(Color(0.93, 0.93, 0.95), 0.7)
	_pine = mk_mat(Color(0.05, 0.22, 0.14), 0.9)
	_glow_warm = mk_mat(Color(1.0, 0.62, 0.18), 0.6, 0.0, 2.4)
	_glow_blue = mk_mat(Color(0.14, 0.42, 1.0), 0.6, 0.0, 1.6)

	_vis = Node3D.new()
	add_child(_vis)
	_solid = StaticBody3D.new()
	_solid.collision_layer = 1
	_solid.collision_mask = 0
	add_child(_solid)

	_build_floor()
	_build_walls()
	_build_gate()
	_build_hall()
	_build_dressing()
	MeshMerge.merge(_vis)

func _mesh(mesh: Mesh, mat: Material, pos: Vector3, rot: Vector3 = Vector3.ZERO, parent: Node3D = null) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	mi.mesh = mesh
	mi.material_override = mat
	mi.position = pos
	mi.rotation = rot
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	(parent if parent != null else _vis).add_child(mi)
	return mi

func _box(size: Vector3, mat: Material, pos: Vector3, solid: bool = false, rot: Vector3 = Vector3.ZERO) -> void:
	var bm := BoxMesh.new()
	bm.size = size
	_mesh(bm, mat, pos, rot)
	if solid:
		var sh := BoxShape3D.new()
		sh.size = size
		_collider(sh, pos, rot)

func _cyl(top: float, bottom: float, h: float, mat: Material, pos: Vector3, solid: bool = false, sides: int = 12) -> void:
	var cm := CylinderMesh.new()
	cm.top_radius = top
	cm.bottom_radius = bottom
	cm.height = h
	cm.radial_segments = sides
	cm.rings = 1
	_mesh(cm, mat, pos)
	if solid:
		var sh := CylinderShape3D.new()
		sh.radius = maxf(top, bottom)
		sh.height = h
		_collider(sh, pos, Vector3.ZERO)

func _ball(r: float, mat: Material, pos: Vector3) -> void:
	var sm := SphereMesh.new()
	sm.radius = r
	sm.height = r * 2.0
	sm.radial_segments = 8
	sm.rings = 4
	_mesh(sm, mat, pos)

func _collider(shape: Shape3D, pos: Vector3, rot: Vector3) -> void:
	var cs := CollisionShape3D.new()
	cs.shape = shape
	cs.position = pos
	cs.rotation = rot
	_solid.add_child(cs)

func _light(col: Color, pos: Vector3, reach: float, energy: float) -> void:
	var l := OmniLight3D.new()
	l.light_color = col
	l.omni_range = reach
	l.light_energy = energy
	l.shadow_enabled = false
	l.position = pos
	add_child(l)

func _build_floor() -> void:
	_box(Vector3(80.0, 0.2, 90.0), _stone_dark, Vector3(0.0, -0.04, 0.0))
	_box(Vector3(6.0, 0.06, 74.0), _red, Vector3(0.0, 0.08, 9.0))
	for side in [-1.0, 1.0]:
		_box(Vector3(0.35, 0.07, 74.0), _gold, Vector3(side * 3.1, 0.085, 9.0))

func _build_walls() -> void:
	# Two halves of the south wall leave the gate open.
	for side in [-1.0, 1.0]:
		_box(Vector3(34.0, 12.0, 3.0), _stone, Vector3(side * 23.0, 6.0, 45.0), true)
		_box(Vector3(3.0, 12.0, 90.0), _stone, Vector3(side * 40.0, 6.0, 0.0), true)
	_box(Vector3(80.0, 12.0, 3.0), _stone, Vector3(0.0, 6.0, -45.0), true)
	_box(Vector3(12.0, 3.0, 3.0), _stone_dark, Vector3(0.0, 10.5, 45.0), true)
	var x := -38.0
	while x <= 38.0:
		for z in [-45.0, 45.0]:
			_box(Vector3(2.0, 1.4, 3.2), _stone_dark, Vector3(x, 12.7, z))
			_box(Vector3(2.1, 0.25, 3.3), _snow, Vector3(x, 13.5, z))
		x += 4.0
	var z2 := -42.0
	while z2 <= 42.0:
		for side in [-40.0, 40.0]:
			_box(Vector3(3.2, 1.4, 2.0), _stone_dark, Vector3(side, 12.7, z2))
			_box(Vector3(3.3, 0.25, 2.1), _snow, Vector3(side, 13.5, z2))
		z2 += 4.0
	for cx in [-40.0, 40.0]:
		for cz in [-45.0, 45.0]:
			_cyl(6.0, 6.6, 24.0, _stone, Vector3(cx, 12.0, cz), true)
			_cyl(6.8, 6.8, 1.2, _stone_dark, Vector3(cx, 24.4, cz))
			_cyl(0.0, 7.4, 11.0, _roof, Vector3(cx, 30.5, cz))
			_cyl(0.0, 3.0, 4.4, _snow, Vector3(cx, 33.9, cz))
			_ball(0.7, _gold, Vector3(cx, 36.4, cz))
			for i in 4:
				var a := PI * 0.5 * i
				_box(Vector3(1.1, 2.2, 1.1), _glow_blue, Vector3(cx + sin(a) * 5.8, 17.0, cz + cos(a) * 5.8), false, Vector3(0.0, a, 0.0))

func _build_gate() -> void:
	for side in [-1.0, 1.0]:
		var x: float = side * 9.5
		_box(Vector3(7.0, 19.0, 7.0), _stone, Vector3(x, 9.5, 45.0), true)
		_box(Vector3(7.8, 1.0, 7.8), _stone_dark, Vector3(x, 19.4, 45.0))
		_cyl(0.0, 5.6, 9.0, _roof, Vector3(x, 24.4, 45.0), false, 4)
		_cyl(0.0, 2.2, 3.5, _snow, Vector3(x, 27.2, 45.0), false, 4)
		_box(Vector3(1.2, 2.4, 0.3), _glow_warm, Vector3(x, 12.0, 48.6))
		_box(Vector3(2.4, 7.0, 0.15), _red, Vector3(x, 8.0, 48.6))
		_box(Vector3(0.5, 0.8, 0.5), _wood, Vector3(side * 5.6, 3.4, 47.0))
		_cyl(0.0, 0.3, 0.9, _glow_warm, Vector3(side * 5.6, 4.2, 47.0))
		_light(Color(1.0, 0.6, 0.25), Vector3(side * 5.4, 4.6, 48.0), 12.0, 1.6)

		# A door leaf swinging on its outer edge.
		var hinge := Node3D.new()
		hinge.position = Vector3(side * 5.5, 0.0, 44.0)
		add_child(hinge)
		var leaf := StaticBody3D.new()
		leaf.collision_layer = 1
		leaf.collision_mask = 0
		leaf.position = Vector3(-side * 2.75, 4.5, 0.0)
		hinge.add_child(leaf)
		var cs := CollisionShape3D.new()
		var sh := BoxShape3D.new()
		sh.size = Vector3(5.5, 9.0, 0.5)
		cs.shape = sh
		leaf.add_child(cs)
		var bm := BoxMesh.new()
		bm.size = sh.size
		_mesh(bm, _wood, Vector3.ZERO, Vector3.ZERO, leaf)
		for y in [-3.0, 0.0, 3.0]:
			var band := BoxMesh.new()
			band.size = Vector3(5.5, 0.3, 0.62)
			_mesh(band, _gold, Vector3(0.0, y, 0.0), Vector3.ZERO, leaf)
		_doors.append(hinge)
	# Posts close enough to stop a car and wide enough to walk between.
	for x in [-4.1, -2.05, 0.0, 2.05, 4.1]:
		_cyl(0.22, 0.26, 1.1, _stone_dark, Vector3(x, 0.55, 47.6), true, 8)
		_ball(0.27, _snow, Vector3(x, 1.18, 47.6))

# An open pillared hall with the throne at its back.
func _build_hall() -> void:
	for side in [-1.0, 1.0]:
		for z in [-25.0, -31.0, -37.0, -43.0]:
			_cyl(0.75, 0.85, 14.0, _stone, Vector3(side * 17.0, 7.0, z), true, 10)
			_cyl(1.05, 1.05, 0.5, _gold, Vector3(side * 17.0, 13.6, z))
		_box(Vector3(2.6, 8.0, 0.15), _red, Vector3(side * 8.0, 8.0, -43.2))
	_box(Vector3(38.0, 1.2, 22.0), _stone_dark, Vector3(0.0, 14.6, -34.0))
	_box(Vector3(39.0, 0.4, 23.0), _snow, Vector3(0.0, 15.4, -34.0))
	for x in [-15.0, 0.0, 15.0]:
		var tall: float = 12.0 if x == 0.0 else 8.0
		_cyl(2.2, 2.4, 4.0, _stone, Vector3(x, 17.6, -34.0), false, 8)
		_cyl(0.0, 3.0, tall, _roof, Vector3(x, 19.6 + tall * 0.5, -34.0), false, 8)

	for i in 3:
		var w: float = 14.0 - i * 2.4
		_box(Vector3(w, 0.4, 9.0 - i * 1.6), _stone, Vector3(0.0, 0.2 + i * 0.4, -38.0 - i * 0.5), true)
	_box(Vector3(2.6, 0.7, 1.9), _red, THRONE + Vector3(0.0, 0.35, -0.6))
	_box(Vector3(3.0, 5.0, 0.6), _red, THRONE + Vector3(0.0, 2.6, -1.7))
	_box(Vector3(3.5, 0.45, 0.7), _gold, THRONE + Vector3(0.0, 5.2, -1.7))
	for side in [-1.0, 1.0]:
		_box(Vector3(0.45, 1.3, 2.0), _gold, THRONE + Vector3(side * 1.6, 0.65, -0.6))
		for k in 7:
			_cyl(0.22, 0.22, 0.75, _red if k % 2 == 0 else _white, THRONE + Vector3(side * 1.75, 0.4 + k * 0.75, -1.7), false, 8)
		_ball(0.4, _gold, THRONE + Vector3(side * 1.75, 6.0, -1.7))
	_light(Color(0.45, 0.65, 1.0), THRONE + Vector3(0.0, 6.0, 4.0), 22.0, 1.8)

	for side in [-1.0, 1.0]:
		_tree(Vector3(side * 12.0, 0.0, -37.0))
		_gifts(Vector3(side * 9.0, 0.0, -33.0), 6, int(side) + 5)
		_cyl(0.7, 0.35, 1.4, _stone_dark, Vector3(side * 7.0, 0.7, -28.0), true, 8)
		_cyl(0.0, 0.34, 1.1, _glow_blue, Vector3(side * 7.0, 1.95, -28.0), false, 8)
		for k in 3:
			_cyl(0.0, 0.16, 0.7, _glow_blue, Vector3(side * 7.0 + sin(TAU * k / 3.0) * 0.36, 1.7, -28.0 + cos(TAU * k / 3.0) * 0.36), false, 6)
		_light(Color(0.35, 0.6, 1.0), Vector3(side * 7.0, 2.8, -28.0), 14.0, 1.4)

func _tree(at: Vector3) -> void:
	_cyl(0.45, 0.55, 1.4, _wood, at + Vector3(0.0, 0.7, 0.0), true, 8)
	for i in 4:
		var r: float = 3.0 - i * 0.62
		_cyl(0.0, r, 2.6, _pine, at + Vector3(0.0, 2.2 + i * 1.55, 0.0), false, 10)
		for k in 7:
			var a := TAU * k / 7.0 + i * 0.7
			_ball(0.16, _glow_warm if (k + i) % 2 == 0 else _red, at + Vector3(sin(a) * r * 0.78, 1.45 + i * 1.55, cos(a) * r * 0.78))
	_ball(0.45, _glow_warm, at + Vector3(0.0, 8.5, 0.0))

func _gifts(at: Vector3, n: int, seed_val: int) -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = seed_val
	var wraps: Array = [_red, _pine, _white, _gold]
	for i in n:
		var s: float = rng.randf_range(0.6, 1.3)
		var p := at + Vector3(rng.randf_range(-2.2, 2.2), s * 0.5, rng.randf_range(-1.6, 1.6))
		var ry: float = rng.randf() * PI
		var wrap: int = rng.randi() % 4
		_box(Vector3(s, s, s), wraps[wrap], p, false, Vector3(0.0, ry, 0.0))
		var ribbon: Material = _gold if wrap != 3 else _red
		_box(Vector3(s * 1.03, s * 1.03, s * 0.16), ribbon, p, false, Vector3(0.0, ry, 0.0))
		_box(Vector3(s * 0.16, s * 1.04, s * 1.04), ribbon, p, false, Vector3(0.0, ry, 0.0))

func _build_dressing() -> void:
	for z in [34.0, 20.0, 6.0, -8.0]:
		for side in [-1.0, 1.0]:
			var x: float = side * 5.2
			for k in 6:
				_cyl(0.18, 0.18, 0.55, _red if k % 2 == 0 else _white, Vector3(x, 0.3 + k * 0.55, z), false, 8)
			_ball(0.34, _glow_warm, Vector3(x, 3.6, z))
	for side in [-1.0, 1.0]:
		_gifts(Vector3(side * 33.0, 0.0, 34.0), 7, int(side) + 11)
		_gifts(Vector3(side * 33.0, 0.0, -14.0), 5, int(side) + 17)
		for z in [24.0, -2.0]:
			_tree(Vector3(side * 34.0, 0.0, z))

func open_gate(flag: bool, instant: bool = false) -> void:
	_door_want = 1.0 if flag else 0.0
	if instant:
		_door_t = _door_want
		_pose_doors()

func _pose_doors() -> void:
	for i in _doors.size():
		var side: float = -1.0 if i == 0 else 1.0
		_doors[i].rotation.y = -side * _door_t * 1.75

func _process(delta: float) -> void:
	if _door_t != _door_want:
		_door_t = move_toward(_door_t, _door_want, delta * 0.7)
		_pose_doors()
