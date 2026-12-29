# Structures V1.0.0
# By Jv Perm
# 03-19-2000
extends Node3D
class_name Structures

const GRID := 3.0
const WALL_H := 2.8
const FOUND_H := 0.28
const ROOF_H := 0.22
const EDGE := -1.5
const PLACEABLES := ["workbench", "campfire", "wall", "spikes", "torch_post", "turret", "landmine", "bed"]

var game = null
var terrain: WorldTerrain
var inv: Inventory
var list: Array = []
var active := false
var sel_place := ""
var sel_piece := 0
var sel_mat := 0
var rot_step := 0
var free_move := false
var valid := false
var ghost_info := ""
var _ghost: MeshInstance3D
var _ghost_key := ""
var _ghost_mat_ok: StandardMaterial3D
var _ghost_mat_bad: StandardMaterial3D
var _meshes := {}
var _mats := {}
var _tgt := {"pos": Vector3.ZERO, "rot": 0.0}
var _turret_cd := {}

func setup(g, t: WorldTerrain, inventory: Inventory) -> void:
	game = g
	terrain = t
	inv = inventory
	_ghost = MeshInstance3D.new()
	_ghost.visible = false
	_ghost.top_level = true
	add_child(_ghost)
	_ghost_mat_ok = _mk_ghost(Color(0.3, 1.0, 0.45, 0.45))
	_ghost_mat_bad = _mk_ghost(Color(1.0, 0.25, 0.2, 0.45))

func _mk_ghost(c: Color) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = c
	m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	m.cull_mode = BaseMaterial3D.CULL_DISABLED
	return m

func _mat_for(mi: int) -> StandardMaterial3D:
	if not _mats.has(mi):
		var md: Dictionary = ItemData.BUILD_MATS[mi]
		_mats[mi] = WorldGeo.vc_material(md.rough, md.metal)
	return _mats[mi]

