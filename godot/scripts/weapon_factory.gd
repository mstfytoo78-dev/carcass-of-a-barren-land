extends RefCounted
class_name WeaponFactory

# Exact 3D Weapon Factory for Zombie Dayjur 2.0 (Godot 4 + Jolt Physics)
# Aligns all 7 real GLB weapon models to weapon frame (-Z barrel/blade forward, +Y up, grip at origin)
# matching js/glb.js millimeter measurements, handles skinned M4A1/AKM bind-pose extraction,
# and builds detailed procedural 3D models for Shotgun, Flare Gun, Bat, Hammer, Spear & Bow.

static var _scene_cache: Dictionary = {}
static var _raw_mesh_cache: Dictionary = {}
static var _mat_cache: Dictionary = {}

static func _glb_configs() -> Dictionary:
	return {
		"axe": {
			"path": "res://assets/models/camping-hatchet.glb",
			"rot": Vector3(0.0, PI, 0.0),
			"scale": 0.365,
			"pos": Vector3(0.0, 0.085, -0.028),
			"skinned_raw": false,
		},
		"pistol": {
			"path": "res://assets/models/colt-handgun.glb",
			"rot": Vector3(0.0, PI * 0.5, 0.0),
			"scale": 0.92,
			"pos": Vector3(0.0, -0.065, -0.049),
			"skinned_raw": false,
		},
		"m4": {
			"path": "res://assets/models/m4a1.glb",
			"rot": Vector3(0.0, PI * 0.5, 0.0),
			"scale": 0.0074,
			"pos": Vector3(0.0, 0.010, -0.106),
			"skinned_raw": true,
		},
		"rifle": {
			"path": "res://assets/models/akm.glb",
			"rot": Vector3(0.0, PI * 0.5, 0.0),
			"scale": 0.00425,
			"pos": Vector3(0.0, -0.009, -0.119),
			"skinned_raw": true,
		},
		"sniper": {
			"path": "res://assets/models/sniper.glb",
			"rot": Vector3(0.0, PI * 0.5, 0.0),
			"scale": 0.145,
			"pos": Vector3(0.0, -0.015, 0.045),
			"skinned_raw": false,
		},
		"m60": {
			"path": "res://assets/models/pkm.glb",
			"rot": Vector3(0.0, PI, 0.0),
			"scale": 0.92,
			"pos": Vector3(0.0, 0.042, -0.175),
			"skinned_raw": false,
		},
		"machete": {
			"path": "res://assets/models/cleaver.glb",
			"rot": Vector3(2.246594833087647, -1.5707866713483598, 0.0),
			"scale": 0.08,
			"pos": Vector3(0.0, 0.083, -0.025),
			"skinned_raw": false,
		},
	}

