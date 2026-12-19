extends CharacterBody3D
class_name PlayerController

# True Jolt Physics CharacterBody3D Spec-Ops Controller
# 3rd-Person (SpringArm3D) + 1st-Person + Sniper Scope + 5 Real GLB Weapons + Bouncing Jolt Grenade + Quick Build!

var game = null

# Movement & Vitals
var max_hp: float = 100.0
var hp: float = 100.0
var move_input: Vector2 = Vector2.ZERO
var sprint_pressed: bool = false
var fire_held: bool = false
var crouching: bool = false
var third_person: bool = true
var scoped: bool = false
var in_vehicle: bool = false
var build_mode: bool = false
var build_piece_idx: int = 0 # 0=Floor/Roof, 1=Wall, 2=Stairs

var _yaw: float = 0.0
var _pitch: float = -0.10
var _fire_cd: float = 0.0
var _reload_t: float = 0.0
var _recoil_kick: float = 0.0
var _shake_t: float = 0.0
var _anim_t: float = 0.0
var _was_airborne: bool = false
var _air_start_y: float = 0.0
var _grenades: int = 6

# Weapons table (reuses user's real 3D .glb weapon models!)
var weapons: Array[Dictionary] = [
	{"id": "m4",     "name": "M4A1",    "dmg": 34.0, "rate": 0.11, "auto": true,  "mag": 30, "cur": 30, "res": 180, "imp": 170.0, "glb": "res://assets/models/m4a1.glb", "len": 0.84, "col": Color(0.18, 0.20, 0.22)},
	{"id": "akm",    "name": "AKM",     "dmg": 44.0, "rate": 0.14, "auto": true,  "mag": 30, "cur": 30, "res": 150, "imp": 225.0, "glb": "res://assets/models/akm.glb", "len": 0.88, "col": Color(0.38, 0.24, 0.14)},
	{"id": "sniper", "name": "قناص",    "dmg": 115.0,"rate": 0.85, "auto": false, "mag": 8,  "cur": 8,  "res": 48,  "imp": 420.0, "glb": "res://assets/models/sniper.glb", "len": 1.12, "col": Color(0.24, 0.30, 0.20)},
	{"id": "pistol", "name": "مسدس",    "dmg": 28.0, "rate": 0.22, "auto": false, "mag": 15, "cur": 15, "res": 90,  "imp": 125.0, "glb": "res://assets/models/colt-handgun.glb", "len": 0.34, "col": Color(0.26, 0.28, 0.30)},
	{"id": "axe",    "name": "فأس",     "dmg": 62.0, "rate": 0.45, "auto": true,  "mag": 1,  "cur": 1,  "res": 0,   "imp": 260.0, "glb": "res://assets/models/camping-hatchet.glb", "len": 0.56, "col": Color(0.45, 0.28, 0.16)},
]
var cur_wep_idx: int = 0
var _active_grenades: Array[Dictionary] = []

# Nodes
var _col: CollisionShape3D
var _cap: CapsuleShape3D
var _cam_pivot: Node3D
var _spring_arm: SpringArm3D
var camera: Camera3D
var _fp_rig: Node3D
var _fp_wep_holder: Node3D
var _tp_rig: Node3D
var _tp_torso: Node3D
var _tp_arm_l: Node3D
var _tp_arm_r: Node3D
var _tp_leg_l: Node3D
var _tp_leg_r: Node3D
var _tp_wep_holder: Node3D
var _muzzle_light: OmniLight3D
var _muzzle_t: float = 0.0
var _build_ghost: MeshInstance3D
var _build_pos: Vector3 = Vector3.ZERO
var _build_valid: bool = false

func setup(g, start_pos: Vector3) -> void:
	game = g
	name = "Player"
	collision_layer = 2 # Layer 2: Player
	collision_mask = 1 | 4 | 8 | 16 # World + Zombies + Props + Vehicle
	floor_max_angle = deg_to_rad(50.0)
	floor_snap_length = 0.38

	_cap = CapsuleShape3D.new()
	_cap.radius = 0.36
	_cap.height = 1.78
	_col = CollisionShape3D.new()
	_col.shape = _cap
	_col.position = Vector3(0.0, 0.89, 0.0)
	add_child(_col)

	_build_camera()
	_build_tp_avatar()
	_build_ghost_preview()
	select_weapon(0)
	global_position = start_pos