func piece_mesh(piece: String, mi: int) -> ArrayMesh:
	var key := "%s_%d" % [piece, mi]
	if _meshes.has(key):
		return _meshes[key]
	var md: Dictionary = ItemData.BUILD_MATS[mi]
	var c: int = md.col
	var t: int = md.trim
	var v := 0.05 if md.id == "iron" else 0.12
	var g := WorldGeo.new()
	var G := GRID
	if piece == "foundation":
		g.box(G + 0.06, 1.4, G + 0.06, t, {y = -0.7, vary = v})
		g.box(G + 0.04, FOUND_H, G + 0.04, c, {y = FOUND_H / 2, vary = v})
		g.box(G + 0.08, 0.08, 0.12, t, {y = FOUND_H - 0.02, z = -G / 2})
		g.box(G + 0.08, 0.08, 0.12, t, {y = FOUND_H - 0.02, z = G / 2})
		g.box(0.12, 0.08, G + 0.08, t, {x = -G / 2, y = FOUND_H - 0.02})
		g.box(0.12, 0.08, G + 0.08, t, {x = G / 2, y = FOUND_H - 0.02})
	elif piece == "wall_full":
		g.box(G, WALL_H, 0.22, c, {y = WALL_H / 2, z = EDGE, vary = v})
		g.box(0.16, WALL_H + 0.04, 0.28, t, {x = -G / 2 + 0.06, y = WALL_H / 2, z = EDGE})
		g.box(0.16, WALL_H + 0.04, 0.28, t, {x = G / 2 - 0.06, y = WALL_H / 2, z = EDGE})
		g.box(G + 0.06, 0.14, 0.28, t, {y = WALL_H - 0.06, z = EDGE})
		g.box(G + 0.06, 0.14, 0.28, t, {y = 0.07, z = EDGE})
	elif piece == "wall_door":
		g.box(0.92, WALL_H, 0.22, c, {x = -1.04, y = WALL_H / 2, z = EDGE, vary = v})
		g.box(0.92, WALL_H, 0.22, c, {x = 1.04, y = WALL_H / 2, z = EDGE, vary = v})
		g.box(1.20, 0.65, 0.22, c, {y = WALL_H - 0.325, z = EDGE, vary = v})
		g.box(0.10, 2.20, 0.28, t, {x = -0.58, y = 1.10, z = EDGE})
		g.box(0.10, 2.20, 0.28, t, {x = 0.58, y = 1.10, z = EDGE})
		g.box(1.26, 0.12, 0.28, t, {y = 2.18, z = EDGE})
		g.box(G + 0.04, 0.14, 0.28, t, {y = WALL_H - 0.06, z = EDGE})
	elif piece == "wall_win":
		g.box(G, 1.05, 0.22, c, {y = 0.525, z = EDGE, vary = v})
		g.box(G, 0.65, 0.22, c, {y = WALL_H - 0.325, z = EDGE, vary = v})
		g.box(0.84, 1.15, 0.22, c, {x = -1.08, y = 1.60, z = EDGE, vary = v})
		g.box(0.84, 1.15, 0.22, c, {x = 1.08, y = 1.60, z = EDGE, vary = v})
		g.box(1.42, 0.10, 0.30, t, {y = 1.05, z = EDGE})
		g.box(1.42, 0.10, 0.30, t, {y = 2.15, z = EDGE})
		g.box(0.08, 1.10, 0.14, t, {y = 1.60, z = EDGE})
		g.box(G + 0.04, 0.14, 0.28, t, {y = WALL_H - 0.06, z = EDGE})
	elif piece == "corner":
		g.box(G, WALL_H, 0.22, c, {y = WALL_H / 2, z = EDGE, vary = v})
		g.box(0.22, WALL_H, G, c, {x = EDGE, y = WALL_H / 2, vary = v})
		g.box(0.32, WALL_H + 0.06, 0.32, t, {x = EDGE, y = WALL_H / 2, z = EDGE})
		g.box(G + 0.06, 0.14, 0.28, t, {y = WALL_H - 0.06, z = EDGE})
		g.box(0.28, 0.14, G + 0.06, t, {x = EDGE, y = WALL_H - 0.06})
	elif piece == "roof":
		g.box(G + 0.18, 0.22, G + 0.18, c, {y = 0.11, vary = v})
		g.box(G + 0.24, 0.10, 0.14, t, {y = 0.19, z = -G / 2 - 0.06})
		g.box(G + 0.24, 0.10, 0.14, t, {y = 0.19, z = G / 2 + 0.06})
		g.box(0.14, 0.10, G + 0.24, t, {x = -G / 2 - 0.06, y = 0.19})
		g.box(0.14, 0.10, G + 0.24, t, {x = G / 2 + 0.06, y = 0.19})
	elif piece == "stairs":
		var steps := 8
		var sh: float = WALL_H / steps
		var sd: float = G / steps
		for i in steps:
			var h: float = (i + 1) * sh
			var sz: float = G / 2 - (i + 0.5) * sd
			var thick: float = sh if i == 0 else 0.34
			g.box(G - 0.16, thick, sd + 0.04, c, {y = h - thick * 0.5, z = sz, vary = v})
			g.box(G - 0.12, 0.045, 0.07, t, {y = h, z = sz + sd * 0.42})
		var ang: float = atan2(WALL_H, G)
		g.box(0.14, 0.30, 3.9, t, {x = -G / 2 + 0.07, y = WALL_H / 2 + 0.15, rx = ang})
		g.box(0.14, 0.30, 3.9, t, {x = G / 2 - 0.07, y = WALL_H / 2 + 0.15, rx = ang})
	elif piece == "door":
		var iron: bool = md.id == "iron"
		g.box(1.12, 2.12, 0.10, 0x52606d if iron else 0x7b5230, {y = 1.06, z = EDGE})
	_meshes[key] = g.to_mesh()
	return _meshes[key]

