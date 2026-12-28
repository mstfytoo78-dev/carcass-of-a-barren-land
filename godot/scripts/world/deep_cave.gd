# DeepCave V1.0.0
# By Jv Perm
# 03-19-2000
extends Node3D
class_name DeepCave

# The cave is its own enclosed space far below the map: a winding path that
# drops about 30 m through two chambers into the goblin lair. Torch and crystal
# light is painted into the mesh, so it costs no real lights on a phone.
const BASE := Vector3(0.0, -300.0, 0.0)
const CELL := 1.4
const GRID_X0 := -5.0
const GRID_Z0 := -30.0
const GRID_W := 116
const GRID_D := 43

# x, z, floor height, half width, ceiling height
const PATH := [
	[0.0, 0.0, 0.0, 2.6, 3.8],
	[10.0, 0.0, -1.4, 2.4, 3.4],
	[20.0, 6.0, -4.2, 2.4, 3.3],
	[31.0, 8.0, -6.8, 8.0, 7.5],
	[41.0, 6.0, -7.4, 8.5, 8.0],
	[51.0, -2.0, -10.8, 2.5, 3.4],
	[60.0, -9.0, -14.2, 2.4, 3.2],
	[71.0, -8.0, -16.6, 9.5, 9.0],
	[82.0, -4.0, -17.0, 9.0, 8.5],
	[91.0, 4.0, -20.4, 2.5, 3.3],
	[100.0, 11.0, -24.6, 2.4, 3.3],
	[109.0, 9.0, -27.2, 3.2, 4.2],
	[121.0, 4.0, -29.0, 12.0, 11.5],
	[136.0, 2.0, -29.0, 12.5, 12.0],
	[146.0, 2.0, -29.0, 6.0, 7.0],
]
const POOL := Vector3(75.0, -17.0, -8.0) # x, floor, z
const BRAZIERS := [Vector2(31, 13), Vector2(40, 0), Vector2(72, -15), Vector2(80, 2),
	Vector2(120, 13), Vector2(120, -5), Vector2(134, -7), Vector2(134, 11)]

var chest_crates: Array = []
var _lamp_mat: ShaderMaterial
var _lights: Array = []
var _near: Dictionary = {} # 16 m slice along x -> lights that reach into it
var _noise := FastNoiseLite.new()
var _rng := RandomNumberGenerator.new()
var _verts := PackedVector3Array()
var _norms := PackedVector3Array()
var _cols := PackedColorArray()
var _uv := PackedVector2Array()
var _uv2 := PackedVector2Array()
var _faces := PackedVector3Array()

func build(detail: Texture2D, buildings: WorldBuildings) -> void:
	position = BASE
	_noise.seed = 913
	_noise.frequency = 0.16
	_rng.seed = 4111
	_place_lights()
	for l in _lights:
		for k in range(floori((l.p.x - l.r) / 16.0), floori((l.p.x + l.r) / 16.0) + 1):
			if not _near.has(k):
				_near[k] = []
			_near[k].append(l)
	_build_shell()
	_build_rocks()
	_build_dressing()

	var arr := []
	arr.resize(Mesh.ARRAY_MAX)
	arr[Mesh.ARRAY_VERTEX] = _verts
	arr[Mesh.ARRAY_NORMAL] = _norms
	arr[Mesh.ARRAY_COLOR] = _cols
	arr[Mesh.ARRAY_TEX_UV] = _uv
	arr[Mesh.ARRAY_TEX_UV2] = _uv2
	var mesh := ArrayMesh.new()
	mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arr)
	_lamp_mat = ShaderMaterial.new()
	_lamp_mat.shader = preload("res://shaders/cave.gdshader")
	_lamp_mat.set_shader_parameter("detail", detail)
	var mi := MeshInstance3D.new()
	mi.mesh = mesh
	mi.material_override = _lamp_mat
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(mi)

	var body := StaticBody3D.new()
	body.collision_layer = 1
	var shape := ConcavePolygonShape3D.new()
	shape.backface_collision = true
	shape.set_faces(_faces)
	var cs := CollisionShape3D.new()
	cs.shape = shape
	body.add_child(cs)
	add_child(body)

	_build_pool(detail)
	for c in [[141.0, 6.0, "red"], [143.0, 1.0, "red"], [141.0, -2.5, "red"], [44.0, 11.5, "green"], [84.0, -9.0, "green"]]:
		var y: float = floor_at(c[0], c[1])
		buildings._add_crate(self, c[0], y, c[1], c[2], _rng.randf_range(-0.5, 0.5))
		chest_crates.append(buildings.crates.back())

