# DeathScene V1.1.0
# By Jv Perm
# 03-19-2000
extends Node3D
class_name DeathScene

# The last seconds: the killer lunges, your knees give, the gun leaves your
# hand and you sprawl on your back while the others close in. The camera starts
# side on, then cranes into a slow circle before the screen goes dark.
const SCREEN_AT := 6.0
const QUICK_SCREEN_AT := 3.6 # nobody there to feed on you
const HIT_AT := 0.32
const LUNGE_REACH := 6.0
const BEATS := [0.35, 1.15, 2.15, 3.4, 4.9]
const LINES := {"fall": "سقطة قاتلة...", "drown": "غرقت...", "bite": "طيّحك الوحش..."}

var game
var goblins: bool = false
var cause: String = ""
var _t: float = 0.0
var _mobs: Array = []
var _cam: Camera3D
var _rig: CharacterRig
var _rig_home: Transform3D
var _joints: Array = [] # [node, transform] to hand the body back as it was
var _centre: Vector3
var _toward: Vector3 # from the body to whoever did it
var _side: Vector3
var _yaw: float = 0.0
var _roll: float = 1.0
var _angle: float = 0.0
var _was_down: bool = false
var _has_killer: bool = false
var _screen_at: float = SCREEN_AT
var _pool: MeshInstance3D
var _layer: CanvasLayer
var _label: Label
var _vig: TextureRect
var _fade: ColorRect
var _gun: Node3D
var _gun_vel: Vector3
var _gun_floor: float = 0.0
var _gun_hidden: Node3D
var _shake: float = 0.0
var _pulse: float = 0.0
var _beat: int = 0
var _hit_done: bool = false
var _landed: bool = false
var _shown: bool = false
var _splash_cd: float = 0.0

func begin(g, killer: ZombieAI, why: String = "", was_down: bool = false) -> void:
	game = g
	_has_killer = is_instance_valid(killer)
	goblins = _has_killer and killer.is_goblin()
	cause = why
	_was_down = was_down
	_screen_at = SCREEN_AT if _has_killer else QUICK_SCREEN_AT
	var player: PlayerController = game.player
	_centre = player.global_position
	if not player.swimming:
		var q := PhysicsRayQueryParameters3D.create(_centre + Vector3(0, 1.0, 0), _centre - Vector3(0, 4.0, 0), 1)
		var hit: Dictionary = get_world_3d().direct_space_state.intersect_ray(q)
		if not hit.is_empty():
			_centre = hit.position

	var fwd: Vector3 = -player.global_transform.basis.z
	_toward = (killer.global_position - _centre) if _has_killer else fwd
	_toward.y = 0.0
	_toward = fwd if _toward.length() < 0.2 else _toward.normalized()
	# Watch from whichever side has more room.
	_side = _toward.rotated(Vector3.UP, PI * 0.5)
	if _room(-_side) > _room(_side) + 0.3:
		_side = -_side
	_angle = atan2(_side.x, _side.z)
	_yaw = 0.0 if was_down else atan2(-_toward.x, -_toward.z) - player.global_rotation.y
	_roll = 1.0 if randf() < 0.5 else -1.0

	_rig = player._tp_rig
	_rig_home = _rig.transform
	_rig.visible = true
	for n in _rig.joints():
		_joints.append([n, (n as Node3D).transform])
	if player._fp_rig != null:
		player._fp_rig.visible = false

	_drop_gun()
	if _has_killer:
		_gather(killer)
	if cause != "drown" and not player.swimming:
		_build_pool()
	_build_overlay()
	_cam = Camera3D.new()
	_cam.fov = 62.0
	_cam.far = player.camera.far
	add_child(_cam)
	_frame_camera()
	_cam.current = true
	if game.sfx != null:
		game.sfx.play("hurt", -2.0, 0.02)
		if _has_killer:
			game.sfx.play_at("zombie", _centre + Vector3(0, 1, 0), 0.0, 0.2)

func _room(dir: Vector3) -> float:
	var from: Vector3 = _centre + Vector3(0.0, 1.2, 0.0)
	var q := PhysicsRayQueryParameters3D.create(from, from + dir * 5.0, 1)
	var hit: Dictionary = get_world_3d().direct_space_state.intersect_ray(q)
	return 5.0 if hit.is_empty() else from.distance_to(hit.position)

