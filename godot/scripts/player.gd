extends CharacterBody3D
class_name PlayerController

# True Jolt Physics CharacterBody3D Spec-Ops Controller (Phase 1 Upgrade)
# - Unified CharacterRig for BOTH 3rd-Person body AND outfit-matched 1st-Person arms (sleeves & gloves!)
# - Data-driven multi-weapon arsenal (M4A1, AKM, Sniper, Shotgun, PKM, Pistol, Machete, Axe + Vault weapons)
# - Accurate weapon holds: 1-hand forward Pistol, 1-hand right-shoulder Sniper carry -> 2-hand aim on fire/scope,
#   forward-edge Axe/Machete with overhead chop swing, 2-hand Rifles/LMG/Shotgun
# - Fixed Fall-Damage & Landing Roll: <2m nothing, 2..3.5m landing roll (0 dmg), >3.5m roll + scaled dmg
# - 10-second idle weapon inspection + 8 dances/emotes in-game + bouncing Jolt grenades + quick-build

const ROLL_DUR: float = 0.62
const INSPECT_DUR: float = 3.2
const SWAP_DUR: float = 0.42
const SWIM_DEPTH: float = 1.35 # feet below the surface when floating
const BREATH_SECONDS: float = 35.0

var game = null

# Movement & 4 Survival Vitals (HP, Hunger, Thirst, Stamina)
var max_hp: float = 100.0
var hp: float = 100.0
# Knocked down in a squad: can only look and crawl until a friend helps.
const DOWN_TIME := 45.0
var downed: bool = false
var down_t: float = 0.0
var hunger: float = 100.0
var thirst: float = 100.0
var stamina: float = 100.0
var flashlight_on: bool = false
var auto_run: bool = false
var move_input: Vector2 = Vector2.ZERO
var sprint_pressed: bool = false
var fire_held: bool = false
var crouching: bool = false
var prone: bool = false
var _noise_cd: float = 0.0
var swimming: bool = false
var head_under: bool = false
var breath: float = 100.0
var swim_up_held: bool = false
var swim_down_held: bool = false
var _drown_t: float = 0.0
var third_person: bool = true
var scoped: bool = false
var in_vehicle: bool = false
var build_mode: bool = false

var _yaw: float = 0.0
var _pitch: float = -0.10
var _fire_cd: float = 0.0
var _reload_t: float = 0.0
var _reload_total: float = 1.8
var _reload_shells: int = 6
var _reload_events: Array = [] # [moment, sound]
var _recoil_kick: float = 0.0
var _shake_t: float = 0.0
var _swing_t: float = 0.0
var _swing_dur: float = 0.42
var _sniper_aim_t: float = 0.0
var _dist_acc: float = 0.0
var _last_flat_pos: Vector2 = Vector2.ZERO

# Fall-damage & landing roll tracking
var _was_airborne: bool = false
var _air_start_y: float = 0.0
var _air_peak_y: float = 0.0
var _roll_t: float = 0.0
var _roll_dir: Vector3 = Vector3.FORWARD

# 10s Idle inspect & Emotes
var _idle_t: float = 0.0
var _inspect_t: float = 0.0
var _inspect_style: int = 0
var _emote_forced_tp: bool = false

var _grenades: int = 6
var _active_grenades: Array[Dictionary] = []

# Data-driven weapons loadout
var weapons: Array[Dictionary] = []
var cur_wep_idx: int = -1 # -1 = holstered, bare hands
var _hands: Dictionary = {}
var _swap_t: float = 0.0
var _swap_pending: bool = false
var _bob_phase: float = 0.0
var _bob_amt: float = 0.0
var _land_dip: float = 0.0
var _guard_t: float = 0.0
var current_outfit_id: String = "ranger"

# Nodes
var _col: CollisionShape3D
var _cap: CapsuleShape3D
var _cam_pivot: Node3D
var _spring_arm: SpringArm3D
var camera: Camera3D
var _fp_rig: CharacterRig
var _tp_rig: CharacterRig
var _muzzle_light: OmniLight3D
var _flashlight: SpotLight3D
var _muzzle_t: float = 0.0

func setup(g, start_pos: Vector3, outfit_id: String = "ranger", preferred_wep: String = "m4") -> void:
	game = g
	name = "Player"
	current_outfit_id = outfit_id
	collision_layer = 2 # Layer 2: Player
	collision_mask = 1 | 4 | 8 | 16 # World + Zombies + Props + Vehicle
	floor_max_angle = deg_to_rad(50.0)
	floor_snap_length = 0.42

	_cap = CapsuleShape3D.new()
	_cap.radius = 0.36
	_cap.height = 1.78
	_col = CollisionShape3D.new()
	_col.shape = _cap
	_col.position = Vector3(0.0, 0.89, 0.0)
	add_child(_col)

	_build_camera_and_fp_rig()
	_build_tp_rig()
	setup_loadout(preferred_wep)
	global_position = start_pos
	_air_start_y = start_pos.y
	_air_peak_y = start_pos.y
	_last_flat_pos = Vector2(start_pos.x, start_pos.z)

func _build_camera_and_fp_rig() -> void:
	_cam_pivot = Node3D.new()
	_cam_pivot.position = Vector3(0.0, 1.62, 0.0)
	add_child(_cam_pivot)

	_spring_arm = SpringArm3D.new()
	_spring_arm.collision_mask = 1 # World walls/roofs only
	_spring_arm.spring_length = 3.45
	_spring_arm.margin = 0.22
	_spring_arm.position = Vector3(0.52, 0.14, 0.0) # PUBG right over-the-shoulder offset
	_cam_pivot.add_child(_spring_arm)

	camera = Camera3D.new()
	camera.fov = 72.0
	camera.near = 0.04
	camera.far = 420.0
	camera.current = false
	_spring_arm.add_child(camera)

	# Outfit-matched 1st-Person Arms + Weapon Rig attached directly to Camera3D!
	_fp_rig = CharacterRig.new()
	_fp_rig.name = "FPArmsRig"
	camera.add_child(_fp_rig)
	_fp_rig.setup_fp_arms(current_outfit_id)

	_muzzle_light = OmniLight3D.new()
	_muzzle_light.light_color = Color(1.0, 0.78, 0.32)
	_muzzle_light.light_energy = 0.0
	_muzzle_light.omni_range = 7.5
	_muzzle_light.position = Vector3(0.20, -0.10, -0.90)
	camera.add_child(_muzzle_light)

	_flashlight = SpotLight3D.new()
	_flashlight.light_color = Color(1.0, 0.96, 0.85)
	_flashlight.light_energy = 0.0
	_flashlight.spot_range = 34.0
	_flashlight.spot_angle = 36.0
	_flashlight.position = Vector3(0.14, -0.08, -0.35)
	camera.add_child(_flashlight)