func set_lamp(world_pos: Vector3) -> void:
	_lamp_mat.set_shader_parameter("lamp_pos", world_pos)

func entry_pos() -> Vector3:
	return BASE + Vector3(3.2, floor_at(3.2, 0.0) + 0.3, 0.0)

func at_exit(world_pos: Vector3) -> bool:
	var p := world_pos - BASE
	return p.x < 0.4 and absf(p.z) < 3.0

# [world position, kind]
func goblin_spawns() -> Array:
	var out := []
	for spec in [[27.0, 5.0], [34.0, 12.0], [40.0, 2.0], [44.0, 8.0],
			[67.0, -12.0], [72.0, -2.0], [80.0, -9.0], [84.0, 0.0], [99.0, 11.0],
			[116.0, 0.0], [120.0, 10.0], [126.0, -3.0], [128.0, 9.0], [134.0, -4.0]]:
		out.append([BASE + Vector3(spec[0], floor_at(spec[0], spec[1]) + 0.3, spec[1]), "goblin"])
	out.append([BASE + Vector3(137.0, floor_at(137.0, 2.0) + 0.3, 2.0), "goblin_chief"])
	return out

# Where something at `from` should walk to reach `to` without cutting through rock.
func step_toward(from: Vector3, to: Vector3) -> Vector3:
	var a: float = _along(from - BASE)
	var b: float = _along(to - BASE)
	if absf(b - a) < 5.0:
		return to
	return BASE + _point_at(a + signf(b - a) * 4.0)

func _along(p: Vector3) -> float:
	var best := 1e9
	var at := 0.0
	var run := 0.0
	var q := Vector2(p.x, p.z)
	for i in PATH.size() - 1:
		var a := Vector2(PATH[i][0], PATH[i][1])
		var b := Vector2(PATH[i + 1][0], PATH[i + 1][1])
		var t: float = clampf((q - a).dot(b - a) / (b - a).length_squared(), 0.0, 1.0)
		var d: float = q.distance_squared_to(a.lerp(b, t))
		if d < best:
			best = d
			at = run + a.distance_to(b) * t
		run += a.distance_to(b)
	return at

func _point_at(s: float) -> Vector3:
	var run := 0.0
	for i in PATH.size() - 1:
		var a := Vector2(PATH[i][0], PATH[i][1])
		var b := Vector2(PATH[i + 1][0], PATH[i + 1][1])
		var l: float = a.distance_to(b)
		if s <= run + l or i == PATH.size() - 2:
			var t: float = clampf((s - run) / l, 0.0, 1.0)
			var p := a.lerp(b, t)
			return Vector3(p.x, lerpf(PATH[i][2], PATH[i + 1][2], t), p.y)
		run += l
	return Vector3.ZERO

# Best path segment for a point: how far inside the cave it is (>0), floor, height.
func _probe(x: float, z: float) -> Vector3:
	var best := -1e9
	var fl := 0.0
	var ht := 3.0
	var q := Vector2(x, z)
	for i in PATH.size() - 1:
		var a := Vector2(PATH[i][0], PATH[i][1])
		var b := Vector2(PATH[i + 1][0], PATH[i + 1][1])
		var t: float = clampf((q - a).dot(b - a) / (b - a).length_squared(), 0.0, 1.0)
		var hw: float = lerpf(PATH[i][3], PATH[i + 1][3], smoothstep(0.0, 1.0, t))
		var d: float = q.distance_to(a.lerp(b, t))
		var inside: float = hw - d
		if inside > best:
			best = inside
			fl = lerpf(PATH[i][2], PATH[i + 1][2], t)
			var dome: float = sqrt(clampf(1.0 - pow(d / maxf(hw, 0.1), 2.0) * 0.65, 0.3, 1.0))
			ht = maxf(2.6, lerpf(PATH[i][4], PATH[i + 1][4], t) * dome)
	return Vector3(best, fl, ht)

