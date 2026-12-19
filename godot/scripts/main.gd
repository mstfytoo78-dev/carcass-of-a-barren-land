extends Node3D
class_name ZombieGame

# Zombie Dayjur v1.8.2 (Stage A) — Main Coordinator (Godot 4.4 + Native Jolt Physics)
# Orchestrates:
# - 1:1 3D Lobby & Full-Height Vault + Saved Worlds / Create World + Full 5-Tab Settings & Control Editor
# - Live Cloud Services (Rankings + Cloud Account Vault) + PlayerProfile XP/Level/Achievements
# - Real Converted OGG Zombie/Gore Audio + Surface Footsteps + Dynamic Vehicle Engine
# - Live Jolt Physics Survival Arena + Automated Headless Self-Test!

var settings: GameSettings
var profile: PlayerProfile
var world_saves: WorldSaveManager
var cloud: CloudServices
var sfx: SfxGen
var world: WorldBuilder
var player: PlayerController
var vehicle: TacticalVehicle
var lobby: LobbyManager
var modals: LobbyModals
var hud: GameHUD

var _sun: DirectionalLight3D
var _env: WorldEnvironment

var in_lobby: bool = true
var is_playing: bool = false
var in_vehicle: bool = false
var kills: int = 0
var wave: int = 1
var day_num: int = 1
var physics_engine_name: String = "Jolt Physics"

var active_world: Dictionary = {}
var _user_built_nodes: Array[Node3D] = []
var _zombies: Array[ZombieAI] = []
var _ragdolls: Array[ZombieRagdoll] = []
var _spawn_timer: float = 1.5
var _regen_delay: float = 0.0
var _autosave_t: float = 0.0
var _time_of_day: float = 0.28

func _ready() -> void:
	physics_engine_name = str(ProjectSettings.get_setting("physics/3d/physics_engine", "Jolt Physics"))
	_setup_lighting_and_sky()

	settings = GameSettings.new()
	profile = PlayerProfile.new()
	world_saves = WorldSaveManager.new()

	cloud = CloudServices.new()
	add_child(cloud)
	cloud.setup(profile)

	sfx = SfxGen.new()
	add_child(sfx)
	sfx.set_settings(settings)

	world = WorldBuilder.new()
	add_child(world)
	world.setup(self)

	player = PlayerController.new()
	add_child(player)
	player.setup(self, Vector3(0.0, 0.25, 4.5), profile.outfit_id, profile.lobby_weapon_id)

	vehicle = TacticalVehicle.new()
	add_child(vehicle)
	vehicle.setup(self, Vector3(7.5, 0.85, 2.5))

	hud = GameHUD.new()
	add_child(hud)
	hud.setup(self)

	lobby = LobbyManager.new()
	add_child(lobby)
	lobby.setup(self, profile)

	modals = LobbyModals.new()
	add_child(modals)
	modals.setup(self)

	apply_settings()

	in_lobby = true
	is_playing = false
	hud.set_hud_visible(false)

	_spawn_wave_batch(6)

	if OS.get_cmdline_user_args().has("--selftest"):
		call_deferred("_run_selftest")

func _setup_lighting_and_sky() -> void:
	var sky_mat := ProceduralSkyMaterial.new()
	sky_mat.sky_top_color = Color(0.16, 0.34, 0.62)
	sky_mat.sky_horizon_color = Color(0.68, 0.56, 0.44)
	sky_mat.ground_bottom_color = Color(0.14, 0.13, 0.12)
	sky_mat.ground_horizon_color = Color(0.45, 0.40, 0.34)
	sky_mat.sun_angle_max = 18.0

	var sky := Sky.new()
	sky.sky_material = sky_mat

	var env_res := Environment.new()
	env_res.background_mode = Environment.BG_SKY
	env_res.sky = sky
	env_res.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	env_res.ambient_light_energy = 0.72
	env_res.tonemap_mode = Environment.TONE_MAPPER_ACES
	env_res.fog_enabled = true
	env_res.fog_light_color = Color(0.62, 0.56, 0.50)
	env_res.fog_density = 0.0042

	_env = WorldEnvironment.new()
	_env.environment = env_res
	add_child(_env)

	_sun = DirectionalLight3D.new()
	_sun.light_color = Color(1.0, 0.94, 0.82)
	_sun.light_energy = 1.45
	_sun.shadow_enabled = true
	_sun.shadow_bias = 0.05
	_sun.directional_shadow_max_distance = 62.0
	_sun.rotation_degrees = Vector3(-42.0, -35.0, 0.0)
	add_child(_sun)

