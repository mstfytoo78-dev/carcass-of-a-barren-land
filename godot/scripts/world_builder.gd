extends Node3D
class_name WorldBuilder

# Massive 1000x1000m Multi-Biome Open World for Zombie Dayjur v1.8.2.B (Godot 4.4 + Jolt Physics)
# Faithfully ports js/terrain.js + js/structures.js + js/caves.js + js/grass.js:
# - Tall Mountains & Rolling Hills, Forest (Center), Snow (North), Desert (South), Deep Blue Lakes (y = -3)
# - 2 Curving Asphalt Highways (fA & fB) with Dashed Yellow Centerlines draping over hills
# - Fast O(1) Jolt HeightMapShape3D Terrain Collision + Bilinear height lookup
# - Enterable Gas Station (canopy, fuel pumps, shop w/ door & glass), Trader Outpost, Houses, Ruins,
#   Multi-Story Mega Towers, Military Camp, 5 Underground Caves w/ Glowing Ores
# - High-FPS MultiMeshInstance3D Pine/Broadleaf/Snow Trees, Desert Cacti, Boulders & Swaying Grass!

const WORLD_SIZE: float = 1000.0
const WORLD_HALF: float = 500.0
const PLAYABLE_LIMIT: float = 472.0
const WATER_Y: float = -3.0
const GRID_N: int = 240
const CELL_SIZE: float = WORLD_SIZE / float(GRID_N) # 4.16m (v1.8.2.C high-res terrain)

var game = null
var world_seed: int = 2026182
var spawn_pos: Vector3 = Vector3(18.0, 12.0, 82.0)
var vehicle_spawn_pos: Vector3 = Vector3(26.0, 12.5, 86.0)

var _rng := RandomNumberGenerator.new()
var _n1: FastNoiseLite
var _n2: FastNoiseLite
var _n3: FastNoiseLite
var _n4: FastNoiseLite

var _heights: PackedFloat32Array = PackedFloat32Array()
var sites: Array[Dictionary] = []
var cave_sites: Array[Dictionary] = []
var clear_zones: Array[Dictionary] = []
var interactables: Array[Dictionary] = [] # doors, crates, gas_pumps, trader, ores
var _tree_spots: Array[Dictionary] = []
var _rock_spots: Array[Dictionary] = []

var _world_root: Node3D = null
var _water_mesh: MeshInstance3D = null
var _water_mat: ShaderMaterial = null
var _dynamic_props: Array[RigidBody3D] = []
var _vfx_nodes: Array[Dictionary] = []
var _map_texture: ImageTexture = null

# Shared materials
var _mat_concrete: StandardMaterial3D
var _mat_floor: StandardMaterial3D
var _mat_trim: StandardMaterial3D
var _mat_wood: StandardMaterial3D
var _mat_roof_red: StandardMaterial3D
var _mat_wall_shop: StandardMaterial3D
var _mat_glass: StandardMaterial3D
var _mat_door: StandardMaterial3D
var _mat_barrel: StandardMaterial3D
var _mat_barrel_band: StandardMaterial3D
var _mat_crate_green: StandardMaterial3D
var _mat_crate_red: StandardMaterial3D
var _mat_crate_wood: StandardMaterial3D
var _mat_rock: StandardMaterial3D
var _mat_cave_stone: StandardMaterial3D
var _mat_ore_iron: StandardMaterial3D
var _mat_ore_gold: StandardMaterial3D
var _mat_road: StandardMaterial3D

func setup(g, seed_val: int = 2026182) -> void:
	game = g
	name = "OpenWorld"
	_init_materials()
	rebuild_world(seed_val)

func _init_materials() -> void:
	_mat_concrete = _mk_mat(Color(0.56, 0.58, 0.60), 0.88)
	_mat_floor = _mk_mat(Color(0.38, 0.40, 0.43), 0.86)
	_mat_trim = _mk_mat(Color(0.24, 0.27, 0.31), 0.72, 0.25)
	_mat_wood = _mk_mat(Color(0.56, 0.38, 0.21), 0.84)
	_mat_roof_red = _mk_mat(Color(0.76, 0.14, 0.12), 0.55, 0.15)
	_mat_wall_shop = _mk_mat(Color(0.46, 0.50, 0.56), 0.86)
	_mat_glass = _mk_mat(Color(0.26, 0.46, 0.62, 0.55), 0.12, 0.35)
	_mat_glass.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	_mat_door = _mk_mat(Color(0.32, 0.20, 0.12), 0.85)
	_mat_barrel = _mk_mat(Color(0.84, 0.15, 0.12), 0.42, 0.35)
	_mat_barrel_band = _mk_mat(Color(0.96, 0.80, 0.16), 0.45, 0.25)
	_mat_crate_green = _mk_mat(Color(0.18, 0.48, 0.24), 0.76, 0.12)
	_mat_crate_red = _mk_mat(Color(0.78, 0.16, 0.14), 0.58, 0.22)
	_mat_crate_wood = _mk_mat(Color(0.58, 0.40, 0.22), 0.86)
	_mat_rock = _mk_mat(Color(0.47, 0.48, 0.50), 0.94)
	_mat_cave_stone = _mk_mat(Color(0.24, 0.25, 0.28), 0.96)
	_mat_ore_iron = _mk_mat(Color(0.52, 0.68, 0.82), 0.35, 0.65, Color(0.20, 0.45, 0.72))
	_mat_ore_gold = _mk_mat(Color(0.98, 0.82, 0.22), 0.28, 0.75, Color(0.85, 0.62, 0.08))
	_mat_road = _build_asphalt_material()

func _mk_mat(col: Color, rough: float = 0.85, metal: float = 0.0, emit: Color = Color.BLACK) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = col
	m.roughness = rough
	m.metallic = metal
	if emit != Color.BLACK:
		m.emission_enabled = true
		m.emission = emit
		m.emission_energy_multiplier = 1.6
	return m

func _build_asphalt_material() -> StandardMaterial3D:
	# Crisp cracked dark asphalt with dashed yellow center line & white side lines (Screenshot 14!)
	var img := Image.create(128, 128, false, Image.FORMAT_RGBA8)
	var rng := RandomNumberGenerator.new()
	rng.seed = 9091
	for y in range(128):
		for x in range(128):
			var n: float = rng.randf_range(-0.025, 0.025)
			var c := Color(0.16 + n, 0.17 + n, 0.19 + n, 1.0)
			if x < 6 or x >= 122:
				c = Color(0.32 + n, 0.30 + n, 0.26 + n, 1.0)
			elif x >= 8 and x <= 11:
				c = Color(0.84, 0.84, 0.82, 1.0)
			elif x >= 116 and x <= 119:
				c = Color(0.84, 0.84, 0.82, 1.0)
			elif x >= 61 and x <= 66 and (y % 64) < 34:
				c = Color(0.94, 0.78, 0.16, 1.0)
			img.set_pixel(x, y, c)
	var tex := ImageTexture.create_from_image(img)
	var m := StandardMaterial3D.new()
	m.albedo_texture = tex
	m.roughness = 0.90
	m.texture_filter = BaseMaterial3D.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS
	return m

# ==============================================================================
# WORLD SEEDING, HIGHWAYS, HEIGHTMAP & BIOMES (EXACT PORT OF js/terrain.js!)
# ==============================================================================
func _init_noises(seed_val: int) -> void:
	world_seed = seed_val
	_rng.seed = seed_val
	_n1 = FastNoiseLite.new()
	_n1.seed = seed_val + 11
	_n1.noise_type = FastNoiseLite.TYPE_SIMPLEX_SMOOTH
	_n1.fractal_type = FastNoiseLite.FRACTAL_FBM
	_n1.fractal_octaves = 4
	_n1.frequency = 0.0022

	_n2 = FastNoiseLite.new()
	_n2.seed = seed_val + 37
	_n2.noise_type = FastNoiseLite.TYPE_SIMPLEX_SMOOTH
	_n2.fractal_type = FastNoiseLite.FRACTAL_FBM
	_n2.fractal_octaves = 4
	_n2.frequency = 0.0090

	_n3 = FastNoiseLite.new()
	_n3.seed = seed_val + 73
	_n3.noise_type = FastNoiseLite.TYPE_SIMPLEX_SMOOTH
	_n3.frequency = 0.032

	_n4 = FastNoiseLite.new()
	_n4.seed = seed_val + 131
	_n4.noise_type = FastNoiseLite.TYPE_SIMPLEX_SMOOTH
	_n4.frequency = 0.0038

func fA(x: float) -> float:
	return 110.0 * sin(x * 0.006 + 0.5) + 35.0 * sin(x * 0.017 + 1.3)

func dfA(x: float) -> float:
	return 0.66 * cos(x * 0.006 + 0.5) + 0.595 * cos(x * 0.017 + 1.3)

func fB(z: float) -> float:
	return 80.0 * sin(z * 0.007 + 2.0) + 30.0 * sin(z * 0.019) + 40.0

func dfB(z: float) -> float:
	return 0.56 * cos(z * 0.007 + 2.0) + 0.57 * cos(z * 0.019)

func road_dist(x: float, z: float) -> float:
	var da: float = absf(z - fA(x)) / sqrt(1.0 + dfA(x) * dfA(x))
	var db: float = absf(x - fB(z)) / sqrt(1.0 + dfB(z) * dfB(z))
	return minf(da, db)

func _smoothstep(e0: float, e1: float, x: float) -> float:
	var t: float = clampf((x - e0) / (e1 - e0), 0.0, 1.0)
	return t * t * (3.0 - 2.0 * t)

func biome_weights(x: float, z: float) -> Vector2:
	# Returns Vector2(snow_weight, desert_weight); forest = 1 - snow - desert
	var warp: float = _n4.get_noise_2d(x * 0.65, z * 0.65) * 65.0
	var snow: float = _smoothstep(-75.0, -175.0, z + warp)
	var desert: float = _smoothstep(80.0, 185.0, z - warp * 0.75 + x * 0.35) * (1.0 - snow)
	return Vector2(snow, desert)

