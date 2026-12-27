extends CharacterBody3D
class_name ZombieAI

# Smart Jolt CharacterBody3D Zombie (Walker / Runner / Brute)
# Climbs stairs & hills cleanly, chases player or vehicle, and explodes into a real 6-limb Jolt Ragdoll on death!

var game = null
var z_type: String = "walker"
var max_hp: float = 100.0
var hp: float = 100.0
var move_speed: float = 3.4
var damage_amt: float = 14.0
var scale_mult: float = 1.0
var colors: Dictionary = {}

var _anim_t: float = 0.0
var _atk_cd: float = 0.0
var _groan_cd: float = 2.0
var _flash_t: float = 0.0
var _jump_cd: float = 0.0
var _knock_vel: Vector3 = Vector3.ZERO
var _dead: bool = false

# Perception: zombies no longer home in on the player from anywhere on the
# map. They only give chase once they've actually seen (short range, blocked
# by walls, and much shorter still if the player is prone and hidden) or
# heard them (gunfire/running/vehicles carry regardless of stealth), and
# they lose the trail and go back to idling if contact lapses for a while.
const SIGHT_RANGE := 20.0
const BLOOD_SIGHT_MULT := 2.2
const ALWAYS_NOTICE_DIST := 2.6
const LOSE_TRACK_T := 6.0
var _alert: bool = false
var _chase_pos: Vector3 = Vector3.ZERO
var _lost_t: float = 0.0
var _sense_cd: float = 0.0
var _hunter: bool = false # blood moon zombies see much farther
var _wander_dir: Vector3 = Vector3.ZERO
var _wander_t: float = 0.0

var _rig: Node3D
var _head: Node3D
var _arm_l: Node3D
var _arm_r: Node3D
var _leg_l: Node3D
var _leg_r: Node3D
var _mat_skin: StandardMaterial3D
var _mat_shirt: StandardMaterial3D
var _base_skin_col: Color
var _base_shirt_col: Color

func setup(g, kind: String = "walker", blood_moon: bool = false) -> void:
	game = g
	z_type = kind
	if kind == "runner":
		max_hp = 72.0
		move_speed = 5.6
		damage_amt = 11.0
		scale_mult = 0.94
		colors = {
			"skin": Color(0.42, 0.50, 0.36),
			"shirt": Color(0.45, 0.16, 0.14),
			"pants": Color(0.16, 0.17, 0.20),
			"eye": Color(1.0, 0.25, 0.12),
		}
	elif kind == "brute":
		max_hp = 260.0
		move_speed = 2.9
		damage_amt = 26.0
		scale_mult = 1.32
		colors = {
			"skin": Color(0.32, 0.40, 0.28),
			"shirt": Color(0.18, 0.20, 0.23),
			"pants": Color(0.13, 0.14, 0.16),
			"eye": Color(1.0, 0.65, 0.08),
		}
	else:
		max_hp = 105.0
		move_speed = 3.6
		damage_amt = 15.0
		scale_mult = 1.0
		colors = {
			"skin": Color(0.36, 0.50, 0.33),
			"shirt": Color(0.24, 0.30, 0.26),
			"pants": Color(0.18, 0.20, 0.25),
			"eye": Color(0.95, 0.18, 0.15),
		}
	if blood_moon:
		max_hp *= 1.35
		move_speed *= 1.22
		damage_amt *= 1.35
		colors["skin"] = (colors["skin"] as Color).lerp(Color(0.55, 0.12, 0.10), 0.35)
		colors["eye"] = Color(1.0, 0.04, 0.02)
	hp = max_hp
	_groan_cd = randf_range(1.5, 6.0)
	_sense_cd = randf_range(0.0, 0.22)
	_hunter = blood_moon
	_build_body()