func apply_settings() -> void:
	if settings == null:
		return
	var vp: Viewport = get_viewport()
	if vp != null:
		var sc: float = settings.get_resolution_scale()
		if settings.quality == "ultra_smooth":
			sc = minf(sc, 0.68)
		vp.scaling_3d_scale = clampf(sc, 0.50, 1.35)
		vp.msaa_3d = Viewport.MSAA_DISABLED if (settings.quality == "ultra_smooth" or settings.quality == "low") else Viewport.MSAA_2X

	if _sun != null:
		var sh_ok: bool = settings.shadows and settings.quality != "ultra_smooth"
		_sun.shadow_enabled = sh_ok
		_sun.directional_shadow_max_distance = 95.0 if settings.quality == "ultra" else (72.0 if settings.quality == "high" else 52.0)

	if _env != null and _env.environment != null:
		_env.environment.tonemap_exposure = 1.18 if settings.hdr else 1.02

	if lobby != null:
		lobby.apply_audio_settings()
	if hud != null:
		hud.apply_custom_layout()
	if player != null:
		player._sync_camera_mode()

func enter_world(world_id: String) -> void:
	var wdata: Dictionary = world_saves.load_world_state(world_id)
	if wdata.is_empty():
		wdata = world_saves.create_world(world_saves.next_default_name(), "", true)
	active_world = wdata
	kills = int(active_world.get("kills", 0))
	wave = maxi(1, int(active_world.get("wave", 1)))
	day_num = maxi(1, int(active_world.get("day", 1)))
	_time_of_day = float(active_world.get("time_of_day", 0.28))

	# Clear any user-built blocks from a previously loaded world, then restore this world's structures!
	for nd in _user_built_nodes:
		if is_instance_valid(nd):
			nd.queue_free()
	_user_built_nodes.clear()

	var pieces: Variant = active_world.get("built_pieces", [])
	if pieces is Array and world != null:
		for p in pieces:
			if p is Dictionary:
				var idx: int = int(p.get("t", 0))
				var pos := Vector3(float(p.get("x", 0.0)), float(p.get("y", 0.0)), float(p.get("z", 0.0)))
				var yaw_d: float = float(p.get("r", 0.0))
				_spawn_restored_piece(idx, pos, yaw_d)

	start_game()
	var pp: Variant = active_world.get("player_pos", [])
	if pp is Array and pp.size() == 3 and player != null:
		player.global_position = Vector3(float(pp[0]), float(pp[1]), float(pp[2]))
		player.velocity = Vector3.ZERO
	if hud != null:
		hud.show_toast("تم الدخول إلى: %s (اليوم %d)" % [str(active_world.get("name", "عالم البقاء")), day_num], 3.0)

func _spawn_restored_piece(piece_idx: int, pos: Vector3, yaw_deg: float) -> void:
	if world == null:
		return
	var mat: StandardMaterial3D = world._mat_wood
	var body: StaticBody3D
	if piece_idx == 0:
		body = world.add_static_box(pos, Vector3(3.0, 0.24, 3.0), mat, Vector3(0.0, yaw_deg, 0.0))
	elif piece_idx == 1:
		body = world.add_static_box(pos, Vector3(3.0, 2.8, 0.24), mat, Vector3(0.0, yaw_deg, 0.0))
	else:
		body = world.add_static_box(pos, Vector3(2.8, 0.24, 3.8), mat, Vector3(30.0, yaw_deg, 0.0))
	_user_built_nodes.append(body)

