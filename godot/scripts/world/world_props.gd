# WorldProps V1.0.0
# By Jv Perm
# 03-19-2000
extends Node3D
class_name WorldProps

signal gained(id: String, n: int)

const CELL := 100.0
const LOAD_R := 135.0

var terrain: WorldTerrain
var trees: Array = []
var rocks: Array = []
var bushes: Array = []
var ores: Array = []
var _mm := {}
var _insts: Array[MultiMeshInstance3D] = []
var _mat_plain: StandardMaterial3D
var _cells := {}
var _loaded := {}
var _stream_t := 0.0

func setup(t: WorldTerrain, seed_v: int, saved: Dictionary) -> void:
	terrain = t
	_mat_plain = WorldGeo.vc_material(0.88)
	_generate(seed_v)
	for id in saved.get("chopped", []):
		if int(id) < trees.size():
			trees[int(id)]["alive"] = false
	for id in saved.get("mined", []):
		if int(id) < rocks.size():
			rocks[int(id)]["alive"] = false
	for id in saved.get("ores", []):
		if int(id) < ores.size():
			ores[int(id)]["alive"] = false
	_build_instances()
	for kind in ["tree", "rock", "ore"]:
		var arr: Array = _list(kind)
		for i in arr.size():
			var key := Vector2i(int(floor(arr[i].x / CELL)), int(floor(arr[i].z / CELL)))
			if not _cells.has(key):
				_cells[key] = []
			_cells[key].append([kind, i])

func save_state() -> Dictionary:
	var ch := []
	var mi := []
	var od := []
	for i in trees.size():
		if not trees[i].alive:
			ch.append(i)
	for i in rocks.size():
		if not rocks[i].alive:
			mi.append(i)
	for i in ores.size():
		if not ores[i].alive:
			od.append(i)
	return {"chopped": ch, "mined": mi, "ores": od}

func _list(kind: String) -> Array:
	return trees if kind == "tree" else (rocks if kind == "rock" else ores)

func _valid(x: float, z: float, road_m: float, clear_m: float) -> float:
	if absf(x) > WorldTerrain.LIMIT or absf(z) > WorldTerrain.LIMIT:
		return -1000.0
	var h: float = terrain.get_height(x, z)
	if h < WorldTerrain.WATER + 0.8:
		return -1000.0
	if terrain.road_dist(x, z) < road_m:
		return -1000.0
	if not terrain.is_clear(x, z, clear_m):
		return -1000.0
	return h

