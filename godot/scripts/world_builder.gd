extends Node3D
class_name WorldBuilder

# Full Procedural Survival World (Godot 4.4 + Jolt) — v1.8.2.C
# Real seeded terrain/roads/biomes, scattered props (trees/rocks/bushes/ore),
# the full building set (house/station/camp/ruin/warehouse/mega-tower), the
# free-build/crafting system and the trader, all ported from the live web
# edition's js/terrain.js, js/props.js, js/structures.js and js/worldEvents.js.

const WORLD_HALF := 500.0
const PLAYABLE_LIMIT := 475.0
const WORLD_SIZE := 1000.0
# The maps cover a wider square than the old land, to take in the castle.
const MAP_CENTER := Vector2(0.0, -150.0)
const MAP_HALF := 650.0
const WATER_Y := -3.0
const OBSTACLE_LAYER := 32

var game = null
var current_seed: int = -1

var terrain: WorldTerrain
var props: WorldProps
var buildings: WorldBuildings
var structures: Structures
var trader: WorldTrader

# Compatibility surface for the map/HUD layer (WorldMap etc.): a flat list of
# every generated site, and caves (not yet ported to this modular world — see
# README "World Rebuild" notes), kept here instead of nested under `terrain`.
var sites: Array = []
var cave_sites: Array = []
var interactables: Array = [] # air-dropped crates from world_events.gd
var spawn_pos: Vector3 = Vector3(0.0, 1.0, 4.5)
var vehicle_spawn_pos: Vector3 = Vector3(4.0, 1.0, 6.5)
var world_seed: int = -1

var _world_root: Node3D
var _rng := RandomNumberGenerator.new()
var _dynamic_props: Array[RigidBody3D] = []
var _vfx_nodes: Array[Dictionary] = []
var _map_texture: ImageTexture = null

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
func generate_world(seed_val: int, inv: Inventory, saved_props: Dictionary = {}, saved_buildings: Dictionary = {}, parking_pad: bool = false) -> void:
	if current_seed == seed_val and _world_root != null and is_instance_valid(_world_root):
		return
	_clear_world()
	current_seed = seed_val
	world_seed = seed_val

	_world_root = Node3D.new()
	_world_root.name = "World_%d" % seed_val
	add_child(_world_root)

	_map_texture = null
	interactables.clear()
	terrain = WorldTerrain.new(seed_val, parking_pad)
	sites = terrain.sites
	cave_sites = terrain.cave_sites
	spawn_pos = Vector3(0.0, terrain.get_height(0.0, 4.5) + 0.35, 4.5)
	vehicle_spawn_pos = Vector3(4.0, terrain.get_height(4.0, 6.5) + 0.5, 6.5)
	var tmi := MeshInstance3D.new()
	tmi.name = "TerrainMesh"
	tmi.mesh = terrain.build_mesh()
	var detail := _detail_texture()
	var tmat := ShaderMaterial.new()
	tmat.shader = preload("res://shaders/terrain.gdshader")
	tmat.set_shader_parameter("detail", detail)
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

	var cmi := MeshInstance3D.new()
	cmi.name = "CastleTerrainMesh"
	cmi.mesh = terrain.build_castle_mesh()
	cmi.material_override = tmat
	cmi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_world_root.add_child(cmi)
	var ccol := CollisionShape3D.new()
	ccol.shape = cmi.mesh.create_trimesh_shape()
	tbody.add_child(ccol)

	var roads := terrain.build_road_meshes()
	var road_mat := ShaderMaterial.new()
	road_mat.shader = preload("res://shaders/road.gdshader")
	road_mat.set_shader_parameter("detail", detail)
	for rm in roads:
		var rmi := MeshInstance3D.new()
		rmi.name = "RoadMesh"
		rmi.mesh = rm
		rmi.material_override = road_mat
		rmi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		_world_root.add_child(rmi)

	var wmat := ShaderMaterial.new()
	wmat.shader = preload("res://shaders/water.gdshader")
	wmat.set_shader_parameter("detail", detail)
	wmat.set_shader_parameter("depth_map", terrain.water_depth_texture())
	var wmesh := PlaneMesh.new()
	wmesh.size = Vector2(WORLD_SIZE, WORLD_SIZE)
	var water := MeshInstance3D.new()
	water.name = "Water"
	water.mesh = wmesh
	water.material_override = wmat
	water.position.y = WATER_Y
	water.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_world_root.add_child(water)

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

	tracks = GroundTracks.new()
	tracks.name = "Tracks"
	_world_root.add_child(tracks)
	tracks.setup(terrain)

	_scatter_obstacles(seed_val)

	structures = Structures.new()
	structures.name = "Structures"
	_world_root.add_child(structures)
	structures.setup(game, terrain, inv)

	trader = WorldTrader.new()
	trader.name = "Trader"
	_world_root.add_child(trader)
	trader.setup(game, terrain, seed_val)

