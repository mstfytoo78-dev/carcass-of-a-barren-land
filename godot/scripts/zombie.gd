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
const SIGHT_DAY := 9.0
const SIGHT_NIGHT := 18.0
const SIGHT_BLOOD := 40.0
const SIGHT_CONE := 0.25 # cosine: only what is roughly in front is seen
const DAY_HEARING := 0.6
const ALWAYS_NOTICE_DIST := 2.6
const LOSE_TRACK_T := 14.0 # long enough to walk to where a shot came from
const SEARCH_T := 7.5
const RISE_TIME := 2.6
const SWING_T := 0.55
const HIT_AT := 0.26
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
var _sees: bool = false
var _search_t: float = 0.0
var _search_yaw: float = 0.0
var _search_step: Vector3 = Vector3.ZERO
var _leaving: bool = false
var _look_yaw: float = 0.0
var _rise_t: float = 0.0
var _dirt_t: float = 0.0
var _mound: MeshInstance3D
var _swing_t: float = 0.0
var _swing_hit: bool = false
var _stagger_t: float = 0.0
var _stuck_t: float = 0.0
var _stuck_from: Vector3 = Vector3.ZERO
var _stuck_n: int = 0
var _avoid_t: float = 0.0
var _avoid_side: float = 1.0
var _flank: float = 0.0
var _limp: float = 1.0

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
	_flank = randf_range(-1.7, 1.7)
	_limp = randf_range(0.5, 1.0) if kind == "walker" else 1.0
	_anim_t = randf_range(0.0, TAU)
	_build_body()

# Claws up out of the ground; harmless and rooted until it is standing.
func rise_from_ground() -> void:
	_rise_t = RISE_TIME
	_rig.position.y = -1.85 * scale_mult
	var dirt := StandardMaterial3D.new()
	dirt.albedo_color = Color(0.20, 0.13, 0.08)
	dirt.roughness = 1.0
	var sm := SphereMesh.new()
	sm.radius = 0.75 * scale_mult
	sm.height = 1.5 * scale_mult
	sm.radial_segments = 9
	sm.rings = 4
	_mound = MeshInstance3D.new()
	_mound.mesh = sm
	_mound.material_override = dirt
	_mound.scale = Vector3(1.0, 0.2, 1.0)
	add_child(_mound)

