# WorldBuildings V1.0.0
# By Jv Perm
# 03-19-2000
extends Node3D
class_name WorldBuildings

const CRATE_RESPAWN := 720.0

var terrain: WorldTerrain
var crates: Array = []
var fuel_pumps: Array = []
var doors: Array = []
var sleep_spots: Array = []
var stair_buildings: Array = [] # {"xf": Transform3D} of every two-storey block
var _mat: StandardMaterial3D
var _glass_mat: StandardMaterial3D
var _crate_meshes := {}
var _crate_looted_mat: StandardMaterial3D
var _rng := RandomNumberGenerator.new()

func setup(t: WorldTerrain, seed_v: int) -> void:
	terrain = t
	_rng.seed = seed_v
	_mat = WorldGeo.vc_material(0.85)
	_glass_mat = StandardMaterial3D.new()
	_glass_mat.albedo_color = Color(0.67, 0.87, 1.0, 0.38)
	_glass_mat.roughness = 0.08
	_glass_mat.metallic = 0.25
	_glass_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	_crate_looted_mat = WorldGeo.vc_material(0.9)
	_crate_looted_mat.albedo_color = Color(0.3, 0.3, 0.3)
	var brng := WorldNoise.Rng.new(seed_v + 999)
	for s in t.sites:
		var lay: Dictionary
		match s.type:
			"trader":
				continue
			"mega":
				lay = BuildingLayoutsB.mega(brng)
			"house":
				lay = BuildingLayoutsA.house(brng)
			"ruin":
				lay = BuildingLayoutsB.ruin(brng)
			"warehouse":
				lay = BuildingLayoutsB.warehouse()
			"station":
				lay = BuildingLayoutsA.station()
			_:
				lay = BuildingLayoutsA.camp()
		_place(s, lay)
	_place_wrecks(brng)
	_build_caves(t.cave_sites, brng)

