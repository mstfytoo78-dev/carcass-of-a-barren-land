# DeathScene V1.0.0
# By Jv Perm
# 03-19-2000
extends Node3D
class_name DeathScene

# What happens to your body after the horde brings you down: goblins ring it and
# stab with their spears, zombies drop to their knees and feed, while a blood
# pool spreads and the camera circles. The death screen comes up after it.
const SCREEN_AT := 6.0

var game
var goblins: bool = false
var _t: float = 0.0
var _mobs: Array = [] # {"z", "from", "to", "rig_pos", "rig_rot", "extra", "beat"}
var _cam: Camera3D
var _rig: Node3D
var _rig_home: Transform3D
var _centre: Vector3
var _angle: float = 0.0
var _pool: MeshInstance3D
var _layer: CanvasLayer
var _label: Label
var _shade: ColorRect
var _shown: bool = false
var _splash_cd: float = 0.0

func begin(g, killer: ZombieAI) -> void:
	game = g
	goblins = killer.is_goblin()
	var player: PlayerController = game.player
	_centre = player.global_position
	var q := PhysicsRayQueryParameters3D.create(_centre + Vector3(0, 1.0, 0), _centre - Vector3(0, 4.0, 0), 1)
	var hit: Dictionary = get_world_3d().direct_space_state.intersect_ray(q)
	if not hit.is_empty():
		_centre = hit.position
	_angle = player._yaw + 0.7

	_rig = player._tp_rig
	_rig_home = _rig.transform
	_rig.visible = true
	if player._fp_rig != null:
		player._fp_rig.visible = false

	_gather(killer)
	_build_pool()
	_build_overlay()
	_cam = Camera3D.new()
	_cam.fov = 62.0
	_cam.far = player.camera.far
	add_child(_cam)
	_frame_camera()
	_cam.current = true
	if game.sfx != null:
		game.sfx.play_at("zombie", _centre + Vector3(0, 1, 0), 0.0, 0.2)

func _gather(killer: ZombieAI) -> void:
	var near: Array = []
	for z in game._zombies:
		if is_instance_valid(z) and z.is_goblin() == goblins and z.global_position.distance_to(_centre) < 28.0:
			near.append(z)
	near.sort_custom(func(a, b): return a.global_position.distance_squared_to(_centre) < b.global_position.distance_squared_to(_centre))
	near.erase(killer)
	near.push_front(killer)
	near.resize(mini(near.size(), 5))
	var extra_from := near.size()
	while near.size() < 4:
		var a: float = randf_range(0.0, TAU)
		var z := ZombieAI.new()
		game.world.add_child(z)
		z.setup(game, "goblin" if goblins else "walker", false)
		z.lair = killer.lair
		z.global_position = _centre + Vector3(cos(a) * 2.6, 0.2, sin(a) * 2.6)
		game._zombies.append(z)
		near.append(z)
	for i in near.size():
		var z: ZombieAI = near[i]
		z.cinematic = true
		z.velocity = Vector3.ZERO
		# They close in around the body without covering the near side completely.
		var a: float = _angle + PI * 0.45 + i * (TAU * 0.82 / near.size())
		var reach: float = (1.30 if goblins else 0.80) * z.scale_mult
		_mobs.append({
			"z": z, "from": z.global_position, "to": _centre + Vector3(sin(a) * reach, 0.0, cos(a) * reach),
			"rig_pos": z._rig.position, "rig_rot": z._rig.rotation, "extra": i >= extra_from, "beat": i * 0.23,
		})

func _build_pool() -> void:
	var disc := CylinderMesh.new()
	disc.top_radius = 1.0
	disc.bottom_radius = 1.0
	disc.height = 0.01
	disc.radial_segments = 18
	var mat := StandardMaterial3D.new()
	mat.albedo_color = Color(0.28, 0.0, 0.0)
	mat.roughness = 0.25
	_pool = MeshInstance3D.new()
	_pool.mesh = disc
	_pool.material_override = mat
	_pool.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(_pool)
	_pool.global_position = _centre + Vector3(0.0, 0.04, 0.0)
	_pool.scale = Vector3(0.1, 1.0, 0.1)

func _build_overlay() -> void:
	_layer = CanvasLayer.new()
	_layer.layer = 5
	add_child(_layer)
	_shade = ColorRect.new()
	_shade.set_anchors_preset(Control.PRESET_FULL_RECT)
	_shade.color = Color(0.45, 0.0, 0.0, 0.5)
	_shade.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_layer.add_child(_shade)
	_label = Label.new()
	_label.set_anchors_preset(Control.PRESET_CENTER_BOTTOM)
	_label.offset_left = -360.0
	_label.offset_right = 360.0
	_label.offset_top = -120.0
	_label.offset_bottom = -60.0
	_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_label.text = "افترسك العفاريت..." if goblins else "نهشك الزومبي..."
	_label.add_theme_font_size_override("font_size", 40)
	_label.add_theme_constant_override("outline_size", 10)
	_label.add_theme_color_override("font_outline_color", Color.BLACK)
	_label.add_theme_color_override("font_color", Color(1.0, 0.28, 0.22))
	_label.modulate.a = 0.0
	_layer.add_child(_label)