func floor_at(x: float, z: float) -> float:
	var f: float = _probe(x, z).y
	var d: float = Vector2(x - POOL.x, z - POOL.z).length()
	return f - 0.9 * (1.0 - smoothstep(2.0, 5.5, d))

func _place_lights() -> void:
	# Torches alternate along the walls; crystals glow in the chambers.
	var s := 6.0
	var side := 1.0
	while s < 150.0:
		var p := _point_at(s)
		var q := _point_at(s + 0.6)
		var dir := Vector3(q.x - p.x, 0.0, q.z - p.z).normalized()
		var n := Vector3(-dir.z, 0.0, dir.x) * side
		var w := 0.0
		while w < 14.0 and _probe(p.x + n.x * (w + 0.4), p.z + n.z * (w + 0.4)).x > 0.5:
			w += 0.4
		var at := Vector3(p.x + n.x * w, floor_at(p.x + n.x * w, p.z + n.z * w) + 2.0, p.z + n.z * w)
		_lights.append({"p": at, "c": Vector3(1.0, 0.52, 0.18), "r": 12.0 + w * 0.7, "i": 1.7, "torch": true})
		side = -side
		s += 8.0
	# Braziers light up the middle of the chambers.
	for spec in BRAZIERS:
		_lights.append({"p": Vector3(spec.x, floor_at(spec.x, spec.y) + 1.3, spec.y), "c": Vector3(1.0, 0.60, 0.25), "r": 18.0, "i": 1.7, "torch": false})
	for spec in [[36.0, 14.0, 0], [45.0, 1.0, 1], [68.0, -16.0, 0], [76.0, -8.0, 0], [86.0, -1.0, 1], [115.0, 13.0, 1], [130.0, -8.0, 0], [134.0, 13.0, 1], [147.0, 2.0, 1]]:
		var x: float = spec[0]
		var z: float = spec[1]
		var col := Vector3(0.15, 0.85, 1.0) if spec[2] == 0 else Vector3(0.75, 0.22, 1.0)
		_lights.append({"p": Vector3(x, floor_at(x, z) + 1.1, z), "c": col, "r": 13.0, "i": 1.25, "torch": false})
	_lights.append({"p": Vector3(0.0, 1.8, 0.0), "c": Vector3(0.75, 0.88, 1.0), "r": 12.0, "i": 1.8, "torch": false})

func _light_at(p: Vector3, n: Vector3) -> Vector3:
	var sum := Vector3(0.24, 0.22, 0.30)
	for l in _near.get(floori(p.x / 16.0), []):
		var to: Vector3 = l.p - p
		var d: float = to.length()
		if d < l.r:
			var f: float = 1.0 - d / l.r
			sum += l.c * (f * f * l.i * (0.3 + 0.7 * maxf(0.0, n.dot(to / maxf(d, 0.01)))))
	return sum

# Clockwise seen from the side that should be visible.
func _tri(a: Vector3, b: Vector3, c: Vector3, col: Color, solid: bool = true, glow: bool = false) -> void:
	var n := (c - a).cross(b - a).normalized()
	for v in [a, b, c]:
		_verts.append(v)
		_norms.append(n)
		_cols.append(col)
		var l: Vector3 = Vector3.ONE if glow else _light_at(v + n * 0.25, n)
		_uv.append(Vector2(l.x, l.y))
		_uv2.append(Vector2(l.z, 1.0 if glow else 0.0))
	if solid:
		_faces.append(a)
		_faces.append(b)
		_faces.append(c)