func place_mesh(type: String) -> ArrayMesh:
	var key := "p_" + type
	if _meshes.has(key):
		return _meshes[key]
	var g := WorldGeo.new()
	match type:
		"workbench":
			var wood := 0x7d5532
			var dw := 0x56381e
			for p in [[-0.72, -0.34], [0.72, -0.34], [-0.72, 0.34], [0.72, 0.34]]:
				g.box(0.12, 0.86, 0.12, dw, {x = p[0], y = 0.43, z = p[1]})
			g.box(1.48, 0.08, 0.72, dw, {y = 0.24})
			g.box(1.72, 0.12, 0.92, wood, {y = 0.90, vary = 0.1})
			g.box(1.64, 0.48, 0.06, dw, {y = 1.18, z = -0.42})
			g.box(0.46, 0.24, 0.28, 0xb52b24, {x = -0.46, y = 1.08, z = -0.05})
			g.box(0.32, 0.14, 0.18, 0x7d8790, {x = 0.48, y = 1.03, z = 0.08})
			g.box(0.38, 0.04, 0.05, wood, {x = 0.04, y = 0.98, z = 0.14, ry = 0.35})
		"campfire":
			for i in 8:
				var a: float = float(i) / 8.0 * TAU
				g.sphere(0.18, 5, 3, 0x77746d, {x = cos(a) * 0.55, y = 0.11, z = sin(a) * 0.55, vary = 0.2, jit = 0.1, seed = i})
			for i in 4:
				g.cyl(0.06, 0.07, 0.85, 6, 0x5c3c22, {y = 0.14, rx = PI / 2 - 0.35, ry = float(i) / 4.0 * PI})
			g.cyl(0.0, 0.28, 0.55, 6, 0xff7722, {y = 0.32})
		"wall":
			for i in range(-3, 4):
				var h: float = 1.22 + float((i * 7) % 3) * 0.06
				g.cyl(0.15, 0.17, h, 6, 0x6f4c2f, {x = i * 0.35, y = h / 2, vary = 0.15})
				g.cyl(0.0, 0.15, 0.24, 6, 0x7c5737, {x = i * 0.35, y = h + 0.12})
			g.box(2.6, 0.16, 0.12, 0x5a3b22, {y = 0.45, z = 0.16})
			g.box(2.6, 0.16, 0.12, 0x5a3b22, {y = 1.0, z = 0.16})
		"spikes":
			g.box(1.7, 0.14, 1.3, 0x5d3e24, {y = 0.07})
			for ix in range(-1, 2):
				for iz in range(-1, 2):
					g.cyl(0.0, 0.08, 0.78, 5, 0x86613e, {x = ix * 0.48, y = 0.42, z = iz * 0.38, rx = iz * 0.15, rz = -ix * 0.15})
		"torch_post":
			g.cyl(0.06, 0.09, 2.3, 6, 0x5b3d24, {y = 1.15})
			g.cyl(0.11, 0.07, 0.28, 6, 0x2e241c, {y = 2.35})
			g.cyl(0.0, 0.11, 0.32, 6, 0xffaa22, {y = 2.6})
		"turret":
			g.cyl(0.55, 0.7, 0.35, 8, 0x3b4249, {y = 0.18})
			g.cyl(0.14, 0.18, 0.7, 6, 0x4b535b, {y = 0.7})
			g.box(0.55, 0.38, 0.62, 0x59626b, {y = 1.12})
			g.box(0.12, 0.12, 1.0, 0x1b1f23, {y = 1.12, z = -0.7})
			g.box(0.3, 0.16, 0.34, 0xb23a2a, {y = 1.38, z = 0.1})
		"landmine":
			g.cyl(0.35, 0.37, 0.12, 10, 0x4b5320, {y = 0.06})
			g.cyl(0.12, 0.14, 0.06, 8, 0xb23a2a, {y = 0.15})
		"bed":
			g.box(1.12, 0.3, 2.1, 0x6b4423, {y = 0.15})
			g.box(1.04, 0.18, 1.95, 0xe9e4d8, {y = 0.39})
			g.box(0.95, 0.07, 1.2, 0xb94a48, {y = 0.5, z = 0.35})
			g.box(0.8, 0.14, 0.4, 0xf5f1e6, {y = 0.52, z = -0.72})
	_meshes[key] = g.to_mesh()
	return _meshes[key]