func _generate(seed_v: int) -> void:
	var rng := WorldNoise.Rng.new(seed_v + 1234)
	var H := WorldTerrain.HALF
	var i := 0
	while i < 11000 and trees.size() < 2600:
		i += 1
		var x: float = (rng.next() - 0.5) * 2.0 * H
		var z: float = (rng.next() - 0.5) * 2.0 * H
		var biome := terrain.biome_at(x, z)
		if biome == "desert":
			if rng.next() > 0.22:
				continue
		else:
			var f: float = terrain.n1.at(x * 0.004 + 100.0, z * 0.004)
			if rng.next() > smoothstep(-0.25, 0.35, f) * 0.85 + 0.05:
				continue
		var h := _valid(x, z, 8.0, 3.0)
		if h < -999.0 or h > 58.0 or terrain.slope(x, z) > 1.0:
			continue
		var type := 0
		if biome == "snow":
			type = 4 if rng.next() < 0.88 else 3
		elif biome == "desert":
			type = 5 if rng.next() < 0.78 else 3
		else:
			if h > 25.0:
				type = 0 if rng.next() < 0.85 else 2
			else:
				type = [0, 1, 1, 2][int(rng.next() * 4.0)]
			if rng.next() < 0.06:
				type = 3
		var s: float = (0.75 + rng.next() * 0.5) if biome == "desert" else (0.8 + rng.next() * 0.6)
		trees.append({"type": type, "x": x, "z": z, "y": h - 0.15, "s": s, "rot": rng.next() * 6.28, "hp": 100.0 * s, "alive": true})
	i = 0
	while i < 4000 and rocks.size() < 750:
		i += 1
		var x2: float = (rng.next() - 0.5) * 2.0 * H
		var z2: float = (rng.next() - 0.5) * 2.0 * H
		var h2 := _valid(x2, z2, 7.0, 3.0)
		if h2 < -999.0:
			continue
		var s2: float = 0.5 + rng.next() * rng.next() * 1.8
		rocks.append({"type": int(rng.next() * 3.0), "x": x2, "z": z2, "y": h2 - 0.25 * s2, "s": s2, "rot": rng.next() * 6.28, "hp": 120.0 * s2, "alive": true})
	i = 0
	while i < 4000 and bushes.size() < 800:
		i += 1
		var x3: float = (rng.next() - 0.5) * 2.0 * H
		var z3: float = (rng.next() - 0.5) * 2.0 * H
		var b3 := terrain.biome_at(x3, z3)
		if b3 == "snow" or (b3 == "desert" and rng.next() < 0.7):
			continue
		var h3 := _valid(x3, z3, 6.0, 2.0)
		if h3 < -999.0 or h3 > 40.0:
			continue
		bushes.append({"x": x3, "z": z3, "y": h3 - 0.05, "s": 0.8 + rng.next() * 0.5, "rot": rng.next() * 6.28})
	i = 0
	var names := ["coal", "iron", "gold"]
	while i < 6500 and ores.size() < 300:
		i += 1
		var x4: float = (rng.next() - 0.5) * 2.0 * (WorldTerrain.LIMIT - 12.0)
		var z4: float = (rng.next() - 0.5) * 2.0 * (WorldTerrain.LIMIT - 12.0)
		var h4: float = terrain.get_height(x4, z4)
		var depth: float = WorldTerrain.WATER - h4
		if depth < 1.45 or depth > 18.0:
			continue
		var roll: float = rng.next()
		var ty := 0
		if depth >= 3.0 and roll > 0.62:
			ty = 2
		elif depth >= 2.0 and roll > 0.30:
			ty = 1
		elif roll > 0.52:
			ty = 1
		var s4: float = 0.78 + rng.next() * 0.65
		ores.append({"type": ty, "item": names[ty], "x": x4, "z": z4, "y": h4 - 0.18 * s4, "s": s4, "rot": rng.next() * 6.28, "hp": (95.0 if ty == 2 else (80.0 if ty == 1 else 65.0)) * s4, "alive": true})

static func _pine(g: WorldGeo, seed_v: int, snow: bool) -> void:
	g.cyl(0.14, 0.26, 2.4, 6, 0x4c3728 if snow else 0x5a3d26, {y = 1.2, vary = 0.15})
	var tiers := [[1.9, 2.2, 1.7], [1.55, 2.0, 2.8], [1.2, 1.8, 3.8], [0.8, 1.6, 4.7], [0.45, 1.2, 5.5]]
	for i in tiers.size():
		var t: Array = tiers[i]
		if snow:
			g.cyl(0.0, t[0], t[1], 8, 0x1e4332, {y = t[2], jit = 0.18, seed = seed_v + i, vary = 0.15})
			g.cyl(0.0, t[0] * 0.88, t[1] * 0.62, 8, 0xeef5fc, {y = t[2] + t[1] * 0.24, jit = 0.14, seed = seed_v + i + 20, vary = 0.08})
		else:
			g.cyl(0.0, t[0], t[1], 8, 0x2d5a2b if i % 2 == 1 else 0x23502a, {y = t[2], jit = 0.2, seed = seed_v + i, vary = 0.25})

