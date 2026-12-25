extends Node3D
class_name WorldEvents

# Zombie Dayjur v1.8.2.C — Dynamic World Events & Weather (Ported from js/worldEvents.js & js/sky.js)
# - Blood Moon every 5th night (crimson lighting, faster/stronger zombie hordes, warning banner)
# - Supply Drop Plane + Parachuting Loot Crate (periodic OR called by Flare Gun!)
# - Dynamic Weather cycle (Clear / Fog / Rain with lightweight 3D rain streaks around camera)

var game = null
var blood_moon_active: bool = false
var weather_mode: String = "clear" # "clear" | "fog" | "rain"
var _weather_timer: float = 120.0
var _plane_timer: float = 190.0

var _plane_node: Node3D = null
var _plane_dir: Vector3 = Vector3.FORWARD
var _plane_drop_pos: Vector3 = Vector3.ZERO
var _plane_dropped: bool = false

var _crates: Array[Dictionary] = []
var _rain_root: Node3D = null
var _rain_drops: Array[MeshInstance3D] = []

func setup(g) -> void:
	game = g
	name = "WorldEvents"
	_build_rain_pool()

func _build_rain_pool() -> void:
	_rain_root = Node3D.new()
	_rain_root.name = "RainFX"
	_rain_root.visible = false
	add_child(_rain_root)
	var mat := StandardMaterial3D.new()
	mat.albedo_color = Color(0.75, 0.86, 0.98, 0.42)
	mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	var bm := BoxMesh.new()
	bm.size = Vector3(0.025, 0.95, 0.025)
	var rng := RandomNumberGenerator.new()
	rng.seed = 4422
	for i in range(64):
		var mi := MeshInstance3D.new()
		mi.mesh = bm
		mi.material_override = mat
		mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		mi.position = Vector3(rng.randf_range(-14.0, 14.0), rng.randf_range(0.0, 14.0), rng.randf_range(-14.0, 14.0))
		_rain_root.add_child(mi)
		_rain_drops.append(mi)

func call_supply_drop(target_pos: Vector3) -> void:
	if game == null or game.world == null:
		return
	if _plane_node != null and is_instance_valid(_plane_node):
		_plane_node.queue_free()
	_plane_drop_pos = Vector3(target_pos.x, 0.0, target_pos.z)
	_plane_dropped = false

	_plane_node = Node3D.new()
	_plane_node.name = "SupplyPlane"
	var mat_body := StandardMaterial3D.new()
	mat_body.albedo_color = Color(0.28, 0.34, 0.30)
	mat_body.roughness = 0.65
	var fuselage := MeshInstance3D.new()
	var fb := BoxMesh.new()
	fb.size = Vector3(2.4, 2.0, 12.0)
	fuselage.mesh = fb
	fuselage.material_override = mat_body
	_plane_node.add_child(fuselage)

	var wings := MeshInstance3D.new()
	var wb := BoxMesh.new()
	wb.size = Vector3(14.5, 0.35, 2.6)
	wings.mesh = wb
	wings.material_override = mat_body
	_plane_node.add_child(wings)

	var tail := MeshInstance3D.new()
	var tb := BoxMesh.new()
	tb.size = Vector3(4.5, 2.2, 0.4)
	tail.mesh = tb
	tail.position = Vector3(0.0, 1.0, 5.4)
	tail.material_override = mat_body
	_plane_node.add_child(tail)

	var start_pos := Vector3(target_pos.x - 160.0, 72.0, target_pos.z - 160.0)
	_plane_dir = Vector3(1.0, 0.0, 1.0).normalized()
	_plane_node.position = start_pos
	_plane_node.rotation.y = atan2(-_plane_dir.x, -_plane_dir.z)
	add_child(_plane_node)

	if game.hud != null:
		game.hud.show_toast("طائرة الإمدادات في الطريق — صندوق غنائم جوي!", 3.2)