static func get_sockets(wep_id: String) -> Dictionary:
	# Exact grip, forend, muzzle & mag coordinates in aligned weapon local space (-Z forward, +Y up)
	match wep_id:
		"m4":
			return {
				"grip_r": Vector3(0.0, -0.040, 0.030),
				"palm_r": Vector3(-0.7, 0.0, -0.7).normalized(),
				"grip_l": Vector3(0.0, 0.005, -0.320),
				"palm_l": Vector3(0.65, 0.75, 0.0).normalized(),
				"muzzle": Vector3(0.0, 0.065, -0.617),
				"mag": Vector3(0.0, -0.150, -0.180),
			}
		"rifle":
			return {
				"grip_r": Vector3(0.0, -0.048, 0.050),
				"palm_r": Vector3(-0.7, 0.0, -0.7).normalized(),
				"grip_l": Vector3(0.0, 0.015, -0.340),
				"palm_l": Vector3(0.65, 0.75, 0.0).normalized(),
				"muzzle": Vector3(0.0, 0.060, -0.600),
				"mag": Vector3(0.0, -0.165, -0.165),
			}
		"sniper":
			return {
				"grip_r": Vector3(0.0, -0.038, 0.025),
				"palm_r": Vector3(-0.7, 0.0, -0.7).normalized(),
				"grip_l": Vector3(0.0, 0.000, -0.300),
				"palm_l": Vector3(0.65, 0.75, 0.0).normalized(),
				"muzzle": Vector3(0.0, 0.045, -0.725),
				"mag": Vector3(0.0, -0.115, -0.140),
				"carry_grip_r": Vector3(0.0, -0.030, 0.160),
			}
		"m60":
			return {
				"grip_r": Vector3(0.0, -0.038, 0.025),
				"palm_r": Vector3(-0.7, 0.0, -0.7).normalized(),
				"grip_l": Vector3(0.0, 0.018, -0.380),
				"palm_l": Vector3(0.65, 0.75, 0.0).normalized(),
				"muzzle": Vector3(0.0, 0.100, -0.735),
				"mag": Vector3(0.0, -0.145, -0.220),
			}
		"shotgun":
			return {
				"grip_r": Vector3(0.0, -0.038, 0.045),
				"palm_r": Vector3(-0.7, 0.0, -0.7).normalized(),
				"grip_l": Vector3(0.0, -0.005, -0.300),
				"palm_l": Vector3(0.65, 0.75, 0.0).normalized(),
				"muzzle": Vector3(0.0, 0.040, -0.660),
				"mag": Vector3(0.0, -0.060, -0.180),
			}
		"pistol", "flare_gun":
			return {
				"grip_r": Vector3(0.0, -0.035, 0.015),
				"palm_r": Vector3(-0.75, 0.0, -0.65).normalized(),
				"grip_l": Vector3(0.0, -0.035, 0.015),
				"palm_l": Vector3(0.75, 0.0, -0.65).normalized(),
				"muzzle": Vector3(0.0, 0.088, -0.247),
				"mag": Vector3(0.0, -0.100, 0.015),
			}
		"axe":
			return {
				"grip_r": Vector3(0.0, -0.110, 0.0),
				"palm_r": Vector3(-0.75, 0.0, -0.65).normalized(),
				"grip_l": Vector3(0.0, 0.060, 0.0),
				"palm_l": Vector3(0.75, 0.0, -0.65).normalized(),
				"muzzle": Vector3(0.0, 0.340, -0.140),
				"mag": Vector3(0.0, 0.050, 0.0),
			}
		"machete":
			return {
				"grip_r": Vector3(0.0, -0.040, 0.010),
				"palm_r": Vector3(-0.75, 0.0, -0.65).normalized(),
				"grip_l": Vector3(0.0, 0.050, 0.0),
				"palm_l": Vector3(0.75, 0.0, -0.65).normalized(),
				"muzzle": Vector3(0.0, 0.240, -0.080),
				"mag": Vector3(0.0, 0.040, 0.0),
			}
		"bat", "hammer":
			return {
				"grip_r": Vector3(0.0, -0.060, 0.0),
				"palm_r": Vector3(-0.75, 0.0, -0.65).normalized(),
				"grip_l": Vector3(0.0, 0.060, 0.0),
				"palm_l": Vector3(0.75, 0.0, -0.65).normalized(),
				"muzzle": Vector3(0.0, 0.420, -0.060),
				"mag": Vector3(0.0, 0.050, 0.0),
			}
		"spear":
			return {
				"grip_r": Vector3(0.0, -0.120, 0.0),
				"palm_r": Vector3(-0.75, 0.0, -0.65).normalized(),
				"grip_l": Vector3(0.0, 0.240, 0.0),
				"palm_l": Vector3(0.75, 0.0, -0.65).normalized(),
				"muzzle": Vector3(0.0, 0.920, 0.0),
				"mag": Vector3(0.0, 0.100, 0.0),
			}
		"bow":
			return {
				"grip_l": Vector3(0.0, 0.0, 0.0),
				"palm_l": Vector3(0.85, 0.0, -0.52).normalized(),
				"grip_r": Vector3(0.0, 0.01, 0.22),
				"palm_r": Vector3(-0.85, 0.0, -0.52).normalized(),
				"muzzle": Vector3(0.0, 0.01, -0.44),
				"mag": Vector3(0.0, 0.0, 0.0),
			}
		_:
			return {
				"grip_r": Vector3.ZERO,
				"palm_r": Vector3(-0.7, 0.0, -0.7).normalized(),
				"grip_l": Vector3.ZERO,
				"palm_l": Vector3(0.7, 0.0, -0.7).normalized(),
				"muzzle": Vector3(0.0, 0.0, -0.45),
				"mag": Vector3.ZERO,
			}

