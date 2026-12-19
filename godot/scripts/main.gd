extends Node3D
class_name ZombieGame

# Zombie Dayjur 2.0 — Main Coordinator (Godot 4.4 + Native Jolt Physics)

var sfx: SfxGen
var world: WorldBuilder
var player: PlayerController
var vehicle: TacticalVehicle
var hud: GameHUD

var _sun: DirectionalLight3D
var _env: WorldEnvironment
var _lobby_cam: Camera3D
var _lobby_ang: float = 0.0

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

	sfx = SfxGen.new()
	add_child(sfx)

	world = WorldBuilder.new()
	add_child(world)
	world.setup(self)

	player = PlayerController.new()
	add_child(player)
	player.setup(self, Vector3(0.0, 0.25, 4.5))

	vehicle = TacticalVehicle.new()
	add_child(vehicle)
	vehicle.setup(self, Vector3(7.5, 0.85, 2.5))

	_lobby_cam = Camera3D.new()
	_lobby_cam.fov = 65.0
	_lobby_cam.far = 360.0
	_lobby_cam.current = true
	add_child(_lobby_cam)

	hud = GameHUD.new()
	add_child(hud)
	hud.setup(self)

	# Pre-populate initial zombies so the compound feels alive immediately
	_spawn_wave_batch(6)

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
	is_playing = true
	in_vehicle = false
	_lobby_cam.current = false
	player.camera.current = true
	hud.show_menu(false)
	hud.show_toast("⚡ مرحباً بك في Zombie Dayjur — Godot 4 + %s!" % physics_engine_name, 3.6)

func toggle_pause() -> void:
	if not is_playing:
		return
	is_playing = false
	_lobby_cam.current = true
	hud.show_menu(true)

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
		if w["id"] != "axe":
			w["cur"] = w["mag"]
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
	# Refill a grenade & bit of ammo every 5 kills so combat stays nonstop!
	if kills % 5 == 0:
		player._grenades = mini(player._grenades + 2, 12)
		for w in player.weapons:
			if w["id"] != "axe":
				w["res"] = mini(int(w["res"]) + int(w["mag"]), int(w["mag"]) * 8)
		hud.show_toast("🎁 مكافأة %d قتل: +2 قنابل وذخيرة إضافية!" % kills, 2.2)

func on_explosion(center: Vector3, radius: float, force: float, max_dmg: float) -> void:
	if sfx != null:
		sfx.play("explosion", -0.5)
	var p_dist: float = get_target_position().distance_to(center)
	if p_dist < radius * 2.4:
		player.add_shake(clampf(1.0 - p_dist / (radius * 2.4), 0.15, 1.0))

	# Blast all live zombies into flying articulated Jolt Ragdolls!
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

	# Toss existing Jolt ragdolls too!
	for rd in _ragdolls:
		if is_instance_valid(rd):
			rd.apply_blast(center, radius, force * 0.85)

	# Rock the 4-wheel Jolt SUV suspension when explosion hits nearby!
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
	# Gentle living sky lighting progression
	_time_of_day = fmod(_time_of_day + delta * 0.0022, 1.0)
	var sun_elev: float = lerpf(-22.0, -68.0, absf(sin(_time_of_day * PI)))
	_sun.rotation_degrees = Vector3(sun_elev, -35.0 + _time_of_day * 180.0, 0.0)

	if not is_playing:
		# Cinematic orbiting showcase camera over the live 3D compound while in Start Menu!
		_lobby_ang += delta * 0.24
		_lobby_cam.global_position = Vector3(cos(_lobby_ang) * 20.0, 10.5, sin(_lobby_ang) * 20.0 - 4.0)
		_lobby_cam.look_at(Vector3(-4.0, 2.2, -6.0), Vector3.UP)
		return

	# Gentle passive HP regeneration out of combat
	if _regen_delay > 0.0:
		_regen_delay -= delta
	elif player.hp > 0.0 and player.hp < player.max_hp:
		player.hp = minf(player.max_hp, player.hp + delta * 4.5)

	# Keep steady zombie waves coming
	_spawn_timer -= delta
	if _spawn_timer <= 0.0:
		_spawn_timer = 5.5
		if _zombies.size() < 7:
			wave += 1
			_spawn_wave_batch(5 + mini(wave, 5))
			hud.show_toast("🌊 بدأت الموجة %d!" % wave, 2.2)
