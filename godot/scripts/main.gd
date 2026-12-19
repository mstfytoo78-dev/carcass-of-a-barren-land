extends Node3D
class_name ZombieGame

# Zombie Dayjur v1.8.2.C (Stage B) — Main Coordinator (Godot 4.4 + Native Jolt Physics)
# Orchestrates:
# - Huge 1000x1000m Multi-Biome Open World (Mountains, Hills, Forest, Snow, Desert, Lakes, Highways,
#   Gas Station, Trader, Enterable Houses, Mega Towers, Military Camp, 5 Underground Caves, Wildlife)
# - Interactive World Map + Circular Minimap/Radar + Waypoints + Persistent Saved Places
# - 4 Survival Vitals (HP/Hunger/Thirst/Stamina), Survival Inventory, Durability, Crafting & Trader Shop
# - 6-Tab Settings, Grid Foot & Vehicle Control Editors, 3-Tab Real-Players Rankings, Branded Cloud Login
# - Real Converted OGG Zombie/Gore Audio + 3D Spatial Audio + Vehicle Volume + Achievement Unlock Banners!

var settings: GameSettings
var profile: PlayerProfile
var world_saves: WorldSaveManager
var inventory: SurvivalInventory
var cloud: CloudServices
var sfx: SfxGen
var world: WorldBuilder
var world_events: WorldEvents = null
var _dmg_invuln_t: float = 0.0
var player: PlayerController
var vehicle: TacticalVehicle
var world_map: WorldMapUI
var crafting_ui: CraftingUI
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
var _animals: Array[WildAnimal] = []
var _ragdolls: Array[ZombieRagdoll] = []
var _spawn_timer: float = 2.0
var _regen_delay: float = 0.0
var _autosave_t: float = 0.0
var _time_of_day: float = 0.20 # Starts bright morning ~08:48!

func _ready() -> void:
	physics_engine_name = str(ProjectSettings.get_setting("physics/3d/physics_engine", "Jolt Physics"))
	_setup_lighting_and_sky()

	settings = GameSettings.new()
	profile = PlayerProfile.new()
	world_saves = WorldSaveManager.new()
	inventory = SurvivalInventory.new()

	cloud = CloudServices.new()
	add_child(cloud)
	cloud.setup(profile)

	sfx = SfxGen.new()
	add_child(sfx)
	sfx.set_settings(settings)

	world = WorldBuilder.new()
	add_child(world)
	world.setup(self, 2026182)

	player = PlayerController.new()
	add_child(player)
	player.setup(self, world.spawn_pos, profile.outfit_id, profile.lobby_weapon_id)

	vehicle = TacticalVehicle.new()
	add_child(vehicle)
	vehicle.setup(self, world.vehicle_spawn_pos)

	world_map = WorldMapUI.new()
	add_child(world_map)
	world_map.setup(self)

	crafting_ui = CraftingUI.new()
	add_child(crafting_ui)
	crafting_ui.setup(self)

	hud = GameHUD.new()
	add_child(hud)
	hud.setup(self)

	lobby = LobbyManager.new()
	add_child(lobby)
	lobby.setup(self, profile)

	modals = LobbyModals.new()
	add_child(modals)
	modals.setup(self)

	profile.achievement_unlocked.connect(_on_achievement_unlocked)

	apply_settings()

	in_lobby = true
	is_playing = false
	hud.set_hud_visible(false)

	if OS.get_cmdline_user_args().has("--selftest"):
		call_deferred("_run_selftest")

func _on_achievement_unlocked(_title: String, subtitle: String, xp_reward: int) -> void:
	if hud != null and is_playing:
		hud.show_achievement_toast(subtitle, xp_reward)