func toggle_flashlight() -> void:
	flashlight_on = not flashlight_on
	if _flashlight != null:
		_flashlight.light_energy = 5.0 if flashlight_on else 0.0
	if game != null and game.sfx != null:
		game.sfx.play("ui_click", -5.0)
	if game != null and game.hud != null:
		game.hud.show_toast("المصباح اليدوي: تشغيل" if flashlight_on else "المصباح اليدوي: إيقاف", 1.4)

func go_down() -> void:
	downed = true
	down_t = DOWN_TIME
	hp = 1.0
	fire_held = false
	auto_run = false
	sprint_pressed = false
	_reload_t = 0.0
	_swing_t = 0.0
	_sniper_aim_t = 0.0
	stop_emote()
	if scoped:
		toggle_scope(false)
	_exit_build_mode()
	prone = true
	crouching = false
	_apply_stance()
	if _tp_rig != null:
		_tp_rig.equip_weapon("hands")
	_sync_camera_mode()

func get_up(new_hp: float) -> void:
	downed = false
	down_t = 0.0
	hp = clampf(new_hp, 1.0, max_hp)
	prone = false
	_apply_stance()
	_show_current_weapon()

func toggle_auto_run() -> void:
	if downed:
		return
	auto_run = not auto_run
	if game != null and game.hud != null:
		game.hud.show_toast("الجري التلقائي: تشغيل" if auto_run else "الجري التلقائي: إيقاف", 1.4)

var _armor := Vector2i.ZERO

func set_armor(head_tier: int, body_tier: int) -> void:
	_armor = Vector2i(head_tier, body_tier)
	if _tp_rig != null:
		_tp_rig.set_armor(head_tier, body_tier)

func _build_tp_rig() -> void:
	_tp_rig = CharacterRig.new()
	_tp_rig.name = "TPBodyRig"
	add_child(_tp_rig)
	_tp_rig.setup_full_body(current_outfit_id, false)
	_tp_rig.set_armor(_armor.x, _armor.y)
	_sync_camera_mode()

func _make_loadout_entry(def: Dictionary) -> Dictionary:
	var mag: int = int(def["mag"])
	var is_m: bool = GameData.is_melee_weapon(str(def["id"]))
	var res_mult: int = 4 if str(def["id"]) == "m60" else (8 if str(def["id"]) == "bow" else 6)
	return {
		"id": str(def["id"]),
		"name": str(def["name"]),
		"short": str(def["short"]),
		"icon": str(def["icon"]),
		"hold": str(def["hold"]),
		"dmg": float(def["dmg"]),
		"rate": float(def["rate"]),
		"auto": bool(def["auto"]),
		"mag": mag,
		"cur": mag,
		"res": 0 if is_m else (mag * res_mult),
		"reload": float(def["reload"]),
		"range": float(def["range"]),
		"imp": float(def["imp"]),
		"pellets": int(def["pellets"]),
		"spread": float(def["spread"]),
		"scope_fov": float(def["scope_fov"]),
		"sfx": str(def["sfx"]),
	}

func setup_loadout(preferred_wep_id: String = "m4") -> void:
	weapons.clear()
	cur_wep_idx = -1
	_swap_t = 0.0
	_swap_pending = false
	sync_loadout(false)
	var target: int = weapon_index(str(GameData.get_weapon(preferred_wep_id)["id"]))
	if target < 0:
		target = weapon_index("axe")
	if target < 0 and not weapons.is_empty():
		target = 0
	_equip(target)

func weapon_index(id: String) -> int:
	for i in range(weapons.size()):
		if str(weapons[i]["id"]) == id:
			return i
	return -1

# The hotbar holds exactly what the inventory holds. Entries already there keep
# their ammo; returns true when the set of weapons changed.
func sync_loadout(in_game: bool = true) -> bool:
	if game == null or game.inventory == null:
		return false
	var cur_id: String = str(weapons[cur_wep_idx]["id"]) if cur_wep_idx >= 0 and cur_wep_idx < weapons.size() else ""
	var old: Dictionary = {}
	for w in weapons:
		old[str(w["id"])] = w
	var next: Array[Dictionary] = []
	var changed: bool = false
	for def in GameData.get_weapons():
		var id: String = str(def["id"])
		if id == "hands" or not game.inventory.has(id):
			continue
		if old.has(id):
			next.append(old[id])
			continue
		var e: Dictionary = _make_loadout_entry(def)
		if in_game and int(e["res"]) > 0:
			e["res"] = int(e["mag"]) * 3
		next.append(e)
		changed = true
	if next.size() != old.size():
		changed = true
	weapons = next
	cur_wep_idx = weapon_index(cur_id)
	if changed and cur_id != "" and cur_wep_idx < 0:
		_equip(-1)
	return changed

func apply_outfit(outfit_id: String) -> void:
	current_outfit_id = str(GameData.get_outfit(outfit_id)["id"])
	if _tp_rig != null:
		_tp_rig.apply_outfit(current_outfit_id)
	if _fp_rig != null:
		_fp_rig.apply_outfit(current_outfit_id)

func get_tp_jacket_color() -> Color:
	return _tp_rig.get_jacket_color() if _tp_rig != null else Color.WHITE

func get_fp_jacket_color() -> Color:
	return _fp_rig.get_jacket_color() if _fp_rig != null else Color.WHITE