# The mouth of a cave: a rocky outcrop with a dark opening. Walking in leads down
# into the DeepCave.
func _build_caves(cave_sites: Array, brng: WorldNoise.Rng) -> void:
	var rock_mat := WorldGeo.vc_material(0.95)
	var fire_mat := StandardMaterial3D.new()
	fire_mat.albedo_color = Color(1.0, 0.55, 0.10)
	fire_mat.emission_enabled = true
	fire_mat.emission = Color(1.0, 0.45, 0.05)
	fire_mat.emission_energy_multiplier = 2.2
	var flame := CylinderMesh.new()
	flame.top_radius = 0.0
	flame.bottom_radius = 0.22
	flame.height = 0.6
	flame.radial_segments = 5
	flame.rings = 1
	for cs in cave_sites:
		var root := Node3D.new()
		root.name = "Cave"
		root.position = Vector3(float(cs.x), float(cs.h), float(cs.z))
		root.rotation.y = float(cs.rot)
		add_child(root)

		var g := WorldGeo.new()
		# x, y, z, radius: a rocky outcrop heaped around the opening
		var rocks := [[-3.1, 0.8, 0.9, 1.7], [3.1, 0.9, 0.8, 1.7], [-2.6, 2.9, 0.2, 1.8], [2.7, 2.7, 0.1, 1.7],
			[0.2, 4.4, -0.2, 2.0], [-4.6, 0.3, -0.6, 2.1], [4.5, 0.2, -0.5, 2.0], [0.0, 2.0, -2.6, 3.0],
			[-2.2, 0.5, 3.0, 0.8], [2.2, 0.7, 3.0, 0.8], [-1.8, 3.2, 2.2, 0.95], [1.7, 3.3, 2.1, 0.9], [0.0, 3.7, 1.9, 1.0]]
		for i in rocks.size():
			var r: Array = rocks[i]
			var tint: int = [0x7d7366, 0x6b6257, 0x8a8072][i % 3]
			g.sphere(r[3], 7, 5, tint, {x = r[0], y = r[1], z = r[2], jit = r[3] * 0.22, seed = int(cs.x) + i * 7, vary = 0.22})
		g.box(3.0, 3.0, 0.3, 0x0a0807, {y = 1.5, z = 0.4})
		g.box(0.5, 2.8, 2.7, 0x3d3933, {x = -1.55, y = 1.4, z = 1.85, jit = 0.06, seed = int(cs.z), vary = 0.16})
		g.box(0.5, 2.8, 2.7, 0x3d3933, {x = 1.55, y = 1.4, z = 1.85, jit = 0.06, seed = int(cs.z) + 1, vary = 0.16})
		g.box(3.6, 0.6, 2.7, 0x46423b, {y = 3.0, z = 1.85, jit = 0.06, seed = int(cs.x) + 2, vary = 0.16})
		g.box(2.6, 0.2, 2.7, 0x332e27, {y = -0.1, z = 1.85})
		# Goblin marks outside: two torches and skulls on stakes.
		for side in [-1.0, 1.0]:
			g.box(0.18, 2.2, 0.18, 0x4a2e16, {x = side * 2.5, y = 1.1, z = 3.9})
			g.box(0.34, 0.14, 0.34, 0x2a1c10, {x = side * 2.5, y = 2.2, z = 3.9})
			g.box(0.09, 1.3, 0.09, 0x4a2e16, {x = side * 3.6, y = 0.65, z = 4.8, rz = side * 0.18})
			g.box(0.32, 0.28, 0.3, 0xcfc8ae, {x = side * 3.48, y = 1.4, z = 4.8})
			g.box(0.08, 0.07, 0.04, 0x14100c, {x = side * 3.48 - 0.07, y = 1.43, z = 4.96})
			g.box(0.08, 0.07, 0.04, 0x14100c, {x = side * 3.48 + 0.07, y = 1.43, z = 4.96})
			var fire := MeshInstance3D.new()
			fire.mesh = flame
			fire.material_override = fire_mat
			fire.position = Vector3(side * 2.5, 2.55, 3.9)
			fire.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
			root.add_child(fire)
		var mi := MeshInstance3D.new()
		mi.mesh = g.to_mesh()
		mi.material_override = rock_mat
		mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON
		root.add_child(mi)

		var body := StaticBody3D.new()
		body.collision_layer = 1
		root.add_child(body)
		_box_shape(body, 0.0, -1.0, 3.5, 1.5, 0.0, 5.0)
		_box_shape(body, -1.55, 1.85, 0.25, 1.35, 0.0, 2.8)
		_box_shape(body, 1.55, 1.85, 0.25, 1.35, 0.0, 2.8)
		_box_shape(body, 0.0, 1.85, 1.8, 1.35, 2.7, 3.3)

		_add_crate(root, -4.0, 0.0, 3.5, "red" if brng.next() < 0.5 else "green", 0.4)

func _box_shape(body: StaticBody3D, cx: float, cz: float, hx: float, hz: float, y0: float, y1: float) -> void:
	var cs := CollisionShape3D.new()
	var bs := BoxShape3D.new()
	bs.size = Vector3(maxf(0.02, hx * 2.0), maxf(0.02, y1 - y0), maxf(0.02, hz * 2.0))
	cs.shape = bs
	cs.position = Vector3(cx, (y0 + y1) * 0.5, cz)
	body.add_child(cs)

