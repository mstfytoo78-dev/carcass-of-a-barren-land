extends Node3D
class_name WorldBuilder

# Procedural 3D Survival World & Jolt Physics Playground
# Builds smooth terrain trimesh, 2-story walkable compound with stairs & roof, stunt ramp,
# watchtower, trees, stackable RigidBody3D crates, explosive fuel barrels & explosion VFX.

const WORLD_HALF: float = 78.0
const GRID_N: int = 44

var game = null
var _rng := RandomNumberGenerator.new()
var _dynamic_props: Array[RigidBody3D] = []
var _vfx_nodes: Array[Dictionary] = []

var _mat_concrete: StandardMaterial3D
var _mat_floor: StandardMaterial3D
var _mat_trim: StandardMaterial3D
var _mat_wood: StandardMaterial3D
var _mat_barrel: StandardMaterial3D
var _mat_barrel_band: StandardMaterial3D
var _mat_bark: StandardMaterial3D
var _mat_leaf: StandardMaterial3D
var _mat_rock: StandardMaterial3D
var _mat_ramp: StandardMaterial3D

func setup(g) -> void:
	game = g
	_rng.seed = 2026181
	_init_materials()
	_build_terrain()
	_build_two_story_compound(Vector3(-14.0, 0.0, -12.0))
	_build_watchtower(Vector3(16.0, 0.0, -22.0))
	_build_stunt_ramp(Vector3(16.0, 0.0, 6.0))
	_build_perimeter_props()
	spawn_physics_playground()

func _init_materials() -> void:
	_mat_concrete = _mk_mat(Color(0.54, 0.56, 0.58), 0.88)
	_mat_floor = _mk_mat(Color(0.38, 0.40, 0.43), 0.85)
	_mat_trim = _mk_mat(Color(0.24, 0.27, 0.31), 0.72, 0.25)
	_mat_wood = _mk_mat(Color(0.58, 0.40, 0.22), 0.84)
	_mat_barrel = _mk_mat(Color(0.82, 0.14, 0.12), 0.42, 0.35)
	_mat_barrel_band = _mk_mat(Color(0.95, 0.78, 0.14), 0.45, 0.25)
	_mat_bark = _mk_mat(Color(0.34, 0.22, 0.13), 0.92)
	_mat_leaf = _mk_mat(Color(0.18, 0.38, 0.17), 0.86)
	_mat_rock = _mk_mat(Color(0.45, 0.46, 0.48), 0.92)
	_mat_ramp = _mk_mat(Color(0.75, 0.46, 0.14), 0.65, 0.15)

func _mk_mat(col: Color, rough: float = 0.85, metal: float = 0.0) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = col
	m.roughness = rough
	m.metallic = metal
	return m

func get_terrain_height(x: float, z: float) -> float:
	var r: float = sqrt(x * x + z * z)
	var flat_blend: float = clampf((r - 26.0) / 18.0, 0.0, 1.0)
	flat_blend = flat_blend * flat_blend * (3.0 - 2.0 * flat_blend)
	var h: float = sin(x * 0.065) * cos(z * 0.065) * 4.2 + sin((x + z) * 0.11) * 1.6 + cos(x * 0.14 - z * 0.09) * 1.1
	# Gentle raised outer rim to keep players/vehicles naturally inside arena
	var rim: float = maxf(0.0, (r - 62.0) * 0.45)
	return (h + 1.2) * flat_blend + rim

