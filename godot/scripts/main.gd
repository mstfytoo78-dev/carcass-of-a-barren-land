extends Node3D
class_name ZombieGame

# Zombie Dayjur 2.0 — Main Coordinator (Godot 4.4 + Native Jolt Physics)
# Orchestrates 3D PUBG-Style Lobby + Full-Height Vault <-> Live Jolt Physics Combat Arena + Automated Self-Test.

var profile: PlayerProfile
var sfx: SfxGen
var world: WorldBuilder
var player: PlayerController
var vehicle: TacticalVehicle
var lobby: LobbyManager
var hud: GameHUD

var _sun: DirectionalLight3D
var _env: WorldEnvironment

var in_lobby: bool = true
var is_playing: bool = false
var in_vehicle: bool = false
var kills: int = 0
var wave: int = 1
var physics_engine_name: String = "Jolt Physics"

var _zombies: Array[ZombieAI] = []
var _ragdolls: Array[ZombieRagdoll] = []
var _spawn_timer: float = 1.5
var _regen_delay: float = 0.0
var _time_of_day: float = 0.28 # Golden afternoon start

func _ready() -> void:
	physics_engine_name = str(ProjectSettings.get_setting("physics/3d/physics_engine", "Jolt Physics"))
	_setup_lighting_and_sky()

	profile = PlayerProfile.new()

	sfx = SfxGen.new()
	add_child(sfx)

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

	in_lobby = true
	is_playing = false
	hud.set_hud_visible(false)

	# Pre-populate initial zombies so the compound feels alive immediately when entering match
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
	env_res.ambient_light_energy = 0.68
	env_res.tonemap_mode = Environment.TONE_MAPPER_ACES
	env_res.fog_enabled = true
	env_res.fog_light_color = Color(0.62, 0.56, 0.50)
	env_res.fog_density = 0.0045

	_env = WorldEnvironment.new()
	_env.environment = env_res
	add_child(_env)

	_sun = DirectionalLight3D.new()
	_sun.light_color = Color(1.0, 0.94, 0.82)
	_sun.light_energy = 1.45
	_sun.shadow_enabled = true
	_sun.shadow_bias = 0.04
	_sun.directional_shadow_max_distance = 110.0
	_sun.rotation_degrees = Vector3(-42.0, -35.0, 0.0)
	add_child(_sun)

func start_game() -> void:
	in_lobby = false
	is_playing = true
	in_vehicle = false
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
		hud.show_toast("⚡ مرحباً بك في Zombie Dayjur — Godot 4 + %s!" % physics_engine_name, 3.2)

func toggle_pause() -> void:
	if in_lobby or not is_playing:
		return
	is_playing = false
	if hud != null:
		hud.show_pause(true)

func resume_game() -> void:
	if in_lobby:
		return
	is_playing = true
	if hud != null:
		hud.show_pause(false)

func return_to_lobby() -> void:
	is_playing = false
	in_lobby = true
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
		player.global_position = vehicle.get_exit_position()
		player.velocity = Vector3.ZERO
		player.set_in_vehicle(false)
		hud.show_toast("🚪 نزلت من السيارة")
	else:
		if player.global_position.distance_to(vehicle.global_position) < 5.4:
			in_vehicle = true
			player.set_in_vehicle(true)
			vehicle.set_occupied(true)
			hud.show_toast("🚙 تقود سيارة Jolt 4x4 — جرّب القفز من المنصة أو دهس الزومبي!", 3.2)

func action_toggle_build() -> void:
	if player == null or in_vehicle:
		return
	player.toggle_build_mode()
	if player.build_mode:
		var pnames: Array[String] = ["أرضية/سقف", "جدار", "درج"]
		hud.show_toast("🧱 وضع البناء: %s — اضغط 🔥 للتثبيت فوق أي مبنى أو طابق!" % pnames[player.build_piece_idx], 2.5)
	else:
		hud.show_toast("🔫 عدت لوضع القتال")

func action_spawn_barrels() -> void:
	if world == null:
		return
	var anchor: Vector3 = get_target_position()
	world.spawn_extra_barrels_near(anchor)
	hud.show_toast("🛢️ تم إنزال براميل متفجرة وصناديق فيزيائية حولك! أطلق عليها 🔥", 2.8)

func action_spawn_wave() -> void:
	wave += 1
	_spawn_wave_batch(6 + mini(wave, 6))
	hud.show_toast("🧟 موجة جديدة رقم %d — استعد!" % wave, 2.8)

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
	hud.show_toast("💚 عدت للقتال بكامل صحتك وذخيرتك!", 2.5)