func _place(s: Dictionary, lay: Dictionary) -> void:
	var root := Node3D.new()
	root.position = Vector3(s.x, s.h, s.z)
	root.rotation.y = s.rot
	add_child(root)
	var mi := MeshInstance3D.new()
	mi.mesh = (lay.geo as WorldGeo).to_mesh()
	mi.material_override = _mat
	root.add_child(mi)
	var body := StaticBody3D.new()
	body.collision_layer = 1
	body.set_meta("building", s.type)
	root.add_child(body)
	for w in lay.walls:
		if w.get("isStairStep", false):
			continue
		var y0: float = w.get("minY", -1.5)
		_box_shape(body, w.x, w.z, w.hx, w.hz, y0, w.h)
	for c in lay.get("ceilings", []):
		_box_shape(body, c.x, c.z, c.hx, c.hz, c.minY, c.h)
	for f in lay.get("floors", []):
		_box_shape(body, f.x, f.z, f.hx, f.hz, f.y - 0.45, f.y)
	for st in lay.get("stairs", []):
		_ramp(body, st[0], st[1], st[2], st[3], float(lay.fh))
	if not (lay.get("stairs", []) as Array).is_empty():
		stair_buildings.append({"xf": root.transform})
	for wn in lay.get("windows", []):
		_glass(root, wn)
	var ci := 0
	for cr in lay.get("crates", []):
		var cy: float = cr[3] if cr.size() > 3 else lay.get("floorY", 0.14)
		_add_crate(root, cr[0], cy, cr[1], cr[2])
	var di := 0
	for ds in lay.get("doorSlots", []):
		var gx: float = s.x + ds.x * cos(s.rot) + ds.z * sin(s.rot)
		var gz: float = s.z - ds.x * sin(s.rot) + ds.z * cos(s.rot)
		var roll: float = WorldNoise.hash2(roundi(gx), roundi(gz), 881 + di)
		var state := "wood"
		if ds.mode == "ruin":
			state = "broken" if roll < 0.56 else "wood"
		elif ds.mode == "station":
			state = "broken" if roll < 0.25 else ("iron" if roll < 0.78 else "wood")
		else:
			state = "broken" if roll < 0.30 else ("wood" if roll < 0.72 else "iron")
		if state != "broken":
			var d := WorldDoor.new()
			root.add_child(d)
			d.setup(ds.w, ds.h, state == "iron")
			d.position = Vector3(ds.x, ds.y, ds.z)
			d.rotation.y = ds.ry
			doors.append(d)
		di += 1
	for fp in lay.get("fuelPumps", []):
		fuel_pumps.append({"pos": root.transform * Vector3(fp.x, fp.y, fp.z), "anchor": root.transform * Vector3(fp.x + fp.sideX, 1.3, fp.z), "t": 0.0})
		var pb := StaticBody3D.new()
		pb.collision_layer = 1
		_box_shape(pb, fp.x, fp.z, 0.4, 0.3, 0.0, 1.9)
		root.add_child(pb)
	for ss in lay.get("sleepSpots", []):
		var gp := root.transform * Vector3(ss[0], ss[2], ss[1])
		sleep_spots.append(gp)

func _ramp(body: StaticBody3D, sx: float, base_y: float, start_z: float, dir_z: float, fh: float) -> void:
	var rise: float = fh / 12.0
	var run := 0.56
	var u0 := -1.5
	var u1 := 10.5
	var z0: float = start_z + dir_z * u0 * run
	var z1: float = start_z + dir_z * u1 * run
	var y0: float = base_y + rise * (u0 + 1.5) - 0.02
	var y1: float = base_y + rise * (u1 + 1.5) - 0.02
	var len_v: float = Vector2(z1 - z0, y1 - y0).length()
	var cs := CollisionShape3D.new()
	var bs := BoxShape3D.new()
	bs.size = Vector3(3.1, 0.3, len_v)
	cs.shape = bs
	var mid := Vector3(sx, (y0 + y1) * 0.5 - 0.15, (z0 + z1) * 0.5)
	var dirv := Vector3(0, y1 - y0, z1 - z0).normalized()
	var bz := dirv
	var bx := Vector3.RIGHT
	var by := bz.cross(bx).normalized()
	cs.transform = Transform3D(Basis(bx, by, bz), mid)
	body.add_child(cs)

# Walking routes through the two-storey block, in its local space: the front
# door, the two flights and the way round their guard rails.
const NAV_W := 16.0
const NAV_D := 12.0
const NAV_FH := 3.6

func _nav_inside(l: Vector3) -> bool:
	return absf(l.x) < NAV_W * 0.5 + 0.2 and absf(l.z) < NAV_D * 0.5 + 0.2 and l.y > -1.0 and l.y < NAV_FH * 2.0 + 2.5

static func _nav_level(y: float) -> int:
	return 0 if y < NAV_FH * 0.6 else (1 if y < NAV_FH * 1.6 else 2)

static func _near(a: Vector3, x: float, z: float, r: float = 0.9) -> bool:
	return Vector2(a.x - x, a.z - z).length() < r