static func tree_mesh(type: int) -> ArrayMesh:
	var g := WorldGeo.new()
	if type == 0:
		_pine(g, 1, false)
	elif type == 1:
		g.cyl(0.2, 0.36, 3.2, 7, 0x5b4130, {y = 1.6, vary = 0.12})
		g.cyl(0.07, 0.13, 1.7, 5, 0x5b4130, {x = 0.55, y = 2.9, rz = -0.8})
		g.cyl(0.07, 0.13, 1.5, 5, 0x5b4130, {x = -0.5, y = 2.8, rz = 0.8})
		var bl := [[0, 4.3, 0, 1.75], [1.1, 3.8, 0.4, 1.2], [-1.0, 3.9, -0.3, 1.25], [0.2, 3.7, -1.1, 1.15], [-0.2, 5.1, 0.3, 1.2], [0.3, 4.0, 1.0, 1.1]]
		for i in bl.size():
			var b: Array = bl[i]
			g.sphere(b[3], 7, 5, 0x3f7a2a if i % 2 == 1 else 0x4b8a32, {x = b[0], y = b[1], z = b[2], jit = 0.4, seed = 2 + i * 3, vary = 0.3})
	elif type == 2:
		g.cyl(0.1, 0.17, 5.2, 6, 0xd9d5c8, {y = 2.6, vary = 0.35, seed = 3})
		var bl2 := [[0, 5.3, 0, 1.0], [0.6, 4.6, 0.2, 0.8], [-0.5, 4.4, -0.3, 0.8], [0.1, 3.8, 0.5, 0.7]]
		for i in bl2.size():
			var b2: Array = bl2[i]
			g.sphere(b2[3], 6, 4, 0x8fb340 if i % 2 == 1 else 0x7ea83a, {x = b2[0], y = b2[1], z = b2[2], jit = 0.3, seed = 3 + i, vary = 0.3})
	elif type == 3:
		var c := 0x4a3a2e
		g.cyl(0.12, 0.3, 4.2, 6, c, {y = 2.1, jit = 0.05, seed = 4})
		g.cyl(0.05, 0.1, 1.8, 4, c, {x = 0.6, y = 3.0, rz = -0.9})
		g.cyl(0.04, 0.09, 1.4, 4, c, {x = -0.5, y = 3.5, rz = 1.0, ry = 0.5})
		g.cyl(0.04, 0.08, 1.2, 4, c, {z = 0.4, y = 2.4, rx = 0.9})
	elif type == 4:
		_pine(g, 5, true)
	else:
		var c2 := 0x3b7a38
		g.cyl(0.24, 0.28, 3.4, 7, c2, {y = 1.7, vary = 0.15, seed = 6})
		g.sphere(0.24, 7, 5, c2, {y = 3.4})
		g.cyl(0.16, 0.18, 0.9, 6, c2, {x = 0.48, y = 1.85, rz = PI / 2})
		g.cyl(0.16, 0.17, 1.15, 6, c2, {x = 0.86, y = 2.4, vary = 0.12})
		g.sphere(0.16, 6, 4, c2, {x = 0.86, y = 2.98})
		g.cyl(0.15, 0.17, 0.78, 6, c2, {x = -0.44, y = 1.4, rz = PI / 2})
		g.cyl(0.15, 0.16, 0.95, 6, c2, {x = -0.78, y = 1.88, vary = 0.12})
		g.sphere(0.15, 6, 4, c2, {x = -0.78, y = 2.35})
	return g.to_mesh()

static func rock_mesh(v: int) -> ArrayMesh:
	var g := WorldGeo.new()
	if v == 0:
		g.sphere(1.0, 7, 5, 0x7d7a74, {jit = 0.45, seed = 11, sx = 1.3, sy = 0.8, sz = 1.1, vary = 0.2})
	elif v == 1:
		g.sphere(1.0, 5, 4, 0x6e6a63, {jit = 0.3, seed = 12, sy = 1.2, sz = 0.9, vary = 0.2})
	else:
		g.sphere(1.0, 7, 5, 0x8a857c, {jit = 0.4, seed = 13, sx = 1.4, sy = 0.7, vary = 0.15})
		g.sphere(0.9, 5, 3, 0x56703a, {y = 0.35, jit = 0.3, seed = 14, sx = 1.2, sy = 0.35, vary = 0.2})
	return g.to_mesh()

