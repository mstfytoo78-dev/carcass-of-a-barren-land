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
const SPIT_DMG := 14.0
const SPIT_RANGE_MIN := 3.0
const SPIT_RANGE_MAX := 15.0
const SCREAM_RADIUS := 26.0
var _alert: bool = false
var _chase_pos: Vector3 = Vector3.ZERO
var _lost_t: float = 0.0
var _sense_cd: float = 0.0
var _hunter: bool = false # blood moon zombies see much farther
var _wander_dir: Vector3 = Vector3.ZERO
var _wander_t: float = 0.0
var _spit_cd: float = 0.0
var _scream_cd: float = 0.0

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
var lair: DeepCave # set for cave goblins; they follow its tunnels
var cinematic: bool = false # posed by the death scene
var _stab_t: float = 0.0
var swimming: bool = false
var _under_t: float = 0.0
var _sink_t: float = 0.0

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
	elif kind == "goblin":
		max_hp = 70.0
		move_speed = 4.5
		damage_amt = 9.0
		scale_mult = 0.80
		colors = {
			"skin": Color(0.36, 0.47, 0.20),
			"shirt": Color(0.34, 0.20, 0.10),
			"pants": Color(0.24, 0.13, 0.08),
			"eye": Color(1.0, 0.82, 0.05),
		}
	elif kind == "goblin_chief":
		max_hp = 520.0
		move_speed = 3.8
		damage_amt = 24.0
		scale_mult = 1.45
		colors = {
			"skin": Color(0.56, 0.13, 0.09),
			"shirt": Color(0.12, 0.10, 0.10),
			"pants": Color(0.20, 0.08, 0.06),
			"eye": Color(1.0, 0.95, 0.20),
		}
	elif kind == "spitter":
		max_hp = 85.0
		move_speed = 3.0
		damage_amt = 9.0
		scale_mult = 1.05
		colors = {
			"skin": Color(0.40, 0.52, 0.18),
			"shirt": Color(0.30, 0.34, 0.20),
			"pants": Color(0.20, 0.22, 0.18),
			"eye": Color(0.65, 1.0, 0.25),
		}
	elif kind == "screamer":
		max_hp = 55.0
		move_speed = 3.9
		damage_amt = 8.0
		scale_mult = 0.97
		colors = {
			"skin": Color(0.62, 0.60, 0.56),
			"shirt": Color(0.22, 0.22, 0.24),
			"pants": Color(0.16, 0.16, 0.18),
			"eye": Color(1.0, 0.95, 0.80),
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

	if is_goblin():
		_build_goblin(mat_pants, mat_eye)
		MeshMerge.merge(_rig)
		return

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
	if z_type == "spitter":
		_build_spitter_features()
	elif z_type == "screamer":
		_build_screamer_features()
	MeshMerge.merge(_rig)

# A bloated, glowing belly reads at a glance as "keeps its distance and spits".
func _build_spitter_features() -> void:
	var bloat := StandardMaterial3D.new()
	bloat.albedo_color = Color(0.46, 0.58, 0.16)
	bloat.roughness = 0.6
	bloat.emission_enabled = true
	bloat.emission = Color(0.55, 0.75, 0.10)
	bloat.emission_energy_multiplier = 0.6
	_part(_rig, _bm(0.50, 0.46, 0.34), bloat, Vector3(0.0, 1.00, -0.16))
	_part(_head, _bm(0.17, 0.10, 0.09), bloat, Vector3(0.0, -0.03, -0.185))

# A wide, dark, always-open jaw reads as "screams to call the horde".
func _build_screamer_features() -> void:
	var maw := StandardMaterial3D.new()
	maw.albedo_color = Color(0.10, 0.02, 0.02)
	_part(_head, _bm(0.24, 0.17, 0.07), maw, Vector3(0.0, -0.035, -0.175))
	_part(_head, _bm(0.26, 0.05, 0.08), _mat_skin, Vector3(0.0, -0.14, -0.17))

func is_goblin() -> bool:
	return z_type.begins_with("goblin")

func _part(parent: Node3D, mesh: Mesh, mat: Material, pos: Vector3, rot: Vector3 = Vector3.ZERO) -> void:
	var mi := MeshInstance3D.new()
	mi.mesh = mesh
	mi.material_override = mat
	mi.position = pos
	mi.rotation = rot
	parent.add_child(mi)

func _bm(x: float, y: float, z: float) -> BoxMesh:
	var m := BoxMesh.new()
	m.size = Vector3(x, y, z)
	return m

func _cm(top: float, bottom: float, h: float) -> CylinderMesh:
	var m := CylinderMesh.new()
	m.top_radius = top
	m.bottom_radius = bottom
	m.height = h
	m.radial_segments = 5
	m.rings = 1
	return m

# Cave goblin (ifrit): hunched, long-armed, horned, big ears, carrying a spear.
func _build_goblin(mat_cloth: StandardMaterial3D, mat_eye: StandardMaterial3D) -> void:
	var bone := StandardMaterial3D.new()
	bone.albedo_color = Color(0.85, 0.80, 0.62)
	var dark := StandardMaterial3D.new()
	dark.albedo_color = Color(0.07, 0.02, 0.02)
	var wood := StandardMaterial3D.new()
	wood.albedo_color = Color(0.32, 0.20, 0.09)
	var iron := StandardMaterial3D.new()
	iron.albedo_color = Color(0.62, 0.64, 0.68)
	iron.roughness = 0.45

	_part(_rig, _bm(0.46, 0.42, 0.28), _mat_skin, Vector3(0.0, 1.10, -0.03), Vector3(-0.28, 0.0, 0.0))
	_part(_rig, _bm(0.36, 0.24, 0.24), _mat_skin, Vector3(0.0, 0.86, 0.02))
	_part(_rig, _bm(0.42, 0.14, 0.30), _mat_shirt, Vector3(0.0, 0.76, 0.02))
	_part(_rig, _bm(0.22, 0.30, 0.04), mat_cloth, Vector3(0.0, 0.60, -0.15), Vector3(0.12, 0.0, 0.0))
	_part(_rig, _bm(0.07, 0.58, 0.31), _mat_shirt, Vector3(0.0, 1.07, -0.02), Vector3(-0.28, 0.0, 0.75))
	for i in 3:
		_part(_rig, _cm(0.0, 0.05, 0.16), bone, Vector3(0.0, 1.26 - i * 0.16, 0.20 - i * 0.02), Vector3(1.2, 0.0, 0.0))
		_part(_rig, _bm(0.07 - i * 0.012, 0.07 - i * 0.012, 0.22), _mat_skin, Vector3(0.0, 0.74 - i * 0.10, 0.22 + i * 0.16), Vector3(-0.45, 0.0, 0.0))

	_head = Node3D.new()
	_head.position = Vector3(0.0, 1.34, -0.10)
	_rig.add_child(_head)
	_part(_head, _bm(0.36, 0.30, 0.32), _mat_skin, Vector3(0.0, 0.15, 0.0))
	_part(_head, _bm(0.40, 0.07, 0.08), _mat_skin, Vector3(0.0, 0.23, -0.16))
	_part(_head, _cm(0.0, 0.05, 0.18), _mat_skin, Vector3(0.0, 0.11, -0.21), Vector3(-1.75, 0.0, 0.0))
	_part(_head, _bm(0.22, 0.07, 0.03), dark, Vector3(0.0, 0.035, -0.165))
	for side in [-1.0, 1.0]:
		_part(_head, _bm(0.085, 0.05, 0.03), mat_eye, Vector3(0.09 * side, 0.175, -0.168))
		_part(_head, _cm(0.0, 0.085, 0.36), _mat_skin, Vector3(0.32 * side, 0.18, 0.02), Vector3(0.0, 0.0, -1.35 * side))
		_part(_head, _cm(0.0, 0.055, 0.30), bone, Vector3(0.12 * side, 0.42, -0.02), Vector3(0.35, 0.0, -0.45 * side))
		_part(_head, _cm(0.0, 0.018, 0.07), bone, Vector3(0.065 * side, 0.06, -0.175))
	if z_type == "goblin_chief":
		for i in 5:
			_part(_head, _cm(0.0, 0.035, 0.20), iron, Vector3((i - 2) * 0.08, 0.38 - absf(i - 2) * 0.012, -0.12))
		_part(_head, _bm(0.40, 0.06, 0.36), iron, Vector3(0.0, 0.30, 0.0))

	_arm_l = Node3D.new()
	_arm_l.position = Vector3(-0.30, 1.24, -0.05)
	_arm_r = Node3D.new()
	_arm_r.position = Vector3(0.30, 1.24, -0.05)
	for arm in [_arm_l, _arm_r]:
		_part(arm, _bm(0.11, 0.62, 0.11), _mat_skin, Vector3(0.0, -0.30, 0.0))
		_part(arm, _bm(0.14, 0.14, 0.12), _mat_skin, Vector3(0.0, -0.66, 0.0))
		for i in 3:
			_part(arm, _cm(0.02, 0.0, 0.11), bone, Vector3((i - 1) * 0.045, -0.77, -0.02))
		_rig.add_child(arm)
	_part(_arm_r, _cm(0.028, 0.028, 1.55), wood, Vector3(0.0, -0.78, -0.02))
	_part(_arm_r, _cm(0.075, 0.0, 0.30), iron, Vector3(0.0, -1.68, -0.02))

	_leg_l = Node3D.new()
	_leg_l.position = Vector3(-0.13, 0.76, 0.02)
	_leg_r = Node3D.new()
	_leg_r.position = Vector3(0.13, 0.76, 0.02)
	for leg in [_leg_l, _leg_r]:
		_part(leg, _bm(0.14, 0.42, 0.16), _mat_skin, Vector3(0.0, -0.19, -0.02), Vector3(-0.22, 0.0, 0.0))
		_part(leg, _bm(0.11, 0.40, 0.12), _mat_skin, Vector3(0.0, -0.52, 0.0), Vector3(0.2, 0.0, 0.0))
		_part(leg, _bm(0.17, 0.08, 0.30), _mat_skin, Vector3(0.0, -0.72, -0.07))
		_rig.add_child(leg)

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

# Heavy or bloated bodies cannot float; the rest swim.
const SINKERS: Array[String] = ["brute", "spitter"]
const DROWN_AFTER := 3.5
const SINK_TIME := 1.8

func _physics_process(delta: float) -> void:
	if _sink_t > 0.0:
		_sink(delta)
		return
	if _dead or game == null or cinematic:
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
	if _spit_cd > 0.0:
		_spit_cd -= delta
	if _scream_cd > 0.0:
		_scream_cd -= delta

	var target_pos: Vector3 = game.get_target_position()
	var to_t: Vector3 = target_pos - global_position
	var dist_xz: float = Vector2(to_t.x, to_t.z).length()
	var dist_y: float = absf(to_t.y)

	_sense_cd -= delta
	if _sense_cd <= 0.0:
		_sense_cd = 0.22
		_update_perception(target_pos, dist_xz)
		if z_type == "screamer" and _alert and _scream_cd <= 0.0:
			_scream_cd = 9.0
			_scream()

	var aim: Vector3 = _chase_pos
	if _alert and lair != null:
		aim = lair.step_toward(global_position, _chase_pos)
	var chase_to: Vector3 = (aim if _alert else global_position) - global_position
	var flat_dir: Vector3 = Vector3(chase_to.x, 0.0, chase_to.z)
	var chase_dist: float = flat_dir.length()

	# A spitter keeps its distance and lobs acid instead of closing in: it still
	# faces the player (flat_dir, used for rotation below) but moves differently.
	var vel_flat: Vector3 = flat_dir
	var vel_dist: float = chase_dist
	if _alert and z_type == "spitter":
		if chase_dist < SPIT_RANGE_MIN:
			vel_flat = -flat_dir
		elif chase_dist < SPIT_RANGE_MIN * 1.7:
			vel_flat = Vector3.ZERO
			vel_dist = 0.0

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
	var move_dir: Vector3 = vel_flat / maxf(vel_dist, 0.001)
	var desired_spd: float = move_speed * 0.25 if vel_dist > 0.1 else 0.0
	if _alert:
		desired_spd = move_speed if vel_dist > 1.45 else 0.0
	velocity.x = move_dir.x * desired_spd + _knock_vel.x
	velocity.z = move_dir.z * desired_spd + _knock_vel.z

	floor_max_angle = deg_to_rad(42.0)
	floor_snap_length = 0.25
	var surface: float = WorldBuilder.WATER_Y
	var wading: bool = lair == null and game.world != null and global_position.y < surface - 0.45
	var bed: float = game.world.get_terrain_height(global_position.x, global_position.z) if wading else 0.0
	swimming = wading and not SINKERS.has(z_type) and bed < surface - 1.25 * scale_mult and global_position.y < surface - 1.05 * scale_mult
	if wading:
		velocity.x *= 0.55 if swimming else 0.45
		velocity.z *= 0.55 if swimming else 0.45
	if wading and SINKERS.has(z_type) and global_position.y + 1.55 * scale_mult < surface:
		_under_t += delta
		if _under_t >= DROWN_AFTER:
			_start_drowning()
			return
	else:
		_under_t = 0.0
	if swimming:
		var float_y: float = surface - 1.22 * scale_mult + sin(_anim_t * 0.6) * 0.07
		velocity.y = clampf((float_y - global_position.y) * 4.0, -2.5, 2.5)
		floor_snap_length = 0.0
	elif not is_on_floor():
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
	if dist_xz > 135.0 and lair == null:
		game._zombies.erase(self)
		queue_free()
		return

	# The spitter keeps its distance and lobs acid instead of closing in.
	if z_type == "spitter" and _alert and dist_xz > SPIT_RANGE_MIN and dist_xz < SPIT_RANGE_MAX and dist_y < 4.0 and _spit_cd <= 0.0:
		var sp2: PhysicsDirectSpaceState3D = get_world_3d().direct_space_state
		var q2 := PhysicsRayQueryParameters3D.create(global_position + Vector3(0.0, 1.3, 0.0), target_pos + Vector3(0.0, 1.0, 0.0), 1)
		if sp2.intersect_ray(q2).is_empty():
			_spit_cd = 2.3
			_spit_attack(target_pos)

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
			_atk_cd = 1.05 if (z_type == "runner" or z_type == "goblin") else 1.35
			_stab_t = 0.3
			if game.has_method("damage_player"):
				game.damage_player(damage_amt, self)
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
	_rig.rotation.x = lerp_angle(_rig.rotation.x, -0.75 if swimming else 0.0, minf(1.0, delta * 5.0))
	_rig.position.z = lerpf(_rig.position.z, 0.55 * scale_mult if swimming else 0.0, minf(1.0, delta * 5.0))
	_head.rotation.x = 0.7 if swimming else 0.0
	if swimming:
		_arm_l.rotation.x = 2.2 + sw * 0.9
		_arm_r.rotation.x = 2.2 - sw * 0.9
		_leg_l.rotation.x = sw * 0.4
		_leg_r.rotation.x = -sw * 0.4
	elif _under_t > 0.0:
		_arm_l.rotation.x = 2.6 + sin(_anim_t * 2.3) * 0.5
		_arm_r.rotation.x = 2.6 + cos(_anim_t * 2.7) * 0.5
	if is_goblin():
		_stab_t = maxf(0.0, _stab_t - delta)
		var jab: float = sin((1.0 - _stab_t / 0.3) * PI) if _stab_t > 0.0 else 0.0
		_arm_l.rotation.x = 0.35 + sw * 0.7
		_arm_r.rotation.x = 1.25 + sw * 0.12 + jab * 0.45
		_arm_r.position.z = -0.05 - jab * 0.35
		_head.rotation.y = sin(_anim_t * 0.31) * 0.25

func _start_drowning() -> void:
	_dead = true
	_sink_t = SINK_TIME
	collision_layer = 0
	collision_mask = 0
	remove_meta("is_zombie")
	if game != null:
		game._zombies.erase(self)
		if game.sfx != null:
			game.sfx.play_at("zombie", global_position + Vector3(0.0, 1.4, 0.0), -6.0, 0.3)

func _sink(delta: float) -> void:
	_sink_t -= delta
	var u: float = 1.0 - clampf(_sink_t / SINK_TIME, 0.0, 1.0)
	_rig.rotation.x = -1.4 * u
	_rig.position.y = -0.6 * u
	if game != null and game.world != null and randf() < delta * 7.0:
		game.world.spawn_impact_burst(Vector3(global_position.x, WorldBuilder.WATER_Y + 0.05, global_position.z), Color(0.85, 0.93, 1.0), 2)
	if _sink_t <= 0.0:
		queue_free()

# A spitter lobs a slow glob of acid instead of closing to melee range.
func _spit_attack(target_pos: Vector3) -> void:
	var mouth: Vector3 = global_position + Vector3(0.0, 1.3 * scale_mult, 0.0) - transform.basis.z * 0.35
	var to: Vector3 = target_pos + Vector3(0.0, 0.85, 0.0)
	if game.sfx != null:
		game.sfx.play_at("spit", global_position + Vector3(0.0, 1.3, 0.0), -5.0, 0.12)
	# The glob outlives its spitter, so the landing must not depend on this node.
	var g = game
	var dmg: float = SPIT_DMG
	var shooter: WeakRef = weakref(self)
	game.world.spawn_spit(mouth, to, func():
		if is_instance_valid(g) and g.is_playing and is_instance_valid(g.player) and g.player.hp > 0.0:
			if g.player.global_position.distance_to(to) < 2.2:
				g.damage_player(dmg, shooter.get_ref()))

# A screamer calls every zombie within earshot in on the player's position.
func _scream() -> void:
	if game.sfx != null:
		game.sfx.play_at("scream", global_position + Vector3(0.0, 1.5, 0.0), 1.0, 0.07)
	for z in game._zombies:
		if is_instance_valid(z) and z != self and not z._dead and not z.cinematic:
			if z.global_position.distance_to(global_position) < SCREAM_RADIUS:
				z.alert_to(_chase_pos)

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

func take_damage(dmg: float, is_headshot: bool, impulse: Vector3, hit_pos: Vector3, wid: String = "") -> bool:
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
		_die(is_headshot, impulse, hit_pos, wid)
		return true
	return false

# A heavy melee swing, an explosion or a roadkill can sever a limb outright
# instead of leaving it attached and flopping on the ragdoll.
func _choose_sever(wid: String, is_headshot: bool) -> String:
	var chance: float = 0.0
	if wid == "vehicle":
		chance = 0.85
	elif wid == "explosion":
		chance = 0.5
	elif wid == "machete" or wid == "axe":
		chance = 0.45
	elif is_headshot:
		chance = 0.12
	if randf() >= chance:
		return ""
	if is_headshot or randf() < 0.4:
		return "head"
	return "arm_l" if randf() < 0.5 else "arm_r"

func _die(is_headshot: bool, impulse: Vector3, hit_pos: Vector3, wid: String = "") -> void:
	if _dead:
		return
	_dead = true
	var hit_part: String = "head" if is_headshot else "torso"
	var offset: Vector3 = (hit_pos - (global_position + Vector3(0.0, 1.1 * scale_mult, 0.0))).limit_length(0.5)
	var launch_imp: Vector3 = impulse + Vector3(0.0, 55.0 if not is_headshot else 75.0, 0.0)
	if game != null:
		var sever: String = _choose_sever(wid, is_headshot)
		var rd: ZombieRagdoll = ZombieRagdoll.spawn(game.world, global_position, rotation.y, scale_mult, colors, hit_part, launch_imp, offset, sever)
		if game.world != null:
			game.world.spawn_blood_pool(global_position, 0.55 * scale_mult)
		if game.has_method("on_zombie_killed"):
			game.on_zombie_killed(self, is_headshot, rd)
	queue_free()