func _nav_local(f: Vector3, t: Vector3) -> Variant:
	var f_in: bool = _nav_inside(f)
	var t_in: bool = _nav_inside(t)
	if not f_in and not t_in:
		return null
	var tl: int = _nav_level(t.y) if t_in else 0
	# Halfway up a flight: carry on to the end that leads where we are going.
	if absf(f.x - 6.1) < 1.8 and f.z > -3.3 and f.z < 4.4 and f.y > 0.25 and f.y < NAV_FH - 0.2:
		return Vector3(6.1, NAV_FH, -4.6) if tl >= 1 else Vector3(6.1, 0.2, 5.0)
	if absf(f.x + 6.1) < 1.8 and f.z > -4.4 and f.z < 3.3 and f.y > NAV_FH + 0.25 and f.y < NAV_FH * 2.0 - 0.2:
		return Vector3(-6.1, NAV_FH * 2.0, 4.6) if tl >= 2 else Vector3(-6.1, NAV_FH, -4.6)
	if not f_in:
		# Come round to the front of the building, then walk in.
		if f.z > NAV_D * 0.5 - 0.2 and absf(f.x) < 2.0:
			return Vector3(0.0, 0.2, NAV_D * 0.5 - 1.6)
		if f.z < NAV_D * 0.5 and absf(f.x) < NAV_W * 0.5 + 1.0:
			return Vector3(signf(f.x + 0.01) * (NAV_W * 0.5 + 1.8), 0.2, NAV_D * 0.5 + 1.8)
		return Vector3(0.0, 0.2, NAV_D * 0.5 + 1.6)
	var fl: int = _nav_level(f.y)
	if fl < tl:
		if fl == 0:
			return Vector3(6.1, NAV_FH, -4.6) if absf(f.x - 6.1) < 1.4 and f.z > 3.3 and f.z < 5.5 else Vector3(6.1, 0.2, 5.0)
		if f.x > 3.4:
			# Off the top step: square up on the landing before turning in.
			return Vector3(6.1, NAV_FH, -4.6) if f.z > -3.9 else Vector3(2.5, NAV_FH, -4.6)
		return Vector3(-6.1, NAV_FH * 2.0, 4.6) if absf(f.x + 6.1) < 1.4 and f.z > -5.5 and f.z < -3.3 else Vector3(-6.1, NAV_FH, -4.6)
	if fl > tl:
		if fl == 2:
			if f.x > -3.4 and not _near(f, -2.5, 4.6):
				return Vector3(-2.5, NAV_FH * 2.0, 4.6)
			return Vector3(-6.1, NAV_FH, -4.6) if absf(f.x + 6.1) < 0.9 and f.z < 5.4 else Vector3(-6.1, NAV_FH * 2.0, 4.6)
		if f.x < 2.0:
			return Vector3(2.5, NAV_FH, -4.6)
		return Vector3(6.1, 0.2, 5.0) if absf(f.x - 6.1) < 0.9 and f.z < -2.0 else Vector3(6.1, NAV_FH, -4.6)
	if not t_in:
		if _near(f, 0.0, NAV_D * 0.5 - 1.6, 1.0) or f.z > NAV_D * 0.5 - 1.0:
			return Vector3(0.0, 0.2, NAV_D * 0.5 + 1.8)
		return Vector3(0.0, 0.2, NAV_D * 0.5 - 1.6)
	return null

func nav_toward(from: Vector3, to: Vector3) -> Vector3:
	for b in stair_buildings:
		var xf: Transform3D = b.xf
		if from.distance_squared_to(xf.origin) > 1600.0 and to.distance_squared_to(xf.origin) > 1600.0:
			continue
		var inv: Transform3D = xf.affine_inverse()
		var next: Variant = _nav_local(inv * from, inv * to)
		if next != null:
			return xf * (next as Vector3)
	return to