func get_biome_at(x: float, z: float) -> String:
	var bw: Vector2 = biome_weights(x, z)
	if bw.x > 0.52:
		return "snow"
	if bw.y > 0.52:
		return "desert"
	return "forest"

func get_biome_name_ar(x: float, z: float) -> String:
	match get_biome_at(x, z):
		"snow": return "الثلوج"
		"desert": return "الصحراء"
		_: return "الغابة"

func _raw_components(x: float, z: float) -> Vector2:
	var c: float = _n1.get_noise_2d(x, z)
	var hills: float = _n2.get_noise_2d(x, z)
	var detail: float = _n3.get_noise_2d(x, z)
	var rid: float = 1.0 - absf(_n4.get_noise_2d(x, z))
	var e: float = maxf(absf(x), absf(z)) / WORLD_HALF
	# Dramatic mountains, rolling hills & natural mountain wall framing the 1000x1000m world!
	var base: float = c * 40.0 + 5.5 + _smoothstep(0.14, 0.54, c) * rid * rid * 38.0 + _smoothstep(0.78, 0.98, e) * 72.0
	return Vector2(base + hills * 8.0 + detail * 0.45, base + hills * 2.4)

func _analytic_height(x: float, z: float) -> float:
	var comp: Vector2 = _raw_components(x, z)
	var rd: float = road_dist(x, z)
	var road_flat: float = clampf(maxf(comp.y * 0.72, WATER_Y + 1.8), WATER_Y + 1.8, 22.0)
	var h: float = lerpf(road_flat, comp.x, _smoothstep(7.5, 20.0, rd))
	for s in sites:
		var dx: float = x - float(s["x"])
		var dz: float = z - float(s["z"])
		var d: float = sqrt(dx * dx + dz * dz)
		var sr: float = float(s["r"]) + 3.5
		if d < sr + 12.0:
			h = lerpf(float(s["h"]), h, _smoothstep(sr, sr + 12.0, d))
	for cs in cave_sites:
		var dx: float = x - float(cs["x"])
		var dz: float = z - float(cs["z"])
		var d: float = sqrt(dx * dx + dz * dz)
		if d < 28.0:
			var ch: float = float(cs["h"])
			var mound: float = ch + 6.5 * (1.0 - _smoothstep(6.0, 26.0, d))
			h = lerpf(maxf(h, mound), h, _smoothstep(14.0, 28.0, d))
	return h

# Fast O(1) bilinear lookup on the EXACT baked terrain grid (matches Jolt HeightMapShape3D!)
func get_terrain_height(x: float, z: float) -> float:
	if _heights.is_empty():
		return 0.0
	var fx: float = clampf((x + WORLD_HALF) / CELL_SIZE, 0.0, float(GRID_N) - 0.001)
	var fz: float = clampf((z + WORLD_HALF) / CELL_SIZE, 0.0, float(GRID_N) - 0.001)
	var ix: int = int(floor(fx))
	var iz: int = int(floor(fz))
	var tx: float = fx - float(ix)
	var tz: float = fz - float(iz)
	var stride: int = GRID_N + 1
	var h00: float = _heights[iz * stride + ix]
	var h10: float = _heights[iz * stride + ix + 1]
	var h01: float = _heights[(iz + 1) * stride + ix]
	var h11: float = _heights[(iz + 1) * stride + ix + 1]
	var hx0: float = lerpf(h00, h10, tx)
	var hx1: float = lerpf(h01, h11, tx)
	return lerpf(hx0, hx1, tz)

func rebuild_world(seed_val: int) -> void:
	if _world_root != null and is_instance_valid(_world_root):
		_world_root.queue_free()
	_world_root = Node3D.new()
	_world_root.name = "WorldRoot"
	add_child(_world_root)

	sites.clear()
	cave_sites.clear()
	clear_zones.clear()
	interactables.clear()
	_tree_spots.clear()
	_rock_spots.clear()
	_dynamic_props.clear()
	_vfx_nodes.clear()
	_map_texture = null

	_init_noises(seed_val)
	_pick_all_sites()
	_build_terrain_mesh_and_jolt_heightmap()
	_build_water_plane()
	_build_asphalt_highways()
	_build_all_structures()
	_build_all_caves()
	_build_biome_foliage_and_rocks()
	_build_swaying_grass()

	# Place player cleanly beside Highway A near Gas Station & Trader!
	var sp_x: float = 16.0
	var sp_z: float = fA(sp_x) + 4.8
	var sp_y: float = get_terrain_height(sp_x, sp_z) + 0.45
	spawn_pos = Vector3(sp_x, sp_y, sp_z)

	var vp_x: float = sp_x + 8.5
	var vp_z: float = fA(vp_x) - 1.5
	var vp_y: float = get_terrain_height(vp_x, vp_z) + 1.0
	vehicle_spawn_pos = Vector3(vp_x, vp_y, vp_z)

	# Roadside supply crate & explosive barrels right near spawn so player can loot & test Jolt immediately!
	_spawn_loot_crate(Vector3(sp_x - 5.5, get_terrain_height(sp_x - 5.5, sp_z + 3.0), sp_z + 3.0), "green")
	_spawn_loot_crate(Vector3(sp_x + 14.0, get_terrain_height(sp_x + 14.0, fA(sp_x + 14.0) + 6.5), fA(sp_x + 14.0) + 6.5), "green")
	spawn_barrel(Vector3(sp_x - 9.0, get_terrain_height(sp_x - 9.0, sp_z - 5.0) + 0.62, sp_z - 5.0))
	spawn_barrel(Vector3(sp_x - 10.6, get_terrain_height(sp_x - 10.6, sp_z - 5.5) + 0.62, sp_z - 5.5))
	spawn_crate(Vector3(sp_x - 7.0, get_terrain_height(sp_x - 7.0, sp_z - 5.2) + 0.52, sp_z - 5.2))

func _pick_all_sites() -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = world_seed + 77

	var try_add := func(px: float, pz: float, rot: float, kind: String, rad: float) -> bool:
		if absf(px) > 405.0 or absf(pz) > 405.0:
			return false
		for s in sites:
			var d: float = Vector2(float(s["x"]) - px, float(s["z"]) - pz).length()
			if d < float(s["r"]) + rad + 12.0:
				return false
		if road_dist(px, pz) < rad + 4.5:
			return false
		var comp: Vector2 = _raw_components(px, pz)
		var rd: float = road_dist(px, pz)
		var road_flat_s: float = clampf(maxf(comp.y * 0.72, WATER_Y + 1.8), WATER_Y + 1.8, 22.0)
		var h: float = lerpf(road_flat_s, comp.x, _smoothstep(7.5, 20.0, rd))
		if h < WATER_Y + 2.4 or h > 34.0:
			return false
		sites.append({"x": px, "z": pz, "rot": rot, "type": kind, "r": rad, "h": h + 0.12})
		clear_zones.append({"x": px, "z": pz, "r": rad + 3.5})
		return true

	# 1. Guaranteed Gas Station near starting highway (Screenshot 15!)
	for gx in [52.0, -35.0, 96.0, -85.0, 145.0]:
		var gz: float = fA(gx)
		if try_add.call(gx, gz + 17.5, PI, "station", 11.0) or try_add.call(gx, gz - 17.5, 0.0, "station", 11.0):
			break

	# 2. Dedicated Trader Outpost right near starting road!
	for tx in [-8.0, 32.0, -24.0, 74.0, -56.0]:
		var tz: float = fA(tx)
		if try_add.call(tx, tz - 16.5, 0.0, "trader", 8.0) or try_add.call(tx, tz + 16.5, PI, "trader", 8.0):
			break

	# 3. Huge Multi-Story Mega Towers in Forest, Snow & Desert!
	var mega_spots: Array = [
		[118.0, fA(118.0) + 32.0, PI],
		[-145.0, fA(-145.0) - 32.0, 0.0],
		[fB(-215.0) + 34.0, -215.0, -PI * 0.5],
		[fB(215.0) - 34.0, 215.0, PI * 0.5],
		[220.0, fA(220.0) + 32.0, PI],
	]
	for ms in mega_spots:
		var mx: float = float(ms[0]); var mz: float = float(ms[1]); var mr: float = float(ms[2])
		if not try_add.call(mx, mz, mr, "mega", 13.0):
			for off in [Vector2(26, 0), Vector2(-26, 0), Vector2(0, 28), Vector2(0, -28)]:
				if try_add.call(mx + off.x, mz + off.y, mr, "mega", 13.0):
					break

	# 4. Military Camp along Road B
	for cz in [-280.0, 270.0, -175.0, 180.0]:
		if try_add.call(fB(cz) + 46.0, cz, 0.0, "camp", 19.0) or try_add.call(fB(cz) - 46.0, cz, PI, "camp", 19.0):
			break

	# 5. Enterable Houses & Ruins along both Highways!
	var rx: float = -380.0
	while rx < 380.0:
		var z0: float = fA(rx)
		var d: float = dfA(rx)
		var ln: float = sqrt(1.0 + d * d)
		var side: float = -1.0 if rng.randf() < 0.5 else 1.0
		var nx: float = (-d / ln) * side
		var nz: float = (1.0 / ln) * side
		var kind: String = "house" if rng.randf() < 0.62 else "ruin"
		try_add.call(rx + nx * 18.0, z0 + nz * 18.0, atan2(-nx, -nz), kind, 7.0)
		rx += rng.randf_range(52.0, 82.0)

	var rz: float = -380.0
	while rz < 380.0:
		var x0: float = fB(rz)
		var d: float = dfB(rz)
		var ln: float = sqrt(1.0 + d * d)
		var side: float = -1.0 if rng.randf() < 0.5 else 1.0
		var nx: float = (1.0 / ln) * side
		var nz: float = (-d / ln) * side
		var kind: String = "house" if rng.randf() < 0.62 else "ruin"
		try_add.call(x0 + nx * 18.0, rz + nz * 18.0, atan2(-nx, -nz), kind, 7.0)
		rz += rng.randf_range(58.0, 88.0)

	# 6. Five Deep Underground Caves (Blue diamonds on map!)
	var cave_targets: Array = [
		[76.0, fA(76.0) - 52.0, 0.0],
		[-175.0, -245.0, 0.0],
		[215.0, 205.0, PI],
		[-225.0, 125.0, PI * 0.5],
		[178.0, -165.0, -PI * 0.5],
	]
	for ct in cave_targets:
		var cx: float = float(ct[0]); var cz: float = float(ct[1]); var crot: float = float(ct[2])
		for _try in range(20):
			var ok: bool = absf(cx) < 380.0 and absf(cz) < 380.0 and road_dist(cx, cz) > 26.0
			if ok:
				for s in sites:
					if Vector2(float(s["x"]) - cx, float(s["z"]) - cz).length() < float(s["r"]) + 28.0:
						ok = false
						break
			if ok:
				var comp: Vector2 = _raw_components(cx, cz)
				var ch: float = clampf(maxf(comp.x, 12.0), 12.0, 34.0)
				cave_sites.append({"x": cx, "z": cz, "rot": crot, "h": ch})
				clear_zones.append({"x": cx, "z": cz, "r": 18.0})
				break
			cx = clampf(float(ct[0]) + rng.randf_range(-55.0, 55.0), -360.0, 360.0)
			cz = clampf(float(ct[1]) + rng.randf_range(-55.0, 55.0), -360.0, 360.0)