func _setup_lighting_and_sky() -> void:
	var sky_mat := ProceduralSkyMaterial.new()
	sky_mat.sky_top_color = Color(0.18, 0.42, 0.78)
	sky_mat.sky_horizon_color = Color(0.68, 0.76, 0.86)
	sky_mat.ground_bottom_color = Color(0.18, 0.22, 0.16)
	sky_mat.ground_horizon_color = Color(0.55, 0.62, 0.68)
	sky_mat.sun_angle_max = 18.0

	var sky := Sky.new()
	sky.sky_material = sky_mat

	var env_res := Environment.new()
	env_res.background_mode = Environment.BG_SKY
	env_res.sky = sky
	env_res.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	env_res.ambient_light_energy = 0.78
	env_res.tonemap_mode = Environment.TONE_MAPPER_ACES
	env_res.fog_enabled = true
	env_res.fog_light_color = Color(0.66, 0.74, 0.82)
	env_res.fog_density = 0.0022

	_env = WorldEnvironment.new()
	_env.environment = env_res
	add_child(_env)

	_sun = DirectionalLight3D.new()
	_sun.light_color = Color(1.0, 0.96, 0.86)
	_sun.light_energy = 1.55
	_sun.shadow_enabled = true
	_sun.shadow_bias = 0.05
	_sun.directional_shadow_max_distance = 72.0
	_sun.rotation_degrees = Vector3(-46.0, -35.0, 0.0)
	add_child(_sun)

func apply_settings() -> void:
	if settings == null:
		return
	Engine.max_fps = settings.fps_cap

	var vp: Viewport = get_viewport()
	if vp != null:
		var sc: float = settings.get_resolution_scale()
		if settings.render_engine == "ultra_smooth":
			sc = minf(sc, 0.76)
		vp.scaling_3d_scale = clampf(sc, 0.50, 1.35)
		vp.msaa_3d = Viewport.MSAA_DISABLED if (settings.render_engine == "ultra_smooth" or settings.quality == "low") else Viewport.MSAA_2X

	if _sun != null:
		var sh_lvl: int = settings.shadow_level
		_sun.shadow_enabled = (sh_lvl > 0)
		var sh_dists: Array[float] = [0.0, 38.0, 62.0, 92.0, 130.0]
		_sun.directional_shadow_max_distance = sh_dists[clampi(sh_lvl, 0, 4)]

	if _env != null and _env.environment != null:
		_env.environment.tonemap_exposure = 1.15 if settings.hdr else 1.00
		_env.environment.fog_density = 0.0036 if settings.render_dist <= 50 else (0.0022 if settings.render_dist <= 75 else 0.0012)

	if world != null:
		world.apply_graphics_quality(settings.quality)
	if lobby != null:
		lobby.apply_audio_settings()
	if hud != null:
		hud.apply_custom_layout()
	if player != null:
		player._sync_camera_mode()
	if vehicle != null:
		vehicle.apply_camera_settings()

func clean_memory_now() -> void:
	while _ragdolls.size() > 4:
		var rd: ZombieRagdoll = _ragdolls.pop_front()
		if is_instance_valid(rd):
			rd.queue_free()
	if hud != null and is_playing:
		hud.show_toast("تم تنظيف الذاكرة المؤقتة وتحسين السلاسة!", 2.2)

func _clear_entities() -> void:
	for z in _zombies:
		if is_instance_valid(z): z.queue_free()
	_zombies.clear()
	for a in _animals:
		if is_instance_valid(a): a.queue_free()
	_animals.clear()
	for rd in _ragdolls:
		if is_instance_valid(rd): rd.queue_free()
	_ragdolls.clear()
	for nd in _user_built_nodes:
		if is_instance_valid(nd): nd.queue_free()
	_user_built_nodes.clear()

