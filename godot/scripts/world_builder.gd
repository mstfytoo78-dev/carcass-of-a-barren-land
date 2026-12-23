extends Node3D
class_name WorldBuilder

# Full Procedural Survival World (Godot 4.4 + Jolt) — v1.8.2.C
# Real seeded terrain/roads/biomes, scattered props (trees/rocks/bushes/ore),
# the full building set (house/station/camp/ruin/warehouse/mega-tower), the
# free-build/crafting system and the trader, all ported from the live web
# edition's js/terrain.js, js/props.js, js/structures.js and js/worldEvents.js.

var game = null
var current_seed: int = -1

var terrain: WorldTerrain
var props: WorldProps
var buildings: WorldBuildings
var structures: Structures
var trader: WorldTrader

var _world_root: Node3D
var _rng := RandomNumberGenerator.new()
var _dynamic_props: Array[RigidBody3D] = []
var _vfx_nodes: Array[Dictionary] = []

var _mat_wood: StandardMaterial3D
var _mat_barrel: StandardMaterial3D
var _mat_barrel_band: StandardMaterial3D

func setup(g) -> void:
	game = g
	_rng.seed = 2026181
	_mat_wood = _mk_mat(Color(0.58, 0.40, 0.22), 0.84)
	_mat_barrel = _mk_mat(Color(0.82, 0.14, 0.12), 0.42, 0.35)
	_mat_barrel_band = _mk_mat(Color(0.95, 0.78, 0.14), 0.45, 0.25)

func _mk_mat(col: Color, rough: float = 0.85, metal: float = 0.0) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = col
	m.roughness = rough
	m.metallic = metal
	return m

# Builds (or rebuilds, for a different seed) the whole world: terrain, roads,
# scattered props, every building site and the trader camp. Call once per
# entered save, keyed on that save's stored seed.
func generate_world(seed_val: int, inv: Inventory, saved_props: Dictionary = {}, saved_buildings: Dictionary = {}) -> void:
	if current_seed == seed_val and _world_root != null and is_instance_valid(_world_root):
		return
	_clear_world()
	current_seed = seed_val

	_world_root = Node3D.new()
	_world_root.name = "World_%d" % seed_val
	add_child(_world_root)

	terrain = WorldTerrain.new(seed_val)
	var tmi := MeshInstance3D.new()
	tmi.name = "TerrainMesh"
	tmi.mesh = terrain.build_mesh()
	var tmat := StandardMaterial3D.new()
	tmat.vertex_color_use_as_albedo = true
	tmat.roughness = 0.94
	tmi.material_override = tmat
	tmi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_world_root.add_child(tmi)

	var tbody := StaticBody3D.new()
	tbody.name = "TerrainBody"
	tbody.collision_layer = 1
	tbody.collision_mask = 0
	var tpm := PhysicsMaterial.new()
	tpm.friction = 0.92
	tbody.physics_material_override = tpm
	var tcol := CollisionShape3D.new()
	tcol.shape = tmi.mesh.create_trimesh_shape()
	tbody.add_child(tcol)
	_world_root.add_child(tbody)

	var roads := terrain.build_road_meshes()
	var road_mat := StandardMaterial3D.new()
	road_mat.albedo_color = Color(0.22, 0.20, 0.19)
	road_mat.roughness = 0.96
	for rm in roads:
		var rmi := MeshInstance3D.new()
		rmi.name = "RoadMesh"
		rmi.mesh = rm
		rmi.material_override = road_mat
		rmi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		_world_root.add_child(rmi)

	props = WorldProps.new()
	props.name = "Props"
	_world_root.add_child(props)
	props.setup(terrain, seed_val, saved_props)
	props.gained.connect(func(id: String, n: int): inv.add(id, n))

	buildings = WorldBuildings.new()
	buildings.name = "Buildings"
	_world_root.add_child(buildings)
	buildings.setup(terrain, seed_val)
	if not saved_buildings.is_empty():
		buildings.load_state(saved_buildings)

	structures = Structures.new()
	structures.name = "Structures"
	_world_root.add_child(structures)
	structures.setup(game, terrain, inv)

	trader = WorldTrader.new()
	trader.name = "Trader"
	_world_root.add_child(trader)
	trader.setup(game, terrain, seed_val)

func _clear_world() -> void:
	if _world_root != null and is_instance_valid(_world_root):
		_world_root.queue_free()
	_world_root = null
	terrain = null
	props = null
	buildings = null
	structures = null
	trader = null
	current_seed = -1

func get_terrain_height(x: float, z: float) -> float:
	if terrain != null:
		return terrain.get_height(x, z)
	return 0.0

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
	if props != null:
		props.stream(game.player.global_position if (game != null and game.player != null) else Vector3.ZERO)
	if structures != null:
		structures.tick(delta, game._zombies if game != null else [])
	if buildings != null:
		buildings.tick(delta)
	if trader != null:
		trader.tick(delta, game._zombies if game != null else [])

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