func _build_terrain_mesh_and_jolt_heightmap() -> void:
	var stride: int = GRID_N + 1
	var total: int = stride * stride
	_heights.resize(total)

	for iz in range(stride):
		var wz: float = -WORLD_HALF + float(iz) * CELL_SIZE
		for ix in range(stride):
			var wx: float = -WORLD_HALF + float(ix) * CELL_SIZE
			_heights[iz * stride + ix] = _analytic_height(wx, wz)

	# Build Vertex-Colored Terrain Mesh (Forest, Snow, Desert, Rocky Cliffs, Beaches & Lakes!)
	var verts := PackedVector3Array()
	var cols := PackedColorArray()
	var uvs := PackedVector2Array()
	verts.resize(total)
	cols.resize(total)
	uvs.resize(total)

	var c_grass_a := Color(0.24, 0.42, 0.14)
	var c_grass_b := Color(0.36, 0.50, 0.18)
	var c_dry := Color(0.49, 0.47, 0.23)
	var c_dirt := Color(0.42, 0.32, 0.21)
	var c_rock := Color(0.46, 0.45, 0.42)
	var c_sand := Color(0.76, 0.70, 0.50)
	var c_mud := Color(0.28, 0.26, 0.20)
	var c_snow := Color(0.92, 0.96, 0.99)
	var c_ice_rock := Color(0.55, 0.64, 0.72)
	var c_des_a := Color(0.86, 0.75, 0.49)
	var c_des_b := Color(0.78, 0.62, 0.35)
	var c_des_rock := Color(0.69, 0.45, 0.27)

	for iz in range(stride):
		var wz: float = -WORLD_HALF + float(iz) * CELL_SIZE
		for ix in range(stride):
			var wx: float = -WORLD_HALF + float(ix) * CELL_SIZE
			var k: int = iz * stride + ix
			var h: float = _heights[k]
			verts[k] = Vector3(wx, h, wz)
			uvs[k] = Vector2(wx * 0.12, wz * 0.12)

			var h_r: float = _heights[iz * stride + mini(ix + 1, GRID_N)]
			var h_l: float = _heights[iz * stride + maxi(ix - 1, 0)]
			var h_d: float = _heights[mini(iz + 1, GRID_N) * stride + ix]
			var h_u: float = _heights[maxi(iz - 1, 0) * stride + ix]
			var slope: float = sqrt((h_r - h_l) * (h_r - h_l) + (h_d - h_u) * (h_d - h_u)) / (2.0 * CELL_SIZE)

			var nv: float = _n2.get_noise_2d(wx * 3.0, wz * 3.0) * 0.5 + 0.5
			var dry: float = _smoothstep(0.25, 0.78, _n3.get_noise_2d(wx * 0.25 + 50.0, wz * 0.25) * 0.5 + 0.5)
			var bw: Vector2 = biome_weights(wx, wz)

			var col: Color = c_grass_a.lerp(c_grass_b, nv).lerp(c_dry, dry * 0.45)
			if bw.y > 0.01:
				var des_col: Color = c_des_a.lerp(c_des_b, nv)
				col = col.lerp(des_col, bw.y)
			if bw.x > 0.01:
				col = col.lerp(c_snow, bw.x)

			# Steep rocky cliffs & mountain peaks
			var cliff: float = _smoothstep(0.45, 0.95, slope)
			var cliff_col: Color = c_rock.lerp(c_des_rock, bw.y).lerp(c_ice_rock, bw.x)
			col = col.lerp(cliff_col, cliff * 0.85)
			if h > 38.0:
				col = col.lerp(c_snow, _smoothstep(38.0, 56.0, h) * 0.88)

			# Dirt shoulder beside highways
			var rd: float = road_dist(wx, wz)
			if rd < 11.5:
				col = col.lerp(c_dirt, (1.0 - _smoothstep(4.5, 11.5, rd)) * 0.65)

			# Lake beaches & underwater bed
			if h < WATER_Y + 2.2:
				var beach: float = 1.0 - _smoothstep(WATER_Y - 0.5, WATER_Y + 2.2, h)
				col = col.lerp(c_sand, beach * 0.75)
			if h < WATER_Y - 0.6:
				col = col.lerp(c_mud, _smoothstep(WATER_Y - 0.6, WATER_Y - 4.5, h))

			cols[k] = col

	var indices := PackedInt32Array()
	indices.resize(GRID_N * GRID_N * 6)
	var ptr: int = 0
	for iz in range(GRID_N):
		for ix in range(GRID_N):
			var i00: int = iz * stride + ix
			var i10: int = i00 + 1
			var i01: int = i00 + stride
			var i11: int = i01 + 1
			indices[ptr] = i00; indices[ptr + 1] = i10; indices[ptr + 2] = i11
			indices[ptr + 3] = i00; indices[ptr + 4] = i11; indices[ptr + 5] = i01
			ptr += 6

	# Compute smooth vertex normals
	var norms := PackedVector3Array()
	norms.resize(total)
	for iz in range(stride):
		for ix in range(stride):
			var h_l: float = _heights[iz * stride + maxi(ix - 1, 0)]
			var h_r: float = _heights[iz * stride + mini(ix + 1, GRID_N)]
			var h_u: float = _heights[maxi(iz - 1, 0) * stride + ix]
			var h_d: float = _heights[mini(iz + 1, GRID_N) * stride + ix]
			norms[iz * stride + ix] = Vector3(h_l - h_r, 2.0 * CELL_SIZE, h_u - h_d).normalized()

	var arrays := []
	arrays.resize(Mesh.ARRAY_MAX)
	arrays[Mesh.ARRAY_VERTEX] = verts
	arrays[Mesh.ARRAY_NORMAL] = norms
	arrays[Mesh.ARRAY_COLOR] = cols
	arrays[Mesh.ARRAY_TEX_UV] = uvs
	arrays[Mesh.ARRAY_INDEX] = indices

	var mesh := ArrayMesh.new()
	mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)

	var mat := StandardMaterial3D.new()
	mat.vertex_color_use_as_albedo = true
	mat.roughness = 0.94

	var mi := MeshInstance3D.new()
	mi.name = "TerrainMesh"
	mi.mesh = mesh
	mi.material_override = mat
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_world_root.add_child(mi)

	# Ultra-Fast Jolt HeightMapShape3D Collision!
	var body := StaticBody3D.new()
	body.name = "TerrainBody"
	body.collision_layer = 1
	body.collision_mask = 0
	var pm := PhysicsMaterial.new()
	pm.friction = 0.92
	body.physics_material_override = pm

	var hm := HeightMapShape3D.new()
	hm.map_width = stride
	hm.map_depth = stride
	hm.map_data = _heights

	var col_shape := CollisionShape3D.new()
	col_shape.shape = hm
	col_shape.scale = Vector3(CELL_SIZE, 1.0, CELL_SIZE)
	body.add_child(col_shape)
	_world_root.add_child(body)

func _build_water_plane() -> void:
	_water_mesh = MeshInstance3D.new()
	_water_mesh.name = "LakesWater"
	var pm := PlaneMesh.new()
	pm.size = Vector2(WORLD_SIZE, WORLD_SIZE)
	pm.subdivide_width = 48
	pm.subdivide_depth = 48
	_water_mesh.mesh = pm
	_water_mesh.position = Vector3(0.0, WATER_Y, 0.0)
	_water_mesh.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF

	var sh := Shader.new()
	sh.code = """
shader_type spatial;
render_mode blend_mix, cull_disabled;
uniform float wave_amp = 0.16;
uniform float reflect_strength = 0.55;
void vertex() {
	float t = TIME * 1.4;
	VERTEX.y += (sin(VERTEX.x * 0.16 + t) + cos(VERTEX.z * 0.14 + t * 0.85)) * wave_amp;
}
void fragment() {
	float t = TIME * 0.9;
	float w = sin(UV.x * 160.0 + t) * cos(UV.y * 160.0 - t * 0.7) * 0.08;
	vec3 deep_col = vec3(0.06, 0.24, 0.44);
	vec3 bright_col = vec3(0.14, 0.48, 0.72);
	float fres = pow(1.0 - clamp(dot(NORMAL, VIEW), 0.0, 1.0), 3.0);
	ALBEDO = mix(deep_col, bright_col, 0.35 + w + fres * reflect_strength);
	ROUGHNESS = mix(0.28, 0.06, reflect_strength);
	METALLIC = 0.22 * reflect_strength;
	ALPHA = 0.86;
}
"""
	_water_mat = ShaderMaterial.new()
	_water_mat.shader = sh
	_water_mesh.material_override = _water_mat
	_world_root.add_child(_water_mesh)