func enter_world(world_id: String) -> void:
	var wdata: Dictionary = world_saves.load_world_state(world_id)
	if wdata.is_empty():
		wdata = world_saves.create_world(world_saves.next_default_name(), "", true)
	active_world = wdata
	kills = int(active_world.get("kills", 0))
	wave = maxi(1, int(active_world.get("wave", 1)))
	day_num = maxi(1, int(active_world.get("day", 1)))
	_time_of_day = float(active_world.get("time_of_day", 0.20))

	_clear_entities()

	# Rebuild the 1000x1000m open world deterministically from this world's seed!
	var w_seed: int = int(active_world.get("seed", 2026182))
	if world != null:
		world.rebuild_world(w_seed)
		world.apply_graphics_quality(settings.quality)

	# Restore survival inventory & saved map places
	if active_world.has("inventory"):
		inventory.load_dict(active_world["inventory"])
	else:
		inventory.reset_starter_kit()
	if world_map != null:
		world_map.has_waypoint = false
		world_map.load_saved_places(active_world.get("saved_places", []))

	# Restore user-built pieces
	var pieces: Variant = active_world.get("built_pieces", [])
	if pieces is Array and world != null:
		for p in pieces:
			if p is Dictionary:
				_spawn_restored_piece(int(p.get("t", 0)), Vector3(float(p.get("x", 0.0)), float(p.get("y", 0.0)), float(p.get("z", 0.0))), float(p.get("r", 0.0)))

	start_game()

	# Position player cleanly (either saved open-world pos or fresh Highway A spawn!)
	var pp: Variant = active_world.get("player_pos", [])
	var use_spawn: Vector3 = world.spawn_pos
	if pp is Array and pp.size() == 3:
		var cand := Vector3(float(pp[0]), float(pp[1]), float(pp[2]))
		# Upgrade legacy Stage A origin [0, 0.3, 4.5] to scenic Highway A spawn!
		if cand.distance_to(Vector3(0.0, 0.30, 4.5)) > 1.0:
			var ty: float = world.get_terrain_height(cand.x, cand.z)
			use_spawn = Vector3(cand.x, maxf(cand.y, ty + 0.35), cand.z)

	if player != null:
		player.global_position = use_spawn
		player._last_flat_pos = Vector2(use_spawn.x, use_spawn.z)
		player.velocity = Vector3.ZERO
		player.hp = clampf(float(active_world.get("player_hp", 100.0)), 10.0, 100.0)
		player.hunger = clampf(float(active_world.get("player_hunger", 100.0)), 15.0, 100.0)
		player.thirst = clampf(float(active_world.get("player_thirst", 100.0)), 15.0, 100.0)
		player.stamina = clampf(float(active_world.get("player_stamina", 100.0)), 20.0, 100.0)

	if vehicle != null:
		vehicle.global_position = world.vehicle_spawn_pos
		vehicle.linear_velocity = Vector3.ZERO
		vehicle.angular_velocity = Vector3.ZERO
		vehicle.fuel = float(active_world.get("vehicle_fuel", 100.0))

	_animals = WildAnimal.spawn_pack(self, world, use_spawn, 12)
	_spawn_wave_batch(6)

	if hud != null:
		hud.show_toast("مرحباً في %s — استكشف الجبال والصحراء والثلوج ومحطة الوقود!" % str(active_world.get("name", "عالم البقاء")), 3.2)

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
		profile.check_achievements()

func save_current_world() -> void:
	if active_world.is_empty() or world_saves == null:
		return
	active_world["kills"] = kills
	active_world["wave"] = wave
	active_world["day"] = day_num
	active_world["time_of_day"] = _time_of_day
	active_world["inventory"] = inventory.to_dict()
	if world_map != null:
		active_world["saved_places"] = world_map.get_saved_places_data()
	if player != null:
		active_world["player_pos"] = [player.global_position.x, player.global_position.y, player.global_position.z]
		active_world["player_hp"] = player.hp
		active_world["player_hunger"] = player.hunger
		active_world["player_thirst"] = player.thirst
		active_world["player_stamina"] = player.stamina
	if vehicle != null:
		active_world["vehicle_fuel"] = vehicle.fuel
	world_saves.save_world_state(str(active_world["id"]), active_world)

func start_game() -> void:
	in_lobby = false
	is_playing = true
	in_vehicle = false
	_autosave_t = 0.0
	if modals != null and modals.is_open():
		modals.close_modal()
	if world_map != null and world_map.is_map_open:
		world_map.close_map()
	if crafting_ui != null and crafting_ui.is_open_flag:
		crafting_ui.close_ui()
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

func open_world_map() -> void:
	if in_lobby or world_map == null:
		return
	if crafting_ui != null and crafting_ui.is_open_flag:
		crafting_ui.close_ui()
	world_map.open_map()