# The weapon flies out of the hand and stays where it lands.
func _drop_gun() -> void:
	var id: String = _rig.current_weapon_id
	if id == "hands" or _was_down or _rig._weapon_pivot == null or not _rig._weapon_pivot.visible:
		return
	_gun = WeaponFactory.create_weapon_visual(id, true)
	add_child(_gun)
	_gun.global_transform = _rig._weapon_pivot.global_transform
	_gun_hidden = _rig._weapon_pivot
	_gun_hidden.visible = false
	_gun_vel = -_toward * 1.4 - _side * randf_range(0.5, 1.2) + Vector3(0.0, 2.6, 0.0)
	_gun_floor = _centre.y + 0.07

func _gather(killer: ZombieAI) -> void:
	var near: Array = []
	for z in game._zombies:
		if is_instance_valid(z) and z != killer and z.is_goblin() == goblins and z.global_position.distance_to(_centre) < 28.0:
			near.append(z)
	near.sort_custom(func(a, b): return a.global_position.distance_squared_to(_centre) < b.global_position.distance_squared_to(_centre))
	near.push_front(killer)
	near.resize(mini(near.size(), 5))
	var extra_from := near.size()
	while near.size() < 4:
		var z := ZombieAI.new()
		game.world.add_child(z)
		z.setup(game, "goblin" if goblins else "walker", false)
		z.lair = killer.lair
		var a: float = randf_range(0.0, TAU)
		z.global_position = _centre + Vector3(cos(a) * 5.0, 0.2, sin(a) * 5.0)
		game._zombies.append(z)
		near.append(z)
	var base: float = atan2(_toward.x, _toward.z)
	# Ring slots relative to the killer, mostly on the side away from the camera.
	var cam_sign: float = signf(wrapf(_angle - base, -PI, PI))
	var slots: Array[float] = [0.0, -1.0, 1.05, -2.0, -3.0]
	for i in near.size():
		var z: ZombieAI = near[i]
		z.cinematic = true
		z.velocity = Vector3.ZERO
		var home: Vector3 = z.global_position
		var rel: Vector3 = home - _centre
		rel.y = 0.0
		var from: Vector3 = home
		# Anyone far off walks the last stretch in rather than sliding across the map.
		if rel.length() > LUNGE_REACH:
			from = _centre + rel.normalized() * LUNGE_REACH + Vector3(0.0, home.y - _centre.y, 0.0)
			from.y = _centre.y + 0.1
		var lunger: bool = i == 0 and rel.length() <= LUNGE_REACH
		var a: float = base + slots[i] * cam_sign
		var reach: float = (1.25 if goblins else 0.78) * z.scale_mult
		var off: Vector3 = from - _centre
		var start: float = 0.0 if lunger else 0.7 + 0.28 * i
		var r0: float = Vector2(off.x, off.z).length()
		var a0: float = atan2(off.x, off.z)
		var path: float = absf(r0 - reach) + absf(wrapf(a - a0, -PI, PI)) * reach
		var dur: float = HIT_AT if lunger else clampf(path / 2.8, 0.5, 2.4)
		_mobs.append({
			"z": z, "r0": r0, "a0": a0, "y0": off.y, "r1": reach, "a1": a, "start": start, "dur": dur, "lunge": lunger,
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
	_pool.scale = Vector3(0.05, 1.0, 0.05)

func _build_overlay() -> void:
	_layer = CanvasLayer.new()
	_layer.layer = 5
	add_child(_layer)
	# Red closing in from the edges, beating with a slowing heart.
	var grad := Gradient.new()
	grad.offsets = PackedFloat32Array([0.0, 0.45, 1.0])
	grad.colors = PackedColorArray([Color(0.35, 0.0, 0.0, 0.0), Color(0.35, 0.0, 0.0, 0.12), Color(0.16, 0.0, 0.0, 0.96)])
	var tex := GradientTexture2D.new()
	tex.gradient = grad
	tex.width = 256
	tex.height = 256
	tex.fill = GradientTexture2D.FILL_RADIAL
	tex.fill_from = Vector2(0.5, 0.5)
	tex.fill_to = Vector2(1.08, 0.5)
	_vig = TextureRect.new()
	_vig.texture = tex
	_vig.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	_vig.set_anchors_preset(Control.PRESET_FULL_RECT)
	_vig.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_layer.add_child(_vig)
	_fade = ColorRect.new()
	_fade.set_anchors_preset(Control.PRESET_FULL_RECT)
	_fade.color = Color(0.0, 0.0, 0.0, 0.0)
	_fade.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_layer.add_child(_fade)
	_label = Label.new()
	_label.set_anchors_preset(Control.PRESET_CENTER_BOTTOM)
	_label.offset_left = -360.0
	_label.offset_right = 360.0
	_label.offset_top = -120.0
	_label.offset_bottom = -60.0
	_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	if _has_killer:
		_label.text = "افترسك العفاريت..." if goblins else "نهشك الزومبي..."
	else:
		_label.text = str(LINES.get(cause, "سقطت قتيلاً..."))
	_label.add_theme_font_size_override("font_size", 40)
	_label.add_theme_constant_override("outline_size", 10)
	_label.add_theme_color_override("font_outline_color", Color.BLACK)
	_label.add_theme_color_override("font_color", Color(1.0, 0.28, 0.22))
	_label.modulate.a = 0.0
	_layer.add_child(_label)

func _frame_camera() -> void:
	var crane: float = smoothstep(_screen_at - 2.2, _screen_at, _t)
	var a: float = _angle + maxf(0.0, _t - 1.4) * 0.22
	var r: float = lerpf(3.1, 2.7, smoothstep(1.4, 4.0, _t)) + crane * 1.4
	var orbit: Vector3 = _centre + Vector3(sin(a) * r, 2.15 + crane * 1.9, cos(a) * r)
	var side_on: Vector3 = _centre + _side * 2.7 + _toward * 0.5 + Vector3(0.0, 1.15, 0.0)
	var pos: Vector3 = side_on.lerp(orbit, smoothstep(1.2, 2.3, _t))
	var look: Vector3 = _centre + Vector3(0.0, lerpf(1.05, 0.35, smoothstep(0.45, 1.3, _t)), 0.0)
	var q := PhysicsRayQueryParameters3D.create(_centre + Vector3(0.0, 1.2, 0.0), pos, 1)
	var hit: Dictionary = get_world_3d().direct_space_state.intersect_ray(q)
	if not hit.is_empty():
		pos = (hit.position as Vector3).lerp(_centre + Vector3(0.0, 1.6, 0.0), 0.12)
	var jolt := Vector3(randf_range(-1.0, 1.0), randf_range(-1.0, 1.0), randf_range(-1.0, 1.0)) * _shake
	_cam.look_at_from_position(pos + jolt * 0.22, look + jolt * 0.12, Vector3.UP)

func _process(delta: float) -> void:
	if game == null:
		return
	_t += delta
	_shake = maxf(0.0, _shake - delta * 1.8)
	_pose_body()
	_move_gun(delta)
	_splash_cd -= delta
	if _has_killer and not _hit_done and _t >= HIT_AT:
		_hit_done = true
		_shake = 0.6
		_splash(2.2)
	for i in _mobs.size():
		_move_mob(_mobs[i], i)
	if _pool != null and is_instance_valid(_pool):
		var grow: float = smoothstep(1.0, 6.0, _t) * 1.25 + 0.05
		_pool.scale = Vector3(grow, 1.0, grow * 0.82)

	if _beat < BEATS.size() and _t >= BEATS[_beat]:
		if game.sfx != null:
			game.sfx.play("heart", -1.0 - _beat * 3.5, 0.0)
		_pulse = 1.0 - _beat * 0.14
		_beat += 1
	_pulse = maxf(0.0, _pulse - delta * 2.2)
	_vig.modulate.a = clampf(0.55 + _pulse * 0.45, 0.0, 1.0)
	_fade.color.a = smoothstep(_screen_at - 0.9, _screen_at, _t) * 0.72
	_label.modulate.a = 0.0 if _shown else clampf((_t - 1.5) / 0.8, 0.0, 1.0)
	_frame_camera()
	if _t >= _screen_at and not _shown:
		_shown = true
		game.hud.show_death(true)

func _pose_body() -> void:
	var drowned: bool = cause == "drown"
	var buckle: float = 0.0 if _was_down else smoothstep(HIT_AT, 0.80, _t)
	var flat: float = clampf((_t - 0.62) / (1.6 if drowned else 0.55), 0.0, 1.0)
	flat = 1.0 if _was_down else flat * flat
	_rig.collapse_pose(buckle, flat, _roll)
	if flat >= 1.0 and not _landed:
		_landed = true
		if not _was_down and not drowned:
			_shake = maxf(_shake, 0.45)
			if game.sfx != null:
				game.sfx.play("thud", -2.0)
			game.world.spawn_impact_burst(_centre + Vector3(0.0, 0.15, 0.0), Color(0.45, 0.36, 0.26), 14)
	# A small bounce as the back hits the ground.
	var since: float = _t - 1.17
	var bounce: float = sin(since * 14.0) * 0.09 * (1.0 - since / 0.22) if since > 0.0 and since < 0.22 and not drowned and not _was_down else 0.0
	var sink: float = smoothstep(0.6, 3.2, _t) * 0.9 if drowned else 0.0
	var stagger: float = 0.20 * buckle * (1.0 - flat)
	_rig.rotation = Vector3(PI * 0.5 * flat + stagger, _yaw, 0.0)
	_rig.position = Basis(Vector3.UP, _yaw) * Vector3(0.0, 0.27 * flat + absf(bounce) - sink, -0.90 * flat + stagger)

func _move_gun(delta: float) -> void:
	if _gun == null or _gun_vel == Vector3.ZERO:
		return
	_gun_vel.y -= 9.8 * delta
	_gun.global_position += _gun_vel * delta
	_gun.rotate(_side, delta * 7.0)
	if _gun.global_position.y <= _gun_floor and _gun_vel.y < 0.0:
		_gun_vel = Vector3.ZERO
		_gun.global_position.y = _gun_floor
		_gun.rotation = Vector3(0.0, randf_range(0.0, TAU), PI * 0.5)
		if game.sfx != null:
			game.sfx.play_at("latch", _gun.global_position, -4.0)

func _move_mob(m: Dictionary, i: int) -> void:
	var z: ZombieAI = m.z
	if not is_instance_valid(z):
		return
	var walk: float = clampf((_t - float(m.start)) / float(m.dur), 0.0, 1.0)
	# Round the body rather than across it.
	var r: float = lerpf(m.r0, m.r1, walk)
	var a: float = lerp_angle(m.a0, m.a1, walk)
	z.global_position = _centre + Vector3(sin(a) * r, lerpf(m.y0, 0.0, walk), cos(a) * r)
	var d: Vector3 = _centre - z.global_position
	z.rotation.y = atan2(-d.x, -d.z)
	var arrived: float = float(m.start) + float(m.dur)
	var hang: float = 0.75 if m.lunge else 0.15
	if walk < 1.0 or _t < arrived + hang:
		if m.lunge:
			# Arms high on the way in, then brought down hard.
			var blow: float = smoothstep(HIT_AT - 0.04, HIT_AT + 0.10, _t)
			z._arm_l.rotation.x = lerpf(2.7, 0.5, blow)
			z._arm_r.rotation.x = lerpf(2.9, 0.7, blow)
			z._rig.rotation.x = lerpf(0.15, -0.55, blow)
			z._head.rotation.x = lerpf(0.35, -0.35, blow)
		elif walk < 1.0 and walk > 0.0:
			z._leg_l.rotation.x = sin(_t * 9.0 + i) * 0.6
			z._leg_r.rotation.x = -sin(_t * 9.0 + i) * 0.6
			z._arm_l.rotation.x = 1.25 + sin(_t * 4.0 + i) * 0.15
			z._arm_r.rotation.x = 1.25 - sin(_t * 4.0 + i) * 0.15
	elif goblins:
		_stab(z, m, i)
	else:
		_feed(z, m, i, arrived + hang)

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
func _feed(z: ZombieAI, m: Dictionary, i: int, since: float) -> void:
	var s: float = z.scale_mult
	var sink: float = smoothstep(since, since + 0.7, _t)
	z._rig.position.y = -0.46 * s * sink
	z._rig.rotation.x = -0.85 * sink + sin(_t * 5.0 + i * 1.7) * 0.07
	z._leg_l.rotation.x = 1.45 * sink
	z._leg_r.rotation.x = 1.25 * sink
	z._arm_l.rotation.x = 1.0 + sin(_t * 7.0 + i) * 0.55
	z._arm_r.rotation.x = 1.0 - sin(_t * 7.0 + i) * 0.55
	z._head.rotation = Vector3(sin(_t * 9.0 + i * 2.0) * 0.28, 0.0, sin(_t * 4.0 + i) * 0.3)
	if sink >= 1.0 and fposmod(_t + i * 0.31, 1.25) < get_process_delta_time():
		_splash(0.6)

func _splash(vol: float) -> void:
	var at: Vector3 = _centre + Vector3(randf_range(-0.4, 0.4), 0.35 if _t > 1.0 else 1.25, randf_range(-0.6, 0.6) if _t > 1.0 else 0.0)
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
		for j in _joints:
			(j[0] as Node3D).transform = j[1]
		_rig.transform = _rig_home
	if is_instance_valid(_gun_hidden):
		_gun_hidden.visible = true
	if is_instance_valid(_pool) and game.world != null:
		game.world.adopt_blood_pool(_pool, _pool.scale.x)
	game.player.camera.current = true
	game.player._sync_camera_mode()
	game = null
	queue_free()