func _build_terrain() -> void:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var step: float = (WORLD_HALF * 2.0) / float(GRID_N)
	var verts: Array[Vector3] = []
	var cols: Array[Color] = []
	verts.resize((GRID_N + 1) * (GRID_N + 1))
	cols.resize((GRID_N + 1) * (GRID_N + 1))

	for iz in range(GRID_N + 1):
		for ix in range(GRID_N + 1):
			var wx: float = -WORLD_HALF + float(ix) * step
			var wz: float = -WORLD_HALF + float(iz) * step
			var wy: float = get_terrain_height(wx, wz)
			var idx: int = iz * (GRID_N + 1) + ix
			verts[idx] = Vector3(wx, wy, wz)
			var dist: float = sqrt(wx * wx + wz * wz)
			var c: Color
			if dist < 24.0:
				# Compound gravel/asphalt courtyard
				var n: float = sin(wx * 0.7) * cos(wz * 0.7) * 0.03
				c = Color(0.28 + n, 0.29 + n, 0.30 + n)
			elif wy > 3.6:
				c = Color(0.42, 0.40, 0.36)
			else:
				var g_var: float = sin(wx * 0.23 + wz * 0.19) * 0.05
				c = Color(0.24 + g_var, 0.36 + g_var, 0.18 + g_var * 0.5)
			cols[idx] = c

	for iz in range(GRID_N):
		for ix in range(GRID_N):
			var i00: int = iz * (GRID_N + 1) + ix
			var i10: int = i00 + 1
			var i01: int = i00 + (GRID_N + 1)
			var i11: int = i01 + 1
			# Tri 1
			st.set_color(cols[i00]); st.add_vertex(verts[i00])
			st.set_color(cols[i10]); st.add_vertex(verts[i10])
			st.set_color(cols[i11]); st.add_vertex(verts[i11])
			# Tri 2
			st.set_color(cols[i00]); st.add_vertex(verts[i00])
			st.set_color(cols[i11]); st.add_vertex(verts[i11])
			st.set_color(cols[i01]); st.add_vertex(verts[i01])

	st.generate_normals()
	var mesh: ArrayMesh = st.commit()
	var mat := StandardMaterial3D.new()
	mat.vertex_color_use_as_albedo = true
	mat.roughness = 0.94

	var mi := MeshInstance3D.new()
	mi.name = "TerrainMesh"
	mi.mesh = mesh
	mi.material_override = mat
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(mi)

	var body := StaticBody3D.new()
	body.name = "TerrainBody"
	body.collision_layer = 1
	body.collision_mask = 0
	var pm := PhysicsMaterial.new()
	pm.friction = 0.92
	body.physics_material_override = pm
	var col := CollisionShape3D.new()
	col.shape = mesh.create_trimesh_shape()
	body.add_child(col)
	add_child(body)

func add_static_box(pos: Vector3, size: Vector3, mat: Material, rot_deg: Vector3 = Vector3.ZERO, parent_node: Node = null) -> StaticBody3D:
	var body := StaticBody3D.new()
	body.collision_layer = 1
	body.collision_mask = 0
	var pm := PhysicsMaterial.new()
	pm.friction = 0.88
	body.physics_material_override = pm
	body.position = pos
	body.rotation_degrees = rot_deg

	var col := CollisionShape3D.new()
	var sh := BoxShape3D.new()
	sh.size = size
	col.shape = sh
	body.add_child(col)

	var mi := MeshInstance3D.new()
	var bm := BoxMesh.new()
	bm.size = size
	mi.mesh = bm
	mi.material_override = mat
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON
	body.add_child(mi)

	if parent_node != null:
		parent_node.add_child(body)
	else:
		add_child(body)
	return body