func open_crafting(tab_id: String = "craft") -> void:
	if in_lobby or crafting_ui == null:
		return
	if world_map != null and world_map.is_map_open:
		world_map.close_map()
	# Defer UI rebuild out of touch input event to prevent Android crash when opening Trader/Crafting
	crafting_ui.call_deferred("open_tab", tab_id)

func action_sleep() -> void:
	if not is_playing or in_vehicle or player == null:
		return
	day_num += 1
	_time_of_day = 0.18
	player.hp = minf(player.max_hp, player.hp + 35.0)
	player.stamina = 100.0
	save_current_world()
	if hud != null:
		hud.show_toast("استيقظت في صباح اليوم %d (+35 صحة وطاقة كاملة)!" % day_num, 2.5)

func action_interact() -> void:
	if not is_playing or player == null:
		return
	if in_vehicle:
		toggle_vehicle()
		return
	if vehicle != null and player.global_position.distance_to(vehicle.global_position) < 5.0:
		toggle_vehicle()
		return
	if world == null:
		return
	var item: Dictionary = world.find_nearest_interactable(player.global_position, 4.4)
	if item.is_empty():
		return
	var res: Dictionary = world.trigger_interactable(item)
	var act: String = str(res.get("action", ""))
	if act == "door":
		if sfx != null: sfx.play("door", -4.0)
	elif act == "trader":
		open_crafting("trader")
	elif act == "gas":
		inventory.add("fuel", 2)
		if vehicle != null and vehicle.global_position.distance_to(player.global_position) < 18.0:
			vehicle.refuel(100.0)
		if sfx != null: sfx.play("pickup", -3.0)
		hud.show_toast("تمت تعبئة الوقود +2 جالون بنزين!", 2.2)
	elif act == "gas_empty":
		hud.show_toast("المضخة فارغة — ابحث عن مضخة أخرى أو التاجر!", 2.0)
	elif act == "crate" or act == "ore":
		var loot: Dictionary = res.get("loot", {})
		var defs: Dictionary = SurvivalInventory.get_item_defs()
		var parts: PackedStringArray = PackedStringArray()
		for lk in loot.keys():
			var q: int = int(loot[lk])
			inventory.add(str(lk), q)
			parts.append("+%d %s" % [q, str((defs.get(str(lk), {"name": str(lk)}) as Dictionary)["name"])])
		if sfx != null: sfx.play("mine" if act == "ore" else "pickup", -3.0)
		if profile != null:
			profile.add_xp(18)
		hud.show_toast("غنائم: " + " • ".join(parts), 2.8)

func craft_item(recipe: Dictionary) -> bool:
	if not inventory.craft(recipe):
		return false
	if sfx != null: sfx.play("craft", -3.0)
	if profile != null:
		profile.total_crafts += 1
		profile.add_xp(15)
		profile.check_achievements()
	var rid: String = str(recipe["id"])
	if rid.begins_with("ammo_") and player != null:
		for w in player.weapons:
			if not GameData.is_melee_weapon(str(w["id"])):
				w["res"] = int(w["res"]) + int(recipe["out"])
	if hud != null:
		var def: Dictionary = SurvivalInventory.get_item_defs().get(rid, {"name": rid})
		hud.show_toast("تم تصنيع: %s ×%d!" % [str(def["name"]), int(recipe["out"])], 2.0)
	return true

func consume_item(item_id: String) -> bool:
	var defs: Dictionary = SurvivalInventory.get_item_defs()
	if not defs.has(item_id) or not inventory.has(item_id):
		return false
	var d: Dictionary = defs[item_id]
	if not inventory.remove(item_id, 1):
		return false
	if player != null:
		player.hunger = clampf(player.hunger + float(d.get("food", 0.0)), 0.0, 100.0)
		player.thirst = clampf(player.thirst + float(d.get("water", 0.0)), 0.0, 100.0)
		player.hp = clampf(player.hp + float(d.get("heal", 0.0)), 0.0, player.max_hp)
		player.stamina = clampf(player.stamina + float(d.get("stamina", 0.0)), 0.0, 100.0)
	if sfx != null:
		sfx.play("drink" if float(d.get("water", 0.0)) > 20.0 else "eat", -4.0)
	if hud != null:
		hud.show_toast("استعملت: %s" % str(d["name"]), 1.8)
	return true