var tracks: GroundTracks = null

# What a tyre or a boot is standing on.
func surface_at(x: float, z: float) -> String:
	if terrain == null:
		return "grass"
	if terrain.road_dist(x, z) < 5.5:
		return "road"
	var bio: String = terrain.biome_at(x, z)
	if bio == "desert":
		return "sand"
	if bio == "snow":
		return "snow"
	if terrain.get_height(x, z) < WorldTerrain.WATER + 1.4:
		return "sand"
	return "grass"

# Fallen trunks and half buried stones. They sit on their own layer: tyres ride
# over them on the suspension while people on foot step straight across.
func _scatter_obstacles(seed_val: int) -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = seed_val + 4141
	var body := StaticBody3D.new()
	body.name = "TrailObstacles"
	body.collision_layer = OBSTACLE_LAYER
	body.collision_mask = 0
	_world_root.add_child(body)

	var log_mesh := CylinderMesh.new()
	log_mesh.top_radius = 0.19
	log_mesh.bottom_radius = 0.23
	log_mesh.height = 3.2
	log_mesh.radial_segments = 8
	log_mesh.rings = 1
	var stone_mesh := SphereMesh.new()
	stone_mesh.radius = 0.5
	stone_mesh.height = 1.0
	stone_mesh.radial_segments = 7
	stone_mesh.rings = 3

	var logs: Array[Transform3D] = []
	var stones: Array[Transform3D] = []
	var tries := 0
	while (logs.size() < 170 or stones.size() < 260) and tries < 6000:
		tries += 1
		var x: float = rng.randf_range(-440.0, 440.0)
		var z: float = rng.randf_range(-440.0, 440.0)
		var h: float = terrain.get_height(x, z)
		if h < WorldTerrain.WATER + 0.8 or h > 40.0 or terrain.road_dist(x, z) < 8.0 or not terrain.is_clear(x, z, 3.0) or Vector2(x, z).length() < 22.0:
			continue
		var as_log: bool = logs.size() < 170 and terrain.biome_at(x, z) == "forest" and rng.randf() < 0.6
		var yaw: float = rng.randf() * TAU
		var shape := CollisionShape3D.new()
		if as_log:
			var dir := Vector3(sin(yaw), 0.0, cos(yaw))
			var tilt: float = atan2(terrain.get_height(x + dir.x * 1.6, z + dir.z * 1.6) - terrain.get_height(x - dir.x * 1.6, z - dir.z * 1.6), 3.2)
			var basis := Basis(Vector3.UP, yaw) * Basis(Vector3.RIGHT, PI * 0.5 - tilt)
			var t := Transform3D(basis, Vector3(x, h + 0.14, z))
			logs.append(t)
			var cyl := CylinderShape3D.new()
			cyl.radius = 0.21
			cyl.height = 3.2
			shape.shape = cyl
			shape.transform = t
		elif stones.size() < 260:
			var sc := Vector3(rng.randf_range(0.7, 1.5), rng.randf_range(0.35, 0.62), rng.randf_range(0.7, 1.4))
			var t2 := Transform3D(Basis(Vector3.UP, yaw) * Basis.from_scale(sc), Vector3(x, h + 0.02, z))
			stones.append(t2)
			var ball := SphereShape3D.new()
			ball.radius = minf(sc.x, sc.z) * 0.5
			shape.shape = ball
			shape.position = Vector3(x, h + sc.y * 0.5 - ball.radius + 0.02, z)
		else:
			continue
		body.add_child(shape)

	var bark := StandardMaterial3D.new()
	bark.albedo_color = Color(0.30, 0.20, 0.12)
	bark.roughness = 1.0
	var grey := StandardMaterial3D.new()
	grey.albedo_color = Color(0.42, 0.40, 0.37)
	grey.roughness = 1.0
	_add_instances(log_mesh, bark, logs)
	_add_instances(stone_mesh, grey, stones)