func _build_camera() -> void:
	_cam_pivot = Node3D.new()
	_cam_pivot.position = Vector3(0.0, 1.62, 0.0)
	add_child(_cam_pivot)

	_spring_arm = SpringArm3D.new()
	_spring_arm.collision_mask = 1 # World walls/roofs only
	_spring_arm.spring_length = 3.45
	_spring_arm.margin = 0.22
	_spring_arm.position = Vector3(0.52, 0.14, 0.0) # PUBG right over-the-shoulder offset!
	_cam_pivot.add_child(_spring_arm)

	camera = Camera3D.new()
	camera.fov = 72.0
	camera.far = 360.0
	camera.current = true
	_spring_arm.add_child(camera)

	# 1st-person viewmodel rig attached directly to camera
	_fp_rig = Node3D.new()
	_fp_rig.position = Vector3(0.28, -0.25, -0.46)
	camera.add_child(_fp_rig)

	_fp_wep_holder = Node3D.new()
	_fp_rig.add_child(_fp_wep_holder)

	_muzzle_light = OmniLight3D.new()
	_muzzle_light.light_color = Color(1.0, 0.78, 0.32)
	_muzzle_light.light_energy = 0.0
	_muzzle_light.omni_range = 7.0
	_muzzle_light.position = Vector3(0.0, 0.05, -0.85)
	_fp_rig.add_child(_muzzle_light)

func _mk_mat(col: Color, rough: float = 0.78, metal: float = 0.1) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = col
	m.roughness = rough
	m.metallic = metal
	return m

func _mk_box(sz: Vector3, mat: Material) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var bm := BoxMesh.new()
	bm.size = sz
	mi.mesh = bm
	mi.material_override = mat
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON
	return mi

func _build_tp_avatar() -> void:
	_tp_rig = Node3D.new()
	add_child(_tp_rig)

	var mat_jacket := _mk_mat(Color(0.22, 0.29, 0.22), 0.82)
	var mat_vest := _mk_mat(Color(0.14, 0.17, 0.16), 0.68, 0.22)
	var mat_pants := _mk_mat(Color(0.17, 0.19, 0.21), 0.88)
	var mat_boot := _mk_mat(Color(0.10, 0.10, 0.11), 0.85)
	var mat_skin := _mk_mat(Color(0.84, 0.65, 0.50), 0.72)
	var mat_visor := _mk_mat(Color(0.08, 0.18, 0.28), 0.15, 0.85)

	_tp_torso = Node3D.new()
	_tp_torso.position = Vector3(0.0, 0.88, 0.0)
	_tp_rig.add_child(_tp_torso)

	var chest := _mk_box(Vector3(0.46, 0.58, 0.26), mat_jacket)
	chest.position = Vector3(0.0, 0.29, 0.0)
	_tp_torso.add_child(chest)

	var vest := _mk_box(Vector3(0.50, 0.44, 0.30), mat_vest)
	vest.position = Vector3(0.0, 0.31, 0.0)
	_tp_torso.add_child(vest)

	var pack := _mk_box(Vector3(0.36, 0.44, 0.18), mat_jacket)
	pack.position = Vector3(0.0, 0.31, 0.22)
	_tp_torso.add_child(pack)

	# Spec-Ops Helmet + Visor
	var head := _mk_box(Vector3(0.26, 0.27, 0.26), mat_skin)
	head.position = Vector3(0.0, 0.73, 0.0)
	_tp_torso.add_child(head)
	var helmet := _mk_box(Vector3(0.30, 0.18, 0.30), mat_vest)
	helmet.position = Vector3(0.0, 0.81, 0.0)
	_tp_torso.add_child(helmet)
	var visor := _mk_box(Vector3(0.27, 0.09, 0.06), mat_visor)
	visor.position = Vector3(0.0, 0.75, -0.14)
	_tp_torso.add_child(visor)

	# Arms
	_tp_arm_l = Node3D.new()
	_tp_arm_l.position = Vector3(-0.31, 0.50, 0.0)
	var al_m := _mk_box(Vector3(0.14, 0.52, 0.14), mat_jacket)
	al_m.position = Vector3(0.0, -0.24, 0.0)
	_tp_arm_l.add_child(al_m)
	_tp_torso.add_child(_tp_arm_l)

	_tp_arm_r = Node3D.new()
	_tp_arm_r.position = Vector3(0.31, 0.50, 0.0)
	var ar_m := _mk_box(Vector3(0.14, 0.52, 0.14), mat_jacket)
	ar_m.position = Vector3(0.0, -0.24, 0.0)
	_tp_arm_r.add_child(ar_m)
	_tp_torso.add_child(_tp_arm_r)

	_tp_wep_holder = Node3D.new()
	_tp_wep_holder.position = Vector3(0.0, -0.46, -0.16)
	_tp_arm_r.add_child(_tp_wep_holder)

	# Legs
	_tp_leg_l = Node3D.new()
	_tp_leg_l.position = Vector3(-0.14, 0.86, 0.0)
	var ll_m := _mk_box(Vector3(0.17, 0.72, 0.18), mat_pants)
	ll_m.position = Vector3(0.0, -0.36, 0.0)
	var bl_m := _mk_box(Vector3(0.18, 0.15, 0.25), mat_boot)
	bl_m.position = Vector3(0.0, -0.78, -0.03)
	_tp_leg_l.add_child(ll_m)
	_tp_leg_l.add_child(bl_m)
	_tp_rig.add_child(_tp_leg_l)

	_tp_leg_r = Node3D.new()
	_tp_leg_r.position = Vector3(0.14, 0.86, 0.0)
	var lr_m := _mk_box(Vector3(0.17, 0.72, 0.18), mat_pants)
	lr_m.position = Vector3(0.0, -0.36, 0.0)
	var br_m := _mk_box(Vector3(0.18, 0.15, 0.25), mat_boot)
	br_m.position = Vector3(0.0, -0.78, -0.03)
	_tp_leg_r.add_child(lr_m)
	_tp_leg_r.add_child(br_m)
	_tp_rig.add_child(_tp_leg_r)

	_sync_camera_mode()