func _build_two_story_compound(origin: Vector3) -> void:
	var root := Node3D.new()
	root.name = "SurvivalCompound"
	root.position = origin
	add_child(root)

	var w: float = 12.0
	var d: float = 10.0
	var fh: float = 3.2
	var t: float = 0.32

	# Ground floor slab
	add_static_box(Vector3(0.0, 0.12, 0.0), Vector3(w, 0.24, d), _mat_floor, Vector3.ZERO, root)
	# Back wall (-Z)
	add_static_box(Vector3(0.0, fh * 0.5, -d * 0.5), Vector3(w, fh, t), _mat_concrete, Vector3.ZERO, root)
	# Left wall (-X) with window opening
	add_static_box(Vector3(-w * 0.5, 0.55, 0.0), Vector3(t, 1.1, d), _mat_concrete, Vector3.ZERO, root)
	add_static_box(Vector3(-w * 0.5, fh - 0.45, 0.0), Vector3(t, 0.9, d), _mat_concrete, Vector3.ZERO, root)
	add_static_box(Vector3(-w * 0.5, fh * 0.5, -3.4), Vector3(t, fh, 3.2), _mat_concrete, Vector3.ZERO, root)
	add_static_box(Vector3(-w * 0.5, fh * 0.5, 3.4), Vector3(t, fh, 3.2), _mat_concrete, Vector3.ZERO, root)
	# Right wall (+X) solid
	add_static_box(Vector3(w * 0.5, fh * 0.5, 0.0), Vector3(t, fh, d), _mat_concrete, Vector3.ZERO, root)
	# Front wall (+Z) with wide doorway in middle
	add_static_box(Vector3(-3.8, fh * 0.5, d * 0.5), Vector3(4.4, fh, t), _mat_concrete, Vector3.ZERO, root)
	add_static_box(Vector3(3.8, fh * 0.5, d * 0.5), Vector3(4.4, fh, t), _mat_concrete, Vector3.ZERO, root)
	add_static_box(Vector3(0.0, fh - 0.35, d * 0.5), Vector3(3.2, 0.7, t), _mat_trim, Vector3.ZERO, root)

	# 2nd Floor Slab (y = 3.2, leaving right stairwell opening at x in [2.6..5.8])
	add_static_box(Vector3(-1.7, fh, 0.0), Vector3(8.6, 0.28, d), _mat_floor, Vector3.ZERO, root)
	add_static_box(Vector3(4.3, fh, -3.5), Vector3(3.4, 0.28, 3.0), _mat_floor, Vector3.ZERO, root)

	# Smooth walkable ramp/staircase from Floor 1 -> Floor 2 (x = 4.3, climbing -Z)
	_add_staircase(root, Vector3(4.3, 0.24, 3.8), Vector3(4.3, fh + 0.14, -2.0), 2.8, 12)

	# 2nd Floor perimeter parapet + back wall + pillars
	add_static_box(Vector3(0.0, fh + 1.6, -d * 0.5), Vector3(w, 3.2, t), _mat_concrete, Vector3.ZERO, root)
	add_static_box(Vector3(-w * 0.5, fh + 0.65, 0.0), Vector3(t, 1.1, d), _mat_trim, Vector3.ZERO, root)
	add_static_box(Vector3(w * 0.5, fh + 0.65, 0.0), Vector3(t, 1.1, d), _mat_trim, Vector3.ZERO, root)
	add_static_box(Vector3(-3.0, fh + 0.65, d * 0.5), Vector3(6.0, 1.1, t), _mat_trim, Vector3.ZERO, root)
	add_static_box(Vector3(-w * 0.5 + 0.3, fh + 1.6, d * 0.5 - 0.3), Vector3(0.45, 3.2, 0.45), _mat_trim, Vector3.ZERO, root)
	add_static_box(Vector3(w * 0.5 - 0.3, fh + 1.6, d * 0.5 - 0.3), Vector3(0.45, 3.2, 0.45), _mat_trim, Vector3.ZERO, root)

	# Rooftop Deck (y = 6.4, open left side for stairs up)
	var roof_y: float = fh * 2.0
	add_static_box(Vector3(1.6, roof_y, 0.0), Vector3(8.8, 0.28, d), _mat_floor, Vector3.ZERO, root)
	add_static_box(Vector3(-4.4, roof_y, 3.4), Vector3(3.2, 0.28, 3.2), _mat_floor, Vector3.ZERO, root)
	# Staircase from Floor 2 -> Rooftop (x = -4.2, climbing +Z)
	_add_staircase(root, Vector3(-4.2, fh + 0.14, -3.8), Vector3(-4.2, roof_y + 0.14, 1.8), 2.5, 12)
	# Low rooftop rim walls
	add_static_box(Vector3(0.0, roof_y + 0.55, -d * 0.5), Vector3(w, 0.9, t), _mat_trim, Vector3.ZERO, root)
	add_static_box(Vector3(w * 0.5, roof_y + 0.55, 0.0), Vector3(t, 0.9, d), _mat_trim, Vector3.ZERO, root)

	# Explosive barrels & crates on Floor 2 & Roof for dramatic Jolt physics drops!
	spawn_barrel(origin + Vector3(-2.5, fh + 0.72, 2.5))
	spawn_barrel(origin + Vector3(2.2, roof_y + 0.72, -1.5))
	spawn_crate(origin + Vector3(-0.5, fh + 0.65, 1.2))
	spawn_crate(origin + Vector3(0.8, roof_y + 0.65, 1.8))