# Picking the slot already in hand puts it away and shows bare hands.
func select_weapon(idx: int, toggle: bool = true) -> void:
	var target: int = clampi(idx, -1, weapons.size() - 1)
	if toggle and target == cur_wep_idx:
		target = -1
	if downed:
		return
	if game == null or not game.is_playing:
		_equip(target)
		return
	cur_wep_idx = target
	_reload_t = 0.0
	_swing_t = 0.0
	_sniper_aim_t = 0.0
	_swap_t = SWAP_DUR
	_swap_pending = true
	stop_emote()
	reset_idle()
	if game.sfx != null:
		game.sfx.play("ui_click", -10.0)

func _equip(idx: int) -> void:
	cur_wep_idx = clampi(idx, -1, weapons.size() - 1)
	_swap_pending = false
	_reload_t = 0.0
	_swing_t = 0.0
	_sniper_aim_t = 0.0
	reset_idle()
	_show_current_weapon()

func _show_current_weapon() -> void:
	var wid: String = str(current_weapon()["id"])
	if scoped and GameData.is_melee_weapon(wid):
		toggle_scope(false)
	if _tp_rig != null:
		_tp_rig.equip_weapon(wid)
	if _fp_rig != null:
		_fp_rig.equip_weapon(wid)
	_sync_camera_mode()

func current_weapon() -> Dictionary:
	if cur_wep_idx < 0 or cur_wep_idx >= weapons.size():
		if _hands.is_empty():
			_hands = _make_loadout_entry(GameData.get_weapon("hands"))
		return _hands
	return weapons[cur_wep_idx]

func reset_idle() -> void:
	_idle_t = 0.0
	_inspect_t = 0.0

func trigger_idle_inspect() -> void:
	_idle_t = 0.0
	_inspect_t = 0.001
	_inspect_style = (_inspect_style + 1) % 3

func is_inspecting() -> bool:
	return _inspect_t > 0.0

func is_rolling() -> bool:
	return _roll_t > 0.0

func is_emoting() -> bool:
	return _tp_rig != null and _tp_rig.is_emoting()

func play_emote(emote_id: String) -> void:
	if in_vehicle or hp <= 0.0 or downed or is_rolling() or _tp_rig == null:
		return
	fire_held = false
	scoped = false
	_exit_build_mode()
	reset_idle()
	if not third_person:
		_emote_forced_tp = true
	_tp_rig.play_emote(emote_id)
	_sync_camera_mode()
	var e: Dictionary = GameData.get_emote(emote_id)
	if game != null and game.hud != null:
		game.hud.show_toast("%s %s" % [str(e["icon"]), str(e["name"])], 1.8)

func stop_emote() -> void:
	if _tp_rig != null and _tp_rig.is_emoting():
		_tp_rig.stop_emote()
	if _emote_forced_tp:
		_emote_forced_tp = false
		_sync_camera_mode()

func toggle_view() -> void:
	_emote_forced_tp = false
	third_person = not third_person
	_sync_camera_mode()

func toggle_scope(force_val: Variant = null) -> void:
	if swimming or (downed and force_val != false):
		return
	var want: bool = (not scoped) if force_val == null else bool(force_val)
	var wid: String = str(current_weapon()["id"])
	if want and GameData.is_melee_weapon(wid):
		want = false
	if want:
		stop_emote()
		reset_idle()
	scoped = want
	_sync_camera_mode()

func toggle_crouch() -> void:
	if downed:
		return
	stop_emote()
	reset_idle()
	prone = false
	crouching = not crouching
	_apply_stance()

func toggle_prone() -> void:
	if swimming:
		return
	if in_vehicle or hp <= 0.0 or downed or is_rolling():
		return
	stop_emote()
	reset_idle()
	prone = not prone
	crouching = false
	_apply_stance()

func _apply_stance() -> void:
	_cap.height = 0.72 if prone else (1.16 if crouching else 1.78)
	_col.position.y = _cap.height * 0.5

# 0 = unseen (flat in tall grass), below 1 = harder to spot (flat in the open).
func visibility_factor() -> float:
	if not prone:
		return 1.0
	if game != null and game.world != null and game.world.props != null and game.world.props.is_in_grass(global_position):
		return 0.0
	return 0.45

# Build mode is simply "the hammer is in hand".
func toggle_build_mode() -> void:
	var i: int = weapon_index("hammer")
	if i >= 0:
		select_weapon(i)

func _exit_build_mode() -> void:
	build_mode = false
	if game != null and game.world != null and game.world.structures != null:
		game.world.structures.set_active(false)
		game.world.structures.sel_place = ""

func _refresh_build_mode() -> void:
	var want: bool = str(current_weapon()["id"]) == "hammer" and not in_vehicle and not swimming and not is_emoting() and _swap_t <= 0.0
	if want == build_mode:
		return
	if want:
		build_mode = true
		if game != null and game.world != null and game.world.structures != null:
			game.world.structures.set_active(true)
	else:
		_exit_build_mode()

func _sync_camera_mode() -> void:
	if _spring_arm == null or camera == null:
		return
	var show_tp_now: bool = third_person or _emote_forced_tp or downed
	var is_fp_now: bool = (not show_tp_now) or scoped
	_spring_arm.spring_length = 0.0 if is_fp_now else 3.45
	_spring_arm.position = Vector3.ZERO if is_fp_now else Vector3(0.52, 0.14, 0.0)
	if _tp_rig != null:
		_tp_rig.visible = (not is_fp_now) and (not in_vehicle)
	if _fp_rig != null:
		_fp_rig.visible = is_fp_now and (not scoped) and (not in_vehicle) and (not is_emoting())
	var w: Dictionary = current_weapon()
	var sc_fov: float = float(w.get("scope_fov", 52.0))
	var base_fov: float = game.settings.fov if (game != null and game.settings != null) else 72.0
	camera.fov = sc_fov if scoped else base_fov
	if game != null and game.settings != null:
		camera.far = 260.0 if game.settings.render_dist <= 50 else (380.0 if game.settings.render_dist <= 75 else 540.0)

func set_in_vehicle(flag: bool) -> void:
	in_vehicle = flag
	visible = not flag
	_col.disabled = flag
	if flag:
		fire_held = false
		scoped = false
		_exit_build_mode()
		stop_emote()
	else:
		camera.current = true
		_sync_camera_mode()