func _build_ghost_preview() -> void:
	_build_ghost = MeshInstance3D.new()
	var bm := BoxMesh.new()
	bm.size = Vector3(3.0, 0.24, 3.0)
	_build_ghost.mesh = bm
	var m := StandardMaterial3D.new()
	m.albedo_color = Color(0.2, 0.95, 0.55, 0.45)
	m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	_build_ghost.material_override = m
	_build_ghost.visible = false
	_build_ghost.top_level = true
	add_child(_build_ghost)

func _create_weapon_visual(w: Dictionary) -> Node3D:
	var holder := Node3D.new()
	var glb_path: String = str(w["glb"])
	if ResourceLoader.exists(glb_path):
		var res: Resource = load(glb_path)
		if res is PackedScene:
			var inst: Node = (res as PackedScene).instantiate()
			if inst is Node3D:
				var n3 := inst as Node3D
				holder.add_child(n3)
				var bounds: AABB = _calc_aabb(n3)
				var max_dim: float = maxf(bounds.size.x, maxf(bounds.size.y, bounds.size.z))
				if max_dim > 0.001:
					var target_len: float = float(w["len"])
					var sc: float = target_len / max_dim
					n3.scale = Vector3(sc, sc, sc)
					var center_off: Vector3 = -bounds.get_center() * sc
					# Orient longest horizontal axis along -Z (forward barrel!)
					if bounds.size.x > bounds.size.z * 1.15:
						n3.rotation_degrees.y = 90.0
						center_off = center_off.rotated(Vector3.UP, deg_to_rad(90.0))
					n3.position = center_off
				return holder

	# Clean procedural fallback weapon visual
	var mat := _mk_mat(w["col"], 0.45, 0.55)
	var bm := BoxMesh.new()
	bm.size = Vector3(0.08, 0.14, float(w["len"]))
	var mi := MeshInstance3D.new()
	mi.mesh = bm
	mi.material_override = mat
	holder.add_child(mi)
	return holder

func _calc_aabb(node: Node3D) -> AABB:
	var result := AABB()
	var has_any: bool = false
	var stack: Array[Node] = [node]
	while not stack.is_empty():
		var cur: Node = stack.pop_back()
		if cur is MeshInstance3D:
			var mi := cur as MeshInstance3D
			var a: AABB = mi.get_aabb()
			if not has_any:
				result = a
				has_any = true
			else:
				result = result.merge(a)
		for ch in cur.get_children():
			stack.append(ch)
	return result