func equip_survival_weapon(wep_id: String) -> void:
	if player == null:
		return
	for i in range(player.weapons.size()):
		if str(player.weapons[i]["id"]) == wep_id:
			player.select_weapon(i)
			return
	var gdef: Dictionary = GameData.get_weapon(wep_id)
	if str(gdef["id"]) == wep_id:
		player.weapons.append(player._make_loadout_entry(gdef))
		player.select_weapon(player.weapons.size() - 1)
		if hud != null:
			hud.rebuild_hotbar()

func trade_offer(off: Dictionary) -> bool:
	var mode: String = str(off["mode"])
	var oid: String = str(off["id"])
	var qty: int = int(off["qty"])
	var price: int = int(off["price"])
	if mode == "buy":
		if inventory.coins < price:
			return false
		inventory.coins -= price
		inventory.add(oid, qty)
	else:
		if not inventory.remove(oid, qty):
			return false
		inventory.coins += price
	if sfx != null: sfx.play("pickup", -3.0)
	return true

func on_animal_hunted(animal: WildAnimal) -> void:
	_animals.erase(animal)
	inventory.add("raw_meat", 2)
	if animal.kind == "sheep":
		inventory.add("wool", 2)
	else:
		inventory.add("leather", 1)
	if profile != null:
		profile.total_hunts += 1
		profile.add_xp(25)
		profile.check_achievements()
	if hud != null:
		hud.show_toast("تم الصيد! +2 لحم نيء (+25 XP)", 2.2)

func toggle_pause() -> void:
	if in_lobby or not is_playing:
		return
	save_current_world()
	is_playing = false
	if sfx != null: sfx.update_engine(false, 0.0)
	if hud != null: hud.show_pause(true)

func resume_game() -> void:
	if in_lobby:
		return
	is_playing = true
	if hud != null: hud.show_pause(false)

func return_to_lobby() -> void:
	save_current_world()
	is_playing = false
	in_lobby = true
	if world_map != null and world_map.is_map_open: world_map.close_map()
	if crafting_ui != null and crafting_ui.is_open_flag: crafting_ui.close_ui()
	if sfx != null: sfx.update_engine(false, 0.0)
	if in_vehicle and vehicle != null and player != null:
		in_vehicle = false
		vehicle.set_occupied(false)
		player.set_in_vehicle(false)
	if player != null:
		player.fire_held = false
		player.move_input = Vector2.ZERO
		player.stop_emote()
	if hud != null: hud.set_hud_visible(false)
	if lobby != null: lobby.set_active(true)

func toggle_vehicle() -> void:
	if not is_playing or vehicle == null or player == null:
		return
	if in_vehicle:
		in_vehicle = false
		vehicle.set_occupied(false)
		if sfx != null: sfx.update_engine(false, 0.0)
		player.global_position = vehicle.get_exit_position()
		player.velocity = Vector3.ZERO
		player.set_in_vehicle(false)
		hud.show_toast("نزلت من المركبة")
	else:
		if player.global_position.distance_to(vehicle.global_position) < 5.4:
			in_vehicle = true
			player.set_in_vehicle(true)
			vehicle.set_occupied(true)
			hud.show_toast("تقود المركبة — الوقود: %d%%" % int(vehicle.fuel), 2.5)

func action_toggle_build() -> void:
	if player == null or in_vehicle:
		return
	player.toggle_build_mode()
	if player.build_mode:
		var pnames: Array[String] = ["أرضية/سقف", "جدار", "درج"]
		hud.show_toast("وضع البناء: %s — اضغط زر الإطلاق للتثبيت!" % pnames[player.build_piece_idx], 2.2)
	else:
		hud.show_toast("عدت لوضع القتال")

func get_target_position() -> Vector3:
	if in_vehicle and vehicle != null:
		return vehicle.global_position
	return player.global_position

func damage_player(amt: float) -> void:
	if not is_playing or in_vehicle or player.hp <= 0.0 or _dmg_invuln_t > 0.0:
		return
	_dmg_invuln_t = 0.38
	player.hp = maxf(0.0, player.hp - amt)
	_regen_delay = 5.0
	player.add_shake(0.35)
	if sfx != null: sfx.play("hurt", -4.0)
	if player.hp <= 0.0:
		is_playing = false
		save_current_world()
		hud.show_death(true)