func _build_body() -> void:
	collision_layer = 4 # Layer 3: Zombies
	collision_mask = 1 | 2 | 4 | 16 # World + Player + Zombies + Vehicle
	floor_max_angle = deg_to_rad(52.0)
	floor_snap_length = 0.42
	set_meta("is_zombie", true)

	var col := CollisionShape3D.new()
	var cap := CapsuleShape3D.new()
	cap.radius = 0.36 * scale_mult
	cap.height = 1.76 * scale_mult
	col.shape = cap
	col.position = Vector3(0.0, 0.88 * scale_mult, 0.0)
	add_child(col)

	_base_skin_col = colors["skin"]
	_base_shirt_col = colors["shirt"]
	_mat_skin = StandardMaterial3D.new()
	_mat_skin.albedo_color = _base_skin_col
	_mat_skin.roughness = 0.78

	_mat_shirt = StandardMaterial3D.new()
	_mat_shirt.albedo_color = _base_shirt_col
	_mat_shirt.roughness = 0.88

	var mat_pants := StandardMaterial3D.new()
	mat_pants.albedo_color = colors["pants"]
	mat_pants.roughness = 0.90

	var mat_eye := StandardMaterial3D.new()
	mat_eye.albedo_color = colors["eye"]
	mat_eye.emission_enabled = true
	mat_eye.emission = colors["eye"]
	mat_eye.emission_energy_multiplier = 2.6

	_rig = Node3D.new()
	_rig.scale = Vector3(scale_mult, scale_mult, scale_mult)
	add_child(_rig)

	# Torso
	var torso := _mk_box(Vector3(0.48, 0.62, 0.27), _mat_shirt)
	torso.position = Vector3(0.0, 1.12, 0.0)
	_rig.add_child(torso)

	# Head + glowing eyes
	_head = Node3D.new()
	_head.position = Vector3(0.0, 1.45, 0.0)
	_rig.add_child(_head)
	var skull := _mk_box(Vector3(0.30, 0.30, 0.30), _mat_skin)
	skull.position = Vector3(0.0, 0.15, 0.0)
	_head.add_child(skull)
	for ex in [-0.075, 0.075]:
		var eye := _mk_box(Vector3(0.055, 0.04, 0.04), mat_eye)
		eye.position = Vector3(ex, 0.17, -0.145)
		_head.add_child(eye)

	# Arms reaching forward (-Z is forward!)
	_arm_l = _mk_pivot(Vector3(-0.33, 1.38, 0.0), Vector3(0.14, 0.58, 0.14), Vector3(0.0, -0.26, 0.0), _mat_skin)
	_arm_r = _mk_pivot(Vector3(0.33, 1.38, 0.0), Vector3(0.14, 0.58, 0.14), Vector3(0.0, -0.26, 0.0), _mat_skin)
	_rig.add_child(_arm_l)
	_rig.add_child(_arm_r)

	# Legs
	_leg_l = _mk_pivot(Vector3(-0.14, 0.80, 0.0), Vector3(0.17, 0.78, 0.18), Vector3(0.0, -0.39, 0.0), mat_pants)
	_leg_r = _mk_pivot(Vector3(0.14, 0.80, 0.0), Vector3(0.17, 0.78, 0.18), Vector3(0.0, -0.39, 0.0), mat_pants)
	_rig.add_child(_leg_l)
	_rig.add_child(_leg_r)
	MeshMerge.merge(_rig)

func _mk_box(sz: Vector3, mat: Material) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var bm := BoxMesh.new()
	bm.size = sz
	mi.mesh = bm
	mi.material_override = mat
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON
	return mi

func _mk_pivot(pos: Vector3, sz: Vector3, mesh_off: Vector3, mat: Material) -> Node3D:
	var p := Node3D.new()
	p.position = pos
	var m := _mk_box(sz, mat)
	m.position = mesh_off
	p.add_child(m)
	return p