func select_weapon(idx: int) -> void:
	cur_wep_idx = clampi(idx, 0, weapons.size() - 1)
	_reload_t = 0.0
	if scoped and weapons[cur_wep_idx]["id"] != "sniper":
		toggle_scope(false)

	for ch in _fp_wep_holder.get_children():
		ch.queue_free()
	for ch in _tp_wep_holder.get_children():
		ch.queue_free()

	var w: Dictionary = weapons[cur_wep_idx]
	var fp_v := _create_weapon_visual(w)
	_fp_wep_holder.add_child(fp_v)
	var tp_v := _create_weapon_visual(w)
	_tp_wep_holder.add_child(tp_v)

func current_weapon() -> Dictionary:
	return weapons[cur_wep_idx]

func toggle_view() -> void:
	third_person = not third_person
	_sync_camera_mode()

func toggle_scope(force_val: Variant = null) -> void:
	var want: bool = (not scoped) if force_val == null else bool(force_val)
	if want and current_weapon()["id"] == "axe":
		want = false
	scoped = want
	_sync_camera_mode()

func toggle_crouch() -> void:
	crouching = not crouching
	_cap.height = 1.16 if crouching else 1.78
	_col.position.y = _cap.height * 0.5

func toggle_build_mode() -> void:
	if build_mode:
		build_piece_idx = (build_piece_idx + 1) % 3
		if build_piece_idx == 0:
			build_mode = false
	else:
		build_mode = true
		build_piece_idx = 0
	_build_ghost.visible = build_mode
	_update_build_ghost_mesh()

func _update_build_ghost_mesh() -> void:
	var bm := BoxMesh.new()
	if build_piece_idx == 0:
		bm.size = Vector3(3.0, 0.24, 3.0) # Floor / Roof slab
	elif build_piece_idx == 1:
		bm.size = Vector3(3.0, 2.8, 0.24) # Wall
	else:
		bm.size = Vector3(2.8, 0.24, 3.8) # Ramp / Stairs
	_build_ghost.mesh = bm

func _sync_camera_mode() -> void:
	if _spring_arm == null or camera == null:
		return
	var is_fp_now: bool = (not third_person) or scoped
	_spring_arm.spring_length = 0.0 if is_fp_now else 3.45
	_spring_arm.position = Vector3.ZERO if is_fp_now else Vector3(0.52, 0.14, 0.0)
	_tp_rig.visible = (not is_fp_now) and (not in_vehicle)
	_fp_rig.visible = is_fp_now and (not scoped) and (not in_vehicle)
	var is_sniper_scope: bool = scoped and current_weapon()["id"] == "sniper"
	camera.fov = 22.0 if is_sniper_scope else (52.0 if scoped else 72.0)

func set_in_vehicle(flag: bool) -> void:
	in_vehicle = flag
	visible = not flag
	_col.disabled = flag
	if flag:
		fire_held = false
		scoped = false
		build_mode = false
		_build_ghost.visible = false
	else:
		camera.current = true
		_sync_camera_mode()

func look_delta(dx: float, dy: float) -> void:
	var sens: float = 0.35 if scoped else 1.0
	_yaw -= dx * sens
	_pitch = clampf(_pitch - dy * sens, -1.32, 1.32)

func jump() -> void:
	if in_vehicle or hp <= 0.0:
		return
	if is_on_floor():
		if crouching:
			toggle_crouch()
		velocity.y = 7.4
		_air_start_y = global_position.y
		_was_airborne = true

func start_reload() -> void:
	var w: Dictionary = current_weapon()
	if w["id"] == "axe" or _reload_t > 0.0:
		return
	if int(w["cur"]) >= int(w["mag"]) or int(w["res"]) <= 0:
		return
	_reload_t = 1.45
	if game != null and game.sfx != null:
		game.sfx.play("reload", -3.0)