func apply_graphics_quality(quality_id: String) -> void:
	if _water_mat == null:
		return
	match quality_id:
		"low":
			_water_mat.set_shader_parameter("wave_amp", 0.0)
			_water_mat.set_shader_parameter("reflect_strength", 0.15)
		"medium":
			_water_mat.set_shader_parameter("wave_amp", 0.12)
			_water_mat.set_shader_parameter("reflect_strength", 0.45)
		"high":
			_water_mat.set_shader_parameter("wave_amp", 0.18)
			_water_mat.set_shader_parameter("reflect_strength", 0.72)
		_:
			_water_mat.set_shader_parameter("wave_amp", 0.24)
			_water_mat.set_shader_parameter("reflect_strength", 0.95)

func _build_asphalt_highways() -> void:
	# Ribbon A (East-West along fA(x)) & Ribbon B (North-South along fB(z))
	_build_road_ribbon(true, 4.6, 0.18)
	_build_road_ribbon(false, 4.6, 0.22)

func _build_road_ribbon(is_road_a: bool, half_w: float, y_lift: float) -> void:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var segs: int = 320
	var prev_l := Vector3.ZERO
	var prev_r := Vector3.ZERO
	var prev_sl := Vector3.ZERO
	var prev_sr := Vector3.ZERO
	var v_acc: float = 0.0
	var prev_c := Vector3.ZERO

	for i in range(segs + 1):
		var u: float = float(i) / float(segs)
		var p: float = lerpf(-PLAYABLE_LIMIT, PLAYABLE_LIMIT, u)
		var cx: float
		var cz: float
		var nx: float
		var nz: float
		if is_road_a:
			cx = p
			cz = fA(p)
			var d: float = dfA(p)
			var ln: float = sqrt(1.0 + d * d)
			nx = -d / ln
			nz = 1.0 / ln
		else:
			cz = p
			cx = fB(p)
			var d: float = dfB(p)
			var ln: float = sqrt(1.0 + d * d)
			nx = 1.0 / ln
			nz = -d / ln

		var lx: float = cx - nx * half_w
		var lz: float = cz - nz * half_w
		var rx: float = cx + nx * half_w
		var rz: float = cz + nz * half_w
		var ly: float = get_terrain_height(lx, lz) + y_lift
		var ry: float = get_terrain_height(rx, rz) + y_lift
		var cy: float = get_terrain_height(cx, cz) + y_lift
		# Hug terrain cleanly without lifting downhill edges into mid-air!
		var pl := Vector3(lx, lerpf(ly, cy, 0.25) + 0.06, lz)
		var pr := Vector3(rx, lerpf(ry, cy, 0.25) + 0.06, rz)
		var pc := Vector3(cx, maxf(cy, (pl.y + pr.y) * 0.5) + 0.04, cz)
		var psl := Vector3(lx - nx * 0.75, minf(ly, pl.y) - 1.85, lz - nz * 0.75)
		var psr := Vector3(rx + nx * 0.75, minf(ry, pr.y) - 1.85, rz + nz * 0.75)

		if i > 0:
			var step_d: float = pc.distance_to(prev_c)
			var v0: float = v_acc * 0.11
			v_acc += step_d
			var v1: float = v_acc * 0.11

			# Left half of road (prev_l -> prev_c -> pc -> pl)
			st.set_uv(Vector2(0.0, v0)); st.add_vertex(prev_l)
			st.set_uv(Vector2(0.5, v0)); st.add_vertex(prev_c)
			st.set_uv(Vector2(0.5, v1)); st.add_vertex(pc)
			st.set_uv(Vector2(0.0, v0)); st.add_vertex(prev_l)
			st.set_uv(Vector2(0.5, v1)); st.add_vertex(pc)
			st.set_uv(Vector2(0.0, v1)); st.add_vertex(pl)

			# Right half of road (prev_c -> prev_r -> pr -> pc)
			st.set_uv(Vector2(0.5, v0)); st.add_vertex(prev_c)
			st.set_uv(Vector2(1.0, v0)); st.add_vertex(prev_r)
			st.set_uv(Vector2(1.0, v1)); st.add_vertex(pr)
			st.set_uv(Vector2(0.5, v0)); st.add_vertex(prev_c)
			st.set_uv(Vector2(1.0, v1)); st.add_vertex(pr)
			st.set_uv(Vector2(0.5, v1)); st.add_vertex(pc)

			# Left & right road embankment skirts (zero floating edges!)
			st.set_uv(Vector2(0.0, v0)); st.add_vertex(prev_sl)
			st.set_uv(Vector2(0.04, v0)); st.add_vertex(prev_l)
			st.set_uv(Vector2(0.04, v1)); st.add_vertex(pl)
			st.set_uv(Vector2(0.0, v0)); st.add_vertex(prev_sl)
			st.set_uv(Vector2(0.04, v1)); st.add_vertex(pl)
			st.set_uv(Vector2(0.0, v1)); st.add_vertex(psl)

			st.set_uv(Vector2(0.96, v0)); st.add_vertex(prev_r)
			st.set_uv(Vector2(1.0, v0)); st.add_vertex(prev_sr)
			st.set_uv(Vector2(1.0, v1)); st.add_vertex(psr)
			st.set_uv(Vector2(0.96, v0)); st.add_vertex(prev_r)
			st.set_uv(Vector2(1.0, v1)); st.add_vertex(psr)
			st.set_uv(Vector2(0.96, v1)); st.add_vertex(pr)

		prev_l = pl
		prev_r = pr
		prev_sl = psl
		prev_sr = psr
		prev_c = pc

	st.generate_normals()
	var mi := MeshInstance3D.new()
	mi.name = "HighwayA" if is_road_a else "HighwayB"
	mi.mesh = st.commit()
	mi.material_override = _mat_road
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_world_root.add_child(mi)

# ==============================================================================
# STRUCTURES: GAS STATION, TRADER, ENTERABLE HOUSES, MEGA TOWERS, MILITARY CAMP
# ==============================================================================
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
		_world_root.add_child(body)
	return body

func _add_visual_box(pos: Vector3, size: Vector3, mat: Material, parent_node: Node) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var bm := BoxMesh.new()
	bm.size = size
	mi.mesh = bm
	mi.material_override = mat
	mi.position = pos
	parent_node.add_child(mi)
	return mi

func _add_door(parent_node: Node3D, local_pos: Vector3, w: float = 1.4, h: float = 2.4) -> void:
	var pivot := Node3D.new()
	pivot.position = local_pos + Vector3(-w * 0.5, 0.0, 0.0)
	parent_node.add_child(pivot)
	add_static_box(Vector3(w * 0.5, h * 0.5, 0.0), Vector3(w, h, 0.14), _mat_door, Vector3.ZERO, pivot)
	var world_p: Vector3 = parent_node.to_global(local_pos + Vector3(0.0, 1.2, 0.0))
	interactables.append({
		"type": "door",
		"node": pivot,
		"pos": world_p,
		"open": false,
		"label": "فتح الباب",
	})

func _spawn_loot_crate(world_pos: Vector3, tier: String) -> void:
	var root := Node3D.new()
	root.position = world_pos
	_world_root.add_child(root)
	var mat: StandardMaterial3D = _mat_crate_red if tier == "red" else (_mat_crate_green if tier == "green" or tier == "station" else _mat_crate_wood)
	add_static_box(Vector3(0.0, 0.36, 0.0), Vector3(1.15, 0.72, 0.82), mat, Vector3.ZERO, root)
	var lid := _add_visual_box(Vector3(0.0, 0.76, 0.0), Vector3(1.22, 0.10, 0.88), _mat_barrel_band if tier == "red" else _mat_trim, root)
	interactables.append({
		"type": "crate",
		"tier": tier,
		"node": root,
		"lid": lid,
		"pos": world_pos + Vector3(0.0, 0.5, 0.0),
		"opened": false,
		"label": "نهب صندوق أحمر نادر" if tier == "red" else "فتح صندوق إمدادات",
	})

func _build_all_structures() -> void:
	for s in sites:
		var sx: float = float(s["x"])
		var sz: float = float(s["z"])
		var sy: float = get_terrain_height(sx, sz)
		var rot: float = float(s["rot"])
		var origin := Vector3(sx, sy, sz)
		match str(s["type"]):
			"station":
				_build_gas_station(origin, rot)
			"trader":
				_build_trader_shop(origin, rot)
			"mega":
				_build_mega_tower(origin, rot)
			"camp":
				_build_military_camp(origin, rot)
			"house":
				_build_enterable_house(origin, rot, false)
			"ruin":
				_build_enterable_house(origin, rot, true)