func _add_staircase(parent_node: Node, start_pos: Vector3, end_pos: Vector3, width: float, steps: int) -> void:
	# Visual steps + smooth sloped invisible collision ramp underneath so Jolt CharacterBody3D glides up effortlessly!
	for i in range(steps):
		var f: float = (float(i) + 0.5) / float(steps)
		var p: Vector3 = start_pos.lerp(end_pos, f)
		var step_d: float = start_pos.distance_to(Vector3(end_pos.x, start_pos.y, end_pos.z)) / float(steps) + 0.06
		var step_h: float = (end_pos.y - start_pos.y) / float(steps) + 0.12
		var mi := MeshInstance3D.new()
		var bm := BoxMesh.new()
		bm.size = Vector3(width, step_h, step_d)
		mi.mesh = bm
		mi.material_override = _mat_trim
		mi.position = Vector3(p.x, p.y - step_h * 0.35, p.z)
		parent_node.add_child(mi)

	var horiz_vec: Vector3 = Vector3(end_pos.x - start_pos.x, 0.0, end_pos.z - start_pos.z)
	var horiz_len: float = horiz_vec.length()
	var rise: float = end_pos.y - start_pos.y
	var slope_len: float = sqrt(horiz_len * horiz_len + rise * rise)
	var pitch_rad: float = atan2(rise, horiz_len)
	var yaw_rad: float = atan2(horiz_vec.x, horiz_vec.z)
	var mid: Vector3 = (start_pos + end_pos) * 0.5

	var body := StaticBody3D.new()
	body.collision_layer = 1
	body.collision_mask = 0
	var col := CollisionShape3D.new()
	var sh := BoxShape3D.new()
	sh.size = Vector3(width, 0.24, slope_len + 0.2)
	col.shape = sh
	body.add_child(col)
	body.position = mid + Vector3(0.0, -0.10, 0.0)
	body.rotation = Vector3(-pitch_rad, yaw_rad, 0.0)
	parent_node.add_child(body)

func _build_watchtower(origin: Vector3) -> void:
	var ty: float = get_terrain_height(origin.x, origin.z)
	var root := Node3D.new()
	root.position = Vector3(origin.x, ty, origin.z)
	add_child(root)
	# 4 corner legs + platform at 4.5m + roof
	for lx in [-2.0, 2.0]:
		for lz in [-2.0, 2.0]:
			add_static_box(Vector3(lx, 2.25, lz), Vector3(0.32, 4.5, 0.32), _mat_wood, Vector3.ZERO, root)
	add_static_box(Vector3(0.0, 4.5, 0.0), Vector3(4.6, 0.26, 4.6), _mat_wood, Vector3.ZERO, root)
	_add_staircase(root, Vector3(0.0, 0.0, 7.6), Vector3(0.0, 4.62, 2.2), 1.8, 12)
	spawn_barrel(Vector3(origin.x, ty + 5.2, origin.z - 0.8))

func _build_stunt_ramp(origin: Vector3) -> void:
	var ty: float = get_terrain_height(origin.x, origin.z)
	add_static_box(Vector3(origin.x, ty + 0.95, origin.z), Vector3(5.6, 0.35, 10.5), _mat_ramp, Vector3(13.0, 0.0, 0.0))
	add_static_box(Vector3(origin.x, ty + 0.95, origin.z - 15.0), Vector3(5.6, 0.35, 10.5), _mat_ramp, Vector3(-13.0, 0.0, 0.0))

func _build_perimeter_props() -> void:
	# Trees & natural boulders scattered on surrounding hills
	for i in range(42):
		var ang: float = _rng.randf_range(0.0, TAU)
		var dist: float = _rng.randf_range(24.0, 68.0)
		var tx: float = cos(ang) * dist
		var tz: float = sin(ang) * dist
		var ty: float = get_terrain_height(tx, tz)
		_spawn_tree(Vector3(tx, ty, tz), _rng.randf_range(0.85, 1.35))

	# Tactical concrete cover barriers around courtyard
	var barriers: Array = [
		[Vector3(6.0, 0.55, -2.0), Vector3(3.4, 1.1, 0.55), 15.0],
		[Vector3(-4.0, 0.55, 8.0), Vector3(3.6, 1.1, 0.55), -20.0],
		[Vector3(8.5, 0.55, 14.0), Vector3(3.2, 1.1, 0.55), 35.0],
		[Vector3(-18.0, 0.55, 6.0), Vector3(3.8, 1.1, 0.55), 78.0],
	]
	for b in barriers:
		var p: Vector3 = b[0]
		var sz: Vector3 = b[1]
		var ry: float = b[2]
		add_static_box(p, sz, _mat_concrete, Vector3(0.0, ry, 0.0))