static func ore_mesh(kind: int) -> ArrayMesh:
	var base: int = [0x3b3f44, 0x5c646d, 0x5f5548][kind]
	var vein: int = [0x16181c, 0xc2ccd6, 0xffcb38][kind]
	var g := WorldGeo.new()
	g.sphere(0.95, 6, 4, base, {jit = 0.32, seed = 41 + kind, sx = 1.25, sy = 0.78, sz = 1.1, vary = 0.12})
	for c in [[0.42, 0.46, 0.22, 0.26], [-0.38, 0.50, -0.18, 0.24], [0.10, 0.62, -0.32, 0.28], [-0.18, 0.42, 0.44, 0.22], [0.52, 0.25, -0.28, 0.20]]:
		g.sphere(c[3], 4, 2, vein, {x = c[0], y = c[1], z = c[2]})
	return g.to_mesh()

static func bush_mesh() -> ArrayMesh:
	var g := WorldGeo.new()
	var bl := [[0, 0.5, 0, 0.65], [0.45, 0.4, 0.2, 0.5], [-0.4, 0.42, -0.15, 0.52], [0.05, 0.75, -0.3, 0.45]]
	for i in bl.size():
		var b: Array = bl[i]
		g.sphere(b[3], 6, 4, 0x2f5e25 if i % 2 == 1 else 0x386b2b, {x = b[0], y = b[1], z = b[2], jit = 0.18, seed = 30 + i, vary = 0.3})
	return g.to_mesh()

func _mk_mm(name: String, mesh: Mesh, count: int) -> MultiMesh:
	var mm := MultiMesh.new()
	mm.transform_format = MultiMesh.TRANSFORM_3D
	mm.mesh = mesh
	mm.instance_count = count
	var inst := MultiMeshInstance3D.new()
	inst.multimesh = mm
	inst.material_override = _mat_plain
	inst.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(inst)
	_mm[name] = mm
	_insts.append(inst)
	return mm

func set_shadows(on: bool) -> void:
	var mode := GeometryInstance3D.SHADOW_CASTING_SETTING_ON if on else GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	for inst in _insts:
		inst.cast_shadow = mode

func _xf(o: Dictionary) -> Transform3D:
	if not o.get("alive", true):
		return Transform3D(Basis().scaled(Vector3.ZERO), Vector3(o.x, o.y, o.z))
	var s: float = o.s
	return Transform3D(Basis(Vector3.UP, o.rot).scaled(Vector3(s, s, s)), Vector3(o.x, o.y, o.z))

func _build_instances() -> void:
	for ty in 6:
		var idxs: Array = []
		for i in trees.size():
			if trees[i].type == ty:
				idxs.append(i)
		var mm := _mk_mm("tree%d" % ty, tree_mesh(ty), idxs.size())
		for k in idxs.size():
			mm.set_instance_transform(k, _xf(trees[idxs[k]]))
			trees[idxs[k]]["mmk"] = k
	for ty in 3:
		var idxs2: Array = []
		for i in rocks.size():
			if rocks[i].type == ty:
				idxs2.append(i)
		var mm2 := _mk_mm("rock%d" % ty, rock_mesh(ty), idxs2.size())
		for k in idxs2.size():
			mm2.set_instance_transform(k, _xf(rocks[idxs2[k]]))
			rocks[idxs2[k]]["mmk"] = k
		var idxs3: Array = []
		for i in ores.size():
			if ores[i].type == ty:
				idxs3.append(i)
		var mm3 := _mk_mm("ore%d" % ty, ore_mesh(ty), idxs3.size())
		for k in idxs3.size():
			mm3.set_instance_transform(k, _xf(ores[idxs3[k]]))
			ores[idxs3[k]]["mmk"] = k
	var mmb := _mk_mm("bush", bush_mesh(), bushes.size())
	for i in bushes.size():
		mmb.set_instance_transform(i, _xf(bushes[i]))