func throw_grenade() -> void:
	if in_vehicle or hp <= 0.0 or _grenades <= 0 or game == null:
		return
	_grenades -= 1
	var rb := RigidBody3D.new()
	rb.name = "FragGrenade"
	rb.mass = 1.2
	rb.continuous_cd = true
	rb.collision_layer = 8
	rb.collision_mask = 1 | 4 | 8 | 16
	var pm := PhysicsMaterial.new()
	pm.bounce = 0.42
	pm.friction = 0.65
	rb.physics_material_override = pm

	var col := CollisionShape3D.new()
	var sh := SphereShape3D.new()
	sh.radius = 0.14
	col.shape = sh
	rb.add_child(col)

	var mi := MeshInstance3D.new()
	var sm := SphereMesh.new()
	sm.radius = 0.14
	sm.height = 0.28
	mi.mesh = sm
	var gm := _mk_mat(Color(0.20, 0.32, 0.18), 0.5, 0.3)
	mi.material_override = gm
	rb.add_child(mi)

	var blink := OmniLight3D.new()
	blink.light_color = Color(1.0, 0.15, 0.08)
	blink.light_energy = 2.5
	blink.omni_range = 3.5
	rb.add_child(blink)

	game.world.add_child(rb)
	var fwd: Vector3 = -camera.global_transform.basis.z
	rb.global_position = _cam_pivot.global_position + fwd * 0.85
	rb.linear_velocity = fwd * 17.5 + Vector3(0.0, 4.2, 0.0) + velocity * 0.4
	_active_grenades.append({"body": rb, "light": blink, "fuse": 2.2})
	if game.sfx != null:
		game.sfx.play("axe", -6.0, 0.15)

func add_shake(amount: float) -> void:
	_shake_t = maxf(_shake_t, amount)

func fire_once() -> void:
	if in_vehicle or hp <= 0.0:
		return
	if build_mode:
		_place_build_piece()
		return
	if _fire_cd > 0.0 or _reload_t > 0.0:
		return
	var w: Dictionary = current_weapon()
	var is_melee: bool = (w["id"] == "axe")
	if not is_melee:
		if int(w["cur"]) <= 0:
			start_reload()
			return
		w["cur"] = int(w["cur"]) - 1

	_fire_cd = float(w["rate"])
	_recoil_kick = 0.12 if w["id"] == "sniper" else (0.055 if is_melee else 0.045)
	_pitch = clampf(_pitch + (0.045 if w["id"] == "sniper" else (0.0 if is_melee else 0.014)), -1.32, 1.32)

	if game != null and game.sfx != null:
		game.sfx.play(str(w["id"]), -3.5)

	if not is_melee:
		_muzzle_t = 0.055
		_muzzle_light.light_energy = 5.5

	# Exact 3D Jolt Physics Raycast from camera center!
	var cam_origin: Vector3 = camera.global_position
	var cam_fwd: Vector3 = -camera.global_transform.basis.z
	var max_range: float = 3.2 if is_melee else 150.0
	var ray_end: Vector3 = cam_origin + cam_fwd * max_range

	var space: PhysicsDirectSpaceState3D = get_world_3d().direct_space_state
	var q := PhysicsRayQueryParameters3D.create(cam_origin, ray_end, 1 | 4 | 8 | 16)
	q.exclude = [get_rid()]
	var hit: Dictionary = space.intersect_ray(q)

	var tracer_from: Vector3 = _cam_pivot.global_position + camera.global_transform.basis.x * 0.25 + cam_fwd * 0.75
	var hit_pos: Vector3 = ray_end

	if not hit.is_empty():
		hit_pos = hit["position"]
		var collider: Object = hit["collider"]
		var dmg: float = float(w["dmg"])
		var imp_mag: float = float(w["imp"])

		if collider is Node3D and (collider as Node3D).get_meta("is_zombie", false):
			var z: Node3D = collider as Node3D
			var sc: float = float(z.get("scale_mult"))
			var is_head: bool = hit_pos.y >= z.global_position.y + 1.36 * sc
			var final_dmg: float = dmg * (2.5 if is_head else 1.0)
			z.call("take_damage", final_dmg, is_head, cam_fwd * imp_mag, hit_pos)
			if game != null:
				if game.sfx != null:
					game.sfx.play("headshot" if is_head else "hit", -4.0)
				if game.hud != null:
					game.hud.show_hitmarker(is_head)
		elif collider is RigidBody3D:
			var rb: RigidBody3D = collider as RigidBody3D
			var rel_pos: Vector3 = hit_pos - rb.global_position
			rb.apply_impulse(cam_fwd * imp_mag * 0.55, rel_pos)
			if game != null and game.world != null:
				game.world.spawn_impact_burst(hit_pos, Color(0.95, 0.75, 0.35), 5)
				if rb.get_meta("explosive_barrel", false):
					game.world.damage_barrel(rb, dmg)
					if game.hud != null:
						game.hud.show_hitmarker(false)
		else:
			if game != null and game.world != null:
				game.world.spawn_impact_burst(hit_pos, Color(0.82, 0.80, 0.76), 4)

	if not is_melee and game != null and game.world != null:
		game.world.spawn_tracer(tracer_from, hit_pos)

	if not is_melee and int(w["cur"]) <= 0:
		start_reload()