func _plc_rot_step() -> float:
	return PI / 2.0 if not free_move else PI / 6.0

func rotate_step() -> void:
	rot_step += 1

func set_active(b: bool) -> void:
	active = b
	_ghost.visible = b and valid

func current_piece() -> String:
	return str(ItemData.BUILD_PIECES[sel_piece].id)

func piece_cost() -> Dictionary:
	var pd: Dictionary = ItemData.BUILD_PIECES[sel_piece]
	var md: Dictionary = ItemData.BUILD_MATS[sel_mat]
	return {md.res: int(pd.cost) * 2}

func _snap_anchor(p: Vector3) -> Vector2:
	var best := Vector2.ZERO
	var bd := 7.0
	for s in list:
		if s.has("piece"):
			var d: float = Vector2(s.x - p.x, s.z - p.z).length()
			if d < bd:
				bd = d
				best = Vector2(s.x, s.z)
	return best

func _aim(cam: Camera3D, player: Node3D) -> Dictionary:
	var space := cam.get_world_3d().direct_space_state
	var o: Vector3 = cam.global_position
	var q := PhysicsRayQueryParameters3D.create(o, o + (-cam.global_transform.basis.z) * 9.5, 1)
	q.exclude = [player.get_rid()]
	return space.intersect_ray(q)

func update_ghost(cam: Camera3D, player: Node3D) -> void:
	if not active:
		_ghost.visible = false
		return
	var hit := _aim(cam, player)
	if hit.is_empty():
		valid = false
		_ghost.visible = false
		ghost_info = "وجّه نحو سطح"
		return
	var p: Vector3 = hit.position
	var n: Vector3 = hit.normal
	var s: Variant = (hit.collider as Node).get_meta("struct") if hit.collider is Node and (hit.collider as Node).has_meta("struct") else null
	var yaw: float
	var pos := p
	var mesh: ArrayMesh
	var type_key := ""
	if sel_place != "":
		var ry: float = player.get("_yaw") + PI
		yaw = (roundf(ry / (PI / 4.0)) * (PI / 4.0) + float(rot_step) * (PI / 4.0)) if not free_move else ry
		mesh = place_mesh(sel_place)
		type_key = sel_place
		valid = n.y > 0.6 and inv.has(sel_place, 1)
		ghost_info = "%s — %s" % [ItemData.item_name(sel_place), "جاهز" if valid else ("غير متوفر" if not inv.has(sel_place, 1) else "سطح غير مستوٍ")]
	else:
		var piece := current_piece()
		var step := _plc_rot_step()
		yaw = float(rot_step) * step
		var xz := Vector2(p.x, p.z)
		var y: float = p.y
		if not free_move:
			var anchor: Vector2
			if s is Dictionary and s.has("piece"):
				anchor = Vector2(s.x, s.z)
				var off := Vector2.ZERO
				if n.y < 0.7 and piece in ["foundation", "roof"]:
					off = Vector2(roundf(n.x) * GRID, 0) if absf(n.x) > absf(n.z) else Vector2(0, roundf(n.z) * GRID)
				xz = anchor + off
				y = _stack_y(s, piece, p.y)
			else:
				anchor = _snap_anchor(p)
				xz = anchor + ((xz - anchor) / GRID).round() * GRID
		pos = Vector3(xz.x, y, xz.y)
		mesh = piece_mesh(piece, sel_mat)
		type_key = piece + str(sel_mat)
		var cost := piece_cost()
		var afford := inv.can_afford(cost)
		var wet: bool = terrain.get_height(pos.x, pos.z) < WorldTerrain.WATER + 0.1 and (not (s is Dictionary))
		valid = afford and not wet and not _dup(piece, pos, yaw)
		var cs := ""
		for k in cost:
			cs += "%s%d " % [ItemData.item_icon(k), cost[k]]
		ghost_info = "%s — %s" % [ItemData.piece_def(piece).name, ("التكلفة " + cs) if afford else ("ينقصك " + cs)]
	_tgt = {"pos": pos, "rot": yaw}
	if _ghost_key != type_key:
		_ghost.mesh = mesh
		_ghost_key = type_key
	_ghost.material_override = _ghost_mat_ok if valid else _ghost_mat_bad
	_ghost.global_transform = Transform3D(Basis(Vector3.UP, yaw), pos)
	_ghost.visible = true