func _build_gas_station(origin: Vector3, rot: float) -> void:
	# Exact Screenshot 15 Gas Station: Red/white canopy + fuel pumps + enterable shop w/ window & wooden door!
	var root := Node3D.new()
	root.name = "GasStation"
	root.position = origin
	root.rotation.y = rot
	_world_root.add_child(root)

	# Concrete apron slab
	add_static_box(Vector3(0.0, 0.08, 0.0), Vector3(19.0, 0.24, 15.0), _mat_floor, Vector3.ZERO, root)

	# Canopy roof + red fascia + 4 pillars (right side)
	add_static_box(Vector3(4.0, 4.4, 1.5), Vector3(9.5, 0.36, 9.5), _mat_concrete, Vector3.ZERO, root)
	_add_visual_box(Vector3(4.0, 4.48, 6.32), Vector3(9.6, 0.44, 0.16), _mat_roof_red, root)
	_add_visual_box(Vector3(4.0, 4.48, -3.32), Vector3(9.6, 0.44, 0.16), _mat_roof_red, root)
	for px in [0.0, 8.0]:
		for pz in [-2.5, 5.5]:
			add_static_box(Vector3(px, 2.2, pz), Vector3(0.45, 4.3, 0.45), _mat_concrete, Vector3.ZERO, root)

	# 2 Red-and-White Fuel Pumps
	for pz in [0.0, 3.2]:
		add_static_box(Vector3(4.0, 0.85, pz), Vector3(0.85, 1.65, 0.65), _mat_concrete, Vector3.ZERO, root)
		_add_visual_box(Vector3(4.0, 1.55, pz), Vector3(0.90, 0.36, 0.70), _mat_roof_red, root)
		_add_visual_box(Vector3(4.0, 1.12, pz + 0.34), Vector3(0.50, 0.34, 0.05), _mat_glass, root)
		var pump_wp: Vector3 = root.to_global(Vector3(4.0, 1.0, pz))
		interactables.append({
			"type": "gas_pump",
			"node": root,
			"pos": pump_wp,
			"used": false,
			"label": "تعبئة وقود / أخذ بنزين",
		})

	# Enterable Gas Station Shop (left side — matches Screenshot 15!)
	var sh_x: float = -5.0
	var sh_z: float = -1.2
	add_static_box(Vector3(sh_x, 1.7, sh_z - 3.0), Vector3(7.6, 3.4, 0.28), _mat_wall_shop, Vector3.ZERO, root) # back
	add_static_box(Vector3(sh_x - 3.8, 1.7, sh_z), Vector3(0.28, 3.4, 6.0), _mat_wall_shop, Vector3.ZERO, root) # left
	add_static_box(Vector3(sh_x + 3.8, 1.7, sh_z), Vector3(0.28, 3.4, 6.0), _mat_wall_shop, Vector3.ZERO, root) # right
	# Front wall with wide glass window + doorway
	add_static_box(Vector3(sh_x - 1.5, 0.55, sh_z + 3.0), Vector3(4.6, 1.1, 0.28), _mat_wall_shop, Vector3.ZERO, root)
	add_static_box(Vector3(sh_x - 1.5, 2.95, sh_z + 3.0), Vector3(4.6, 0.9, 0.28), _mat_wall_shop, Vector3.ZERO, root)
	_add_visual_box(Vector3(sh_x - 1.5, 1.80, sh_z + 3.0), Vector3(4.2, 1.4, 0.08), _mat_glass, root)
	add_static_box(Vector3(sh_x + 3.1, 1.7, sh_z + 3.0), Vector3(1.4, 3.4, 0.28), _mat_wall_shop, Vector3.ZERO, root)
	add_static_box(Vector3(sh_x + 1.6, 3.0, sh_z + 3.0), Vector3(1.6, 0.8, 0.28), _mat_wall_shop, Vector3.ZERO, root)
	# Shop roof + red trim
	add_static_box(Vector3(sh_x, 3.52, sh_z), Vector3(8.0, 0.28, 6.5), _mat_roof_red, Vector3.ZERO, root)
	_add_door(root, Vector3(sh_x + 1.6, 0.16, sh_z + 3.0), 1.5, 2.45)

	_spawn_loot_crate(root.to_global(Vector3(sh_x - 2.0, 0.20, sh_z - 1.2)), "station")
	spawn_barrel(root.to_global(Vector3(sh_x - 4.6, 0.72, sh_z + 2.5)))

func _build_trader_shop(origin: Vector3, rot: float) -> void:
	var root := Node3D.new()
	root.name = "TraderShop"
	root.position = origin
	root.rotation.y = rot
	_world_root.add_child(root)

	# Deep concrete foundation plinth so Trader Outpost never floats on slopes!
	add_static_box(Vector3(0.0, -1.65, 0.0), Vector3(8.4, 3.3, 7.2), _mat_concrete, Vector3.ZERO, root)
	add_static_box(Vector3(0.0, 0.14, 0.0), Vector3(8.2, 0.28, 7.0), _mat_wood, Vector3.ZERO, root)
	# Front awning pillars & trim like v1.8.1
	add_static_box(Vector3(-3.8, 1.7, 3.2), Vector3(0.24, 3.2, 0.24), _mat_trim, Vector3.ZERO, root)
	add_static_box(Vector3(3.8, 1.7, 3.2), Vector3(0.24, 3.2, 0.24), _mat_trim, Vector3.ZERO, root)
	add_static_box(Vector3(0.0, 1.7, -3.2), Vector3(7.6, 3.2, 0.28), _mat_wood, Vector3.ZERO, root)
	add_static_box(Vector3(-3.8, 1.7, 0.0), Vector3(0.28, 3.2, 6.4), _mat_wood, Vector3.ZERO, root)
	add_static_box(Vector3(3.8, 1.7, 0.0), Vector3(0.28, 3.2, 6.4), _mat_wood, Vector3.ZERO, root)
	add_static_box(Vector3(0.0, 0.65, 2.2), Vector3(5.6, 1.05, 0.75), _mat_wood, Vector3.ZERO, root) # Counter
	add_static_box(Vector3(0.0, 3.4, 0.4), Vector3(8.6, 0.30, 8.0), _mat_roof_red, Vector3.ZERO, root) # Awning roof

	# Golden lantern glow so player spots Trader easily day or night!
	var lt := OmniLight3D.new()
	lt.light_color = Color(1.0, 0.80, 0.34)
	lt.light_energy = 3.2
	lt.omni_range = 14.0
	lt.position = Vector3(0.0, 2.9, 2.8)
	root.add_child(lt)

	# Stylized Trader NPC behind counter
	var npc := CharacterRig.new()
	npc.position = Vector3(0.0, 0.28, 1.1)
	root.add_child(npc)
	npc.setup_full_body("arctic", false)

	interactables.append({
		"type": "trader",
		"node": root,
		"pos": root.to_global(Vector3(0.0, 1.2, 2.8)),
		"label": "متجر التاجر (شراء وبيع)",
	})

func _build_enterable_house(origin: Vector3, rot: float, is_ruin: bool) -> void:
	var root := Node3D.new()
	root.position = origin
	root.rotation.y = rot
	_world_root.add_child(root)

	var w: float = 8.4
	var d: float = 7.2
	var h: float = 2.6 if is_ruin else 3.2
	var wall_m: StandardMaterial3D = _mat_concrete if is_ruin else _mat_wood

	# Deep stone/concrete foundation plinth + framed glass windows & interior lantern like v1.8.1
	add_static_box(Vector3(0.0, -1.65, 0.0), Vector3(w + 0.5, 3.3, d + 0.5), _mat_concrete, Vector3.ZERO, root)
	add_static_box(Vector3(0.0, 0.14, 0.0), Vector3(w, 0.28, d), _mat_floor, Vector3.ZERO, root)
	if not is_ruin:
		# Side & back framed windows with glass panes
		add_static_box(Vector3(-w * 0.5 - 0.04, 1.75, 0.0), Vector3(0.18, 1.1, 1.8), _mat_glass, Vector3.ZERO, root)
		add_static_box(Vector3(w * 0.5 + 0.04, 1.75, 0.0), Vector3(0.18, 1.1, 1.8), _mat_glass, Vector3.ZERO, root)
		add_static_box(Vector3(0.0, 1.75, -d * 0.5 - 0.04), Vector3(2.0, 1.1, 0.18), _mat_glass, Vector3.ZERO, root)
		add_static_box(Vector3(0.0, 0.12, d * 0.5 + 0.55), Vector3(2.4, 0.24, 1.1), _mat_concrete, Vector3.ZERO, root)
	add_static_box(Vector3(0.0, h * 0.5, -d * 0.5), Vector3(w, h, 0.26), wall_m, Vector3.ZERO, root)
	add_static_box(Vector3(-w * 0.5, h * 0.5, 0.0), Vector3(0.26, h, d), wall_m, Vector3.ZERO, root)
	add_static_box(Vector3(w * 0.5, h * 0.5, 0.0), Vector3(0.26, h, d), wall_m, Vector3.ZERO, root)
	# Front wall with doorway
	add_static_box(Vector3(-2.6, h * 0.5, d * 0.5), Vector3(3.2, h, 0.26), wall_m, Vector3.ZERO, root)
	add_static_box(Vector3(2.6, h * 0.5, d * 0.5), Vector3(3.2, h, 0.26), wall_m, Vector3.ZERO, root)
	add_static_box(Vector3(0.0, h - 0.35, d * 0.5), Vector3(2.0, 0.7, 0.26), _mat_trim, Vector3.ZERO, root)
	if not is_ruin:
		add_static_box(Vector3(0.0, h + 0.16, 0.0), Vector3(w + 0.6, 0.30, d + 0.6), _mat_trim, Vector3.ZERO, root)
		_add_door(root, Vector3(0.0, 0.22, d * 0.5), 1.6, 2.35)
	_spawn_loot_crate(root.to_global(Vector3(-2.0, 0.28, -1.6)), "green")