func record_built_piece(piece_idx: int, pos: Vector3, yaw_deg: float) -> void:
	if not active_world.is_empty():
		if not active_world.has("built_pieces") or not (active_world["built_pieces"] is Array):
			active_world["built_pieces"] = []
		(active_world["built_pieces"] as Array).append({"t": piece_idx, "x": pos.x, "y": pos.y, "z": pos.z, "r": yaw_deg})
	if profile != null:
		profile.total_builds += 1
		profile.add_xp(12)

func save_current_world() -> void:
	if active_world.is_empty() or world_saves == null:
		return
	active_world["kills"] = kills
	active_world["wave"] = wave
	active_world["day"] = day_num
	active_world["time_of_day"] = _time_of_day
	if player != null:
		active_world["player_pos"] = [player.global_position.x, player.global_position.y, player.global_position.z]
		active_world["player_hp"] = player.hp
	world_saves.save_world_state(str(active_world["id"]), active_world)

func start_game() -> void:
	in_lobby = false
	is_playing = true
	in_vehicle = false
	_autosave_t = 0.0
	if modals != null and modals.is_open():
		modals.close_modal()
	if lobby != null:
		lobby.set_active(false)
	if player != null and profile != null:
		player.apply_outfit(profile.outfit_id)
		player.setup_loadout(profile.lobby_weapon_id)
		player.hp = player.max_hp
		player.stop_emote()
		player.set_in_vehicle(false)
		player.camera.current = true
	if vehicle != null:
		vehicle.set_occupied(false)
	if hud != null:
		hud.rebuild_hotbar()
		hud.set_hud_visible(true)
		hud.show_pause(false)
		hud.show_death(false)

func toggle_pause() -> void:
	if in_lobby or not is_playing:
		return
	save_current_world()
	is_playing = false
	if sfx != null:
		sfx.update_engine(false, 0.0)
	if hud != null:
		hud.show_pause(true)

func resume_game() -> void:
	if in_lobby:
		return
	is_playing = true
	if hud != null:
		hud.show_pause(false)

func return_to_lobby() -> void:
	save_current_world()
	is_playing = false
	in_lobby = true
	if sfx != null:
		sfx.update_engine(false, 0.0)
	if in_vehicle and vehicle != null and player != null:
		in_vehicle = false
		vehicle.set_occupied(false)
		player.set_in_vehicle(false)
	if player != null:
		player.fire_held = false
		player.move_input = Vector2.ZERO
		player.stop_emote()
	if hud != null:
		hud.set_hud_visible(false)
	if lobby != null:
		lobby.set_active(true)

func toggle_vehicle() -> void:
	if not is_playing or vehicle == null or player == null:
		return
	if in_vehicle:
		in_vehicle = false
		vehicle.set_occupied(false)
		if sfx != null:
			sfx.update_engine(false, 0.0)
		player.global_position = vehicle.get_exit_position()
		player.velocity = Vector3.ZERO
		player.set_in_vehicle(false)
		hud.show_toast("نزلت من السيارة")
	else:
		if player.global_position.distance_to(vehicle.global_position) < 5.4:
			in_vehicle = true
			player.set_in_vehicle(true)
			vehicle.set_occupied(true)
			hud.show_toast("تقود سيارة Jolt 4x4 — جرّب القفز من المنصة ودهس الزومبي!", 3.0)

func action_toggle_build() -> void:
	if player == null or in_vehicle:
		return
	player.toggle_build_mode()
	if player.build_mode:
		var pnames: Array[String] = ["أرضية/سقف", "جدار", "درج"]
		hud.show_toast("وضع البناء: %s — اضغط زر الإطلاق للتثبيت!" % pnames[player.build_piece_idx], 2.4)
	else:
		hud.show_toast("عدت لوضع القتال")