func _stack_y(s: Dictionary, piece: String, hit_y: float) -> float:
	var sp: String = s.piece
	var base: float = s.y
	if sp == "foundation":
		if piece == "foundation":
			return base
		if piece == "roof":
			return base + FOUND_H + WALL_H
		return base + FOUND_H
	if sp == "roof":
		return base if piece == "roof" else base + ROOF_H
	if sp == "stairs":
		return base + WALL_H
	if piece == "roof":
		return base + WALL_H
	if piece == "foundation":
		return base + WALL_H
	return base

func _dup(piece: String, pos: Vector3, yaw: float) -> bool:
	for s in list:
		if s.has("piece") and s.piece == piece and absf(s.x - pos.x) < 0.1 and absf(s.z - pos.z) < 0.1 and absf(s.y - pos.y) < 0.1 and absf(wrapf(s.rot - yaw, -PI, PI)) < 0.1:
			return true
	return false

func try_place() -> Dictionary:
	if not active or not valid:
		return {"ok": false, "msg": "لا يمكن البناء هنا"}
	var pos: Vector3 = _tgt.pos
	var rot: float = _tgt.rot
	if sel_place != "":
		if not inv.remove(sel_place, 1):
			return {"ok": false, "msg": "لا تملك هذا العنصر"}
		add_struct({"type": sel_place, "x": pos.x, "y": pos.y, "z": pos.z, "rot": rot})
		return {"ok": true, "msg": "تم وضع " + ItemData.item_name(sel_place)}
	var cost := piece_cost()
	if not inv.pay(cost):
		return {"ok": false, "msg": "الموارد لا تكفي"}
	add_struct({"piece": current_piece(), "mat": sel_mat, "x": pos.x, "y": pos.y, "z": pos.z, "rot": rot})
	return {"ok": true, "msg": "تم البناء"}

func add_struct(d: Dictionary) -> Dictionary:
	var root := StaticBody3D.new()
	root.collision_layer = 1
	var s := d.duplicate()
	var mi := MeshInstance3D.new()
	if s.has("piece"):
		mi.mesh = piece_mesh(s.piece, int(s.mat))
		mi.material_override = _mat_for(int(s.mat))
		if s.piece == "door":
			mi.visible = false
	else:
		mi.mesh = place_mesh(s.type)
		mi.material_override = WorldGeo.vc_material(0.85)
	root.add_child(mi)
	root.transform = Transform3D(Basis(Vector3.UP, s.rot), Vector3(s.x, s.y, s.z))
	root.set_meta("struct", s)
	add_child(root)
	s["node"] = root
	_colliders(root, s)
	if s.has("piece") and s.piece == "door":
		var dr := WorldDoor.new()
		root.add_child(dr)
		dr.setup(1.12, 2.12, int(s.mat) == 2)
		dr.position = Vector3(0, 0, EDGE)
		dr.struct_ref = s
		s["door"] = dr
	if s.has("type"):
		if s.type == "campfire" or s.type == "torch_post":
			var l := OmniLight3D.new()
			l.light_color = Color(1.0, 0.68, 0.3)
			l.omni_range = 16.0 if s.type == "campfire" else 13.0
			l.light_energy = 2.2
			l.position = Vector3(0, 0.85 if s.type == "campfire" else 2.7, 0)
			root.add_child(l)
			s["light"] = l
	list.append(s)
	return s

func _box(root: Node3D, lx: float, lz: float, hx: float, hz: float, y0: float, y1: float) -> void:
	var cs := CollisionShape3D.new()
	var bs := BoxShape3D.new()
	bs.size = Vector3(hx * 2.0, y1 - y0, hz * 2.0)
	cs.shape = bs
	cs.position = Vector3(lx, (y0 + y1) * 0.5, lz)
	root.add_child(cs)