func respawn_player() -> void:
	player.hp = player.max_hp
	player.hunger = 90.0
	player.thirst = 90.0
	player.stamina = 100.0
	player._grenades = 6
	for w in player.weapons:
		if not GameData.is_melee_weapon(str(w["id"])):
			w["cur"] = int(w["mag"])
			w["res"] = int(w["mag"]) * 5
	in_vehicle = false
	vehicle.set_occupied(false)
	player.set_in_vehicle(false)
	player.global_position = world.spawn_pos
	player.velocity = Vector3.ZERO
	player.camera.current = true
	is_playing = true
	hud.show_death(false)
	hud.show_toast("عدت للقتال بكامل صحتك!", 2.4)

func on_zombie_killed(z: ZombieAI, is_headshot: bool, ragdoll_node: ZombieRagdoll) -> void:
	_zombies.erase(z)
	if is_instance_valid(ragdoll_node):
		_ragdolls.append(ragdoll_node)
		while _ragdolls.size() > 10:
			var old_rd: ZombieRagdoll = _ragdolls.pop_front()
			if is_instance_valid(old_rd): old_rd.queue_free()
	kills += 1
	inventory.coins += 3
	if profile != null:
		profile.total_kills += 1
		if is_headshot: profile.total_headshots += 1
		profile.add_xp(35 if is_headshot else 20)
		profile.check_achievements()
	if is_headshot:
		hud.show_toast("إصابة رأس! (+35 XP • +3 ذهب)", 1.4)

func on_explosion(center: Vector3, radius: float, force: float, max_dmg: float) -> void:
	if sfx != null: sfx.play_at("explosion", center, 0.0)
	var p_dist: float = get_target_position().distance_to(center)
	if p_dist < radius * 2.4:
		player.add_shake(clampf(1.0 - p_dist / (radius * 2.4), 0.15, 1.0))

	var snap: Array[ZombieAI] = _zombies.duplicate()
	for z in snap:
		if not is_instance_valid(z): continue
		var diff: Vector3 = z.global_position + Vector3(0.0, 1.0, 0.0) - center
		var d: float = diff.length()
		if d < radius:
			var falloff: float = 1.0 - (d / radius)
			var dir: Vector3 = (diff / maxf(d, 0.1) + Vector3(0.0, 0.72, 0.0)).normalized()
			z.take_damage(max_dmg * (0.45 + falloff * 0.85), false, dir * force * (0.6 + falloff * 0.9), z.global_position + Vector3(0.0, 1.0, 0.0))

	for rd in _ragdolls:
		if is_instance_valid(rd): rd.apply_blast(center, radius, force * 0.85)
	if vehicle != null:
		var vd: Vector3 = vehicle.global_position - center
		var dist_v: float = vd.length()
		if dist_v < radius and dist_v > 0.1:
			vehicle.apply_central_impulse(((vd / dist_v) + Vector3(0.0, 0.45, 0.0)).normalized() * 3400.0 * (1.0 - dist_v / radius))

func _spawn_wave_batch(count: int) -> void:
	if world == null:
		return
	var anchor: Vector3 = get_target_position()
	for _i in range(count):
		if _zombies.size() >= 16:
			break
		var ang: float = randf_range(0.0, TAU)
		var dist: float = randf_range(26.0, 52.0)
		var sx: float = clampf(anchor.x + cos(ang) * dist, -WorldBuilder.PLAYABLE_LIMIT + 10.0, WorldBuilder.PLAYABLE_LIMIT - 10.0)
		var sz: float = clampf(anchor.z + sin(ang) * dist, -WorldBuilder.PLAYABLE_LIMIT + 10.0, WorldBuilder.PLAYABLE_LIMIT - 10.0)
		var sy: float = world.get_terrain_height(sx, sz)
		if sy < WorldBuilder.WATER_Y + 0.5:
			continue
		var roll: float = randf()
		var kind: String = "brute" if roll > 0.84 else ("runner" if roll > 0.52 else "walker")
		var z := ZombieAI.new()
		world.add_child(z)
		z.setup(self, kind)
		z.global_position = Vector3(sx, sy + 0.35, sz)
		_zombies.append(z)