# Grouped by map square so off-screen scatter is culled.
func _add_instances(mesh: Mesh, mat: Material, list: Array[Transform3D]) -> void:
	var cells: Dictionary = {}
	for t in list:
		var key := Vector2i(floori(t.origin.x / 125.0), floori(t.origin.z / 125.0))
		if not cells.has(key):
			cells[key] = []
		(cells[key] as Array).append(t)
	for key in cells:
		var group: Array = cells[key]
		var mm := MultiMesh.new()
		mm.transform_format = MultiMesh.TRANSFORM_3D
		mm.mesh = mesh
		mm.instance_count = group.size()
		for i in group.size():
			mm.set_instance_transform(i, group[i])
		var node := MultiMeshInstance3D.new()
		node.multimesh = mm
		node.material_override = mat
		node.visibility_range_end = 220.0
		_world_root.add_child(node)

var _detail: ImageTexture

# Tiling noise shared by the ground, road and water shaders: broad blotches in
# red, fine grain in green.
func _detail_texture() -> ImageTexture:
	if _detail != null:
		return _detail
	var noise := FastNoiseLite.new()
	noise.seed = 31
	noise.frequency = 0.02
	noise.fractal_octaves = 4
	var broad := noise.get_seamless_image(256, 256)
	noise.seed = 77
	noise.frequency = 0.11
	noise.fractal_octaves = 3
	var fine := noise.get_seamless_image(256, 256)
	var img := Image.create(256, 256, false, Image.FORMAT_RG8)
	for y in 256:
		for x in 256:
			img.set_pixel(x, y, Color(broad.get_pixel(x, y).r, fine.get_pixel(x, y).r, 0.0))
	img.generate_mipmaps()
	_detail = ImageTexture.create_from_image(img)
	return _detail

func _clear_world() -> void:
	if _world_root != null and is_instance_valid(_world_root):
		_world_root.queue_free()
	_world_root = null
	terrain = null
	tracks = null
	props = null
	buildings = null
	structures = null
	trader = null
	current_seed = -1

func apply_graphics_quality(quality_id: String) -> void:
	if props != null:
		props.set_shadows(quality_id == "high" or quality_id == "ultra")

func get_biome_at(x: float, z: float) -> String:
	return terrain.biome_at(x, z) if terrain != null else "forest"

func near_drop(pos: Vector3, radius: float) -> Dictionary:
	for d in interactables:
		if not bool(d["opened"]) and is_instance_valid(d["node"]) and pos.distance_to(d["pos"]) < radius:
			return d
	return {}

func near_door(pos: Vector3, radius: float) -> WorldDoor:
	if buildings != null:
		for d in buildings.doors:
			if is_instance_valid(d) and not d.broken and pos.distance_to(d.global_position) < radius:
				return d
	if structures != null:
		for s in structures.list:
			var door = s.get("door")
			if is_instance_valid(door) and not door.broken and pos.distance_to(door.global_position) < radius:
				return door
	return null

# Lightweight, label-only proximity check for the HUD's contextual interact
# button (door/vehicle toggling itself still goes through action_interact()'s
# own raycast in main.gd).
func find_nearest_interactable(pos: Vector3, radius: float) -> Dictionary:
	if trader != null and not trader.is_closed() and trader.in_range(pos):
		return {"label": "التاجر"}
	var drop := near_drop(pos, radius)
	if not drop.is_empty():
		return {"label": str(drop["label"])}
	if buildings != null:
		for c in buildings.crates:
			var nd: Node3D = c.get("node")
			if is_instance_valid(nd) and not bool(c.get("looted", true)) and pos.distance_to(nd.global_position) < radius:
				return {"label": "فتح الصندوق"}
		if not buildings.near_pump(pos, 3.0).is_empty():
			return {"label": "عبّي جلكان"}
	if near_door(pos, 2.6) != null:
		return {"label": "الباب"}
	return {}

func get_biome_name_ar(x: float, z: float) -> String:
	match get_biome_at(x, z):
		"snow": return "الثلوج"
		"desert": return "الصحراء"
		_: return "الغابة"