# For someone standing upstairs: the spot outside the door. Otherwise null.
func way_down(from: Vector3) -> Variant:
	for b in stair_buildings:
		var xf: Transform3D = b.xf
		var l: Vector3 = xf.affine_inverse() * from
		if _nav_inside(l) and l.y > 1.5:
			return xf * Vector3(randf_range(-6.0, 6.0), 0.2, NAV_D * 0.5 + 7.0)
	return null

func _glass(root: Node3D, wn: Dictionary) -> void:
	var gb := StaticBody3D.new()
	gb.collision_layer = 1
	gb.position = Vector3(wn.x, wn.y, wn.z)
	gb.rotation.y = wn.ry
	var cs := CollisionShape3D.new()
	var bs := BoxShape3D.new()
	bs.size = Vector3(wn.w, wn.h, 0.05)
	cs.shape = bs
	gb.add_child(cs)
	var mi := MeshInstance3D.new()
	var qm := BoxMesh.new()
	qm.size = Vector3(wn.w, wn.h, 0.03)
	mi.mesh = qm
	mi.material_override = _glass_mat
	gb.add_child(mi)
	gb.set_meta("glass", true)
	root.add_child(gb)

func _crate_mesh(table: String) -> ArrayMesh:
	var key := "red" if table == "red" else ("green" if table == "green" else "wood")
	if _crate_meshes.has(key):
		return _crate_meshes[key]
	var c: int = {"red": 0xd32f2f, "green": 0x2e8540, "wood": 0x8a6a42}[key]
	var tr: int = {"red": 0xf6c343, "green": 0x193820, "wood": 0x3a2a1a}[key]
	var g := WorldGeo.new()
	g.box(1.12, 0.72, 0.72, c, {y = 0.36})
	g.box(1.16, 0.09, 0.76, tr, {y = 0.68})
	g.box(1.16, 0.09, 0.76, tr, {y = 0.06})
	g.box(0.09, 0.74, 0.76, tr, {x = -0.45, y = 0.36})
	g.box(0.09, 0.74, 0.76, tr, {x = 0.45, y = 0.36})
	_crate_meshes[key] = g.to_mesh()
	return _crate_meshes[key]

func _add_crate(parent: Node3D, x: float, y: float, z: float, table: String, rot: float = 0.0) -> void:
	var b := StaticBody3D.new()
	b.collision_layer = 1
	b.position = Vector3(x, y, z)
	b.rotation.y = rot
	var mi := MeshInstance3D.new()
	mi.mesh = _crate_mesh(table)
	mi.material_override = _mat
	b.add_child(mi)
	var cs := CollisionShape3D.new()
	var bs := BoxShape3D.new()
	bs.size = Vector3(1.12, 0.72, 0.72)
	cs.shape = bs
	cs.position = Vector3(0, 0.36, 0)
	b.add_child(cs)
	var c := {"node": b, "mesh": mi, "table": table, "looted": false, "t": 0.0}
	b.set_meta("crate", c)
	parent.add_child(b)
	crates.append(c)

func loot_crate(c: Dictionary) -> Dictionary:
	if c.looted:
		return {}
	c.looted = true
	c.t = CRATE_RESPAWN
	(c.mesh as MeshInstance3D).material_override = _crate_looted_mat
	return ItemData.roll_loot(c.table, 5 if c.table == "red" else 3, _rng)

func near_pump(pos: Vector3, radius: float) -> Dictionary:
	for p in fuel_pumps:
		if pos.distance_to(p["pos"]) < radius:
			return p
	return {}

func tick(dt: float) -> void:
	for p in fuel_pumps:
		p["t"] = maxf(0.0, float(p["t"]) - dt)
	for c in crates:
		if c.looted:
			c.t -= dt
			if c.t <= 0.0:
				c.looted = false
				(c.mesh as MeshInstance3D).material_override = _mat

func save_state() -> Dictionary:
	var dr := []
	for d in doors:
		if is_instance_valid(d):
			dr.append({"hp": d.hp, "open": d.open, "broken": d.broken})
		else:
			dr.append(null)
	var cr := []
	for c in crates:
		cr.append({"looted": c.looted, "t": c.t})
	return {"doors": dr, "crates": cr}