func look_delta(dx: float, dy: float) -> void:
	if absf(dx) + absf(dy) > 0.012:
		reset_idle()
	var sens: float = 0.35 if scoped else 1.0
	_yaw -= dx * sens
	_pitch = clampf(_pitch - dy * sens, -1.32, 1.32)

func jump_down() -> void:
	if swimming:
		swim_up_held = true
	else:
		jump()

func jump_up() -> void:
	swim_up_held = false

func crouch_down() -> void:
	if swimming:
		swim_down_held = true
	else:
		toggle_crouch()

func crouch_up() -> void:
	swim_down_held = false

# Moves without the landing check mistaking the jump in height for a fall.
func teleport_to(pos: Vector3) -> void:
	global_position = pos
	velocity = Vector3.ZERO
	_was_airborne = false
	_air_start_y = pos.y
	_air_peak_y = pos.y
	_last_flat_pos = Vector2(pos.x, pos.z)

func _update_swim_state() -> void:
	var p: Vector3 = global_position
	var depth: float = WorldBuilder.WATER_Y - game.world.terrain.get_height(p.x, p.z) if game.world != null and game.world.terrain != null and not game.in_cave else 0.0
	var sink: float = WorldBuilder.WATER_Y - p.y
	var now: bool = (depth > 1.05 and sink > 0.6) if swimming else (depth > 1.3 and sink > 1.05)
	if now != swimming:
		swimming = now
		if swimming:
			if prone:
				toggle_prone()
			if crouching:
				toggle_crouch()
			scoped = false
			_sync_camera_mode()
			if velocity.y < -3.0:
				velocity.y *= 0.3
		else:
			swim_up_held = false
			swim_down_held = false
	head_under = swimming and p.y + 1.55 < WorldBuilder.WATER_Y

func _swim_vertical(move: Vector2, spd: float) -> float:
	var y: float = global_position.y
	var float_y: float = WorldBuilder.WATER_Y - SWIM_DEPTH
	var kb: Dictionary = game.settings.keybinds if game.settings != null else {}
	var up: bool = swim_up_held or Input.is_physical_key_pressed(int(kb.get("jump", KEY_SPACE)))
	var down: bool = swim_down_held or Input.is_physical_key_pressed(int(kb.get("crouch", KEY_C)))
	var vy: float
	if up:
		vy = 2.8
	elif down:
		vy = -2.6
	elif -move.y > 0.2 and (head_under or _pitch < -0.45):
		# Swim where the camera looks.
		vy = sin(_pitch) * spd * -move.y
	elif y < float_y - 0.5:
		vy = 0.7
	else:
		vy = (float_y - y) * 4.0
	if y >= float_y and vy > 0.0:
		vy = (float_y - y) * 4.0
	return vy

func _update_breath(delta: float) -> void:
	if not head_under:
		breath = minf(100.0, breath + delta * 40.0)
		_drown_t = 0.0
		return
	breath = maxf(0.0, breath - delta * 100.0 / BREATH_SECONDS)
	if breath <= 0.0:
		_drown_t -= delta
		if _drown_t <= 0.0:
			_drown_t = 1.0
			game.damage_player(9.0, null, "drown")

func jump() -> void:
	if in_vehicle or hp <= 0.0 or downed or is_rolling() or swimming:
		return
	stop_emote()
	reset_idle()
	if prone:
		toggle_prone() # first press stands up
		return
	if is_on_floor():
		if crouching:
			toggle_crouch()
		velocity.y = 7.4
		_air_start_y = global_position.y
		_air_peak_y = global_position.y
		_was_airborne = true

func start_reload() -> void:
	var w: Dictionary = current_weapon()
	if downed or GameData.is_melee_weapon(str(w["id"])) or _reload_t > 0.0:
		return
	if int(w["cur"]) >= int(w["mag"]) or int(w["res"]) <= 0:
		return
	stop_emote()
	reset_idle()
	_reload_total = maxf(0.4, float(w["reload"]))
	_reload_t = _reload_total
	_reload_shells = mini(int(w["mag"]) - int(w["cur"]), int(w["res"]))
	_reload_events = ReloadAnim.events(str(w["id"]), _reload_shells)
	if str(w["id"]) == "sniper":
		_sniper_aim_t = maxf(_sniper_aim_t, _reload_total)

func throw_grenade() -> void:
	if swimming:
		return
	if in_vehicle or hp <= 0.0 or downed or _grenades <= 0 or game == null:
		return
	stop_emote()
	reset_idle()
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
	var gm := StandardMaterial3D.new()
	gm.albedo_color = Color(0.20, 0.32, 0.18)
	gm.roughness = 0.5
	gm.metallic = 0.3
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

# Landing rules:
# - drop under 2.2m (level or uphill jumps, gentle slopes): nothing
# - drop 2.2..8m: a harmless roll
# - over 8m, a really high place: roll and damage
const ROLL_DROP := 2.2
const HURT_DROP := 8.0
const TRIP_CHANCE := 0.001 # per jump landing, and per second of running, on a hill

func evaluate_landing(takeoff_y: float, landing_y: float) -> Dictionary:
	var drop: float = takeoff_y - landing_y
	if drop < ROLL_DROP:
		return {"roll": false, "damage": 0.0, "drop": drop}
	trigger_roll()
	if drop <= HURT_DROP:
		return {"roll": true, "damage": 0.0, "drop": drop}
	var fall_dmg: float = clampf(8.0 + (drop - HURT_DROP) * 12.0, 8.0, 90.0)
	if game != null:
		game.damage_player(fall_dmg, null, "fall")
	return {"roll": true, "damage": fall_dmg, "drop": drop}

func _on_hill() -> bool:
	return is_on_floor() and get_floor_normal().y < 0.94

func trigger_roll() -> void:
	if _roll_t > 0.0:
		return
	stop_emote()
	reset_idle()
	_roll_t = ROLL_DUR
	var fwd := Vector3(-sin(_yaw), 0.0, -cos(_yaw))
	var horiz := Vector3(velocity.x, 0.0, velocity.z)
	_roll_dir = horiz.normalized() if horiz.length() > 0.6 else fwd
	if game != null and game.sfx != null:
		game.sfx.play("roll", -3.0, 0.08)