func _spawn_tree(pos: Vector3, sc: float) -> void:
	var body := StaticBody3D.new()
	body.collision_layer = 1
	body.collision_mask = 0
	body.position = pos

	var col := CollisionShape3D.new()
	var sh := CylinderShape3D.new()
	sh.radius = 0.38 * sc
	sh.height = 4.2 * sc
	col.shape = sh
	col.position = Vector3(0.0, 2.1 * sc, 0.0)
	body.add_child(col)

	var trunk := MeshInstance3D.new()
	var tm := CylinderMesh.new()
	tm.top_radius = 0.22 * sc
	tm.bottom_radius = 0.36 * sc
	tm.height = 3.8 * sc
	trunk.mesh = tm
	trunk.material_override = _mat_bark
	trunk.position = Vector3(0.0, 1.9 * sc, 0.0)
	body.add_child(trunk)

	for tier in range(3):
		var leaf := MeshInstance3D.new()
		var cm := CylinderMesh.new()
		cm.top_radius = 0.05
		cm.bottom_radius = (2.1 - float(tier) * 0.48) * sc
		cm.height = (2.2 - float(tier) * 0.25) * sc
		leaf.mesh = cm
		leaf.material_override = _mat_leaf
		leaf.position = Vector3(0.0, (3.4 + float(tier) * 1.35) * sc, 0.0)
		body.add_child(leaf)

	add_child(body)

func spawn_crate(pos: Vector3, size: float = 0.92) -> RigidBody3D:
	var rb := RigidBody3D.new()
	rb.name = "PhysicsCrate"
	rb.mass = 18.0
	rb.linear_damp = 0.15
	rb.angular_damp = 0.45
	rb.continuous_cd = true
	rb.collision_layer = 8
	rb.collision_mask = 1 | 2 | 4 | 8 | 16
	rb.set_meta("physics_prop", true)

	var pm := PhysicsMaterial.new()
	pm.friction = 0.72
	pm.bounce = 0.12
	rb.physics_material_override = pm

	var col := CollisionShape3D.new()
	var sh := BoxShape3D.new()
	sh.size = Vector3(size, size, size)
	col.shape = sh
	rb.add_child(col)

	var mi := MeshInstance3D.new()
	var bm := BoxMesh.new()
	bm.size = Vector3(size, size, size)
	mi.mesh = bm
	mi.material_override = _mat_wood
	rb.add_child(mi)

	add_child(rb)
	rb.global_position = pos
	_track_dynamic_prop(rb)
	return rb

func spawn_barrel(pos: Vector3) -> RigidBody3D:
	var rb := RigidBody3D.new()
	rb.name = "ExplosiveBarrel"
	rb.mass = 26.0
	rb.linear_damp = 0.18
	rb.angular_damp = 0.55
	rb.continuous_cd = true
	rb.collision_layer = 8
	rb.collision_mask = 1 | 2 | 4 | 8 | 16
	rb.set_meta("explosive_barrel", true)
	rb.set_meta("barrel_hp", 45.0)
	rb.set_meta("physics_prop", true)

	var pm := PhysicsMaterial.new()
	pm.friction = 0.68
	pm.bounce = 0.16
	rb.physics_material_override = pm

	var col := CollisionShape3D.new()
	var sh := CylinderShape3D.new()
	sh.radius = 0.36
	sh.height = 1.08
	col.shape = sh
	rb.add_child(col)

	var mi := MeshInstance3D.new()
	var cm := CylinderMesh.new()
	cm.top_radius = 0.36
	cm.bottom_radius = 0.36
	cm.height = 1.08
	cm.radial_segments = 14
	mi.mesh = cm
	mi.material_override = _mat_barrel
	rb.add_child(mi)

	var band := MeshInstance3D.new()
	var bm := CylinderMesh.new()
	bm.top_radius = 0.375
	bm.bottom_radius = 0.375
	bm.height = 0.18
	bm.radial_segments = 14
	band.mesh = bm
	band.material_override = _mat_barrel_band
	rb.add_child(band)

	add_child(rb)
	rb.global_position = pos
	_track_dynamic_prop(rb)
	return rb