static func create_weapon_visual(wep_id: String, cast_shadows: bool = true) -> Node3D:
	var root := Node3D.new()
	root.name = "Wep_" + wep_id
	if wep_id == "hands":
		return root

	var cfgs: Dictionary = _glb_configs()
	if cfgs.has(wep_id):
		var built: Node3D = _build_glb_weapon(wep_id, cfgs[wep_id], cast_shadows)
		if built != null:
			root.add_child(built)
			_split_parts(root, wep_id, built)
			_add_props(root, wep_id, cast_shadows)
			return root

	var proc: Node3D = _build_procedural_weapon(wep_id, cast_shadows)
	MeshMerge.merge(proc)
	root.add_child(proc)
	for pname in ["Pump", "Break", "Arrow"]:
		var n: Node = proc.get_node_or_null(pname)
		if n != null:
			_parts(root)[pname] = n
	_add_props(root, wep_id, cast_shadows)
	return root

# The pieces a reload moves, keyed by name.
static func _parts(root: Node3D) -> Dictionary:
	if not root.has_meta("parts"):
		root.set_meta("parts", {})
	return root.get_meta("parts")

# Lifts the magazine, bolt and feed cover out of a model so they can move alone.
static func _split_parts(root: Node3D, wep_id: String, align: Node3D) -> void:
	if wep_id != "m4" and wep_id != "rifle" and wep_id != "m60":
		return
	var meshes: Array = align.find_children("*", "MeshInstance3D", true, false)
	var picked := {}
	for i in meshes.size():
		var mi: MeshInstance3D = meshes[i]
		var xf: Transform3D = mi.transform
		var up: Node = mi.get_parent()
		while up != root:
			xf = (up as Node3D).transform * xf
			up = up.get_parent()
		var box: AABB = xf * mi.mesh.get_aabb()
		var mid: Vector3 = box.get_center()
		var part := ""
		match wep_id:
			"m4":
				if i == 2:
					part = "Mag"
			"rifle":
				if i == 2 or i == 5:
					part = "Mag"
				elif i == 7:
					part = "Bolt"
			"m60":
				# Box and belt share one slab under the feed tray.
				if box.position.z > -0.19 and box.end.z < -0.09:
					part = "Mag"
				elif box.position.y >= 0.075 and box.position.z >= -0.215 and absf(mid.x) < 0.02:
					part = "Cover"
				elif mid.x > 0.03 and mid.y > 0.05 and mid.y < 0.08 and mid.z > -0.09 and mid.z < -0.05:
					part = "Bolt"
		if part != "":
			picked[mi] = [part, xf]
	for mi in picked:
		var pname: String = picked[mi][0]
		var holder: Node3D = _parts(root).get(pname)
		if holder == null:
			holder = Node3D.new()
			holder.name = pname
			root.add_child(holder)
			_parts(root)[pname] = holder
		mi.get_parent().remove_child(mi)
		mi.owner = null
		holder.add_child(mi)
		mi.transform = picked[mi][1]

# Things only seen while reloading: a fresh magazine or round in the hand.
static func _add_props(root: Node3D, wep_id: String, sh: bool) -> void:
	if wep_id != "pistol" and wep_id != "sniper" and wep_id != "shotgun" and wep_id != "flare_gun":
		return
	var holder := Node3D.new()
	holder.name = "Mag"
	holder.set_meta("prop", true)
	holder.visible = false
	root.add_child(holder)
	var dark := _mk_mat("dark_metal", Color(0.14, 0.15, 0.17), 0.42, 0.62)
	var brass := _mk_mat("shell_brass", Color(0.86, 0.66, 0.22), 0.32, 0.8)
	var at: Vector3 = ReloadAnim.hold_point(wep_id)
	match wep_id:
		"pistol":
			_add_box(holder, Vector3(0.024, 0.11, 0.038), at + Vector3(0.0, 0.03, -0.01), dark, Vector3(16, 0, 0), sh)
			_add_box(holder, Vector3(0.028, 0.014, 0.048), at + Vector3(0.0, -0.025, 0.006), dark, Vector3(16, 0, 0), sh)
		"sniper":
			_add_box(holder, Vector3(0.032, 0.085, 0.085), at, dark, Vector3.ZERO, sh)
		"shotgun":
			var red := _mk_mat("shell_red", Color(0.75, 0.07, 0.05), 0.5, 0.1)
			_add_cyl(holder, 0.013, 0.013, 0.055, at, red, Vector3(90, 0, 0), sh)
			_add_cyl(holder, 0.014, 0.014, 0.014, at + Vector3(0.0, 0.0, 0.033), brass, Vector3(90, 0, 0), sh)
		"flare_gun":
			var orange := _mk_mat("flare_orange", Color(0.95, 0.34, 0.06), 0.42, 0.15)
			_add_cyl(holder, 0.019, 0.019, 0.055, at, orange, Vector3(90, 0, 0), sh)
			_add_cyl(holder, 0.021, 0.021, 0.014, at + Vector3(0.0, 0.0, 0.033), brass, Vector3(90, 0, 0), sh)
	_parts(root)["Mag"] = holder