func _step_rise(delta: float) -> void:
	_rise_t = maxf(0.0, _rise_t - delta)
	var u: float = 1.0 - _rise_t / RISE_TIME
	var up: float = smoothstep(0.1, 0.92, u)
	_anim_t += delta * 9.0
	_rig.position.y = -1.85 * scale_mult * (1.0 - up)
	_rig.rotation.z = sin(_anim_t) * 0.14 * (1.0 - u)
	_rig.rotation.x = -0.3 * sin(u * PI)
	_arm_l.rotation.x = lerpf(3.0, 0.2, smoothstep(0.55, 1.0, u)) + sin(_anim_t * 1.3) * 0.35 * (1.0 - u)
	_arm_r.rotation.x = lerpf(3.0, 0.2, smoothstep(0.55, 1.0, u)) + cos(_anim_t * 1.1) * 0.35 * (1.0 - u)
	_dirt_t -= delta
	if _dirt_t <= 0.0 and game.world != null and u < 0.85:
		_dirt_t = 0.22
		var at := global_position + Vector3(randf_range(-0.5, 0.5), 0.1, randf_range(-0.5, 0.5))
		game.world.spawn_impact_burst(at, Color(0.33, 0.22, 0.13), 4)
	if is_instance_valid(_mound):
		var k: float = 1.0 - smoothstep(0.7, 1.0, u)
		_mound.scale = Vector3(1.0, 0.2, 1.0) * maxf(0.05, k)
		if _rise_t <= 0.0:
			_mound.queue_free()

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
	if _rise_t > 0.0:
		_step_rise(delta)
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
	if _stagger_t > 0.0:
		_stagger_t -= delta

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

	# ---- where to go
	var flat_dir := Vector3.ZERO # facing
	var vel_dir := Vector3.ZERO
	var speed: float = 0.0
	var head_want: float = sin(_anim_t * 0.23) * 0.35
	if _alert:
		var goal: Vector3 = _chase_pos
		var reach := Vector2(goal.x - global_position.x, goal.z - global_position.z)
		if not _sees and reach.length() < 1.6 and absf(goal.y - global_position.y) < 1.8:
			_start_search()
		else:
			# Spread out on the approach so a group surrounds instead of queueing.
			if _sees and reach.length() > 3.0 and reach.length() < 12.0 and dist_y < 1.5:
				var side := Vector3(-reach.y, 0.0, reach.x).normalized()
				goal += side * _flank * clampf((reach.length() - 3.0) / 4.0, 0.0, 1.0)
			var step: Vector3 = _route(goal)
			flat_dir = Vector3(step.x - global_position.x, 0.0, step.z - global_position.z)
			var far: float = flat_dir.length()
			vel_dir = flat_dir.normalized()
			speed = move_speed if (far > 1.3 or step.distance_to(goal) > 1.5) else 0.0
			if z_type == "runner" and _sees and dist_xz < 4.5 and dist_xz > 1.6:
				speed *= 1.3 # the last lunge
			if z_type == "spitter" and _sees:
				if dist_xz < SPIT_RANGE_MIN:
					vel_dir = -vel_dir
				elif dist_xz < SPIT_RANGE_MIN * 1.7:
					speed = 0.0
			head_want = 0.0
	elif _search_t > 0.0:
		# Stop, look left, look right, turn round, try a few steps, give up.
		_search_t -= delta
		var e: float = SEARCH_T - _search_t
		var yaw := _search_yaw
		if e < 1.3:
			head_want = 1.1
		elif e < 2.6:
			head_want = -1.1
		elif e < 3.8:
			head_want = 0.0
			yaw = _search_yaw + PI
		elif e < 5.6:
			head_want = 0.0
			yaw = atan2(-_search_step.x, -_search_step.z)
			vel_dir = _search_step
			speed = move_speed * 0.32
		else:
			yaw = atan2(-_search_step.x, -_search_step.z)
			head_want = sin((e - 5.6) * 3.2) * 1.0
		rotation.y = lerp_angle(rotation.y, yaw, minf(1.0, delta * 3.0))
		if _search_t <= 0.0:
			_end_search()
	elif _leaving:
		var step: Vector3 = _route(_chase_pos)
		flat_dir = Vector3(step.x - global_position.x, 0.0, step.z - global_position.z)
		vel_dir = flat_dir.normalized()
		speed = move_speed * 0.45
		if Vector2(_chase_pos.x - global_position.x, _chase_pos.z - global_position.z).length() < 1.5:
			_leaving = false
	else:
		# Idle: shamble about, stop, stare.
		_wander_t -= delta
		if _wander_t <= 0.0:
			_wander_t = randf_range(2.0, 6.0)
			var a: float = randf_range(0.0, TAU)
			_wander_dir = Vector3(cos(a), 0.0, sin(a)) if randf() < 0.55 else Vector3.ZERO
		flat_dir = _wander_dir
		vel_dir = _wander_dir
		speed = move_speed * 0.22 * _wander_dir.length()

	# ---- walking round whatever is in the way
	if _avoid_t > 0.0:
		_avoid_t -= delta
		vel_dir = (vel_dir * 0.35 + Vector3(-vel_dir.z, 0.0, vel_dir.x) * _avoid_side).normalized()
	_stuck_t += delta
	if _stuck_t >= 1.1:
		var moved: float = global_position.distance_to(_stuck_from)
		if speed > 0.8 and moved < 0.3 and dist_xz > 2.0:
			_stuck_n += 1
			_avoid_t = 0.8
			_avoid_side = 1.0 if (_stuck_n % 2 == 0) else -1.0
			if _stuck_n >= 5 and not _sees:
				_stuck_n = 0
				_leaving = false
				_start_search()
		elif moved > 1.0:
			_stuck_n = 0
		_stuck_t = 0.0
		_stuck_from = global_position

	if flat_dir.length() > 0.15:
		var target_yaw: float = atan2(-flat_dir.x, -flat_dir.z)
		rotation.y = lerp_angle(rotation.y, target_yaw, minf(1.0, delta * (7.0 if _alert else 3.0)))

	if _stagger_t > 0.0:
		speed *= 0.3
	if _swing_t > 0.0:
		speed *= 0.25
	_knock_vel = _knock_vel.lerp(Vector3.ZERO, minf(1.0, delta * 6.5))
	var gait := Vector2(velocity.x - _knock_vel.x, velocity.z - _knock_vel.z)
	gait = gait.move_toward(Vector2(vel_dir.x, vel_dir.z) * speed, delta * 16.0)
	velocity.x = gait.x + _knock_vel.x
	velocity.z = gait.y + _knock_vel.z

	floor_max_angle = deg_to_rad(42.0)
	floor_snap_length = 0.25
	var surface: float = WorldBuilder.WATER_Y
	var wading: bool = lair == null and game.world != null and global_position.y < surface - 0.45
	var bed: float = game.world.get_terrain_height(global_position.x, global_position.z) if wading else 0.0
	swimming = wading and not SINKERS.has(z_type) and bed < surface - 1.25 * scale_mult and global_position.y < surface - 1.05 * scale_mult
	if wading:
		velocity.x *= 0.85 if swimming else 0.82
		velocity.z *= 0.85 if swimming else 0.82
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
	elif is_on_wall() and _jump_cd <= 0.0 and speed > 0.0 and (dist_xz > 2.2 or dist_y > 1.0):
		# A hop of about 25 cm: enough for a kerb or a floor lip, useless on walls.
		velocity.y = 3.2
		_jump_cd = 0.8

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

	# Despawn zombies left very far behind while exploring the open world
	if dist_xz > 135.0 and lair == null:
		game._zombies.erase(self)
		queue_free()
		return

	# The spitter keeps its distance and lobs acid instead of closing in.
	if z_type == "spitter" and _sees and dist_xz > SPIT_RANGE_MIN and dist_xz < SPIT_RANGE_MAX and dist_y < 4.0 and _spit_cd <= 0.0:
		var sp2: PhysicsDirectSpaceState3D = get_world_3d().direct_space_state
		var q2 := PhysicsRayQueryParameters3D.create(global_position + Vector3(0.0, 1.3, 0.0), target_pos + Vector3(0.0, 1.0, 0.0), 1)
		if sp2.intersect_ray(q2).is_empty():
			_spit_cd = 2.3
			_spit_attack(target_pos)

	_melee(delta, target_pos, dist_xz, dist_y)

	# Occasional ambient zombie growl in 3D directional audio!
	_groan_cd -= delta
	if _groan_cd <= 0.0 and dist_xz < 34.0:
		_groan_cd = randf_range(3.5, 8.5)
		if game.sfx != null:
			game.sfx.play_at("zombie", global_position + Vector3(0.0, 1.4, 0.0), -8.0, 0.16)

	_animate(delta, head_want)