func _colliders(root: StaticBody3D, s: Dictionary) -> void:
	var G := GRID
	if s.has("piece"):
		match s.piece:
			"foundation":
				_box(root, 0, 0, G / 2, G / 2, -0.2, FOUND_H)
			"roof":
				_box(root, 0, 0, G / 2 + 0.08, G / 2 + 0.08, -0.04, ROOF_H)
			"wall_full":
				_box(root, 0, EDGE, G / 2, 0.18, -0.15, WALL_H)
			"wall_win":
				_box(root, 0, EDGE, G / 2, 0.18, -0.15, 1.05)
				_box(root, 0, EDGE, G / 2, 0.18, 2.12, WALL_H)
				_box(root, -1.08, EDGE, 0.42, 0.18, 1.02, 2.14)
				_box(root, 1.08, EDGE, 0.42, 0.18, 1.02, 2.14)
			"wall_door":
				_box(root, -1.04, EDGE, 0.46, 0.18, -0.15, WALL_H)
				_box(root, 1.04, EDGE, 0.46, 0.18, -0.15, WALL_H)
				_box(root, 0, EDGE, 0.62, 0.18, 2.16, WALL_H)
			"corner":
				_box(root, 0, EDGE, G / 2, 0.18, -0.15, WALL_H)
				_box(root, EDGE, 0, 0.18, G / 2, -0.15, WALL_H)
			"stairs":
				var len_v: float = Vector2(G, WALL_H).length()
				var cs := CollisionShape3D.new()
				var bs := BoxShape3D.new()
				bs.size = Vector3(G - 0.1, 0.3, len_v)
				cs.shape = bs
				var dirv := Vector3(0, WALL_H, -G).normalized()
				var bx := Vector3.RIGHT
				var by := dirv.cross(bx).normalized()
				cs.transform = Transform3D(Basis(bx, by, dirv), Vector3(0, WALL_H * 0.5 - 0.15, 0))
				root.add_child(cs)
	else:
		match s.type:
			"workbench":
				_box(root, 0, 0, 0.9, 0.5, -0.1, 0.96)
			"wall":
				_box(root, 0, 0, 1.35, 0.28, -0.1, 1.36)
			"campfire":
				_box(root, 0, 0, 0.5, 0.5, -0.1, 0.45)
			"torch_post":
				_box(root, 0, 0, 0.2, 0.2, -0.1, 2.45)
			"turret":
				_box(root, 0, 0, 0.5, 0.5, -0.1, 1.25)
			"bed":
				_box(root, 0, 0, 0.56, 1.05, -0.1, 0.55)

func remove_struct(s: Dictionary) -> void:
	if is_instance_valid(s.get("node")):
		(s.node as Node).queue_free()
	list.erase(s)

func dismantle(cam: Camera3D, player: Node3D, move_it: bool = false) -> String:
	var hit := _aim(cam, player)
	if hit.is_empty():
		return "لا شيء أمامك"
	var col: Object = hit.collider
	var s: Variant = null
	if col is Node and (col as Node).has_meta("struct"):
		s = (col as Node).get_meta("struct")
	elif col is Node and (col as Node).has_meta("door"):
		var dr = (col as Node).get_meta("door")
		s = dr.struct_ref
	if not (s is Dictionary):
		return "وجّه نحو قطعة بناء"
	if s.has("piece"):
		var pd: Dictionary = ItemData.piece_def(s.piece)
		var md: Dictionary = ItemData.BUILD_MATS[int(s.mat)]
		inv.add(md.res, int(pd.cost) * 2)
		if move_it:
			for i in ItemData.BUILD_PIECES.size():
				if ItemData.BUILD_PIECES[i].id == s.piece:
					sel_piece = i
			sel_mat = int(s.mat)
			sel_place = ""
			rot_step = int(roundf(float(s.rot) / _plc_rot_step()))
	else:
		inv.add(s.type, 1)
		if move_it:
			sel_place = s.type
	remove_struct(s)
	return "تم النقل — ضعها في مكان جديد" if move_it else "تم التفكيك واسترجاع الموارد"