func _frame_camera() -> void:
	var k: float = clampf(_t / 5.0, 0.0, 1.0)
	var a: float = _angle + _t * 0.20
	var look: Vector3 = _centre + Vector3(0.0, 0.45, 0.0)
	var pos: Vector3 = _centre + Vector3(sin(a) * lerpf(4.4, 3.0, k), lerpf(3.1, 2.2, k), cos(a) * lerpf(4.4, 3.0, k))
	var q := PhysicsRayQueryParameters3D.create(_centre + Vector3(0.0, 1.2, 0.0), pos, 1)
	var hit: Dictionary = get_world_3d().direct_space_state.intersect_ray(q)
	if not hit.is_empty():
		pos = (hit.position as Vector3).lerp(_centre + Vector3(0.0, 1.6, 0.0), 0.12)
	_cam.look_at_from_position(pos, look, Vector3.UP)

func _process(delta: float) -> void:
	if game == null:
		return
	_t += delta
	var fall: float = clampf(_t / 0.65, 0.0, 1.0)
	fall *= fall
	# Flat on his back, centred on the spot where he dropped.
	_rig.rotation = Vector3(PI * 0.5 * fall, 0.0, 0.0)
	_rig.position = Vector3(0.0, 0.20 * fall, -0.90 * fall)
	var walk: float = smoothstep(0.1, 1.3, _t)
	_splash_cd -= delta
	for i in _mobs.size():
		var m: Dictionary = _mobs[i]
		var z: ZombieAI = m.z
		if not is_instance_valid(z):
			continue
		z.global_position = (m.from as Vector3).lerp(m.to, walk)
		var d: Vector3 = _centre - z.global_position
		z.rotation.y = atan2(-d.x, -d.z)
		if walk < 1.0:
			z._leg_l.rotation.x = sin(_t * 11.0 + i) * 0.6
			z._leg_r.rotation.x = -sin(_t * 11.0 + i) * 0.6
		elif goblins:
			_stab(z, m, i)
		else:
			_feed(z, m, i)
	var grow: float = smoothstep(0.5, 6.0, _t) * 1.25 + 0.1
	_pool.scale = Vector3(grow, 1.0, grow * 0.82)
	_shade.color.a = lerpf(0.45, 0.10, clampf(_t / 1.2, 0.0, 1.0))
	_label.modulate.a = 0.0 if _shown else clampf((_t - 1.6) / 0.8, 0.0, 1.0)
	_frame_camera()
	if _t >= SCREEN_AT and not _shown:
		_shown = true
		game.hud.show_death(true)

# Spear raised slowly, then driven down into the body.
func _stab(z: ZombieAI, m: Dictionary, i: int) -> void:
	var before: float = m.beat
	m.beat = fposmod(before + get_process_delta_time() * 1.15, 1.0)
	var p: float = m.beat
	var arm: float = lerpf(0.55, 2.7, smoothstep(0.0, 0.7, p)) if p < 0.78 else lerpf(2.7, 0.45, (p - 0.78) / 0.14)
	arm = clampf(arm, 0.45, 2.7)
	z._arm_r.rotation.x = arm
	z._arm_l.rotation.x = arm * 0.8
	z._leg_l.rotation.x = 0.15
	z._leg_r.rotation.x = -0.15
	var hop: float = maxf(0.0, sin(_t * 8.0 + i * 2.1)) * 0.10 if p < 0.7 else 0.0
	z._rig.position.y = hop
	z._rig.rotation.x = -0.45 if p >= 0.78 else -0.05
	z._head.rotation = Vector3(-0.3, sin(_t * 3.0 + i) * 0.35, 0.0)
	if p >= 0.90 and before < 0.90:
		_splash(1.0)

# On their knees, tearing and chewing.
func _feed(z: ZombieAI, m: Dictionary, i: int) -> void:
	var s: float = z.scale_mult
	var sink: float = smoothstep(1.3, 2.0, _t)
	z._rig.position.y = -0.46 * s * sink
	z._rig.rotation.x = -0.85 * sink + sin(_t * 5.0 + i * 1.7) * 0.07
	z._leg_l.rotation.x = 1.45 * sink
	z._leg_r.rotation.x = 1.25 * sink
	z._arm_l.rotation.x = 1.0 + sin(_t * 7.0 + i) * 0.55
	z._arm_r.rotation.x = 1.0 - sin(_t * 7.0 + i) * 0.55
	z._head.rotation = Vector3(sin(_t * 9.0 + i * 2.0) * 0.28, 0.0, sin(_t * 4.0 + i) * 0.3)
	if _t > 1.8 and fposmod(_t + i * 0.31, 1.25) < get_process_delta_time():
		_splash(0.6)

func _splash(vol: float) -> void:
	var at: Vector3 = _centre + Vector3(randf_range(-0.4, 0.4), 0.35, randf_range(-0.6, 0.6))
	game.world.spawn_impact_burst(at, Color(0.65, 0.02, 0.02), int(8 * vol))
	if _splash_cd <= 0.0 and game.sfx != null:
		_splash_cd = 0.5
		game.sfx.play_at("zombie", at, -10.0, 0.25)

func finish() -> void:
	for m in _mobs:
		var z: ZombieAI = m.z
		if not is_instance_valid(z):
			continue
		if m.extra:
			game._zombies.erase(z)
			z.queue_free()
		else:
			z.cinematic = false
			z._rig.position = m.rig_pos
			z._rig.rotation = m.rig_rot
	_mobs.clear()
	if is_instance_valid(_rig):
		_rig.transform = _rig_home
	if is_instance_valid(_pool) and game.world != null:
		game.world.adopt_blood_pool(_pool, _pool.scale.x)
	game.player.camera.current = true
	game.player._sync_camera_mode()
	game = null
	queue_free()