func trigger_flare_supply_drop(pos: Vector3) -> void:
	if world_events != null:
		world_events.call_supply_drop(pos + Vector3(12.0, 0.0, 12.0))

func _process(delta: float) -> void:
	if _dmg_invuln_t > 0.0:
		_dmg_invuln_t = maxf(0.0, _dmg_invuln_t - delta)
	if world_events == null and world != null:
		world_events = WorldEvents.new()
		add_child(world_events)
		world_events.setup(self)
	if world_events != null and is_playing and player != null:
		world_events.step(delta, day_num, _time_of_day, player.global_position)
	if profile != null:
		profile.tick_playtime(delta)
	if in_lobby:
		return

	var prev_t: float = _time_of_day
	_time_of_day = fmod(_time_of_day + delta * 0.0016, 1.0)
	if _time_of_day < prev_t:
		day_num += 1
	var sun_elev: float = lerpf(-18.0, -68.0, absf(sin(_time_of_day * PI)))
	_sun.rotation_degrees = Vector3(sun_elev, -35.0 + _time_of_day * 180.0, 0.0)

	if not is_playing:
		return

	if sfx != null:
		sfx.update_engine(in_vehicle and vehicle != null, float(vehicle.get_speed_kmh()) if vehicle != null else 0.0)

	_autosave_t += delta
	if _autosave_t >= 20.0:
		_autosave_t = 0.0
		save_current_world()

	if _regen_delay > 0.0:
		_regen_delay -= delta
	elif player.hp > 0.0 and player.hp < player.max_hp and player.hunger > 45.0 and player.thirst > 45.0:
		player.hp = minf(player.max_hp, player.hp + delta * 2.2)

	_spawn_timer -= delta
	if _spawn_timer <= 0.0:
		_spawn_timer = 7.5
		if _zombies.size() < 7:
			wave += 1
			if profile != null and wave > profile.best_wave:
				profile.best_wave = wave
				profile.save_profile()
			_spawn_wave_batch(5 + mini(wave, 4))

func _assert_test(cond: bool, msg: String) -> bool:
	if not cond:
		printerr("=== SELFTEST FAIL: %s ===" % msg)
		get_tree().quit(1)
		return false
	return true