# A readable swing: arms go up, then come down. Stepping back in time avoids it.
func _melee(delta: float, target_pos: Vector3, dist_xz: float, dist_y: float) -> void:
	if _swing_t <= 0.0:
		if dist_xz < 1.75 * scale_mult and dist_y < 1.35 and _atk_cd <= 0.0 and _stagger_t <= 0.0:
			_swing_t = SWING_T
			_swing_hit = false
			_stab_t = 0.3
			_atk_cd = 1.05 if (z_type == "runner" or z_type == "goblin") else 1.35
			if game.sfx != null:
				game.sfx.play_at("zombie", global_position + Vector3(0.0, 1.4, 0.0), -4.0, 0.14)
		return
	_swing_t -= delta
	if _swing_hit or SWING_T - _swing_t < HIT_AT:
		return
	_swing_hit = true
	if dist_xz >= 2.0 * scale_mult or dist_y >= 1.35:
		return
	# Same floor and an unobstructed line: never through stairs or walls.
	var q := PhysicsRayQueryParameters3D.create(global_position + Vector3(0.0, 1.1, 0.0), target_pos + Vector3(0.0, 1.0, 0.0), 1)
	if get_world_3d().direct_space_state.intersect_ray(q).is_empty() and game.has_method("damage_player"):
		game.damage_player(damage_amt, self)