func _quad(a: Vector3, b: Vector3, c: Vector3, d: Vector3, col: Color) -> void:
	_tri(a, b, c, col)
	_tri(a, c, d, col)

func _hash(i: int, j: int, k: int) -> float:
	return fposmod(sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453, 1.0)

func _rock(v: Vector3, base: Color) -> Color:
	var n: float = _noise.get_noise_3d(v.x, v.y * 2.5, v.z)
	return base.lightened(n * 0.35) if n > 0.0 else base.darkened(-n * 0.45)

func _build_shell() -> void:
	var open := {}
	for i in GRID_W:
		for j in GRID_D:
			var x: float = GRID_X0 + (i + 0.5) * CELL
			var z: float = GRID_Z0 + (j + 0.5) * CELL
			if x > -1.5 and _probe(x, z).x > 0.0:
				open[Vector2i(i, j)] = true
	var lo := {}
	var hi := {}
	for c in open:
		for k in [Vector2i(0, 0), Vector2i(1, 0), Vector2i(1, 1), Vector2i(0, 1)]:
			var v: Vector2i = c + k
			if lo.has(v):
				continue
			var x: float = GRID_X0 + v.x * CELL + (_hash(v.x, v.y, 1) - 0.5) * CELL * 0.55
			var z: float = GRID_Z0 + v.y * CELL + (_hash(v.x, v.y, 2) - 0.5) * CELL * 0.55
			var pr := _probe(x, z)
			var fy: float = floor_at(x, z) + _noise.get_noise_2d(x * 2.0, z * 2.0) * 0.22
			lo[v] = Vector3(x, fy, z)
			hi[v] = Vector3(x, fy + pr.z + _noise.get_noise_2d(x + 50.0, z) * 1.3, z)

	var floor_col := Color(0.36, 0.28, 0.21)
	var wall_col := Color(0.40, 0.34, 0.30)
	var roof_col := Color(0.27, 0.24, 0.24)
	# neighbour offset, left corner, right corner (as seen from inside)
	var sides := [
		[Vector2i(1, 0), Vector2i(1, 0), Vector2i(1, 1)],
		[Vector2i(-1, 0), Vector2i(0, 1), Vector2i(0, 0)],
		[Vector2i(0, 1), Vector2i(1, 1), Vector2i(0, 1)],
		[Vector2i(0, -1), Vector2i(0, 0), Vector2i(1, 0)],
	]
	for c in open:
		var a: Vector2i = c
		var b: Vector2i = c + Vector2i(1, 0)
		var d: Vector2i = c + Vector2i(1, 1)
		var e: Vector2i = c + Vector2i(0, 1)
		var mid: Vector3 = (lo[a] + lo[d]) * 0.5
		_quad(lo[a], lo[b], lo[d], lo[e], _rock(mid, floor_col))
		_tri(hi[a], hi[d], hi[b], _rock(mid + Vector3(9, 9, 9), roof_col))
		_tri(hi[a], hi[e], hi[d], _rock(mid + Vector3(4, 7, 2), roof_col))
		for s in sides:
			if open.has(c + s[0]):
				continue
			var l: Vector2i = c + s[1]
			var r: Vector2i = c + s[2]
			for k in 4:
				# The back wall of the entrance glows: that is the way out.
				var daylight: bool = s[0].x < 0 and k < 3 and lo[l].x < 1.0 and absf((lo[l].z + lo[r].z) * 0.5) < 1.7
				var lb := _wall_point(lo, hi, l, k)
				var lt := _wall_point(lo, hi, l, k + 1)
				var rt := _wall_point(lo, hi, r, k + 1)
				var rb := _wall_point(lo, hi, r, k)
				var strata: float = 0.12 if k == 1 else (-0.08 if k == 2 else 0.0)
				var col := _rock((lb + rt) * 0.5, wall_col)
				if daylight:
					var day := Color(0.66, 0.80, 0.95).darkened(0.12 * k)
					_tri(lb, lt, rt, day, true, true)
					_tri(lb, rt, rb, day, true, true)
				else:
					_quad(lb, lt, rt, rb, col.lightened(strata) if strata > 0.0 else col.darkened(-strata))