# Forgiving melee-swing harvest used as a fallback when the aim raycast
# itself misses a tree/rock/ore collider (player.gd's fire_once()).
func try_harvest_near(pos: Vector3, _wid: String) -> Dictionary:
	if props == null:
		return {"hit": false}
	var best_kind := ""
	var best_idx := -1
	var best_d := 2.2
	var best_pos := Vector3.ZERO
	for kind in ["tree", "rock", "ore"]:
		var arr: Array = props._list(kind)
		for i in arr.size():
			var o: Dictionary = arr[i]
			if not o.alive:
				continue
			var d: float = Vector2(float(o.x) - pos.x, float(o.z) - pos.z).length()
			if d < best_d:
				best_d = d
				best_kind = kind
				best_idx = i
				best_pos = Vector3(float(o.x), float(o.y), float(o.z))
	if best_idx == -1:
		return {"hit": false}
	var item_name: String = str((props._list(best_kind)[best_idx] as Dictionary).get("item", "iron"))
	props.hit({"k": best_kind, "i": best_idx}, 34.0, true)
	var items := {}
	match best_kind:
		"tree": items["wood"] = 3
		"rock": items["stone"] = 3
		_: items[item_name] = 1
	return {"hit": true, "kind": best_kind, "pos": best_pos, "items": items}

func biome_weights(x: float, z: float) -> Vector2:
	return terrain.biome_weights(x, z) if terrain != null else Vector2.ZERO

func road_dist(x: float, z: float) -> float:
	return terrain.road_dist(x, z) if terrain != null else 9999.0

func get_world_map_texture() -> ImageTexture:
	if _map_texture != null:
		return _map_texture
	if terrain == null:
		return null
	var res: int = 320
	var world_size: float = MAP_HALF * 2.0
	var water_y: float = WorldTerrain.WATER
	var img := Image.create(res, res, false, Image.FORMAT_RGBA8)
	var c_forest := Color(0.24, 0.45, 0.19)
	var c_forest_dark := Color(0.16, 0.33, 0.14)
	var c_snow := Color(0.92, 0.96, 1.0)
	var c_desert := Color(0.86, 0.72, 0.44)
	var c_water := Color(0.08, 0.25, 0.48)
	var c_water_shallow := Color(0.14, 0.38, 0.64)
	var c_road := Color(0.84, 0.80, 0.72)
	for py in range(res):
		var wz: float = MAP_CENTER.y - MAP_HALF + (float(py) + 0.5) / float(res) * world_size
		for px in range(res):
			var wx: float = MAP_CENTER.x - MAP_HALF + (float(px) + 0.5) / float(res) * world_size
			if absf(wx) > WORLD_HALF or (wz < -WORLD_HALF and (wx < terrain.ext_x0 or wx > terrain.ext_x0 + terrain.EXT_NX * terrain.cell)):
				img.set_pixel(px, py, Color(0.20, 0.23, 0.29))
				continue
			var h: float = get_terrain_height(wx, wz)
			var col: Color
			if h < water_y:
				var depth: float = clampf((water_y - h) / 6.0, 0.0, 1.0)
				col = c_water_shallow.lerp(c_water, depth)
			else:
				var bw: Vector2 = biome_weights(wx, wz)
				var h_e: float = get_terrain_height(wx + 6.0, wz)
				var h_s: float = get_terrain_height(wx, wz + 6.0)
				var shade: float = clampf(0.82 + ((h - h_e) + (h - h_s)) * 0.055, 0.58, 1.15)
				col = c_forest.lerp(c_forest_dark, clampf((h - 8.0) / 36.0, 0.0, 1.0))
				col = col.lerp(c_desert, bw.y)
				col = col.lerp(c_snow, bw.x)
				col = Color(clampf(col.r * shade, 0.0, 1.0), clampf(col.g * shade, 0.0, 1.0), clampf(col.b * shade, 0.0, 1.0), 1.0)
				if road_dist(wx, wz) < 8.5:
					col = c_road
			img.set_pixel(px, py, col)
	_map_texture = ImageTexture.create_from_image(img)
	return _map_texture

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

var _blood_pools: Array = [] # {"node": MeshInstance3D, "t": float, "max_r": float}
const MAX_BLOOD_POOLS := 18