static func _enhance_material(mat: Material) -> Material:
	if mat == null or not (mat is StandardMaterial3D):
		return mat
	var sm := mat as StandardMaterial3D
	if sm.albedo_texture != null:
		return sm
	var c: Color = sm.albedo_color
	var lum: float = c.r * 0.3 + c.g * 0.59 + c.b * 0.11
	var chroma: float = maxf(c.r, maxf(c.g, c.b)) - minf(c.r, minf(c.g, c.b))
	var mname: String = sm.resource_name.to_lower()
	var dup := sm.duplicate() as StandardMaterial3D
	if mname.contains("glass"):
		dup.albedo_color = Color(0.14, 0.34, 0.52)
		dup.roughness = 0.12
		dup.metallic = 0.85
	elif mname.contains("copper") or mname.contains("brass"):
		dup.roughness = 0.32
		dup.metallic = 0.78
		dup.albedo_color = Color(minf(1.0, c.r * 1.9 + 0.14), minf(1.0, c.g * 1.8 + 0.10), minf(1.0, c.b * 1.3 + 0.04))
	elif mname.contains("wood") or (c.r > c.b + 0.03 and c.r > c.g + 0.01):
		dup.roughness = minf(dup.roughness, 0.58)
		dup.metallic = maxf(dup.metallic, 0.06)
		dup.albedo_color = Color(minf(1.0, c.r * 1.8 + 0.07), minf(1.0, c.g * 1.9 + 0.05), minf(1.0, c.b * 1.4 + 0.02))
	elif mname.contains("green") or (c.g > c.r + 0.01 and c.g > c.b + 0.01):
		dup.roughness = minf(dup.roughness, 0.54)
		dup.metallic = maxf(dup.metallic, 0.20)
		dup.albedo_color = Color(minf(1.0, c.r * 1.8 + 0.04), minf(1.0, c.g * 1.8 + 0.07), minf(1.0, c.b * 1.6 + 0.03))
	elif chroma < 0.03 and lum < 0.28:
		dup.roughness = minf(dup.roughness, 0.44)
		dup.metallic = maxf(dup.metallic, 0.48)
		dup.albedo_color = Color(minf(1.0, c.r * 1.8 + 0.07), minf(1.0, c.g * 1.8 + 0.075), minf(1.0, c.b * 1.8 + 0.085))
	return dup

static func _load_scene_cached(path: String) -> PackedScene:
	if _scene_cache.has(path):
		return _scene_cache[path] as PackedScene
	if not ResourceLoader.exists(path):
		return null
	var res: Resource = ResourceLoader.load(path)
	if res is PackedScene:
		_scene_cache[path] = res
		return res as PackedScene
	return null