func load_state(st: Dictionary) -> void:
	var dr: Variant = st.get("doors", [])
	if dr is Array:
		for i in mini((dr as Array).size(), doors.size()):
			var e: Variant = dr[i]
			if e is Dictionary and is_instance_valid(doors[i]):
				(doors[i] as WorldDoor).force_state(float(e.get("hp", 160.0)), bool(e.get("open", false)), bool(e.get("broken", false)))
	var cr: Variant = st.get("crates", [])
	if cr is Array:
		for i in mini((cr as Array).size(), crates.size()):
			var e: Variant = cr[i]
			if e is Dictionary:
				crates[i].looted = bool(e.get("looted", false))
				crates[i].t = float(e.get("t", 0.0))
				if crates[i].looted:
					(crates[i].mesh as MeshInstance3D).material_override = _crate_looted_mat

func _wreck_mesh(seed_v: int) -> ArrayMesh:
	var col: int = [0x5d3528, 0x454a4d, 0x644732, 0x3a3d38][seed_v % 4]
	var g := WorldGeo.new()
	g.box(1.85, 0.58, 4.1, col, {y = 0.55, jit = 0.06, seed = seed_v, vary = 0.22})
	g.box(1.62, 0.52, 1.9, col, {y = 1.05, z = -0.2, rz = 0.08, jit = 0.05, seed = seed_v + 1, vary = 0.2})
	g.box(1.5, 0.38, 1.7, 0x161a1d, {y = 1.05, z = -0.2, rz = 0.08})
	g.box(1.75, 0.16, 0.2, 0x2a2a2a, {y = 0.35, z = 2.1})
	g.box(1.75, 0.16, 0.2, 0x2a2a2a, {y = 0.35, z = -2.1})
	for p in [[-0.95, 1.25], [0.95, 1.25], [-0.95, -1.25], [0.95, -1.25]]:
		g.cyl(0.32, 0.32, 0.24, 10, 0x1e1e1e, {x = p[0], y = 0.32, z = p[1], rz = PI / 2})
	return g.to_mesh()

func _place_wrecks(brng: WorldNoise.Rng) -> void:
	var meshes := [_wreck_mesh(1), _wreck_mesh(2), _wreck_mesh(3), _wreck_mesh(4)]
	var wi := 0
	terrain.build_road_meshes()
	var spawn := Vector2(0, WorldTerrain.fa(0.0) + 10.0)
	for rp in terrain.road_points:
		var side: float = -1.0 if brng.next() < 0.5 else 1.0
		if brng.next() < 0.08:
			var x: float = rp.x + rp.nx * side * 6.5
			var z: float = rp.z + rp.nz * side * 6.5
			var h: float = terrain.get_height(x, z)
			if h > WorldTerrain.WATER + 0.8 and Vector2(x, z).distance_to(spawn) > 15.0:
				var wyaw: float = rp.yaw + (brng.next() - 0.5) * 0.9
				var b := StaticBody3D.new()
				b.collision_layer = 1
				b.position = Vector3(x, h - 0.05, z)
				b.rotation.y = wyaw
				var mi := MeshInstance3D.new()
				mi.mesh = meshes[wi % 4]
				mi.material_override = _mat
				wi += 1
				b.add_child(mi)
				var cs := CollisionShape3D.new()
				var bs := BoxShape3D.new()
				bs.size = Vector3(1.92, 1.3, 4.2)
				cs.shape = bs
				cs.position = Vector3(0, 0.65, 0)
				b.add_child(cs)
				add_child(b)
				if brng.next() < 0.7:
					_add_crate(self, x + rp.nx * side * 2.4, terrain.get_height(x + rp.nx * side * 2.4, z + rp.nz * side * 2.4), z + rp.nz * side * 2.4, "car", brng.next() * 6.28)
				continue
		if brng.next() > 0.1:
			continue
		var x2: float = rp.x + rp.nx * side * 7.0
		var z2: float = rp.z + rp.nz * side * 7.0
		if terrain.get_height(x2, z2) < WorldTerrain.WATER + 0.5:
			continue
		_add_crate(self, x2, terrain.get_height(x2, z2), z2, "car", brng.next() * 6.28)