func action_spawn_barrels() -> void:
	if world == null:
		return
	var anchor: Vector3 = get_target_position()
	world.spawn_extra_barrels_near(anchor)
	hud.show_toast("تم إنزال براميل متفجرة وصناديق فيزيائية حولك!", 2.5)

func action_spawn_wave() -> void:
	wave += 1
	if profile != null and wave > profile.best_wave:
		profile.best_wave = wave
		profile.save_profile()
	_spawn_wave_batch(6 + mini(wave, 6))
	hud.show_toast("موجة جديدة رقم %d — استعد!" % wave, 2.5)

func get_target_position() -> Vector3:
	if in_vehicle and vehicle != null:
		return vehicle.global_position
	return player.global_position

func damage_player(amt: float) -> void:
	if not is_playing or in_vehicle or player.hp <= 0.0:
		return
	player.hp = maxf(0.0, player.hp - amt)
	_regen_delay = 5.0
	player.add_shake(0.35)
	if sfx != null:
		sfx.play("hurt", -4.0)
	if player.hp <= 0.0:
		is_playing = false
		save_current_world()
		hud.show_death(true)

func respawn_player() -> void:
	player.hp = player.max_hp
	player._grenades = 6
	for w in player.weapons:
		if not GameData.is_melee_weapon(str(w["id"])):
			w["cur"] = int(w["mag"])
			w["res"] = int(w["mag"]) * 5
	in_vehicle = false
	vehicle.set_occupied(false)
	player.set_in_vehicle(false)
	player.global_position = Vector3(0.0, 0.35, 4.5)
	player.velocity = Vector3.ZERO
	player.camera.current = true
	is_playing = true
	hud.show_death(false)
	hud.show_toast("عدت للقتال بكامل صحتك وذخيرتك!", 2.5)

func on_zombie_killed(z: ZombieAI, is_headshot: bool, ragdoll_node: ZombieRagdoll) -> void:
	_zombies.erase(z)
	if is_instance_valid(ragdoll_node):
		_ragdolls.append(ragdoll_node)
		while _ragdolls.size() > 12:
			_ragdolls.pop_front()
	kills += 1
	if profile != null:
		profile.total_kills += 1
		if is_headshot:
			profile.total_headshots += 1
		profile.add_xp(35 if is_headshot else 20)
	if is_headshot:
		hud.show_toast("إصابة رأس! (+35 XP)", 1.3)
	if kills % 5 == 0:
		player._grenades = mini(player._grenades + 2, 12)
		for w in player.weapons:
			if not GameData.is_melee_weapon(str(w["id"])):
				w["res"] = mini(int(w["res"]) + int(w["mag"]), int(w["mag"]) * 8)
		hud.show_toast("مكافأة %d قتل: +2 قنابل وذخيرة إضافية!" % kills, 2.2)

func on_explosion(center: Vector3, radius: float, force: float, max_dmg: float) -> void:
	if sfx != null:
		sfx.play("explosion", -0.5)
	var p_dist: float = get_target_position().distance_to(center)
	if p_dist < radius * 2.4:
		player.add_shake(clampf(1.0 - p_dist / (radius * 2.4), 0.15, 1.0))

	var snap: Array[ZombieAI] = _zombies.duplicate()
	for z in snap:
		if not is_instance_valid(z):
			continue
		var diff: Vector3 = z.global_position + Vector3(0.0, 1.0, 0.0) - center
		var d: float = diff.length()
		if d < radius:
			var falloff: float = 1.0 - (d / radius)
			var dir: Vector3 = (diff / maxf(d, 0.1) + Vector3(0.0, 0.72, 0.0)).normalized()
			z.take_damage(max_dmg * (0.45 + falloff * 0.85), false, dir * force * (0.6 + falloff * 0.9), z.global_position + Vector3(0.0, 1.0, 0.0))

	for rd in _ragdolls:
		if is_instance_valid(rd):
			rd.apply_blast(center, radius, force * 0.85)

	if vehicle != null:
		var vd: Vector3 = vehicle.global_position - center
		var dist_v: float = vd.length()
		if dist_v < radius and dist_v > 0.1:
			var f_v: float = 1.0 - (dist_v / radius)
			vehicle.apply_central_impulse(((vd / dist_v) + Vector3(0.0, 0.45, 0.0)).normalized() * 3400.0 * f_v)