func _update_build_preview() -> void:
	if not build_mode or in_vehicle:
		_build_ghost.visible = false
		return
	var cam_origin: Vector3 = camera.global_position
	var cam_fwd: Vector3 = -camera.global_transform.basis.z
	var space: PhysicsDirectSpaceState3D = get_world_3d().direct_space_state
	var q := PhysicsRayQueryParameters3D.create(cam_origin, cam_origin + cam_fwd * 9.5, 1)
	var hit: Dictionary = space.intersect_ray(q)

	var p: Vector3
	if not hit.is_empty():
		var hp_pos: Vector3 = hit["position"]
		var hn: Vector3 = hit["normal"]
		p = hp_pos + hn * (0.12 if build_piece_idx != 1 else 0.14)
		if build_piece_idx == 1:
			p.y = hp_pos.y + 1.4
		elif build_piece_idx == 2:
			p.y = hp_pos.y + 1.0
		_build_valid = true
	else:
		p = global_position + Vector3(-sin(_yaw), 0.0, -cos(_yaw)) * 4.2
		p.y = global_position.y + (0.0 if build_piece_idx == 0 else 1.4)
		_build_valid = true

	# Clean 1.5m snap in XZ while preserving exact vertical surface height (works on Floor 1, 2, 3 & ANY building roof!)
	p.x = round(p.x / 1.5) * 1.5
	p.z = round(p.z / 1.5) * 1.5
	_build_pos = p
	_build_ghost.visible = true
	_build_ghost.global_position = p
	var snap_yaw: float = round(_yaw / (PI * 0.5)) * (PI * 0.5)
	if build_piece_idx == 2:
		_build_ghost.rotation = Vector3(deg_to_rad(30.0), snap_yaw, 0.0)
	else:
		_build_ghost.rotation = Vector3(0.0, snap_yaw, 0.0)

func _place_build_piece() -> void:
	if not _build_valid or game == null or game.world == null:
		return
	var snap_yaw_deg: float = round(rad_to_deg(_yaw) / 90.0) * 90.0
	var mat: StandardMaterial3D = game.world._mat_wood
	if build_piece_idx == 0:
		game.world.add_static_box(_build_pos, Vector3(3.0, 0.24, 3.0), mat, Vector3(0.0, snap_yaw_deg, 0.0))
	elif build_piece_idx == 1:
		game.world.add_static_box(_build_pos, Vector3(3.0, 2.8, 0.24), mat, Vector3(0.0, snap_yaw_deg, 0.0))
	else:
		game.world.add_static_box(_build_pos, Vector3(2.8, 0.24, 3.8), mat, Vector3(30.0, snap_yaw_deg, 0.0))
	if game.sfx != null:
		game.sfx.play("build", -4.0)

func _step_grenades(delta: float) -> void:
	for i in range(_active_grenades.size() - 1, -1, -1):
		var g: Dictionary = _active_grenades[i]
		var rb: RigidBody3D = g["body"]
		if not is_instance_valid(rb):
			_active_grenades.remove_at(i)
			continue
		g["fuse"] = float(g["fuse"]) - delta
		var lt: OmniLight3D = g["light"]
		if is_instance_valid(lt):
			lt.light_energy = 4.0 if int(float(g["fuse"]) * 12.0) % 2 == 0 else 0.4
		if float(g["fuse"]) <= 0.0:
			var pos: Vector3 = rb.global_position
			rb.queue_free()
			_active_grenades.remove_at(i)
			if game != null and game.world != null:
				game.world.explode_at(pos, 11.5, 520.0, 260.0)