func _track_dynamic_prop(rb: RigidBody3D) -> void:
	_dynamic_props.append(rb)
	while _dynamic_props.size() > 48:
		var old: RigidBody3D = _dynamic_props.pop_front()
		if is_instance_valid(old):
			old.queue_free()

func spawn_physics_playground() -> void:
	# Pyramid of Jolt physics wooden crates + explosive barrel cluster!
	var base := Vector3(5.0, 0.0, -10.5)
	for row in range(3):
		var count: int = 3 - row
		for c in range(count):
			var ox: float = (float(c) - float(count - 1) * 0.5) * 0.98
			spawn_crate(base + Vector3(ox, 0.48 + float(row) * 0.95, 0.0))

	# Explosive fuel barrel clusters across the arena
	var barrel_spots: Array[Vector3] = [
		Vector3(2.2, 0.58, -9.2),
		Vector3(7.5, 0.58, -11.0),
		Vector3(-4.5, 0.58, -2.5),
		Vector3(11.5, 0.58, 3.0),
		Vector3(-9.0, 0.58, 9.0),
		Vector3(0.0, 0.58, -18.0),
	]
	for sp in barrel_spots:
		var ty: float = get_terrain_height(sp.x, sp.z)
		spawn_barrel(Vector3(sp.x, ty + 0.58, sp.z))

func spawn_extra_barrels_near(center: Vector3) -> void:
	for i in range(4):
		var ang: float = float(i) * (TAU / 4.0) + _rng.randf_range(-0.2, 0.2)
		var p: Vector3 = center + Vector3(cos(ang) * 5.2, 0.0, sin(ang) * 5.2)
		p.y = get_terrain_height(p.x, p.z) + 0.62
		spawn_barrel(p)
	for j in range(3):
		var cp: Vector3 = center + Vector3(float(j - 1) * 1.0, 0.5, -5.8)
		cp.y = get_terrain_height(cp.x, cp.z) + 0.52
		spawn_crate(cp)

func damage_barrel(rb: RigidBody3D, dmg: float) -> void:
	if not is_instance_valid(rb) or not rb.get_meta("explosive_barrel", false):
		return
	var hp: float = float(rb.get_meta("barrel_hp", 45.0)) - dmg
	rb.set_meta("barrel_hp", hp)
	if hp <= 0.0:
		var pos: Vector3 = rb.global_position
		rb.set_meta("explosive_barrel", false)
		_dynamic_props.erase(rb)
		rb.queue_free()
		explode_at(pos, 10.5, 460.0, 220.0)

func explode_at(center: Vector3, radius: float = 10.5, force: float = 460.0, max_dmg: float = 220.0) -> void:
	if game != null and game.has_method("on_explosion"):
		game.on_explosion(center, radius, force, max_dmg)

	# Expanding fireball + bright flash light
	var fire := MeshInstance3D.new()
	var sm := SphereMesh.new()
	sm.radius = 0.6
	sm.height = 1.2
	fire.mesh = sm
	var fm := StandardMaterial3D.new()
	fm.albedo_color = Color(1.0, 0.52, 0.08, 0.92)
	fm.emission_enabled = true
	fm.emission = Color(1.0, 0.45, 0.05)
	fm.emission_energy_multiplier = 4.2
	fm.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	fire.material_override = fm
	add_child(fire)
	fire.global_position = center + Vector3(0.0, 0.4, 0.0)

	var light := OmniLight3D.new()
	light.light_color = Color(1.0, 0.62, 0.2)
	light.light_energy = 8.0
	light.omni_range = radius * 1.4
	fire.add_child(light)
	_vfx_nodes.append({"node": fire, "mat": fm, "light": light, "t": 0.0, "dur": 0.48, "max_scale": radius * 0.62})

	# Radial Jolt physics blast impulse on ALL nearby dynamic props, crates, barrels & ragdolls!
	var chained_barrels: Array[RigidBody3D] = []
	for rb in _dynamic_props:
		if not is_instance_valid(rb):
			continue
		var diff: Vector3 = rb.global_position - center
		var d: float = diff.length()
		if d < radius and d > 0.05:
			var falloff: float = 1.0 - (d / radius)
			var dir: Vector3 = (diff / d + Vector3(0.0, 0.65, 0.0)).normalized()
			rb.apply_central_impulse(dir * force * falloff)
			rb.apply_torque_impulse(Vector3(_rng.randf_range(-1, 1), _rng.randf_range(-1, 1), _rng.randf_range(-1, 1)) * 18.0 * falloff)
			if rb.get_meta("explosive_barrel", false) and d < radius * 0.72:
				chained_barrels.append(rb)

	# Chain-detonate nearby explosive barrels slightly delayed
	for cb in chained_barrels:
		if is_instance_valid(cb):
			get_tree().create_timer(0.14).timeout.connect(func():
				if is_instance_valid(cb):
					damage_barrel(cb, 999.0)
			)