func near_workbench(pos: Vector3) -> bool:
	for s in list:
		if s.has("type") and s.type == "workbench" and pos.distance_to(Vector3(s.x, s.y, s.z)) < 5.5:
			return true
	return false

func nearest_bed(pos: Vector3, r: float) -> Variant:
	for s in list:
		if s.has("type") and s.type == "bed" and pos.distance_to(Vector3(s.x, s.y, s.z)) < r:
			return s
	return null

func door_of(col: Object) -> WorldDoor:
	if col is Node and (col as Node).has_meta("door"):
		return (col as Node).get_meta("door")
	return null

func tick(dt: float, zombies: Array) -> void:
	for s in list.duplicate():
		if not s.has("type"):
			continue
		var pos := Vector3(s.x, s.y, s.z)
		match s.type:
			"campfire", "torch_post":
				if s.has("light") and is_instance_valid(s.light):
					(s.light as OmniLight3D).light_energy = 2.0 + sin(Time.get_ticks_msec() * 0.011 + pos.x) * 0.35
			"landmine":
				for z in zombies:
					if is_instance_valid(z) and not z._dead and z.global_position.distance_to(pos) < 1.3:
						game.world.explode_at(pos + Vector3(0, 0.3, 0), 7.5, 300.0, 170.0)
						remove_struct(s)
						break
			"spikes":
				s["t"] = float(s.get("t", 0.0)) - dt
				if s.t <= 0.0:
					for z in zombies:
						if is_instance_valid(z) and not z._dead and z.global_position.distance_to(pos) < 1.1:
							z.call("take_damage", 9.0, false, Vector3.ZERO, z.global_position + Vector3(0, 0.2, 0))
							s.t = 0.5
			"turret":
				s["t"] = float(s.get("t", 0.0)) - dt
				if s.t > 0.0:
					continue
				var muzzle: Vector3 = pos + Vector3(0, 1.2, 0)
				var best: Node3D = null
				var bd := 24.0
				for z in zombies:
					if not is_instance_valid(z) or z._dead:
						continue
					var d: float = z.global_position.distance_to(muzzle)
					if d < bd:
						var q := PhysicsRayQueryParameters3D.create(muzzle, z.global_position + Vector3(0, 1.0, 0), 1)
						var h: Dictionary = get_world_3d().direct_space_state.intersect_ray(q)
						if h.is_empty() or (h.collider is Node and (h.collider as Node).get_meta("is_zombie", false)):
							bd = d
							best = z
				if best != null:
					var tp: Vector3 = best.global_position + Vector3(0, 1.0, 0)
					var dd: Vector3 = tp - muzzle
					(s.node as Node3D).rotation.y = atan2(dd.x, dd.z) + PI
					best.call("take_damage", 15.0, false, dd.normalized() * 0.5, tp)
					game.world.spawn_tracer(muzzle, tp, Color(1.0, 0.85, 0.3))
					s.t = 0.28
				else:
					s.t = 0.15

func save_list() -> Array:
	var out := []
	for s in list:
		var d := {"x": s.x, "y": s.y, "z": s.z, "r": s.rot}
		if s.has("piece"):
			d["p"] = s.piece
			d["m"] = s.mat
		else:
			d["t"] = s.type
		out.append(d)
	return out

func load_list(arr: Variant) -> void:
	for s in list.duplicate():
		remove_struct(s)
	if arr is Array:
		for d in arr:
			if d is Dictionary and d.has("x"):
				if d.has("p"):
					add_struct({"piece": str(d.p), "mat": int(d.get("m", 0)), "x": float(d.x), "y": float(d.y), "z": float(d.z), "rot": float(d.r)})
				elif d.has("t"):
					add_struct({"type": str(d.t), "x": float(d.x), "y": float(d.y), "z": float(d.z), "rot": float(d.r)})