func _physics_process(delta: float) -> void:
	if _dead or game == null:
		return
	if not game.is_playing:
		return

	if _atk_cd > 0.0:
		_atk_cd -= delta
	if _jump_cd > 0.0:
		_jump_cd -= delta
	if _flash_t > 0.0:
		_flash_t -= delta
		if _flash_t <= 0.0:
			_mat_skin.albedo_color = _base_skin_col
			_mat_shirt.albedo_color = _base_shirt_col

	var target_pos: Vector3 = game.get_target_position()
	var to_t: Vector3 = target_pos - global_position
	var dist_xz: float = Vector2(to_t.x, to_t.z).length()
	var dist_y: float = absf(to_t.y)

	_sense_cd -= delta
	if _sense_cd <= 0.0:
		_sense_cd = 0.22
		_update_perception(target_pos, dist_xz)

	var chase_to: Vector3 = (_chase_pos if _alert else global_position) - global_position
	var flat_dir: Vector3 = Vector3(chase_to.x, 0.0, chase_to.z)
	var chase_dist: float = flat_dir.length()

	# Idle zombies shamble around at random until they notice something.
	if not _alert:
		_wander_t -= delta
		if _wander_t <= 0.0:
			_wander_t = randf_range(2.0, 5.0)
			var a: float = randf_range(0.0, TAU)
			_wander_dir = Vector3(cos(a), 0.0, sin(a)) if randf() < 0.6 else Vector3.ZERO
		flat_dir = _wander_dir
		chase_dist = _wander_dir.length()

	# Rotate smoothly toward where it is heading (-Z forward).
	if chase_dist > 0.15:
		var target_yaw: float = atan2(-flat_dir.x, -flat_dir.z)
		rotation.y = lerp_angle(rotation.y, target_yaw, minf(1.0, delta * 7.5))

	# Horizontal chase velocity + knockback decay
	_knock_vel = _knock_vel.lerp(Vector3.ZERO, minf(1.0, delta * 6.5))
	var move_dir: Vector3 = flat_dir / maxf(chase_dist, 0.001)
	var desired_spd: float = move_speed * 0.25 if chase_dist > 0.1 else 0.0
	if _alert:
		desired_spd = move_speed if chase_dist > 1.45 else 0.0
	velocity.x = move_dir.x * desired_spd + _knock_vel.x
	velocity.z = move_dir.z * desired_spd + _knock_vel.z

	floor_max_angle = deg_to_rad(42.0)
	floor_snap_length = 0.25
	if not is_on_floor():
		velocity.y -= 18.5 * delta
	elif is_on_wall() and _jump_cd <= 0.0 and dist_xz > 2.2 and dist_y < 1.15:
		# Gentle step over low curbs only (never climb vertical building walls/stairs!)
		velocity.y = 3.2
		_jump_cd = 2.2

	move_and_slide()

	# Push dynamic Jolt props lightly when bumping into crates/barrels
	for ci in range(get_slide_collision_count()):
		var c: KinematicCollision3D = get_slide_collision(ci)
		var collider: Object = c.get_collider()
		if collider is RigidBody3D:
			var rb: RigidBody3D = collider as RigidBody3D
			if rb.get_meta("is_vehicle", false):
				var v_spd: float = rb.linear_velocity.length()
				if v_spd > 4.2:
					# Vehicle high-speed roadkill -> launch articulated Jolt Ragdoll flying!!
					var launch: Vector3 = rb.linear_velocity * 18.0 + Vector3(0.0, 180.0 + v_spd * 16.0, 0.0)
					take_damage(999.0, false, launch, global_position + Vector3(0.0, 1.0, 0.0))
					return
			else:
				rb.apply_central_impulse(-c.get_normal() * 6.0)

	# Despawn zombies left very far behind while exploring the 1000x1000m open world
	if dist_xz > 135.0:
		game._zombies.erase(self)
		queue_free()
		return

	# Melee attack player (same floor level + unobstructed line of sight, never through stairs/walls!)
	if dist_xz < 1.75 * scale_mult and dist_y < 1.35 and _atk_cd <= 0.0:
		var can_hit: bool = true
		var sp: PhysicsDirectSpaceState3D = get_world_3d().direct_space_state
		if sp != null:
			var q := PhysicsRayQueryParameters3D.create(
				global_position + Vector3(0.0, 1.1, 0.0),
				target_pos + Vector3(0.0, 1.0, 0.0), 1)
			var block: Dictionary = sp.intersect_ray(q)
			if not block.is_empty():
				can_hit = false
		if can_hit:
			_atk_cd = 1.05 if z_type == "runner" else 1.35
			if game.has_method("damage_player"):
				game.damage_player(damage_amt)
		if game.sfx != null:
			game.sfx.play_at("zombie", global_position + Vector3(0.0, 1.4, 0.0), -4.0, 0.14)

	# Occasional ambient zombie growl in 3D directional audio!
	_groan_cd -= delta
	if _groan_cd <= 0.0 and dist_xz < 34.0:
		_groan_cd = randf_range(3.5, 8.5)
		if game.sfx != null:
			game.sfx.play_at("zombie", global_position + Vector3(0.0, 1.4, 0.0), -8.0, 0.16)

	# Crisp procedural walk/run limb animation
	var h_spd: float = Vector2(velocity.x, velocity.z).length()
	_anim_t += delta * (4.5 + h_spd * 1.65)
	var sw: float = sin(_anim_t)
	_leg_l.rotation.x = sw * 0.65
	_leg_r.rotation.x = -sw * 0.65
	_arm_l.rotation.x = 1.35 + sw * 0.25
	_arm_r.rotation.x = 1.35 - sw * 0.25
	_head.rotation.z = sin(_anim_t * 0.5) * 0.10