func _body_for(kind: String, idx: int) -> StaticBody3D:
	var o: Dictionary = _list(kind)[idx]
	var b := StaticBody3D.new()
	b.collision_layer = 1
	b.collision_mask = 0
	var cs := CollisionShape3D.new()
	if kind == "tree":
		var sh := CylinderShape3D.new()
		sh.radius = 0.32 * o.s + 0.05
		sh.height = 5.6 * o.s
		cs.shape = sh
		cs.position = Vector3(0, sh.height * 0.5, 0)
	else:
		var sp := SphereShape3D.new()
		sp.radius = (0.92 if kind == "rock" else 0.85) * o.s
		cs.shape = sp
		cs.position = Vector3(0, sp.radius * 0.6, 0)
	b.add_child(cs)
	b.position = Vector3(o.x, o.y, o.z)
	b.set_meta("wobj", {"k": kind, "i": idx})
	return b

func stream(pos: Vector3) -> void:
	var cx := int(floor(pos.x / CELL))
	var cz := int(floor(pos.z / CELL))
	var want := {}
	for dx in range(-2, 3):
		for dz in range(-2, 3):
			var key := Vector2i(cx + dx, cz + dz)
			var cc := Vector2((cx + dx + 0.5) * CELL, (cz + dz + 0.5) * CELL)
			if cc.distance_to(Vector2(pos.x, pos.z)) <= LOAD_R + CELL * 0.5:
				want[key] = true
	for key in _loaded.keys():
		if not want.has(key):
			for b in _loaded[key]:
				if is_instance_valid(b):
					b.queue_free()
			_loaded.erase(key)
	for key in want:
		if _loaded.has(key) or not _cells.has(key):
			continue
		var arr := []
		for e in _cells[key]:
			if _list(e[0])[e[1]].alive:
				var b := _body_for(e[0], e[1])
				add_child(b)
				arr.append(b)
		_loaded[key] = arr

func hit(meta: Dictionary, dmg: float, melee: bool) -> String:
	var kind: String = meta.k
	var idx: int = meta.i
	var o: Dictionary = _list(kind)[idx]
	if not o.alive or not melee:
		return ""
	o.hp -= dmg
	var msg := ""
	if kind == "tree":
		gained.emit("wood", 3)
		msg = "+3 خشب"
		if o.hp <= 0.0:
			gained.emit("wood", 8)
			if randf() < 0.5:
				gained.emit("fiber", 1)
			msg = "+8 خشب (سقطت الشجرة)"
	elif kind == "rock":
		gained.emit("stone", 3)
		msg = "+3 حجر"
		if o.hp <= 0.0:
			gained.emit("stone", 6)
			if randf() < 0.3:
				gained.emit("iron", 1)
			msg = "+6 حجر (تحطمت الصخرة)"
	else:
		var item: String = o.item
		var n: int = 1 if item != "gold" else (1 if randf() < 0.5 else 0)
		if n > 0:
			gained.emit(item, n)
			msg = "+%d %s" % [n, ItemData.item_name(item)]
		if o.hp <= 0.0:
			gained.emit(item, 2)
	if o.hp <= 0.0:
		o.alive = false
		_mm[("tree%d" if kind == "tree" else ("rock%d" if kind == "rock" else "ore%d")) % o.type].set_instance_transform(o.mmk, _xf(o))
		for key in _loaded:
			for b in _loaded[key]:
				if is_instance_valid(b) and b.has_meta("wobj") and b.get_meta("wobj").k == kind and b.get_meta("wobj").i == idx:
					b.queue_free()
	return msg