static func _get_raw_meshes_cached(wep_id: String, path: String) -> Array[Dictionary]:
	if _raw_mesh_cache.has(wep_id):
		return _raw_mesh_cache[wep_id]
	var entries: Array[Dictionary] = []
	var scene: PackedScene = _load_scene_cached(path)
	if scene == null:
		return entries
	var tmp: Node = scene.instantiate()
	var stack: Array[Node] = [tmp]
	while not stack.is_empty():
		var cur: Node = stack.pop_back()
		if cur is MeshInstance3D:
			var smi := cur as MeshInstance3D
			if smi.mesh != null:
				var mats: Array[Material] = []
				var scount: int = smi.mesh.get_surface_count()
				for s in range(scount):
					var m: Material = smi.get_active_material(s)
					if m == null:
						m = smi.mesh.surface_get_material(s)
					mats.append(_enhance_material(m))
				entries.append({"mesh": smi.mesh, "mats": mats})
		for ch in cur.get_children():
			stack.append(ch)
	tmp.free()
	_raw_mesh_cache[wep_id] = entries
	return entries

static func _build_glb_weapon(wep_id: String, cfg: Dictionary, cast_shadows: bool) -> Node3D:
	var path: String = str(cfg["path"])
	var align := Node3D.new()
	align.name = "Align_" + wep_id
	align.rotation_order = EULER_ORDER_XYZ
	align.rotation = cfg["rot"] as Vector3
	var sc: float = float(cfg["scale"])
	align.scale = Vector3(sc, sc, sc)
	align.position = cfg["pos"] as Vector3

	var shadow_mode: GeometryInstance3D.ShadowCastingSetting = GeometryInstance3D.SHADOW_CASTING_SETTING_ON if cast_shadows else GeometryInstance3D.SHADOW_CASTING_SETTING_OFF

	if bool(cfg["skinned_raw"]):
		var entries: Array[Dictionary] = _get_raw_meshes_cached(wep_id, path)
		if entries.is_empty():
			align.free()
			return null
		for entry in entries:
			var mi := MeshInstance3D.new()
			mi.mesh = entry["mesh"] as Mesh
			mi.cast_shadow = shadow_mode
			var mats: Array[Material] = entry["mats"]
			for s in range(mats.size()):
				if mats[s] != null:
					mi.set_surface_override_material(s, mats[s])
			align.add_child(mi)
		return align

	var scene: PackedScene = _load_scene_cached(path)
	if scene == null:
		align.free()
		return null
	var inst: Node = scene.instantiate()
	if not (inst is Node3D):
		inst.free()
		align.free()
		return null
	align.add_child(inst)

	# Enhance dark materials & configure shadows across the hierarchy
	var stack: Array[Node] = [inst]
	while not stack.is_empty():
		var cur: Node = stack.pop_back()
		if cur is MeshInstance3D:
			var mi := cur as MeshInstance3D
			mi.cast_shadow = shadow_mode
			if mi.mesh != null:
				for s in range(mi.mesh.get_surface_count()):
					var m: Material = mi.get_active_material(s)
					if m == null:
						m = mi.mesh.surface_get_material(s)
					var enh: Material = _enhance_material(m)
					if enh != null and enh != m:
						mi.set_surface_override_material(s, enh)
		for ch in cur.get_children():
			stack.append(ch)
	return align

static func _mk_mat(key: String, col: Color, rough: float = 0.65, metal: float = 0.25) -> StandardMaterial3D:
	if _mat_cache.has(key):
		return _mat_cache[key] as StandardMaterial3D
	var m := StandardMaterial3D.new()
	m.albedo_color = col
	m.roughness = rough
	m.metallic = metal
	_mat_cache[key] = m
	return m

static func _add_box(parent: Node3D, sz: Vector3, pos: Vector3, mat: Material, rot_deg: Vector3 = Vector3.ZERO, shadows: bool = true) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var bm := BoxMesh.new()
	bm.size = sz
	mi.mesh = bm
	mi.material_override = mat
	mi.position = pos
	mi.rotation_degrees = rot_deg
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON if shadows else GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	parent.add_child(mi)
	return mi

static func _add_cyl(parent: Node3D, r_top: float, r_bot: float, h: float, pos: Vector3, mat: Material, rot_deg: Vector3 = Vector3.ZERO, shadows: bool = true) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var cm := CylinderMesh.new()
	cm.top_radius = r_top
	cm.bottom_radius = r_bot
	cm.height = h
	cm.radial_segments = 10
	mi.mesh = cm
	mi.material_override = mat
	mi.position = pos
	mi.rotation_degrees = rot_deg
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON if shadows else GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	parent.add_child(mi)
	return mi