func _build_mega_tower(origin: Vector3, rot: float) -> void:
	var root := Node3D.new()
	root.name = "MegaTower"
	root.position = origin
	root.rotation.y = rot
	_world_root.add_child(root)
	add_static_box(Vector3(0.0, -2.1, 0.0), Vector3(17.5, 4.2, 17.5), _mat_concrete, Vector3.ZERO, root)

	var w: float = 12.0; var d: float = 10.0; var fh: float = 3.2; var t: float = 0.32
	# Deep stone/concrete foundation plinth + framed glass windows & interior lantern like v1.8.1
	add_static_box(Vector3(0.0, -1.65, 0.0), Vector3(w + 0.5, 3.3, d + 0.5), _mat_concrete, Vector3.ZERO, root)
	add_static_box(Vector3(0.0, 0.14, 0.0), Vector3(w, 0.28, d), _mat_floor, Vector3.ZERO, root)
	if not is_ruin:
		# Side & back framed windows with glass panes
		add_static_box(Vector3(-w * 0.5 - 0.04, 1.75, 0.0), Vector3(0.18, 1.1, 1.8), _mat_glass, Vector3.ZERO, root)
		add_static_box(Vector3(w * 0.5 + 0.04, 1.75, 0.0), Vector3(0.18, 1.1, 1.8), _mat_glass, Vector3.ZERO, root)
		add_static_box(Vector3(0.0, 1.75, -d * 0.5 - 0.04), Vector3(2.0, 1.1, 0.18), _mat_glass, Vector3.ZERO, root)
		add_static_box(Vector3(0.0, 0.12, d * 0.5 + 0.55), Vector3(2.4, 0.24, 1.1), _mat_concrete, Vector3.ZERO, root)
	add_static_box(Vector3(0.0, fh * 0.5, -d * 0.5), Vector3(w, fh, t), _mat_concrete, Vector3.ZERO, root)
	add_static_box(Vector3(-w * 0.5, fh * 0.5, 0.0), Vector3(t, fh, d), _mat_concrete, Vector3.ZERO, root)
	add_static_box(Vector3(w * 0.5, fh * 0.5, 0.0), Vector3(t, fh, d), _mat_concrete, Vector3.ZERO, root)
	add_static_box(Vector3(-3.8, fh * 0.5, d * 0.5), Vector3(4.4, fh, t), _mat_concrete, Vector3.ZERO, root)
	add_static_box(Vector3(3.8, fh * 0.5, d * 0.5), Vector3(4.4, fh, t), _mat_concrete, Vector3.ZERO, root)

	# 2nd Floor + Walkable Stairs
	add_static_box(Vector3(-1.7, fh, 0.0), Vector3(8.6, 0.28, d), _mat_floor, Vector3.ZERO, root)
	add_static_box(Vector3(4.3, fh, -3.5), Vector3(3.4, 0.28, 3.0), _mat_floor, Vector3.ZERO, root)
	_add_staircase(root, Vector3(4.3, 0.24, 3.8), Vector3(4.3, fh + 0.14, -2.0), 2.8, 10)
	add_static_box(Vector3(0.0, fh + 1.6, -d * 0.5), Vector3(w, 3.2, t), _mat_concrete, Vector3.ZERO, root)
	add_static_box(Vector3(-w * 0.5, fh + 0.65, 0.0), Vector3(t, 1.1, d), _mat_trim, Vector3.ZERO, root)
	add_static_box(Vector3(w * 0.5, fh + 0.65, 0.0), Vector3(t, 1.1, d), _mat_trim, Vector3.ZERO, root)

	# Rooftop + Stairs + RED HIGH-TIER LOOT CRATE!
	var ry: float = fh * 2.0
	add_static_box(Vector3(1.6, ry, 0.0), Vector3(8.8, 0.28, d), _mat_floor, Vector3.ZERO, root)
	add_static_box(Vector3(-4.4, ry, 3.4), Vector3(3.2, 0.28, 3.2), _mat_floor, Vector3.ZERO, root)
	_add_staircase(root, Vector3(-4.2, fh + 0.14, -3.8), Vector3(-4.2, ry + 0.14, 1.8), 2.5, 10)
	add_static_box(Vector3(0.0, ry + 0.55, -d * 0.5), Vector3(w, 0.9, t), _mat_trim, Vector3.ZERO, root)

	_spawn_loot_crate(root.to_global(Vector3(-2.0, fh + 0.16, 1.2)), "green")
	_spawn_loot_crate(root.to_global(Vector3(2.0, ry + 0.16, -1.5)), "red")

func _build_military_camp(origin: Vector3, rot: float) -> void:
	var root := Node3D.new()
	root.name = "MilitaryCamp"
	root.position = origin
	root.rotation.y = rot
	_world_root.add_child(root)

	add_static_box(Vector3(0.0, 0.12, 0.0), Vector3(24.0, 0.24, 24.0), _mat_floor, Vector3.ZERO, root)
	# Perimeter walls with gate opening
	add_static_box(Vector3(0.0, 1.4, -12.0), Vector3(24.0, 2.8, 0.4), _mat_trim, Vector3.ZERO, root)
	add_static_box(Vector3(-12.0, 1.4, 0.0), Vector3(0.4, 2.8, 24.0), _mat_trim, Vector3.ZERO, root)
	add_static_box(Vector3(12.0, 1.4, 0.0), Vector3(0.4, 2.8, 24.0), _mat_trim, Vector3.ZERO, root)
	add_static_box(Vector3(-7.5, 1.4, 12.0), Vector3(9.0, 2.8, 0.4), _mat_trim, Vector3.ZERO, root)
	add_static_box(Vector3(7.5, 1.4, 12.0), Vector3(9.0, 2.8, 0.4), _mat_trim, Vector3.ZERO, root)

	# Watchtower + Red Loot Crate + Barrels
	add_static_box(Vector3(6.0, 4.2, -6.0), Vector3(4.5, 0.30, 4.5), _mat_wood, Vector3.ZERO, root)
	for px in [4.0, 8.0]:
		for pz in [-8.0, -4.0]:
			add_static_box(Vector3(px, 2.1, pz), Vector3(0.35, 4.2, 0.35), _mat_trim, Vector3.ZERO, root)
	_add_staircase(root, Vector3(6.0, 0.2, 1.5), Vector3(6.0, 4.25, -4.0), 1.8, 12)
	_spawn_loot_crate(root.to_global(Vector3(-5.0, 0.24, -4.0)), "red")
	_spawn_loot_crate(root.to_global(Vector3(6.0, 4.35, -6.5)), "red")
	spawn_barrel(root.to_global(Vector3(0.0, 0.72, 2.0)))

func _add_staircase(parent_node: Node, start_pos: Vector3, end_pos: Vector3, width: float, steps: int) -> void:
	for i in range(steps):
		var f: float = (float(i) + 0.5) / float(steps)
		var p: Vector3 = start_pos.lerp(end_pos, f)
		var step_d: float = start_pos.distance_to(Vector3(end_pos.x, start_pos.y, end_pos.z)) / float(steps) + 0.06
		var step_h: float = (end_pos.y - start_pos.y) / float(steps) + 0.12
		_add_visual_box(Vector3(p.x, p.y - step_h * 0.35, p.z), Vector3(width, step_h, step_d), _mat_trim, parent_node)

	var horiz_vec := Vector3(end_pos.x - start_pos.x, 0.0, end_pos.z - start_pos.z)
	var horiz_len: float = horiz_vec.length()
	var rise: float = end_pos.y - start_pos.y
	var slope_len: float = sqrt(horiz_len * horiz_len + rise * rise)
	var body := StaticBody3D.new()
	body.collision_layer = 1
	body.collision_mask = 0
	var col := CollisionShape3D.new()
	var sh := BoxShape3D.new()
	sh.size = Vector3(width, 0.26, slope_len + 0.3)
	col.shape = sh
	body.add_child(col)
	body.position = (start_pos + end_pos) * 0.5 - Vector3(0.0, 0.10, 0.0)
	body.rotation = Vector3(-atan2(rise, horiz_len), atan2(horiz_vec.x, horiz_vec.z), 0.0)
	parent_node.add_child(body)

# ==============================================================================
# DEEP UNDERGROUND CAVES WITH GLOWING IRON/GOLD ORES & TREASURE CRATES
# ==============================================================================
func _build_all_caves() -> void:
	for cs in cave_sites:
		var cx: float = float(cs["x"])
		var cz: float = float(cs["z"])
		var cy: float = get_terrain_height(cx, cz)
		var root := Node3D.new()
		root.name = "CaveSite"
		root.position = Vector3(cx, cy, cz)
		root.rotation.y = float(cs["rot"])
		_world_root.add_child(root)

		# Rocky cave arch portal & cavern chamber
		add_static_box(Vector3(-3.8, 2.2, 0.0), Vector3(2.4, 4.6, 12.0), _mat_cave_stone, Vector3.ZERO, root)
		add_static_box(Vector3(3.8, 2.2, 0.0), Vector3(2.4, 4.6, 12.0), _mat_cave_stone, Vector3.ZERO, root)
		add_static_box(Vector3(0.0, 4.8, -1.0), Vector3(10.0, 2.0, 14.0), _mat_cave_stone, Vector3.ZERO, root)
		add_static_box(Vector3(0.0, 2.2, -7.2), Vector3(9.6, 5.2, 2.0), _mat_cave_stone, Vector3.ZERO, root)
		add_static_box(Vector3(0.0, 0.12, -1.0), Vector3(6.0, 0.30, 12.0), _mat_cave_stone, Vector3.ZERO, root)

		var lt := OmniLight3D.new()
		lt.light_color = Color(0.35, 0.80, 1.0)
		lt.light_energy = 3.0
		lt.omni_range = 14.0
		lt.position = Vector3(0.0, 3.2, -2.5)
		root.add_child(lt)

		# Mineable Glowing Iron & Gold Crystal Clusters inside the cave!
		for oi in range(3):
			var is_gold: bool = (oi == 2)
			var lp := Vector3(-1.8 + float(oi) * 1.8, 0.65, -4.2)
			var ore := _add_visual_box(lp, Vector3(0.85, 1.15, 0.85), _mat_ore_gold if is_gold else _mat_ore_iron, root)
			ore.rotation_degrees = Vector3(18.0, float(oi) * 40.0, 12.0)
			interactables.append({
				"type": "ore",
				"ore_kind": "gold" if is_gold else "iron",
				"node": ore,
				"pos": root.to_global(lp),
				"mined": false,
				"label": "تعدين ذهب خالص" if is_gold else "تعدين خام الحديد",
			})
		_spawn_loot_crate(root.to_global(Vector3(0.0, 0.26, -5.2)), "cave")