func _wall_point(lo: Dictionary, hi: Dictionary, v: Vector2i, k: int) -> Vector3:
	var p: Vector3 = (lo[v] as Vector3).lerp(hi[v], k / 4.0)
	if k > 0 and k < 4:
		p.x += (_hash(v.x, v.y, 10 + k) - 0.5) * 1.1
		p.z += (_hash(v.x, v.y, 20 + k) - 0.5) * 1.1
	return p

func _cone(at: Vector3, radius: float, height: float, col: Color, sides: int = 5, glow: bool = false) -> void:
	var tip := at + Vector3(_rng.randf_range(-0.1, 0.1), height, _rng.randf_range(-0.1, 0.1))
	for i in sides:
		var a := TAU * i / sides
		var b := TAU * (i + 1) / sides
		var p := at + Vector3(cos(a) * radius, 0.0, sin(a) * radius)
		var q := at + Vector3(cos(b) * radius, 0.0, sin(b) * radius)
		if height > 0.0:
			_tri(p, tip, q, col, false, glow)
		else:
			_tri(p, q, tip, col, false, glow)

func _box(at: Vector3, size: Vector3, col: Color, yaw: float = 0.0, solid: bool = false) -> void:
	var h := size * 0.5
	var basis := Basis(Vector3.UP, yaw)
	var p := []
	for i in 8:
		p.append(at + basis * Vector3(h.x if i & 1 else -h.x, h.y if i & 2 else -h.y, h.z if i & 4 else -h.z))
	for f in [[0, 2, 3, 1], [5, 7, 6, 4], [4, 6, 2, 0], [1, 3, 7, 5], [2, 6, 7, 3], [4, 0, 1, 5]]:
		_tri(p[f[0]], p[f[1]], p[f[2]], col, solid)
		_tri(p[f[0]], p[f[2]], p[f[3]], col, solid)

func _build_rocks() -> void:
	var placed := 0
	var tries := 0
	while placed < 170 and tries < 3000:
		tries += 1
		var s: float = _rng.randf_range(4.0, 160.0)
		var c := _point_at(s)
		var x: float = c.x + _rng.randf_range(-12.0, 12.0)
		var z: float = c.z + _rng.randf_range(-12.0, 12.0)
		var pr := _probe(x, z)
		if pr.x < 0.6 or Vector2(x - c.x, z - c.z).length() < 1.7:
			continue
		placed += 1
		var y: float = floor_at(x, z)
		var col := _rock(Vector3(x, y, z), Color(0.42, 0.36, 0.31))
		if placed % 2 == 0:
			_cone(Vector3(x, y - 0.1, z), _rng.randf_range(0.18, 0.55), _rng.randf_range(0.4, 1.7), col)
		else:
			_cone(Vector3(x, y + pr.z + 0.25, z), _rng.randf_range(0.18, 0.5), -_rng.randf_range(0.5, minf(2.6, pr.z - 2.2) + 0.3), col.darkened(0.2))