func _spawn_wave_batch(count: int) -> void:
	var anchor: Vector3 = get_target_position()
	for i in range(count):
		if _zombies.size() >= 18:
			break
		var ang: float = randf_range(0.0, TAU)
		var dist: float = randf_range(20.0, 36.0)
		var sx: float = clampf(anchor.x + cos(ang) * dist, -66.0, 66.0)
		var sz: float = clampf(anchor.z + sin(ang) * dist, -66.0, 66.0)
		var sy: float = world.get_terrain_height(sx, sz) + 0.35
		var roll: float = randf()
		var kind: String = "brute" if roll > 0.84 else ("runner" if roll > 0.52 else "walker")
		var z := ZombieAI.new()
		world.add_child(z)
		z.setup(self, kind)
		z.global_position = Vector3(sx, sy, sz)
		_zombies.append(z)

func _process(delta: float) -> void:
	if in_lobby:
		return

	var prev_t: float = _time_of_day
	_time_of_day = fmod(_time_of_day + delta * 0.0022, 1.0)
	if _time_of_day < prev_t:
		day_num += 1
	var sun_elev: float = lerpf(-22.0, -68.0, absf(sin(_time_of_day * PI)))
	_sun.rotation_degrees = Vector3(sun_elev, -35.0 + _time_of_day * 180.0, 0.0)

	if not is_playing:
		return

	# Dynamic Vehicle Engine Audio
	if sfx != null:
		sfx.update_engine(in_vehicle and vehicle != null, float(vehicle.get_speed_kmh()) if vehicle != null else 0.0)

	# Periodic World Auto-Save every 20 seconds
	_autosave_t += delta
	if _autosave_t >= 20.0:
		_autosave_t = 0.0
		save_current_world()

	if _regen_delay > 0.0:
		_regen_delay -= delta
	elif player.hp > 0.0 and player.hp < player.max_hp:
		player.hp = minf(player.max_hp, player.hp + delta * 4.5)

	_spawn_timer -= delta
	if _spawn_timer <= 0.0:
		_spawn_timer = 5.5
		if _zombies.size() < 7:
			wave += 1
			if profile != null and wave > profile.best_wave:
				profile.best_wave = wave
				profile.save_profile()
			_spawn_wave_batch(5 + mini(wave, 5))
			hud.show_toast("بدأت الموجة %d!" % wave, 2.2)

func _assert_test(cond: bool, msg: String) -> bool:
	if not cond:
		printerr("=== SELFTEST FAIL: %s ===" % msg)
		get_tree().quit(1)
		return false
	return true