func _spawn_parachute_crate(drop_xz: Vector3) -> void:
	if game == null or game.world == null:
		return
	var ground_y: float = game.world.get_terrain_height(drop_xz.x, drop_xz.z) + 0.55
	var node := Node3D.new()
	node.position = Vector3(drop_xz.x, 66.0, drop_xz.z)

	var mat_box := StandardMaterial3D.new()
	mat_box.albedo_color = Color(0.84, 0.16, 0.14)
	mat_box.roughness = 0.5
	var box := MeshInstance3D.new()
	var bm := BoxMesh.new()
	bm.size = Vector3(1.5, 1.1, 1.5)
	box.mesh = bm
	box.material_override = mat_box
	node.add_child(box)

	var chute := MeshInstance3D.new()
	var cm := SphereMesh.new()
	cm.radius = 2.1
	cm.height = 1.6
	chute.mesh = cm
	chute.position = Vector3(0.0, 3.2, 0.0)
	var mat_ch := StandardMaterial3D.new()
	mat_ch.albedo_color = Color(0.95, 0.92, 0.85)
	chute.material_override = mat_ch
	node.add_child(chute)

	var beacon := OmniLight3D.new()
	beacon.light_color = Color(1.0, 0.36, 0.14)
	beacon.light_energy = 4.5
	beacon.omni_range = 24.0
	beacon.position = Vector3(0.0, 1.8, 0.0)
	node.add_child(beacon)

	add_child(node)
	_crates.append({"node": node, "chute": chute, "target_y": ground_y, "landed": false})

func step(delta: float, day_num: int, time_of_day: float, player_pos: Vector3) -> void:
	if game == null or not game.is_playing:
		return

	# 1. Blood Moon every 5th night
	# Same night window as the sky. The night that starts on day 5 runs past
	# midnight into day 6, so the small hours count toward the previous day.
	var night_of: int = day_num - 1 if time_of_day < 0.5 else day_num
	var should_bm: bool = bool(game.is_night()) and night_of > 0 and night_of % 5 == 0
	if should_bm != blood_moon_active:
		blood_moon_active = should_bm
		if game.hud != null:
			if blood_moon_active:
				game.hud.show_toast("تحذير: ليلة قمر الدم بدأت — الزومبي أقوى وأسرع!", 3.8)
			else:
				game.hud.show_toast("انتهت ليلة قمر الدم بسلام!", 2.8)

	# 2. Periodic Supply Plane
	_plane_timer -= delta
	if _plane_timer <= 0.0:
		_plane_timer = randf_range(210.0, 300.0)
		var off := Vector3(randf_range(-45.0, 45.0), 0.0, randf_range(-45.0, 45.0))
		call_supply_drop(player_pos + off)

	if _plane_node != null and is_instance_valid(_plane_node):
		_plane_node.position += _plane_dir * 42.0 * delta
		var flat_d: float = Vector2(_plane_node.position.x - _plane_drop_pos.x, _plane_node.position.z - _plane_drop_pos.z).length()
		if not _plane_dropped and flat_d < 16.0:
			_plane_dropped = true
			_spawn_parachute_crate(_plane_drop_pos)
		if flat_d > 380.0 and _plane_dropped:
			_plane_node.queue_free()
			_plane_node = null

	# 3. Parachute descent & register interactable crate upon landing
	for i in range(_crates.size() - 1, -1, -1):
		var c: Dictionary = _crates[i]
		if not is_instance_valid(c["node"]):
			_crates.remove_at(i)
			continue
		var nd: Node3D = c["node"]
		if not bool(c["landed"]):
			nd.position.y = maxf(float(c["target_y"]), nd.position.y - 7.5 * delta)
			if nd.position.y <= float(c["target_y"]) + 0.05:
				c["landed"] = true
				var ch: MeshInstance3D = c["chute"]
				if is_instance_valid(ch):
					ch.visible = false
				if game.world != null:
					game.world.interactables.append({
						"type": "crate",
						"node": nd,
						"pos": nd.global_position + Vector3(0.0, 0.8, 0.0),
						"label": "فتح صندوق الإمدادات الجوي",
						"color": "red",
						"opened": false,
					})
				if game.hud != null:
					game.hud.show_toast("هبط صندوق الإمدادات الجوي — ابحث عن الضوء الأحمر!", 3.0)

	# 4. Dynamic Weather Cycle (Clear / Fog / Rain)
	_weather_timer -= delta
	if _weather_timer <= 0.0:
		_weather_timer = randf_range(95.0, 165.0)
		var r: float = randf()
		if r < 0.55:
			weather_mode = "clear"
		elif r < 0.80:
			weather_mode = "fog"
		else:
			weather_mode = "rain"
			if game.hud != null:
				game.hud.show_toast("بدأت عاصفة مطرية!", 2.4)

	if _rain_root != null:
		_rain_root.visible = (weather_mode == "rain")
		if _rain_root.visible:
			_rain_root.global_position = Vector3(player_pos.x, player_pos.y + 1.0, player_pos.z)
			for dp in _rain_drops:
				dp.position.y -= 22.0 * delta
				if dp.position.y < -1.5:
					dp.position.y = 13.5