func on_zombie_killed(z: ZombieAI, is_headshot: bool, ragdoll_node: ZombieRagdoll) -> void:
	_zombies.erase(z)
	if is_instance_valid(ragdoll_node):
		_ragdolls.append(ragdoll_node)
		while _ragdolls.size() > 12:
			_ragdolls.pop_front()
	kills += 1
	if is_headshot:
		hud.show_toast("🎯 إصابة رأس! (+Ragdoll)", 1.3)
	if kills % 5 == 0:
		player._grenades = mini(player._grenades + 2, 12)
		for w in player.weapons:
			if not GameData.is_melee_weapon(str(w["id"])):
				w["res"] = mini(int(w["res"]) + int(w["mag"]), int(w["mag"]) * 8)
		hud.show_toast("🎁 مكافأة %d قتل: +2 قنابل وذخيرة إضافية!" % kills, 2.2)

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

	_time_of_day = fmod(_time_of_day + delta * 0.0022, 1.0)
	var sun_elev: float = lerpf(-22.0, -68.0, absf(sin(_time_of_day * PI)))
	_sun.rotation_degrees = Vector3(sun_elev, -35.0 + _time_of_day * 180.0, 0.0)

	if not is_playing:
		return

	if _regen_delay > 0.0:
		_regen_delay -= delta
	elif player.hp > 0.0 and player.hp < player.max_hp:
		player.hp = minf(player.max_hp, player.hp + delta * 4.5)

	_spawn_timer -= delta
	if _spawn_timer <= 0.0:
		_spawn_timer = 5.5
		if _zombies.size() < 7:
			wave += 1
			_spawn_wave_batch(5 + mini(wave, 5))
			hud.show_toast("🌊 بدأت الموجة %d!" % wave, 2.2)

func _assert_test(cond: bool, msg: String) -> bool:
	if not cond:
		printerr("=== SELFTEST FAIL: %s ===" % msg)
		get_tree().quit(1)
		return false
	return true

func _run_selftest() -> void:
	print("=== SELFTEST START (Phase 1 — Lobby, Vault, Weapons, IK, Emotes & Fall Physics) ===")
	await get_tree().process_frame
	await get_tree().process_frame

	if not _assert_test(in_lobby and lobby != null and lobby.active, "Lobby should be active on startup"):
		return
	if not _assert_test(lobby.camera != null and lobby.camera.current, "Lobby camera should be current"):
		return

	# 1. Test Vault open + all 3 tabs + all 6 outfits + all 14 weapons + all 8 emotes + hero rotation!
	lobby.open_vault(true)
	await get_tree().process_frame
	if not _assert_test(lobby.vault_open, "Vault should be open"):
		return

	lobby.select_vault_tab("outfits")
	for o in GameData.get_outfits():
		lobby.equip_outfit(str(o["id"]))
		await get_tree().process_frame
	lobby.equip_outfit("crimson")
	var expected_jacket: Color = GameData.get_outfit("crimson")["jacket"] as Color
	if not _assert_test(lobby.hero.get_jacket_color().is_equal_approx(expected_jacket), "Lobby hero jacket should match crimson outfit"):
		return

	lobby.select_vault_tab("weapons")
	for w in GameData.get_weapons():
		lobby.equip_weapon(str(w["id"]))
		lobby.rotate_hero(0.25)
		await get_tree().process_frame
	lobby.equip_weapon("sniper")
	await get_tree().process_frame

	lobby.select_vault_tab("emotes")
	for e in GameData.get_emotes():
		lobby.trigger_emote(str(e["id"]))
		await get_tree().process_frame
	lobby.open_vault(false)
	await get_tree().process_frame

	# 2. Enter match & verify Outfit sync across 3P AND FP Arms!
	start_game()
	await get_tree().process_frame
	await get_tree().physics_frame
	if not _assert_test(is_playing and not in_lobby and player.camera.current, "Match should start with player camera active"):
		return
	if not _assert_test(player.get_tp_jacket_color().is_equal_approx(expected_jacket), "3P rig jacket should match crimson outfit"):
		return
	if not _assert_test(player.get_fp_jacket_color().is_equal_approx(expected_jacket), "FP arms sleeves should match crimson outfit"):
		return

	# 3. Cycle every equipped in-game weapon in 3P & 1P, fire, scope, inspect & emote!
	for i in range(player.weapons.size()):
		player.select_weapon(i)
		player.fire_once()
		await get_tree().physics_frame
	player.toggle_view() # Switch to 1st-person arms view
	await get_tree().physics_frame
	player.trigger_idle_inspect()
	await get_tree().physics_frame
	player.toggle_view() # Back to 3rd-person
	player.play_emote("hiphop")
	await get_tree().physics_frame
	if not _assert_test(player.is_emoting(), "Player should be emoting"):
		return
	player.stop_emote()
	await get_tree().physics_frame

	# 4. Verify Fall-Damage & Landing Roll Rules (<2m nothing, 2..3.5m roll/0 dmg, >3.5m roll + scaled dmg)
	player.hp = 100.0
	var r1: Dictionary = player.evaluate_landing(10.0, 8.8) # drop 1.2m
	if not _assert_test(not bool(r1["roll"]) and float(r1["damage"]) == 0.0 and player.hp == 100.0, "1.2m drop must do 0 damage and no roll"):
		return
	var r2: Dictionary = player.evaluate_landing(10.0, 7.2) # drop 2.8m
	if not _assert_test(bool(r2["roll"]) and float(r2["damage"]) == 0.0 and player.hp == 100.0 and player.is_rolling(), "2.8m drop must trigger roll with 0 damage"):
		return
	player._roll_t = 0.0
	var r3: Dictionary = player.evaluate_landing(10.0, 4.5) # drop 5.5m
	if not _assert_test(bool(r3["roll"]) and float(r3["damage"]) > 0.0 and player.hp < 100.0, "5.5m drop must trigger roll AND fall damage"):
		return

	# 5. Pause -> Return to Lobby
	toggle_pause()
	await get_tree().process_frame
	return_to_lobby()
	await get_tree().process_frame
	if not _assert_test(in_lobby and lobby.active and lobby.camera.current, "Return to lobby should reactivate lobby cleanly"):
		return

	print("=== SELFTEST PASS ===")
	get_tree().quit(0)