func _run_selftest() -> void:
	print("=== SELFTEST START (v1.8.2.C Stage B — 1000m Multi-Biome Open World, World Map, Survival, 6-Tab Settings & Jolt HeightMap) ===")
	await get_tree().process_frame
	await get_tree().process_frame

	# 1. Verify crisp native IconGen icons (Stage A + Stage B)
	for ic_nm in ["fire", "map", "pin", "compass", "home", "camp", "swords", "pickaxe", "star", "diamond", "coin", "gas", "gamepad", "ram", "broom", "audio3d", "google", "discord", "github", "window_shoot", "trophy", "tree", "snow", "cactus"]:
		var tex: ImageTexture = IconGen.get_icon(ic_nm)
		if not _assert_test(tex != null and tex.get_width() == 64, "IconGen failed for: " + ic_nm):
			return

	# 2. Verify Lobby, Vault & Outfits
	if not _assert_test(in_lobby and lobby != null and lobby.active and lobby.camera.current, "Lobby should be active"):
		return
	lobby.open_vault(true)
	await get_tree().process_frame
	lobby.equip_outfit("crimson")
	lobby.open_vault(false)

	# 3. Verify ALL 11 Modals + ALL 6 Settings Tabs + 3 Rankings Tabs
	for m in ["worlds", "create_world", "profile", "account_login", "achievements", "online", "update_info", "controls_edit", "vehicle_controls_edit"]:
		modals.open_modal(m)
		await get_tree().process_frame
		if not _assert_test(modals.active_modal == m, "Modal failed to open: " + m):
			return
	for rt in ["daily", "kills", "online"]:
		modals.rankings_tab = rt
		modals.open_modal("rankings")
		await get_tree().process_frame
	for st in ["basic", "gamepad", "graphics", "audio", "lang", "about"]:
		modals.settings_tab = st
		modals.open_modal("settings")
		await get_tree().process_frame
	modals.close_modal()
	await get_tree().process_frame

	# 4. Create & Enter 1000x1000m Multi-Biome Open World -> Verify Biomes, Landmarks, Map Texture & Jolt HeightMap!
	var tw: Dictionary = world_saves.create_world("عالم المفتوح اختبار", "2027", true)
	var tw_id: String = str(tw["id"])
	enter_world(tw_id)
	await get_tree().process_frame
	await get_tree().physics_frame
	await get_tree().physics_frame
	if not _assert_test(is_playing and not in_lobby and player.camera.current, "World enter failed"):
		return

	if not _assert_test(world.get_biome_at(0.0, -320.0) == "snow", "North biome must be snow"):
		return
	if not _assert_test(world.get_biome_at(0.0, 0.0) == "forest", "Center biome must be forest"):
		return
	if not _assert_test(world.get_biome_at(160.0, 320.0) == "desert", "South biome must be desert"):
		return
	if not _assert_test(world.sites.size() >= 10 and world.cave_sites.size() >= 3, "Open world landmarks missing"):
		return
	var map_tex: ImageTexture = world.get_world_map_texture()
	if not _assert_test(map_tex != null and map_tex.get_width() == 256, "World map texture bake failed"):
		return

	# Verify Jolt HeightMapShape3D physics collision matches bilinear terrain height!
	var space: PhysicsDirectSpaceState3D = get_world_3d().direct_space_state
	for pt in [Vector2(0.0, 0.0), Vector2(120.0, -180.0), Vector2(-140.0, 180.0), Vector2(45.0, 75.0)]:
		var exp_y: float = world.get_terrain_height(pt.x, pt.y)
		var q := PhysicsRayQueryParameters3D.create(Vector3(pt.x, exp_y + 60.0, pt.y), Vector3(pt.x, exp_y - 60.0, pt.y), 1)
		var hit: Dictionary = space.intersect_ray(q)
		if not _assert_test(not hit.is_empty(), "HeightMap raycast missed at %s" % str(pt)):
			return
		var hit_y: float = (hit["position"] as Vector3).y
		if not _assert_test(absf(hit_y - exp_y) < 1.2, "HeightMap mismatch at %s: hit=%.2f exp=%.2f" % [str(pt), hit_y, exp_y]):
			return

	# 5. Verify Interactive World Map + Saved Places + Crafting + Consumables + Trader + Achievement Popup
	open_world_map()
	await get_tree().process_frame
	if not _assert_test(world_map.is_map_open, "World map failed to open"):
		return
	world_map.waypoint_world = Vector2(120.0, -90.0)
	world_map.has_waypoint = true
	world_map._save_place_at(Vector2(120.0, -90.0))
	world_map.close_map()

	open_crafting("craft")
	await get_tree().process_frame
	var crafted: bool = craft_item(SurvivalInventory.get_recipes()[0]) # Craft Axe
	if not _assert_test(crafted, "Crafting starter axe recipe failed"):
		return
	if not _assert_test(consume_item("canned"), "Consuming canned food failed"):
		return
	crafting_ui.close_ui()

	hud.show_achievement_toast("خفيف الحركة — الرتبة 1", 20)
	if not _assert_test(hud._ach_banner.visible, "Achievement toast banner failed"):
		return

	# 6. Verify Fall-Damage & Landing Roll Physics + Cleanup
	player.hp = 100.0
	var r2: Dictionary = player.evaluate_landing(10.0, 7.2)
	if not _assert_test(bool(r2["roll"]) and float(r2["damage"]) == 0.0, "2.8m roll failed"):
		return
	toggle_pause()
	await get_tree().process_frame
	return_to_lobby()
	await get_tree().process_frame
	world_saves.delete_world(tw_id)
	if not _assert_test(in_lobby and lobby.active and lobby.camera.current, "Return to lobby failed"):
		return

	print("=== SELFTEST PASS ===")
	get_tree().quit(0)