func _physics_process(delta: float) -> void:
	_step_grenades(delta)

	if _muzzle_t > 0.0:
		_muzzle_t -= delta
		if _muzzle_t <= 0.0:
			_muzzle_light.light_energy = 0.0

	if in_vehicle or hp <= 0.0 or game == null or not game.is_playing:
		return

	if _fire_cd > 0.0:
		_fire_cd -= delta
	if _reload_t > 0.0:
		_reload_t -= delta
		if _reload_t <= 0.0:
			var w: Dictionary = current_weapon()
			var need: int = int(w["mag"]) - int(w["cur"])
			var take: int = mini(need, int(w["res"]))
			w["cur"] = int(w["cur"]) + take
			w["res"] = int(w["res"]) - take

	if fire_held and not build_mode:
		var w: Dictionary = current_weapon()
		if bool(w["auto"]) and _fire_cd <= 0.0 and _reload_t <= 0.0:
			fire_once()

	# Smooth camera orientation + screen shake
	rotation.y = _yaw
	var target_eye_y: float = 1.04 if crouching else 1.62
	_cam_pivot.position.y = lerpf(_cam_pivot.position.y, target_eye_y, minf(1.0, delta * 12.0))
	_cam_pivot.rotation.x = _pitch

	if _shake_t > 0.0:
		_shake_t = maxf(0.0, _shake_t - delta * 2.4)
		camera.h_offset = randf_range(-1.0, 1.0) * _shake_t * 0.22
		camera.v_offset = randf_range(-1.0, 1.0) * _shake_t * 0.22
	else:
		camera.h_offset = 0.0
		camera.v_offset = 0.0

	# Recoil & viewmodel sway
	_recoil_kick = lerpf(_recoil_kick, 0.0, minf(1.0, delta * 14.0))
	_fp_rig.position.z = -0.46 + _recoil_kick
	_fp_rig.rotation.x = _recoil_kick * 1.4

	# Jolt CharacterBody3D locomotion
	var spd: float = 3.2 if crouching else (8.6 if (sprint_pressed and move_input.y < -0.2) else 5.8)
	var fwd_vec := Vector3(-sin(_yaw), 0.0, -cos(_yaw))
	var right_vec := Vector3(cos(_yaw), 0.0, -sin(_yaw))
	var wish: Vector3 = right_vec * move_input.x + fwd_vec * (-move_input.y)
	if wish.length() > 1.0:
		wish = wish.normalized()

	var accel: float = 14.0 if is_on_floor() else 4.5
	velocity.x = lerpf(velocity.x, wish.x * spd, minf(1.0, delta * accel))
	velocity.z = lerpf(velocity.z, wish.z * spd, minf(1.0, delta * accel))

	if is_on_floor():
		if _was_airborne:
			var drop: float = _air_start_y - global_position.y
			if drop > 4.5:
				var fall_dmg: float = clampf((drop - 4.0) * 12.0, 8.0, 75.0)
				game.damage_player(fall_dmg)
			_was_airborne = false
	else:
		if not _was_airborne:
			_was_airborne = true
			_air_start_y = global_position.y
		velocity.y -= 18.5 * delta

	move_and_slide()

	# Physically push Jolt RigidBody3D crates & barrels when walking into them!
	for ci in range(get_slide_collision_count()):
		var c: KinematicCollision3D = get_slide_collision(ci)
		var col_obj: Object = c.get_collider()
		if col_obj is RigidBody3D and (col_obj as RigidBody3D).get_meta("physics_prop", false):
			var rb: RigidBody3D = col_obj as RigidBody3D
			rb.apply_central_impulse(-c.get_normal() * 14.0)

	# 3rd-person limb animation
	var h_spd: float = Vector2(velocity.x, velocity.z).length()
	if h_spd > 0.25 and is_on_floor():
		_anim_t += delta * (5.5 + h_spd * 1.4)
		var sw: float = sin(_anim_t)
		_tp_leg_l.rotation.x = sw * 0.65
		_tp_leg_r.rotation.x = -sw * 0.65
	else:
		_tp_leg_l.rotation.x = lerpf(_tp_leg_l.rotation.x, 0.0, minf(1.0, delta * 10.0))
		_tp_leg_r.rotation.x = lerpf(_tp_leg_r.rotation.x, 0.0, minf(1.0, delta * 10.0))
	_tp_torso.position.y = 0.62 if crouching else 0.88
	_tp_arm_r.rotation.x = 1.48 + _pitch * 0.7 + _recoil_kick * 2.0
	_tp_arm_l.rotation.x = 1.22 + _pitch * 0.5

	_update_build_preview()