func _animate(delta: float, head_want: float) -> void:
	var h_spd: float = Vector2(velocity.x, velocity.z).length()
	_anim_t += delta * (2.0 + h_spd * 2.1)
	var sw: float = sin(_anim_t)
	var stride: float = clampf(h_spd / 2.5, 0.0, 1.0)
	var run: float = clampf((h_spd - 3.2) / 2.0, 0.0, 1.0)
	_leg_l.rotation.x = sw * (0.45 + run * 0.4) * stride
	_leg_r.rotation.x = -sw * (0.45 + run * 0.4) * stride * _limp
	# Arms hang while it idles and reach out once it is after someone.
	var reach: float = 1.35 if _alert else 0.12
	var swing_arm: float = lerpf(0.18, 0.25 + run * 0.7, stride)
	var al: float = reach + sw * swing_arm
	var ar: float = reach - sw * swing_arm
	var lean: float = -(0.06 + run * 0.28) * stride - (0.08 if _alert else 0.0)
	if _swing_t > 0.0:
		var e: float = SWING_T - _swing_t
		if e < HIT_AT:
			al = 2.7
			ar = 2.5
			lean = 0.2
		else:
			al = 0.55
			ar = 0.75
			lean = -0.5
	if _stagger_t > 0.0:
		lean = 0.25
	var ease: float = minf(1.0, delta * (18.0 if _swing_t > 0.0 else 9.0))
	_arm_l.rotation.x = lerpf(_arm_l.rotation.x, al, ease)
	_arm_r.rotation.x = lerpf(_arm_r.rotation.x, ar, ease)
	_look_yaw = lerpf(_look_yaw, head_want, minf(1.0, delta * 4.0))
	_head.rotation.y = _look_yaw
	_head.rotation.z = sin(_anim_t * 0.5) * 0.10
	_rig.position.y = absf(cos(_anim_t)) * 0.05 * stride
	_rig.rotation.z = sw * (0.05 + (1.0 - _limp) * 0.16) * stride
	_rig.rotation.x = lerp_angle(_rig.rotation.x, -0.75 if swimming else lean, minf(1.0, delta * 8.0))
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
		_arm_l.rotation.x = 0.35 + sw * 0.7 * stride
		_arm_r.rotation.x = 1.25 + sw * 0.12 + jab * 0.45
		_arm_r.position.z = -0.05 - jab * 0.35

# The next point to walk to: cave tunnels, or a building's door and stairs.
func _route(goal: Vector3) -> Vector3:
	if lair != null:
		return lair.step_toward(global_position, goal)
	if game.world != null and game.world.buildings != null:
		return game.world.buildings.nav_toward(global_position, goal)
	return goal

func _start_search() -> void:
	_alert = false
	_sees = false
	_leaving = false
	_search_t = SEARCH_T
	_search_yaw = rotation.y
	var a: float = randf_range(0.0, TAU)
	_search_step = Vector3(cos(a), 0.0, sin(a))

# Having found nobody: wander off, taking the stairs down if it climbed up.
func _end_search() -> void:
	_search_t = 0.0
	_wander_t = 0.0
	if lair == null and game.world != null and game.world.buildings != null:
		var out: Variant = game.world.buildings.way_down(global_position)
		if out != null:
			_leaving = true
			_chase_pos = out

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

func _sight_range() -> float:
	if _hunter:
		return SIGHT_BLOOD
	if lair != null or game.is_night():
		return SIGHT_NIGHT
	return SIGHT_DAY

func _update_perception(target_pos: Vector3, dist_xz: float) -> void:
	var detected: bool = false
	var dist_y: float = absf(target_pos.y - global_position.y)
	if dist_xz <= ALWAYS_NOTICE_DIST and dist_y < 2.0:
		detected = true # right next to it — it can't stay hidden at arm's reach
	elif dist_xz <= _sight_range() * game.target_visibility():
		var fwd: Vector3 = -global_transform.basis.z.rotated(Vector3.UP, _look_yaw)
		var to := Vector2(target_pos.x - global_position.x, target_pos.z - global_position.z).normalized()
		# Once it is chasing it keeps the target in a wider view than when idle.
		if Vector2(fwd.x, fwd.z).normalized().dot(to) > (-0.35 if _alert else SIGHT_CONE):
			var q := PhysicsRayQueryParameters3D.create(
				global_position + Vector3(0.0, 1.5 * scale_mult, 0.0),
				target_pos + Vector3(0.0, game.target_eye_height(), 0.0), 1)
			# Blocked by a wall, rock or terrain means not seen.
			detected = get_world_3d().direct_space_state.intersect_ray(q).is_empty()
	_sees = detected
	if detected:
		_alert = true
		_chase_pos = target_pos
		_lost_t = 0.0
		_search_t = 0.0
		_leaving = false
		return

	var reach: float = 1.0 if (_hunter or lair != null or game.is_night()) else DAY_HEARING
	var heard: Variant = game.hear_noise_near(global_position, reach)
	if heard != null:
		alert_to(heard)
		return

	if _alert:
		_lost_t += 0.22
		if _lost_t > LOSE_TRACK_T:
			_start_search()

func alert_to(pos: Vector3) -> void:
	_alert = true
	_chase_pos = pos
	_lost_t = 0.0
	_search_t = 0.0
	_leaving = false

func take_damage(dmg: float, is_headshot: bool, impulse: Vector3, hit_pos: Vector3, wid: String = "") -> bool:
	if game != null:
		alert_to(game.get_target_position()) # being hit gives the shooter away
	if _dead:
		return false
	hp -= dmg
	_flash_t = 0.11
	_stagger_t = 0.22 if (is_headshot or dmg >= 40.0) else 0.1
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