func spawn_tracer(from_pos: Vector3, to_pos: Vector3, col: Color = Color(1.0, 0.92, 0.45)) -> void:
	var diff: Vector3 = to_pos - from_pos
	var dist: float = diff.length()
	if dist < 0.1:
		return
	var mi := MeshInstance3D.new()
	var bm := BoxMesh.new()
	bm.size = Vector3(0.032, 0.032, dist)
	mi.mesh = bm
	var m := StandardMaterial3D.new()
	m.albedo_color = col
	m.emission_enabled = true
	m.emission = col
	m.emission_energy_multiplier = 3.0
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	mi.material_override = m
	add_child(mi)
	mi.global_position = (from_pos + to_pos) * 0.5
	var up_vec: Vector3 = Vector3.UP if absf(diff.normalized().dot(Vector3.UP)) < 0.98 else Vector3.RIGHT
	mi.look_at(to_pos, up_vec)
	_vfx_nodes.append({"node": mi, "mat": m, "light": null, "t": 0.0, "dur": 0.08, "max_scale": 0.0})

func spawn_impact_burst(pos: Vector3, col: Color, count: int = 6) -> void:
	for i in range(count):
		var mi := MeshInstance3D.new()
		var bm := BoxMesh.new()
		bm.size = Vector3(0.10, 0.10, 0.10)
		mi.mesh = bm
		var m := StandardMaterial3D.new()
		m.albedo_color = col
		m.emission_enabled = true
		m.emission = col * 0.7
		m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
		mi.material_override = m
		add_child(mi)
		mi.global_position = pos
		var vel := Vector3(_rng.randf_range(-3.6, 3.6), _rng.randf_range(1.6, 5.2), _rng.randf_range(-3.6, 3.6))
		_vfx_nodes.append({"node": mi, "mat": m, "light": null, "t": 0.0, "dur": 0.36, "max_scale": -1.0, "vel": vel})

func _process(delta: float) -> void:
	for i in range(_vfx_nodes.size() - 1, -1, -1):
		var v: Dictionary = _vfx_nodes[i]
		var nd: Node3D = v["node"]
		if not is_instance_valid(nd):
			_vfx_nodes.remove_at(i)
			continue
		v["t"] = float(v["t"]) + delta
		var u: float = float(v["t"]) / float(v["dur"])
		if u >= 1.0:
			nd.queue_free()
			_vfx_nodes.remove_at(i)
			continue
		var mat: StandardMaterial3D = v["mat"]
		if mat != null:
			mat.albedo_color.a = clampf(1.0 - u, 0.0, 1.0)
		var ms: float = float(v["max_scale"])
		if ms > 0.0:
			var sc: float = lerpf(0.6, ms, pow(u, 0.45))
			nd.scale = Vector3(sc, sc, sc)
			var lt: OmniLight3D = v["light"]
			if is_instance_valid(lt):
				lt.light_energy = 8.0 * (1.0 - u)
		elif ms < 0.0 and v.has("vel"):
			var vel: Vector3 = v["vel"]
			vel.y -= 14.0 * delta
			v["vel"] = vel
			nd.global_position += vel * delta
			nd.scale = Vector3.ONE * maxf(0.1, 1.0 - u)