func fire_once() -> void:
	if swimming:
		return
	if in_vehicle or hp <= 0.0 or downed or is_rolling():
		return
	stop_emote()
	reset_idle()
	if _swap_t > 0.0:
		return
	_refresh_build_mode()
	if build_mode:
		_place_build_piece()
		return
	if _fire_cd > 0.0 or _reload_t > 0.0:
		return
	var w: Dictionary = current_weapon()
	var wid: String = str(w["id"])
	var is_melee: bool = GameData.is_melee_weapon(wid)
	if not is_melee:
		if int(w["cur"]) <= 0:
			start_reload()
			return
		w["cur"] = int(w["cur"]) - 1

	_fire_cd = float(w["rate"])
	if wid == "hands":
		_guard_t = 2.5
	if wid == "sniper":
		_sniper_aim_t = 1.40
	if is_melee:
		_swing_dur = clampf(float(w["rate"]) * 0.88, 0.28, 0.50)
		_swing_t = 0.001

	_recoil_kick = 0.13 if wid == "sniper" else (0.10 if wid == "shotgun" else (0.04 if is_melee else 0.045))
	_pitch = clampf(_pitch + (0.045 if wid == "sniper" else (0.032 if wid == "shotgun" else (0.0 if is_melee else 0.013))), -1.32, 1.32)

	if game != null and game.sfx != null:
		game.sfx.play(str(w["sfx"]), -3.5)
	if not is_melee and game != null:
		game.emit_noise(global_position, 8.0 if wid == "bow" else 45.0)

	if not is_melee and wid != "bow":
		_muzzle_t = 0.055
		_muzzle_light.light_energy = 5.5

	# Exact 3D Jolt Physics Raycast (supports multi-pellet Shotgun spread & melee reach!)
	var cam_origin: Vector3 = camera.global_position
	var cam_basis: Basis = camera.global_transform.basis
	var cam_fwd: Vector3 = -cam_basis.z
	var max_range: float = float(w["range"])
	var pellets: int = maxi(1, int(w["pellets"]))
	var spread: float = float(w["spread"]) * (0.25 if scoped else 1.0)
	var dmg: float = float(w["dmg"])
	var imp_mag: float = float(w["imp"]) / float(pellets)

	var tracer_from: Vector3 = _tp_rig.get_muzzle_world_pos() if (_tp_rig.visible) else _fp_rig.get_muzzle_world_pos()
	var space: PhysicsDirectSpaceState3D = get_world_3d().direct_space_state
	var any_hit: bool = false
	var any_head: bool = false

	for p_i in range(pellets):
		var ray_dir: Vector3 = cam_fwd
		if spread > 0.0001 and (pellets > 1 or not scoped):
			var sx: float = randf_range(-spread, spread)
			var sy: float = randf_range(-spread, spread)
			ray_dir = (cam_fwd + cam_basis.x * sx + cam_basis.y * sy).normalized()
		var from: Vector3 = cam_origin
		var chest: Vector3 = global_position + Vector3.UP * 1.45
		if is_melee:
			from += ray_dir * maxf(0.0, (chest - cam_origin).dot(ray_dir))
		var ray_end: Vector3 = from + ray_dir * max_range
		var q := PhysicsRayQueryParameters3D.create(from, ray_end, 1 | 4 | 8 | 16)
		q.exclude = [get_rid()]
		var hit: Dictionary = space.intersect_ray(q)
		if is_melee and hit.is_empty():
			q.from = chest
			q.to = chest + ray_dir * max_range
			hit = space.intersect_ray(q)
		var hit_pos: Vector3 = ray_end

		if not hit.is_empty():
			hit_pos = hit["position"]
			var collider: Object = hit["collider"]
			if collider is Node3D and (collider as Node3D).get_meta("is_zombie", false):
				var z: Node3D = collider as Node3D
				var sc: float = float(z.get("scale_mult"))
				var is_head: bool = hit_pos.y >= z.global_position.y + 1.36 * sc
				var final_dmg: float = dmg * (2.5 if is_head else 1.0)
				z.call("take_damage", final_dmg, is_head, ray_dir * imp_mag, hit_pos, wid)
				any_hit = true
				if is_head:
					any_head = true
			elif collider is Node3D and (collider as Node3D).get_meta("is_animal", false):
				var owner_an: Variant = (collider as Node3D).get_meta("animal_owner", null)
				if owner_an != null and is_instance_valid(owner_an):
					owner_an.call("take_damage", dmg, hit_pos)
					any_hit = true
			elif collider is RigidBody3D:
				var rb: RigidBody3D = collider as RigidBody3D
				var rel_pos: Vector3 = hit_pos - rb.global_position
				rb.apply_impulse(ray_dir * imp_mag * 0.55, rel_pos)
				if game != null and game.world != null:
					game.world.spawn_impact_burst(hit_pos, Color(0.95, 0.75, 0.35), 3 if pellets > 1 else 5)
					if rb.get_meta("explosive_barrel", false):
						game.world.damage_barrel(rb, dmg)
						any_hit = true
			elif collider is Node and (collider as Node).has_meta("wobj"):
				if game != null and game.world != null and game.world.props != null:
					var pmsg: String = game.world.props.hit((collider as Node).get_meta("wobj"), dmg, is_melee)
					if pmsg != "":
						any_hit = true
						if game.hud != null:
							game.hud.show_toast(pmsg, 1.2)
					game.world.spawn_impact_burst(hit_pos, Color(0.55, 0.38, 0.20), 3 if pellets > 1 else 5)
			elif collider is Node and (collider as Node).has_meta("door"):
				var dr: WorldDoor = (collider as Node).get_meta("door")
				if is_instance_valid(dr):
					dr.damage(dmg)
				if game != null and game.world != null:
					game.world.spawn_impact_burst(hit_pos, Color(0.82, 0.80, 0.76), 2 if pellets > 1 else 4)
			else:
				if game != null and game.world != null and p_i < 3:
					game.world.spawn_impact_burst(hit_pos, Color(0.82, 0.80, 0.76), 2 if pellets > 1 else 4)

		if not is_melee and game != null and game.world != null and p_i < 3:
			game.world.spawn_tracer(tracer_from, hit_pos)

	# Melee gathering (chop trees / mine rocks) + real tool durability decrement!
	if is_melee and not any_hit and game != null and game.world != null:
		var harv: Dictionary = game.world.try_harvest_near(global_position + Vector3(-sin(_yaw), 0.0, -cos(_yaw)) * 1.8, wid)
		if bool(harv.get("hit", false)):
			var got: Dictionary = harv["items"]
			if game.inventory != null:
				var parts: PackedStringArray = PackedStringArray()
				var defs: Dictionary = SurvivalInventory.get_item_defs()
				for gk in got.keys():
					game.inventory.add(str(gk), int(got[gk]))
					parts.append("+%d %s" % [int(got[gk]), str((defs.get(str(gk), {"name": str(gk)}) as Dictionary)["name"])])
				var dur_res: Dictionary = game.inventory.damage_tool(wid, 1)
				if bool(dur_res.get("broken", false)) and game.hud != null:
					game.hud.show_toast("انكسرت الأداة! اصنع واحدة جديدة من الشنطة ← الصناعة", 2.4)
				elif game.hud != null:
					game.hud.show_toast("  ".join(parts), 1.5)
			if game.sfx != null:
				game.sfx.play("chop" if str(harv["kind"]) == "tree" else "mine", -4.0)
			game.world.spawn_impact_burst(harv["pos"] as Vector3, Color(0.65, 0.45, 0.22) if str(harv["kind"]) == "tree" else Color(0.75, 0.78, 0.82), 5)

	if any_hit and game != null:
		if is_melee and game.inventory != null:
			game.inventory.damage_tool(wid, 1)
		if game.sfx != null:
			game.sfx.play("headshot" if any_head else "hit", -4.0)
			game.sfx.play_gore(any_head)
		if game.hud != null:
			game.hud.show_hitmarker(any_head)

	if not is_melee and int(w["cur"]) <= 0:
		start_reload()