func _build_dressing() -> void:
	var wood := Color(0.30, 0.18, 0.08)
	var bone := Color(0.60, 0.56, 0.45)
	var hollow := Color(0.05, 0.03, 0.02)
	for l in _lights:
		var p: Vector3 = l.p
		if l.torch:
			_box(p + Vector3(0.0, -0.35, 0.0), Vector3(0.10, 0.7, 0.10), wood)
			_cone(p, 0.16, 0.50, Color(1.0, 0.45, 0.06), 5, true)
			_cone(p + Vector3(0.0, 0.02, 0.0), 0.09, 0.30, Color(1.0, 0.88, 0.35), 4, true)
		elif p.x > 1.0 and l.c.z > l.c.x * 0.5:
			var tint := Color(l.c.x, l.c.y, l.c.z)
			var base := Vector3(p.x, floor_at(p.x, p.z) - 0.1, p.z)
			for i in 5:
				var off := Vector3(_rng.randf_range(-0.7, 0.7), 0.0, _rng.randf_range(-0.7, 0.7))
				_cone(base + off, _rng.randf_range(0.10, 0.24), _rng.randf_range(0.5, 1.4), tint, 4, true)
	for b in BRAZIERS:
		var at := Vector3(b.x, floor_at(b.x, b.y), b.y)
		_box(at + Vector3(0.0, 0.35, 0.0), Vector3(0.35, 0.7, 0.35), Color(0.24, 0.19, 0.17), 0.0, true)
		_box(at + Vector3(0.0, 0.78, 0.0), Vector3(0.8, 0.18, 0.8), Color(0.30, 0.24, 0.20))
		_cone(at + Vector3(0.0, 0.86, 0.0), 0.34, 0.95, Color(1.0, 0.42, 0.05), 6, true)
		_cone(at + Vector3(0.05, 0.88, 0.03), 0.20, 0.60, Color(1.0, 0.85, 0.30), 5, true)

	# Bones along the way, thick in the lair.
	for i in 130:
		var s: float = _rng.randf_range(20.0, 170.0) if i < 55 else _rng.randf_range(135.0, 170.0)
		var c := _point_at(s)
		var x: float = c.x + _rng.randf_range(-7.0, 7.0)
		var z: float = c.z + _rng.randf_range(-7.0, 7.0)
		if _probe(x, z).x < 0.5:
			continue
		var y: float = floor_at(x, z) + 0.06
		if i % 9 == 0:
			var yaw: float = _rng.randf_range(0.0, TAU)
			var turn := Basis(Vector3.UP, yaw)
			_box(Vector3(x, y + 0.09, z), Vector3(0.18, 0.16, 0.19), bone, yaw)
			_box(Vector3(x, y - 0.01, z) + turn * Vector3(0.0, 0.0, 0.04), Vector3(0.11, 0.06, 0.12), bone.darkened(0.2), yaw)
			for side in [-1.0, 1.0]:
				_box(Vector3(x, y + 0.10, z) + turn * Vector3(0.045 * side, 0.0, 0.098), Vector3(0.05, 0.045, 0.012), hollow, yaw)
		else:
			_box(Vector3(x, y, z), Vector3(_rng.randf_range(0.25, 0.6), 0.06, 0.07), bone, _rng.randf_range(0.0, TAU))

	# Skull throne at the far end of the lair, between two bonfires.
	var ty: float = floor_at(145.0, 2.0)
	var stone := Color(0.24, 0.19, 0.19)
	_box(Vector3(145.5, ty + 0.3, 2.0), Vector3(2.2, 0.6, 3.0), stone, 0.0, true)
	_box(Vector3(146.3, ty + 1.7, 2.0), Vector3(0.6, 2.4, 2.4), stone, 0.0, true)
	for zz in [-0.95, -0.45, 0.45, 0.95]:
		_cone(Vector3(146.3, ty + 2.8, 2.0 + zz), 0.16, 0.9, bone, 4)
	for zz in [-1.2, 5.2]:
		var fy: float = floor_at(141.0, zz)
		for i in 6:
			var off := Vector3(_rng.randf_range(-0.4, 0.4), 0.0, _rng.randf_range(-0.4, 0.4))
			_cone(Vector3(139.0, fy, zz) + off, 0.3, _rng.randf_range(0.6, 1.4), Color(1.0, 0.42 + _rng.randf() * 0.35, 0.05), 5, true)

func _build_pool(detail: Texture2D) -> void:
	var mat := ShaderMaterial.new()
	mat.shader = preload("res://shaders/water.gdshader")
	mat.set_shader_parameter("detail", detail)
	mat.set_shader_parameter("sky_tint", Color(0.10, 0.55, 0.70))
	var pm := PlaneMesh.new()
	pm.size = Vector2(12.0, 12.0)
	var mi := MeshInstance3D.new()
	mi.mesh = pm
	mi.material_override = mat
	mi.position = Vector3(POOL.x, POOL.y - 0.35, POOL.z)
	add_child(mi)