# ==============================================================================
# ULTRA-FAST MULTIMESH BIOME TREES, SNOW PINES, DESERT CACTI, ROCKS & SWAYING GRASS
# ==============================================================================
func _is_clear_spot(x: float, z: float, margin: float = 0.0) -> bool:
	if road_dist(x, z) < 9.5 + margin:
		return false
	for cz in clear_zones:
		if Vector2(float(cz["x"]) - x, float(cz["z"]) - z).length() < float(cz["r"]) + margin:
			return false
	return true

func _build_biome_foliage_and_rocks() -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = world_seed + 505

	var pine_trunks: Array[Transform3D] = []
	var pine_crowns: Array[Transform3D] = []
	var snow_crowns: Array[Transform3D] = []
	var leaf_trunks: Array[Transform3D] = []
	var leaf_crowns: Array[Transform3D] = []
	var cacti_xforms: Array[Transform3D] = []
	var rock_xforms: Array[Transform3D] = []

	for _i in range(620):
		var wx: float = rng.randf_range(-PLAYABLE_LIMIT + 12.0, PLAYABLE_LIMIT - 12.0)
		var wz: float = rng.randf_range(-PLAYABLE_LIMIT + 12.0, PLAYABLE_LIMIT - 12.0)
		if not _is_clear_spot(wx, wz, 2.0):
			continue
		var wy: float = get_terrain_height(wx, wz)
		if wy < WATER_Y + 1.2 or wy > 46.0:
			continue
		var bio: String = get_biome_at(wx, wz)
		var sc: float = rng.randf_range(0.85, 1.55)
		var rot_y: float = rng.randf_range(0.0, TAU)
		var b := Basis(Vector3.UP, rot_y).scaled(Vector3(sc, sc, sc))

		if bio == "desert":
			if rng.randf() < 0.42:
				cacti_xforms.append(Transform3D(b, Vector3(wx, wy + 1.45 * sc, wz)))
				_tree_spots.append({"x": wx, "z": wz, "bio": "desert", "hp": 3})
		elif bio == "snow":
			pine_trunks.append(Transform3D(b, Vector3(wx, wy + 1.6 * sc, wz)))
			snow_crowns.append(Transform3D(b, Vector3(wx, wy + 4.4 * sc, wz)))
			_tree_spots.append({"x": wx, "z": wz, "bio": "snow", "hp": 4})
		else:
			if rng.randf() < 0.52:
				pine_trunks.append(Transform3D(b, Vector3(wx, wy + 1.6 * sc, wz)))
				pine_crowns.append(Transform3D(b, Vector3(wx, wy + 4.4 * sc, wz)))
			else:
				leaf_trunks.append(Transform3D(b, Vector3(wx, wy + 1.5 * sc, wz)))
				leaf_crowns.append(Transform3D(b, Vector3(wx, wy + 3.8 * sc, wz)))
			_tree_spots.append({"x": wx, "z": wz, "bio": "forest", "hp": 4})

	for _j in range(280):
		var rx: float = rng.randf_range(-PLAYABLE_LIMIT + 14.0, PLAYABLE_LIMIT - 14.0)
		var rz: float = rng.randf_range(-PLAYABLE_LIMIT + 14.0, PLAYABLE_LIMIT - 14.0)
		if not _is_clear_spot(rx, rz, 1.0):
			continue
		var ry: float = get_terrain_height(rx, rz)
		if ry < WATER_Y + 0.5:
			continue
		var sc: float = rng.randf_range(0.75, 2.3)
		var b := Basis(Vector3.UP, rng.randf_range(0.0, TAU)).scaled(Vector3(sc * 1.2, sc * 0.85, sc))
		rock_xforms.append(Transform3D(b, Vector3(rx, ry + 0.4 * sc, rz)))
		_rock_spots.append({"x": rx, "z": rz, "hp": 4})

	var trunk_mesh := CylinderMesh.new()
	trunk_mesh.top_radius = 0.24; trunk_mesh.bottom_radius = 0.36; trunk_mesh.height = 3.4; trunk_mesh.radial_segments = 7
	var mat_bark := _mk_mat(Color(0.32, 0.21, 0.12), 0.94)

	var pine_mesh := CylinderMesh.new()
	pine_mesh.top_radius = 0.06; pine_mesh.bottom_radius = 2.05; pine_mesh.height = 5.4; pine_mesh.radial_segments = 7
	var mat_pine := _mk_mat(Color(0.11, 0.30, 0.14), 0.88)
	var mat_snow_pine := _mk_mat(Color(0.78, 0.88, 0.94), 0.85)

	var canopy_mesh := SphereMesh.new()
	canopy_mesh.radius = 2.0; canopy_mesh.height = 3.4; canopy_mesh.radial_segments = 8; canopy_mesh.rings = 5
	var mat_leaf := _mk_mat(Color(0.18, 0.44, 0.16), 0.88)

	var cactus_mesh := CylinderMesh.new()
	cactus_mesh.top_radius = 0.32; cactus_mesh.bottom_radius = 0.38; cactus_mesh.height = 3.1; cactus_mesh.radial_segments = 7
	var mat_cactus := _mk_mat(Color(0.20, 0.48, 0.22), 0.85)

	var rock_mesh := SphereMesh.new()
	rock_mesh.radius = 1.0; rock_mesh.height = 1.5; rock_mesh.radial_segments = 7; rock_mesh.rings = 4

	_add_multimesh("PineTrunks", trunk_mesh, mat_bark, pine_trunks)
	_add_multimesh("PineCrowns", pine_mesh, mat_pine, pine_crowns)
	_add_multimesh("SnowCrowns", pine_mesh, mat_snow_pine, snow_crowns)
	_add_multimesh("LeafTrunks", trunk_mesh, mat_bark, leaf_trunks)
	_add_multimesh("LeafCrowns", canopy_mesh, mat_leaf, leaf_crowns)
	_add_multimesh("DesertCacti", cactus_mesh, mat_cactus, cacti_xforms)
	_add_multimesh("WorldRocks", rock_mesh, _mat_rock, rock_xforms)

func _build_swaying_grass() -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = world_seed + 888
	var xforms: Array[Transform3D] = []
	for _i in range(950):
		var gx: float = rng.randf_range(-260.0, 260.0)
		var gz: float = rng.randf_range(-220.0, 240.0)
		if road_dist(gx, gz) < 6.5:
			continue
		if get_biome_at(gx, gz) != "forest":
			continue
		var gy: float = get_terrain_height(gx, gz)
		if gy < WATER_Y + 1.0 or gy > 34.0:
			continue
		var sc: float = rng.randf_range(0.75, 1.55)
		var b := Basis(Vector3.UP, rng.randf_range(0.0, TAU)).scaled(Vector3(sc, sc, sc))
		xforms.append(Transform3D(b, Vector3(gx, gy + 0.38 * sc, gz)))

	var blade := BoxMesh.new()
	blade.size = Vector3(0.14, 0.78, 0.14)
	var sh := Shader.new()
	sh.code = """
shader_type spatial;
render_mode cull_disabled;
void vertex() {
	float sway = sin(TIME * 2.2 + MODEL_MATRIX[3].x * 0.35 + MODEL_MATRIX[3].z * 0.28) * 0.14;
	if (VERTEX.y > 0.0) {
		VERTEX.x += sway;
	}
}
void fragment() {
	ALBEDO = mix(vec3(0.20, 0.36, 0.12), vec3(0.48, 0.62, 0.22), clamp(UV.y, 0.0, 1.0));
	ROUGHNESS = 0.92;
}
"""
	var sm := ShaderMaterial.new()
	sm.shader = sh
	var mmi: MultiMeshInstance3D = _add_multimesh("SwayingGrass", blade, sm, xforms)
	if mmi != null:
		mmi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF

func _add_multimesh(nm: String, mesh: Mesh, mat: Material, xforms: Array[Transform3D]) -> MultiMeshInstance3D:
	if xforms.is_empty():
		return null
	var mm := MultiMesh.new()
	mm.transform_format = MultiMesh.TRANSFORM_3D
	mm.mesh = mesh
	mm.instance_count = xforms.size()
	for i in range(xforms.size()):
		mm.set_instance_transform(i, xforms[i])
	var mmi := MultiMeshInstance3D.new()
	mmi.name = nm
	mmi.multimesh = mm
	mmi.material_override = mat
	_world_root.add_child(mmi)
	return mmi

# ==============================================================================
# RESOURCE GATHERING & INTERACTABLES (CHOP TREES, MINE ROCKS, LOOT, DOORS, GAS)
# ==============================================================================
func try_harvest_near(pos: Vector3, tool_id: String) -> Dictionary:
	var best_t: int = -1
	var best_td: float = 4.2
	for i in range(_tree_spots.size()):
		var t: Dictionary = _tree_spots[i]
		var d: float = Vector2(float(t["x"]) - pos.x, float(t["z"]) - pos.z).length()
		if d < best_td:
			best_td = d
			best_t = i
	if best_t >= 0:
		var mult: int = 3 if tool_id == "axe" else 1
		var got: Dictionary = {"wood": mult}
		if _rng.randf() < 0.45:
			got["fiber"] = 1
		if _rng.randf() < 0.25:
			got["berries"] = 1
		return {"hit": true, "kind": "tree", "items": got, "pos": Vector3(float(_tree_spots[best_t]["x"]), pos.y + 1.0, float(_tree_spots[best_t]["z"]))}

	var best_r: int = -1
	var best_rd: float = 4.2
	for j in range(_rock_spots.size()):
		var r: Dictionary = _rock_spots[j]
		var d: float = Vector2(float(r["x"]) - pos.x, float(r["z"]) - pos.z).length()
		if d < best_rd:
			best_rd = d
			best_r = j
	if best_r >= 0:
		var mult: int = 3 if tool_id == "pickaxe" else (2 if tool_id == "axe" else 1)
		var got: Dictionary = {"stone": mult}
		if _rng.randf() < 0.35:
			got["iron"] = 1
		if _rng.randf() < 0.30:
			got["coal"] = 1
		return {"hit": true, "kind": "rock", "items": got, "pos": Vector3(float(_rock_spots[best_r]["x"]), pos.y + 0.8, float(_rock_spots[best_r]["z"]))}
	return {"hit": false}