# Head bob, strafe lean, landing dip, sprint FOV and screen shake.
func _update_camera_motion(delta: float) -> void:
	var h_spd: float = Vector2(velocity.x, velocity.z).length()
	var running: float = clampf((h_spd - 6.0) / 2.6, 0.0, 1.0)
	var amp: float = lerpf(0.045, 0.095, running)
	if crouching:
		amp = 0.030
	elif prone:
		amp = 0.040
	if scoped:
		amp *= 0.15
	_land_dip = lerpf(_land_dip, 0.0, minf(1.0, delta * 6.0))
	var sx: float = sin(_bob_phase) * amp * 0.75 * _bob_amt
	var sy: float = (absf(sin(_bob_phase)) - 0.6) * amp * _bob_amt - _land_dip
	if _shake_t > 0.0:
		_shake_t = maxf(0.0, _shake_t - delta * 2.4)
		sx += randf_range(-1.0, 1.0) * _shake_t * 0.22
		sy += randf_range(-1.0, 1.0) * _shake_t * 0.22
	camera.h_offset = sx
	camera.v_offset = sy
	var strafe: float = (global_transform.basis.inverse() * velocity).x
	var lean: float = sin(_bob_phase) * lerpf(0.006, 0.014, running) * _bob_amt - clampf(strafe / 8.0, -1.0, 1.0) * 0.022
	camera.rotation.z = lerpf(camera.rotation.z, 0.0 if scoped else lean, minf(1.0, delta * 12.0))
	if not scoped:
		var base_fov: float = game.settings.fov if game.settings != null else 72.0
		camera.fov = lerpf(camera.fov, base_fov + 8.0 * running, minf(1.0, delta * 5.0))

func _update_build_preview() -> void:
	if game == null or game.world == null or game.world.structures == null:
		return
	if not build_mode or in_vehicle:
		game.world.structures.set_active(false)
		return
	game.world.structures.update_ghost(camera, self)