func _update_perception(target_pos: Vector3, dist_xz: float) -> void:
	var detected: bool = false
	if dist_xz <= ALWAYS_NOTICE_DIST:
		detected = true # right next to it — it can't stay hidden at arm's reach
	elif dist_xz <= SIGHT_RANGE * (BLOOD_SIGHT_MULT if _hunter else 1.0) * game.target_visibility():
		var q := PhysicsRayQueryParameters3D.create(
			global_position + Vector3(0.0, 1.1, 0.0),
			target_pos + Vector3(0.0, game.target_eye_height(), 0.0), 1)
		# Blocked by a wall, rock or terrain means not seen.
		detected = get_world_3d().direct_space_state.intersect_ray(q).is_empty()
	if detected:
		_alert = true
		_chase_pos = target_pos
		_lost_t = 0.0

	else:
		var heard: Variant = game.hear_noise_near(global_position)
		if heard != null:
			alert_to(heard)
			return

	if _alert and not detected:
		_lost_t += 0.22
		if _lost_t > LOSE_TRACK_T:
			_alert = false

func alert_to(pos: Vector3) -> void:
	_alert = true
	_chase_pos = pos
	_lost_t = 0.0

func take_damage(dmg: float, is_headshot: bool, impulse: Vector3, hit_pos: Vector3) -> bool:
	if game != null:
		alert_to(game.get_target_position()) # being hit gives the shooter away
	if _dead:
		return false
	hp -= dmg
	_flash_t = 0.11
	_mat_skin.albedo_color = Color(1.0, 0.35, 0.35)
	_mat_shirt.albedo_color = Color(1.0, 0.4, 0.4)
	_knock_vel += Vector3(impulse.x, 0.0, impulse.z).limit_length(180.0) * 0.032

	if game != null and game.world != null:
		game.world.spawn_impact_burst(hit_pos, Color(0.75, 0.04, 0.04), 8 if is_headshot else 5)

	if hp <= 0.0:
		_die(is_headshot, impulse, hit_pos)
		return true
	return false

func _die(is_headshot: bool, impulse: Vector3, hit_pos: Vector3) -> void:
	if _dead:
		return
	_dead = true
	var hit_part: String = "head" if is_headshot else "torso"
	var offset: Vector3 = (hit_pos - (global_position + Vector3(0.0, 1.1 * scale_mult, 0.0))).limit_length(0.5)
	var launch_imp: Vector3 = impulse + Vector3(0.0, 55.0 if not is_headshot else 75.0, 0.0)
	if game != null:
		var rd: ZombieRagdoll = ZombieRagdoll.spawn(game.world, global_position, rotation.y, scale_mult, colors, hit_part, launch_imp, offset)
		if game.has_method("on_zombie_killed"):
			game.on_zombie_killed(self, is_headshot, rd)
	queue_free()