static func _sub_part(parent: Node3D, pname: String) -> Node3D:
	var n := Node3D.new()
	n.name = pname
	parent.add_child(n)
	return n

static func _build_procedural_weapon(wep_id: String, sh: bool) -> Node3D:
	var g := Node3D.new()
	var steel := _mk_mat("steel", Color(0.22, 0.24, 0.27), 0.36, 0.72)
	var dark_metal := _mk_mat("dark_metal", Color(0.14, 0.15, 0.17), 0.42, 0.62)
	var wood := _mk_mat("wood", Color(0.45, 0.27, 0.14), 0.72, 0.05)
	var wood_light := _mk_mat("wood_light", Color(0.64, 0.45, 0.25), 0.76, 0.04)
	var grip_blk := _mk_mat("grip_blk", Color(0.12, 0.13, 0.14), 0.86, 0.08)
	var blade_silver := _mk_mat("blade_silver", Color(0.76, 0.80, 0.85), 0.24, 0.88)
	var orange := _mk_mat("flare_orange", Color(0.95, 0.34, 0.06), 0.42, 0.15)
	var string_m := _mk_mat("bow_str", Color(0.86, 0.84, 0.78), 0.85, 0.0)

	match wep_id:
		"shotgun":
			# Pump-action combat shotgun (barrel toward -Z, grip at origin)
			_add_box(g, Vector3(0.056, 0.072, 0.24), Vector3(0.0, 0.025, -0.06), dark_metal, Vector3.ZERO, sh) # receiver
			_add_cyl(g, 0.017, 0.017, 0.56, Vector3(0.0, 0.046, -0.39), steel, Vector3(90, 0, 0), sh) # barrel
			_add_cyl(g, 0.015, 0.015, 0.46, Vector3(0.0, 0.016, -0.34), dark_metal, Vector3(90, 0, 0), sh) # tube mag
			_add_cyl(_sub_part(g, "Pump"), 0.024, 0.024, 0.18, Vector3(0.0, 0.012, -0.30), wood, Vector3(90, 0, 0), sh) # pump forend
			_add_box(g, Vector3(0.046, 0.095, 0.25), Vector3(0.0, -0.015, 0.18), wood, Vector3(-12, 0, 0), sh) # buttstock
			_add_box(g, Vector3(0.048, 0.105, 0.028), Vector3(0.0, -0.032, 0.30), grip_blk, Vector3(-12, 0, 0), sh) # buttpad
			_add_box(g, Vector3(0.038, 0.085, 0.044), Vector3(0.0, -0.045, 0.04), wood, Vector3(20, 0, 0), sh) # grip neck
			_add_box(g, Vector3(0.012, 0.018, 0.016), Vector3(0.0, 0.068, -0.64), blade_silver, Vector3.ZERO, sh) # front bead
		"flare_gun":
			var barrel := _sub_part(g, "Break")
			_add_box(barrel, Vector3(0.042, 0.054, 0.16), Vector3(0.0, 0.055, -0.07), orange, Vector3.ZERO, sh)
			_add_cyl(barrel, 0.024, 0.024, 0.18, Vector3(0.0, 0.068, -0.15), orange, Vector3(90, 0, 0), sh)
			_add_box(g, Vector3(0.038, 0.115, 0.046), Vector3(0.0, -0.025, 0.015), grip_blk, Vector3(16, 0, 0), sh)
			_add_box(g, Vector3(0.018, 0.026, 0.026), Vector3(0.0, 0.072, 0.015), dark_metal, Vector3(-25, 0, 0), sh)
		"bat":
			# Hardwood baseball bat along +Y (grip at origin)
			_add_cyl(g, 0.020, 0.026, 0.022, Vector3(0.0, -0.16, 0.0), grip_blk, Vector3.ZERO, sh) # knob
			_add_cyl(g, 0.018, 0.017, 0.24, Vector3(0.0, -0.04, 0.0), grip_blk, Vector3.ZERO, sh) # taped handle
			_add_cyl(g, 0.036, 0.019, 0.56, Vector3(0.0, 0.36, 0.0), wood_light, Vector3.ZERO, sh) # barrel
			_add_cyl(g, 0.028, 0.036, 0.04, Vector3(0.0, 0.66, 0.0), wood_light, Vector3.ZERO, sh) # tip
		"hammer":
			# Claw/framing hammer along +Y, striking face strictly FORWARD (-Z)
			_add_cyl(g, 0.017, 0.020, 0.42, Vector3(0.0, 0.08, 0.0), wood, Vector3.ZERO, sh)
			_add_cyl(g, 0.021, 0.021, 0.14, Vector3(0.0, -0.06, 0.0), grip_blk, Vector3.ZERO, sh)
			_add_box(g, Vector3(0.046, 0.048, 0.15), Vector3(0.0, 0.30, -0.02), steel, Vector3.ZERO, sh)
			_add_cyl(g, 0.024, 0.020, 0.045, Vector3(0.0, 0.30, -0.10), blade_silver, Vector3(90, 0, 0), sh) # front face
			_add_box(g, Vector3(0.038, 0.026, 0.065), Vector3(0.0, 0.29, 0.075), steel, Vector3(-28, 0, 0), sh) # rear claw
		"spear":
			# Tactical hunting spear along +Y, blade sharp edge on -Z/+Z
			_add_cyl(g, 0.018, 0.018, 1.50, Vector3(0.0, 0.16, 0.0), wood, Vector3.ZERO, sh)
			_add_cyl(g, 0.022, 0.022, 0.18, Vector3(0.0, -0.10, 0.0), grip_blk, Vector3.ZERO, sh)
			_add_cyl(g, 0.022, 0.022, 0.16, Vector3(0.0, 0.24, 0.0), grip_blk, Vector3.ZERO, sh)
			_add_cyl(g, 0.022, 0.022, 0.08, Vector3(0.0, 0.91, 0.0), dark_metal, Vector3.ZERO, sh)
			_add_box(g, Vector3(0.012, 0.24, 0.062), Vector3(0.0, 1.06, 0.0), blade_silver, Vector3.ZERO, sh)
		"bow":
			# Tactical recurve bow (riser at origin, arrow points -Z, string at +Z)
			_add_box(g, Vector3(0.032, 0.24, 0.045), Vector3(0.0, 0.0, 0.0), dark_metal, Vector3.ZERO, sh) # riser
			_add_box(g, Vector3(0.024, 0.42, 0.020), Vector3(0.0, 0.30, 0.09), wood, Vector3(24, 0, 0), sh) # upper limb
			_add_box(g, Vector3(0.024, 0.42, 0.020), Vector3(0.0, -0.30, 0.09), wood, Vector3(-24, 0, 0), sh) # lower limb
			_add_box(g, Vector3(0.020, 0.14, 0.016), Vector3(0.0, 0.54, 0.20), dark_metal, Vector3(38, 0, 0), sh) # upper tip
			_add_box(g, Vector3(0.020, 0.14, 0.016), Vector3(0.0, -0.54, 0.20), dark_metal, Vector3(-38, 0, 0), sh) # lower tip
			_add_cyl(g, 0.003, 0.003, 1.14, Vector3(0.0, 0.0, 0.23), string_m, Vector3.ZERO, sh) # string
			# Nocked arrow pointing straight forward (-Z)
			var arrow := _sub_part(g, "Arrow")
			_add_cyl(arrow, 0.005, 0.005, 0.68, Vector3(0.018, 0.012, -0.10), wood_light, Vector3(90, 0, 0), sh)
			_add_box(arrow, Vector3(0.006, 0.028, 0.065), Vector3(0.018, 0.012, -0.45), blade_silver, Vector3.ZERO, sh) # arrowhead
			_add_box(arrow, Vector3(0.004, 0.036, 0.075), Vector3(0.018, 0.012, 0.19), orange, Vector3.ZERO, sh) # fletching
		_:
			# Fallback firearm block (in case a GLB is ever absent)
			_add_box(g, Vector3(0.06, 0.10, 0.62), Vector3(0.0, 0.02, -0.22), steel, Vector3.ZERO, sh)
			_add_box(g, Vector3(0.04, 0.11, 0.05), Vector3(0.0, -0.05, 0.02), grip_blk, Vector3(16, 0, 0), sh)
	return g