# A lasting dark pool where a kill happened, not just the brief particle burst.
func spawn_blood_pool(pos: Vector3, max_r: float = 1.0) -> void:
	var q := PhysicsRayQueryParameters3D.create(pos + Vector3(0.0, 1.2, 0.0), pos - Vector3(0.0, 2.6, 0.0), 1)
	var hit: Dictionary = get_world_3d().direct_space_state.intersect_ray(q)
	var at: Vector3 = (hit.position as Vector3) if not hit.is_empty() else pos
	var disc := CylinderMesh.new()
	disc.top_radius = 1.0
	disc.bottom_radius = 1.0
	disc.height = 0.01
	disc.radial_segments = 10
	var mat := StandardMaterial3D.new()
	mat.albedo_color = Color(0.26, 0.0, 0.0)
	mat.roughness = 0.3
	var mi := MeshInstance3D.new()
	mi.mesh = disc
	mi.material_override = mat
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(mi)
	var up: Vector3 = (hit.normal as Vector3) if not hit.is_empty() else Vector3.UP
	mi.global_position = at + up * 0.04
	mi.quaternion = Quaternion(Vector3.UP, up) # lies flat on slopes too
	mi.scale = Vector3(0.05, 1.0, 0.04)
	_adopt_pool_node(mi, max_r, 0.0)

# Takes over an already-grown pool (e.g. the one under a cinematic death scene)
# so it keeps fading naturally instead of vanishing the moment the scene ends.
func adopt_blood_pool(mi: MeshInstance3D, max_r: float) -> void:
	if not is_instance_valid(mi):
		return
	var p: Node = mi.get_parent()
	if p != self:
		if p != null:
			p.remove_child(mi)
		add_child(mi)
	_adopt_pool_node(mi, max_r, 1.4)

func _adopt_pool_node(mi: MeshInstance3D, max_r: float, start_t: float) -> void:
	while _blood_pools.size() >= MAX_BLOOD_POOLS:
		var old: Dictionary = _blood_pools.pop_front()
		if is_instance_valid(old.node):
			old.node.queue_free()
	_blood_pools.append({"node": mi, "t": start_t, "max_r": maxf(max_r, 0.1)})

func _tick_blood_pools(delta: float) -> void:
	for i in range(_blood_pools.size() - 1, -1, -1):
		var b: Dictionary = _blood_pools[i]
		var nd: MeshInstance3D = b.node
		if not is_instance_valid(nd):
			_blood_pools.remove_at(i)
			continue
		b.t += delta
		var r: float = lerpf(0.05, float(b.max_r), clampf(float(b.t) / 1.4, 0.0, 1.0))
		if b.t > 50.0:
			var fade: float = clampf((float(b.t) - 50.0) / 4.0, 0.0, 1.0)
			r = lerpf(r, 0.0, fade)
			if fade >= 1.0:
				nd.queue_free()
				_blood_pools.remove_at(i)
				continue
		nd.scale = Vector3(r, 1.0, r * 0.84)

# A slow lobbed glob of acid: travels from a spitter's mouth to the target spot,
# then calls back so the caller can judge whether it actually lands a hit.
func spawn_spit(from: Vector3, to: Vector3, on_arrive: Callable) -> void:
	var mi := MeshInstance3D.new()
	var sm := SphereMesh.new()
	sm.radius = 0.13
	sm.height = 0.26
	sm.radial_segments = 8
	sm.rings = 5
	mi.mesh = sm
	var m := StandardMaterial3D.new()
	m.albedo_color = Color(0.42, 0.60, 0.10)
	m.emission_enabled = true
	m.emission = Color(0.55, 0.78, 0.08)
	m.emission_energy_multiplier = 1.3
	mi.material_override = m
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(mi)
	mi.global_position = from
	var dur: float = clampf(from.distance_to(to) / 15.0, 0.15, 1.2)
	var tw := create_tween()
	tw.tween_method(func(u: float):
		if is_instance_valid(mi):
			mi.global_position = from.lerp(to, u) + Vector3(0.0, sin(u * PI) * 1.05, 0.0), 0.0, 1.0, dur)
	tw.tween_callback(func():
		if is_instance_valid(mi):
			spawn_impact_burst(mi.global_position, Color(0.45, 0.62, 0.10), 10)
			mi.queue_free()
		on_arrive.call())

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
	_tick_blood_pools(delta)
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