func _run_selftest() -> void:
	print("=== SELFTEST START (v1.8.2 Stage A — 1:1 Lobby, Icons, Modals, Saved Worlds, Settings, Audio & Fall Physics) ===")
	await get_tree().process_frame
	await get_tree().process_frame

	# 1. Verify crisp native IconGen icons
	for ic_nm in ["fire", "scope", "jump", "crouch", "reload", "grenade", "eye", "pause", "dance", "vault", "settings", "rankings", "achievements", "online", "world", "mic", "speaker", "chat"]:
		var tex: ImageTexture = IconGen.get_icon(ic_nm)
		if not _assert_test(tex != null and tex.get_width() == 64, "IconGen failed for: " + ic_nm):
			return

	# 2. Verify Lobby, Full-Height Vault, Outfits, 14 Weapons & 8 Emotes
	if not _assert_test(in_lobby and lobby != null and lobby.active and lobby.camera.current, "Lobby should be active"):
		return
	lobby.open_vault(true)
	await get_tree().process_frame
	lobby.select_vault_tab("outfits")
	for o in GameData.get_outfits():
		lobby.equip_outfit(str(o["id"]))
	lobby.equip_outfit("crimson")
	var expected_jacket: Color = GameData.get_outfit("crimson")["jacket"] as Color
	if not _assert_test(lobby.hero.get_jacket_color().is_equal_approx(expected_jacket), "Lobby hero jacket mismatch"):
		return
	lobby.select_vault_tab("weapons")
	for w in GameData.get_weapons():
		lobby.equip_weapon(str(w["id"]))
	lobby.equip_weapon("sniper")
	lobby.select_vault_tab("emotes")
	for e in GameData.get_emotes():
		lobby.trigger_emote(str(e["id"]))
	lobby.open_vault(false)
	await get_tree().process_frame

	# 3. Verify ALL Stage A Lobby Modals (Worlds, Create World, 5-Tab Settings, Controls Editor, Profile, Rankings, Achievements, Online, Update Info)
	for m in ["worlds", "create_world", "profile", "rankings", "achievements", "online", "update_info", "controls_edit"]:
		modals.open_modal(m)
		await get_tree().process_frame
		if not _assert_test(modals.active_modal == m, "Modal failed to open: " + m):
			return
	for st in ["basic", "graphics", "audio", "lang", "about"]:
		modals.settings_tab = st
		modals.open_modal("settings")
		await get_tree().process_frame
	modals.close_modal()
	await get_tree().process_frame

	# 4. Create Saved World -> Enter -> Verify Outfit Sync (3P + FP Arms) + Weapons + Build Save -> Delete test world!
	var tw: Dictionary = world_saves.create_world("عالم اختبار", "2027", true)
	var tw_id: String = str(tw["id"])
	enter_world(tw_id)
	await get_tree().process_frame
	await get_tree().physics_frame
	if not _assert_test(is_playing and not in_lobby and player.camera.current, "World enter failed"):
		return
	if not _assert_test(player.get_tp_jacket_color().is_equal_approx(expected_jacket), "3P jacket mismatch"):
		return
	if not _assert_test(player.get_fp_jacket_color().is_equal_approx(expected_jacket), "FP sleeves mismatch"):
		return

	for i in range(player.weapons.size()):
		player.select_weapon(i)
		player.fire_once()
		await get_tree().physics_frame
	record_built_piece(0, Vector3(3.0, 0.5, 3.0), 0.0)
	save_current_world()
	var reloaded: Dictionary = world_saves.load_world_state(tw_id)
	if not _assert_test((reloaded.get("built_pieces", []) as Array).size() >= 1, "Saved world should persist built pieces"):
		return

	# 5. Verify Fall-Damage & Landing Roll Physics
	player.hp = 100.0
	var r1: Dictionary = player.evaluate_landing(10.0, 8.8)
	if not _assert_test(not bool(r1["roll"]) and float(r1["damage"]) == 0.0, "1.2m drop failed"):
		return
	var r2: Dictionary = player.evaluate_landing(10.0, 7.2)
	if not _assert_test(bool(r2["roll"]) and float(r2["damage"]) == 0.0 and player.is_rolling(), "2.8m roll failed"):
		return
	player._roll_t = 0.0
	var r3: Dictionary = player.evaluate_landing(10.0, 4.5)
	if not _assert_test(bool(r3["roll"]) and float(r3["damage"]) > 0.0 and player.hp < 100.0, "5.5m drop failed"):
		return

	# 6. Return to Lobby & cleanup test world
	toggle_pause()
	await get_tree().process_frame
	return_to_lobby()
	await get_tree().process_frame
	world_saves.delete_world(tw_id)
	if not _assert_test(in_lobby and lobby.active and lobby.camera.current, "Return to lobby failed"):
		return

	print("=== SELFTEST PASS ===")
	get_tree().quit(0)