func _place_build_piece() -> void:
	if game == null or game.world == null or game.world.structures == null:
		return
	var r: Dictionary = game.world.structures.try_place()
	if game.hud != null:
		game.hud.show_toast(str(r.get("msg", "")), 1.6)
	if bool(r.get("ok", false)):
		if game.has_method("record_built_piece"):
			game.record_built_piece()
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
	if _sniper_aim_t > 0.0:
		_sniper_aim_t = maxf(0.0, _sniper_aim_t - delta)
	if _swing_t > 0.0:
		_swing_t += delta
		if _swing_t >= _swing_dur:
			_swing_t = 0.0
	if _reload_t > 0.0:
		var was: float = 1.0 - _reload_t / _reload_total
		_reload_t -= delta
		var now: float = 1.0 - _reload_t / _reload_total
		for ev in _reload_events:
			if was < float(ev[0]) and now >= float(ev[0]) and game != null and game.sfx != null:
				game.sfx.play(str(ev[1]), -3.0, 0.04)
		if _reload_t <= 0.0:
			var w: Dictionary = current_weapon()
			var need: int = int(w["mag"]) - int(w["cur"])
			var take: int = mini(need, int(w["res"]))
			w["cur"] = int(w["cur"]) + take
			w["res"] = int(w["res"]) - take

	if _swap_t > 0.0:
		_swap_t = maxf(0.0, _swap_t - delta)
		if _swap_pending and _swap_t <= SWAP_DUR * 0.5:
			_swap_pending = false
			_show_current_weapon()
	_guard_t = maxf(0.0, _guard_t - delta)
	_refresh_build_mode()

	if fire_held and not build_mode and not is_rolling():
		var w: Dictionary = current_weapon()
		if bool(w["auto"]) and _fire_cd <= 0.0 and _reload_t <= 0.0:
			fire_once()

	# Cancel emote when moving
	var moving_input: bool = move_input.length() > 0.10
	if moving_input:
		reset_idle()
		if is_emoting():
			stop_emote()
	elif _emote_forced_tp and not is_emoting():
		# One-shot emote finished -> restore 1st-person automatically!
		_emote_forced_tp = false
		_sync_camera_mode()

	# Landing roll timer
	var roll_u: float = 0.0
	if _roll_t > 0.0:
		_roll_t = maxf(0.0, _roll_t - delta)
		roll_u = 1.0 - (_roll_t / ROLL_DUR)

	# Smooth camera orientation + roll dip + screen shake
	rotation.y = _yaw
	var roll_eye_dip: float = sin(roll_u * PI) * 0.58 if roll_u > 0.0 else 0.0
	var target_eye_y: float = (1.04 if crouching else 1.62) - roll_eye_dip
	if prone:
		target_eye_y = 0.85 if (third_person and not scoped) else 0.45
	_cam_pivot.position.y = lerpf(_cam_pivot.position.y, target_eye_y, minf(1.0, delta * 14.0))
	_cam_pivot.rotation.x = _pitch

	_update_camera_motion(delta)

	_recoil_kick = lerpf(_recoil_kick, 0.0, minf(1.0, delta * 14.0))

	# Gamepad / Bluetooth Controller analog stick polling (respects Deadzone & Sensitivity!)
	if Input.get_connected_joypads().size() > 0 and game.settings != null:
		var dz: float = game.settings.gamepad_deadzone
		var lx: float = Input.get_joy_axis(0, JOY_AXIS_LEFT_X)
		var ly: float = Input.get_joy_axis(0, JOY_AXIS_LEFT_Y)
		if Vector2(lx, ly).length() > dz:
			move_input = Vector2(lx, ly)
			sprint_pressed = Input.is_joy_button_pressed(0, JOY_BUTTON_LEFT_STICK) or ly < -0.82
		var rx: float = Input.get_joy_axis(0, JOY_AXIS_RIGHT_X)
		var ry: float = Input.get_joy_axis(0, JOY_AXIS_RIGHT_Y)
		if Vector2(rx, ry).length() > dz:
			look_delta(rx * delta * 2.2 * game.settings.gamepad_sens, ry * delta * 1.8 * game.settings.gamepad_sens)

	# 4 Survival Vitals Simulation (Hunger, Thirst, Stamina & Low-Vital Drain)
	var eff_move: Vector2 = move_input
	if auto_run and eff_move.length() < 0.15:
		eff_move = Vector2(0.0, -1.0)
	_update_swim_state()
	_update_breath(delta)
	var want_sprint: bool = (sprint_pressed or auto_run) and eff_move.y < -0.2 and not crouching and not prone and stamina > 4.0
	if want_sprint and Vector2(velocity.x, velocity.z).length() > 2.5:
		stamina = maxf(0.0, stamina - delta * 11.5)
	else:
		stamina = minf(100.0, stamina + delta * (14.0 if hunger > 20.0 else 6.0))
	hunger = maxf(0.0, hunger - delta * 0.14)
	thirst = maxf(0.0, thirst - delta * 0.21)
	if hunger <= 0.1 or thirst <= 0.1:
		hp = maxf(1.0, hp - delta * 1.4)

	# Jolt CharacterBody3D locomotion + Lake Swimming buoyancy
	var in_water: bool = swimming or (global_position.y < WorldBuilder.WATER_Y - 0.5 and not game.in_cave)
	if roll_u > 0.0:
		velocity.x = _roll_dir.x * 5.2
		velocity.z = _roll_dir.z * 5.2
	else:
		var spd: float = 3.2 if (crouching or in_water) else (8.6 if want_sprint else 5.8)
		if swimming:
			spd = 4.6 if want_sprint else 3.0
		if prone:
			spd = 0.75 if downed else 1.3
		var fwd_vec := Vector3(-sin(_yaw), 0.0, -cos(_yaw))
		var right_vec := Vector3(cos(_yaw), 0.0, -sin(_yaw))
		var wish: Vector3 = right_vec * eff_move.x + fwd_vec * (-eff_move.y)
		if wish.length() > 1.0:
			wish = wish.normalized()
		var accel: float = 14.0 if (is_on_floor() or in_water) else 4.5
		velocity.x = lerpf(velocity.x, wish.x * spd, minf(1.0, delta * accel))
		velocity.z = lerpf(velocity.z, wish.z * spd, minf(1.0, delta * accel))

	if swimming:
		_was_airborne = false
		velocity.y = lerpf(velocity.y, _swim_vertical(eff_move, 4.6 if want_sprint else 3.0), minf(1.0, delta * 6.0))
	elif is_on_floor():
		if _was_airborne:
			_land_dip = clampf((_air_peak_y - global_position.y) * 0.09, 0.03, 0.30)
			var landed: Dictionary = evaluate_landing(_air_start_y, global_position.y)
			if not landed.roll and _air_peak_y - _air_start_y > 0.5 and _on_hill() and randf() < TRIP_CHANCE:
				trigger_roll()
			_was_airborne = false
		_air_start_y = global_position.y
		_air_peak_y = global_position.y
	else:
		if not _was_airborne:
			_was_airborne = true
			_air_start_y = global_position.y
			_air_peak_y = global_position.y
		else:
			_air_peak_y = maxf(_air_peak_y, global_position.y)
		velocity.y -= 18.5 * delta

	move_and_slide()

	# Keep inside massive 1000x1000m playable perimeter
	var inside := WorldTerrain.clamp_playable(global_position)
	if inside != global_position:
		global_position = inside

	# Track real exploration distance for achievements (خفيف الحركة!)
	var cur_flat := Vector2(global_position.x, global_position.z)
	var step_dist: float = cur_flat.distance_to(_last_flat_pos)
	_last_flat_pos = cur_flat
	if step_dist > 0.01 and step_dist < 8.0 and game.profile != null:
		game.profile.distance_walked += step_dist
		_dist_acc += step_dist
		if _dist_acc >= 5.0:
			_dist_acc = 0.0
			game.profile.check_achievements()

	# Physically push Jolt RigidBody3D crates & barrels when walking into them!
	for ci in range(get_slide_collision_count()):
		var c: KinematicCollision3D = get_slide_collision(ci)
		var col_obj: Object = c.get_collider()
		if col_obj is RigidBody3D and (col_obj as RigidBody3D).get_meta("physics_prop", false):
			var rb: RigidBody3D = col_obj as RigidBody3D
			rb.apply_central_impulse(-c.get_normal() * 14.0)

	# 10-Second Idle Weapon Inspection Timer In-Game + Biome Surface Footsteps!
	var h_spd: float = Vector2(velocity.x, velocity.z).length()
	_noise_cd -= delta
	if want_sprint and h_spd > 6.0 and _on_hill() and randf() < TRIP_CHANCE * delta:
		trigger_roll() # caught a foot on the slope
	if want_sprint and h_spd > 6.0 and is_on_floor() and _noise_cd <= 0.0:
		_noise_cd = 0.4
		game.emit_noise(global_position, 16.0)
	var prev_phase: float = _bob_phase
	var grounded_move: bool = is_on_floor() and h_spd > 0.5 and not swimming and not is_rolling()
	if grounded_move:
		var rate: float = (3.0 + h_spd * 2.0) if prone else (4.6 + h_spd * 1.35)
		_bob_phase = fposmod(_bob_phase + delta * rate, TAU)
	_bob_amt = lerpf(_bob_amt, 1.0 if grounded_move else 0.0, minf(1.0, delta * 8.0))
	# A footstep lands every half stride, in time with the legs and the camera.
	if grounded_move and h_spd > 1.0 and not prone and int(prev_phase / PI) != int(_bob_phase / PI):
		if game != null and game.sfx != null and game.world != null:
			var step_snd: String = "step_grass"
			if game.world.road_dist(global_position.x, global_position.z) < 5.5:
				step_snd = "step_concrete"
			else:
				var bio: String = game.world.get_biome_at(global_position.x, global_position.z)
				if bio == "snow":
					step_snd = "step_snow"
				elif bio == "desert":
					step_snd = "step_sand"
			game.sfx.play(step_snd, -12.0 if crouching else -8.0, 0.14)
		if game != null and game.world != null and game.world.tracks != null:
			var ground: String = game.world.surface_at(global_position.x, global_position.z)
			if ground == "sand" or ground == "snow":
				game.world.tracks.add_foot(global_position, atan2(velocity.x, velocity.z), ground == "snow")
	var inspect_u: float = 0.0
	var is_still: bool = is_on_floor() and h_spd < 0.25 and not fire_held and _reload_t <= 0.0 and not scoped and not is_rolling() and not is_emoting() and _swing_t <= 0.0
	if is_still:
		if _inspect_t > 0.0:
			_inspect_t += delta
			inspect_u = clampf(_inspect_t / INSPECT_DUR, 0.0, 1.0)
			if _inspect_t >= INSPECT_DUR:
				_inspect_t = 0.0
				_idle_t = 0.0
		else:
			_idle_t += delta
			if _idle_t >= 10.0:
				trigger_idle_inspect()
	else:
		reset_idle()

	# Update BOTH 3P Spec-Ops Operator Rig AND Outfit-Matched 1P Arms Rig!
	var swing_u: float = clampf(_swing_t / _swing_dur, 0.0, 1.0) if _swing_t > 0.0 else 0.0
	var reload_u: float = clampf(1.0 - (_reload_t / _reload_total), 0.0, 1.0) if _reload_t > 0.0 else 0.0
	var sniper_aiming: bool = scoped or (_sniper_aim_t > 0.0) or crouching or fire_held
	var stow: float = sin((1.0 - _swap_t / SWAP_DUR) * PI) if _swap_t > 0.0 else 0.0
	var local_v: Vector3 = global_transform.basis.inverse() * velocity
	var move_local := Vector2(local_v.x, -local_v.z)
	move_local = move_local.normalized() if move_local.length() > 0.3 else Vector2(0.0, 1.0)
	for rig in [_tp_rig, _fp_rig]:
		if rig != null:
			rig.stow = stow
			rig.sprinting = want_sprint and not fire_held and not scoped
			rig.ext_phase = _bob_phase
			rig.move_local = move_local
			rig.guard = _guard_t > 0.0
			rig.reload_shells = _reload_shells
			rig.pose_prone = prone and not downed

	if _tp_rig != null:
		# Prone or swimming: lay the whole body face-down, centred over the capsule.
		var lay: float = minf(1.0, delta * 8.0)
		var flat: float = -PI * 0.5 if prone else 0.0
		var off: Vector3 = Vector3(0.0, 0.22, 0.85) if prone else Vector3.ZERO
		if downed: # flat on his back
			flat = PI * 0.5
			off = Vector3(0.0, 0.22, -0.90)
		if swimming:
			# Upright treading when still; stretched out along the stroke when
			# moving, tipping up or down with the dive.
			var stroke: float = clampf(velocity.length() / 1.6, 0.0, 1.0)
			var tilt: float = clampf(atan2(velocity.y, maxf(0.5, h_spd)), -1.2, 1.2) if head_under else 0.0
			flat = (-PI * 0.47 + tilt) * stroke
			# At the surface the stretched body rides on top of the water.
			var ride: float = 1.05 if head_under else lerpf(1.05, 1.36, stroke)
			off = Vector3(0.0, ride, 0.0) - Basis(Vector3.RIGHT, flat) * Vector3(0.0, 1.05, 0.0)
		_tp_rig.rotation.x = lerpf(_tp_rig.rotation.x, flat, lay)
		_tp_rig.position = _tp_rig.position.lerp(off, lay)
		if swimming:
			_tp_rig.update_swim(delta, clampf(velocity.length() / 1.6, 0.0, 1.0))
		else:
			_tp_rig.update_full_body(
				delta, h_spd * (0.6 if prone else 1.0), is_on_floor(), crouching, 0.0 if prone else _pitch, _recoil_kick,
				swing_u, sniper_aiming, roll_u, inspect_u, _inspect_style, reload_u
			)
	if _fp_rig != null:
		_fp_rig.position.y = lerpf(_fp_rig.position.y, -0.7 if swimming else 0.0, minf(1.0, delta * 8.0))
	if _fp_rig != null and _fp_rig.visible:
		_fp_rig.update_fp_arms(
			delta, h_spd, _recoil_kick, swing_u, sniper_aiming, inspect_u, _inspect_style, reload_u
		)

	_update_build_preview()