func find_nearest_interactable(pos: Vector3, max_dist: float = 4.2) -> Dictionary:
	var best: Dictionary = {}
	var best_d: float = max_dist
	for item in interactables:
		var it_type: String = str(item["type"])
		if it_type == "crate" and bool(item.get("opened", false)):
			continue
		if it_type == "ore" and bool(item.get("mined", false)):
			continue
		var d: float = pos.distance_to(item["pos"] as Vector3)
		if d < best_d:
			best_d = d
			best = item
	return best

func trigger_interactable(item: Dictionary) -> Dictionary:
	if item.is_empty():
		return {}
	var it_type: String = str(item["type"])
	if it_type == "door":
		var is_open: bool = not bool(item["open"])
		item["open"] = is_open
		item["label"] = "إغلاق الباب" if is_open else "فتح الباب"
		var nd: Node3D = item["node"]
		if is_instance_valid(nd):
			nd.rotation_degrees.y = 92.0 if is_open else 0.0
		return {"action": "door", "open": is_open}
	elif it_type == "crate" and not bool(item["opened"]):
		item["opened"] = true
		var lid: Node3D = item.get("lid", null)
		if is_instance_valid(lid):
			lid.visible = false
		var loot: Dictionary = SurvivalInventory.roll_crate_loot(str(item["tier"]), _rng)
		return {"action": "crate", "tier": str(item["tier"]), "loot": loot}
	elif it_type == "gas_pump":
		if bool(item.get("used", false)):
			return {"action": "gas_empty"}
		item["used"] = true
		return {"action": "gas", "loot": {"fuel": 2}}
	elif it_type == "ore" and not bool(item["mined"]):
		item["mined"] = true
		var nd: Node3D = item["node"]
		if is_instance_valid(nd):
			nd.visible = false
		var okind: String = str(item["ore_kind"])
		return {"action": "ore", "loot": {okind: 3 if okind == "iron" else 2, "coal": 2}}
	elif it_type == "trader":
		return {"action": "trader"}
	return {}

# ==============================================================================
# BAKED WORLD MAP TEXTURE (MATCHING SCREENSHOT 12: SNOW, FOREST, DESERT, LAKES, ROADS!)
# ==============================================================================
func get_world_map_texture() -> ImageTexture:
	if _map_texture != null:
		return _map_texture
	var res: int = 256
	var img := Image.create(res, res, false, Image.FORMAT_RGBA8)
	var c_forest := Color(0.24, 0.45, 0.19)
	var c_forest_dark := Color(0.16, 0.33, 0.14)
	var c_snow := Color(0.92, 0.96, 1.0)
	var c_desert := Color(0.86, 0.72, 0.44)
	var c_water := Color(0.08, 0.25, 0.48)
	var c_water_shallow := Color(0.14, 0.38, 0.64)
	var c_road := Color(0.84, 0.80, 0.72)

	for py in range(res):
		var wz: float = -WORLD_HALF + (float(py) + 0.5) / float(res) * WORLD_SIZE
		for px in range(res):
			var wx: float = -WORLD_HALF + (float(px) + 0.5) / float(res) * WORLD_SIZE
			var h: float = get_terrain_height(wx, wz)
			var col: Color
			if h < WATER_Y:
				var depth: float = clampf((WATER_Y - h) / 6.0, 0.0, 1.0)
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

# ==============================================================================
# DYNAMIC JOLT PHYSICS PROPS, EXPLOSIONS, TRACERS & IMPACT PARTICLES
# ==============================================================================
func spawn_crate(pos: Vector3) -> RigidBody3D:
	var rb := RigidBody3D.new()
	rb.mass = 22.0
	rb.collision_layer = 8
	rb.collision_mask = 1 | 2 | 4 | 8 | 16
	rb.set_meta("physics_prop", true)
	var col := CollisionShape3D.new()
	var sh := BoxShape3D.new()
	sh.size = Vector3(0.92, 0.92, 0.92)
	col.shape = sh
	rb.add_child(col)
	var mi := MeshInstance3D.new()
	var bm := BoxMesh.new()
	bm.size = Vector3(0.92, 0.92, 0.92)
	mi.mesh = bm
	mi.material_override = _mat_wood
	rb.add_child(mi)
	_world_root.add_child(rb)
	rb.global_position = pos
	_track_dynamic_prop(rb)
	return rb

func spawn_barrel(pos: Vector3) -> RigidBody3D:
	var rb := RigidBody3D.new()
	rb.mass = 26.0
	rb.collision_layer = 8
	rb.collision_mask = 1 | 2 | 4 | 8 | 16
	rb.set_meta("physics_prop", true)
	rb.set_meta("explosive_barrel", true)
	rb.set_meta("barrel_hp", 45.0)
	var col := CollisionShape3D.new()
	var sh := CylinderShape3D.new()
	sh.radius = 0.38; sh.height = 1.12
	col.shape = sh
	rb.add_child(col)
	var mi := MeshInstance3D.new()
	var cm := CylinderMesh.new()
	cm.top_radius = 0.38; cm.bottom_radius = 0.38; cm.height = 1.12; cm.radial_segments = 10
	mi.mesh = cm
	mi.material_override = _mat_barrel
	rb.add_child(mi)
	_world_root.add_child(rb)
	rb.global_position = pos
	_track_dynamic_prop(rb)
	return rb

func _track_dynamic_prop(rb: RigidBody3D) -> void:
	_dynamic_props.append(rb)
	while _dynamic_props.size() > 40:
		var old: RigidBody3D = _dynamic_props.pop_front()
		if is_instance_valid(old):
			old.queue_free()

func spawn_extra_barrels_near(center: Vector3) -> void:
	for i in range(4):
		var ang: float = float(i) * (TAU / 4.0) + _rng.randf_range(-0.2, 0.2)
		var p: Vector3 = center + Vector3(cos(ang) * 5.2, 0.0, sin(ang) * 5.2)
		p.y = get_terrain_height(p.x, p.z) + 0.62
		spawn_barrel(p)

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

	var fire := MeshInstance3D.new()
	var sm := SphereMesh.new()
	sm.radius = 0.6; sm.height = 1.2
	fire.mesh = sm
	var fm := StandardMaterial3D.new()
	fm.albedo_color = Color(1.0, 0.52, 0.08, 0.92)
	fm.emission_enabled = true; fm.emission = Color(1.0, 0.45, 0.05); fm.emission_energy_multiplier = 4.2
	fm.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	fire.material_override = fm
	_world_root.add_child(fire)
	fire.global_position = center + Vector3(0.0, 0.4, 0.0)

	var light := OmniLight3D.new()
	light.light_color = Color(1.0, 0.62, 0.2); light.light_energy = 8.0; light.omni_range = radius * 1.4
	fire.add_child(light)
	_vfx_nodes.append({"node": fire, "mat": fm, "light": light, "t": 0.0, "dur": 0.48, "max_scale": radius * 0.62})

	var chained: Array[RigidBody3D] = []
	for rb in _dynamic_props:
		if not is_instance_valid(rb):
			continue
		var diff: Vector3 = rb.global_position - center
		var d: float = diff.length()
		if d < radius and d > 0.05:
			var falloff: float = 1.0 - (d / radius)
			rb.apply_central_impulse(((diff / d) + Vector3(0.0, 0.65, 0.0)).normalized() * force * falloff)
			if rb.get_meta("explosive_barrel", false) and d < radius * 0.72:
				chained.append(rb)
	for cb in chained:
		if is_instance_valid(cb):
			get_tree().create_timer(0.14).timeout.connect(func():
				if is_instance_valid(cb):
					damage_barrel(cb, 999.0)
			)

func spawn_tracer(from_pos: Vector3, to_pos: Vector3, col: Color = Color(1.0, 0.92, 0.45)) -> void:
	var diff: Vector3 = to_pos - from_pos
	var dist: float = diff.length()
	if dist < 0.1 or _world_root == null:
		return
	var mi := MeshInstance3D.new()
	var bm := BoxMesh.new()
	bm.size = Vector3(0.032, 0.032, dist)
	mi.mesh = bm
	var m := StandardMaterial3D.new()
	m.albedo_color = col; m.emission_enabled = true; m.emission = col; m.emission_energy_multiplier = 3.0
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	mi.material_override = m
	_world_root.add_child(mi)
	mi.global_position = (from_pos + to_pos) * 0.5
	var up_vec: Vector3 = Vector3.UP if absf(diff.normalized().dot(Vector3.UP)) < 0.98 else Vector3.RIGHT
	mi.look_at(to_pos, up_vec)
	_vfx_nodes.append({"node": mi, "mat": m, "light": null, "t": 0.0, "dur": 0.08, "max_scale": 0.0})

func spawn_impact_burst(pos: Vector3, col: Color, count: int = 5) -> void:
	if _world_root == null:
		return
	for _i in range(count):
		var mi := MeshInstance3D.new()
		var bm := BoxMesh.new()
		bm.size = Vector3(0.10, 0.10, 0.10)
		mi.mesh = bm
		var m := StandardMaterial3D.new()
		m.albedo_color = col; m.emission_enabled = true; m.emission = col * 0.7
		m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
		mi.material_override = m
		_world_root.add_child(mi)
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
