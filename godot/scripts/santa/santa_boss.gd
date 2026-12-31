# SantaBoss V1.0.0
# By Jv Perm
# 03-19-2000
extends CharacterBody3D
class_name SantaBoss

# The Santa boss: a code-built rig that faces +z, a jagged greatsword and a
# fight of slashes and leaping slams.

signal died

const MAX_HP := 7000.0
const SWING_RANGE := 4.4
const SWING_DMG := 24.0
const SLAM_RADIUS := 5.5
const SLAM_DMG := 40.0

var game = null
var hp: float = MAX_HP
var scale_mult: float = 2.0 # read by the player's headshot test
var mode: String = "throne" # throne, stand, sit, walk, roar, laugh, talk, leap, fight, dead
var floor_y: float = 0.0
var home := Vector3.ZERO
var walk_speed: float = 0.0

var _j := {} # joint name -> Node3D
var _base := {} # joint name -> rest position
var _t := 0.0
var _state := "chase"
var _st := 0.0
var _atk_cd := 1.0
var _leap_cd := 6.0
var _combo := 0
var _hit_done := false
var _leap_from := Vector3.ZERO
var _leap_to := Vector3.ZERO
var _enraged := false
var _flash := 0.0
var _dead_t := 0.0
var _dust: Array = []
var _sfx: Array[AudioStreamPlayer3D] = []
var _eye_mat: StandardMaterial3D
var _coat: StandardMaterial3D
var _col: CollisionShape3D

func setup(g) -> void:
	game = g
	collision_layer = 4
	collision_mask = 1 | 16
	motion_mode = CharacterBody3D.MOTION_MODE_FLOATING
	_col = CollisionShape3D.new()
	var cap := CapsuleShape3D.new()
	cap.radius = 0.75
	cap.height = 3.3
	_col.shape = cap
	_col.position.y = 1.75
	add_child(_col)
	for i in 3:
		var a := AudioStreamPlayer3D.new()
		a.unit_size = 14.0
		a.max_distance = 140.0
		a.position.y = 2.8
		add_child(a)
		_sfx.append(a)
	_build()
	set_targetable(false)
	_apply_pose(1.0)

func set_targetable(flag: bool) -> void:
	set_meta("is_zombie", flag)

func say(name_id: String, db: float = 2.0) -> void:
	var stream: AudioStream = load("res://assets/audio/santa/%s.ogg" % name_id)
	if stream == null:
		return
	var best: AudioStreamPlayer3D = _sfx[0]
	for a in _sfx:
		if not a.playing:
			best = a
			break
	best.stream = stream
	best.volume_db = game.settings.get_sfx_db(db) if game != null and game.settings != null else db
	best.play()

func reset_fight() -> void:
	hp = MAX_HP
	_enraged = false
	_state = "chase"
	_st = 0.0
	_atk_cd = 1.0
	_leap_cd = 5.0
	mode = "throne"
	global_position = home
	visible = true
	scale = Vector3.ONE
	set_solid(false)
	rotation.y = 0.0
	velocity = Vector3.ZERO
	set_targetable(false)
	_eye_mat.emission_energy_multiplier = 3.0
	_apply_pose(1.0)

# Cinematics drive the body by hand: a mode, or one of the fight stances.
func strike_pose(stance: String) -> void:
	mode = "fight"
	_state = stance

func set_solid(flag: bool) -> void:
	_col.set_deferred("disabled", not flag)

func begin_fight() -> void:
	mode = "fight"
	set_targetable(true)
	set_solid(true)
	_state = "chase"
	_st = 0.0
	_atk_cd = 1.2
	_leap_cd = 6.0

# ---------------------------------------------------------------- the body

func _joint(name_id: String, parent: Node3D, pos: Vector3) -> Node3D:
	var n := Node3D.new()
	n.position = pos
	parent.add_child(n)
	_j[name_id] = n
	_base[name_id] = pos
	return n

func _part(parent: Node3D, mesh: Mesh, mat: Material, pos: Vector3, rot: Vector3 = Vector3.ZERO, size: Vector3 = Vector3.ONE) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	mi.mesh = mesh
	mi.material_override = mat
	mi.transform = Transform3D(Basis.from_euler(rot) * Basis.from_scale(size), pos)
	parent.add_child(mi)
	return mi

func _ball(r: float) -> SphereMesh:
	var m := SphereMesh.new()
	m.radius = r
	m.height = r * 2.0
	m.radial_segments = 14
	m.rings = 7
	return m

func _cap(r: float, h: float) -> CapsuleMesh:
	var m := CapsuleMesh.new()
	m.radius = r
	m.height = h
	m.radial_segments = 12
	m.rings = 4
	return m

func _cone(bottom: float, h: float, top: float = 0.0, sides: int = 8) -> CylinderMesh:
	var m := CylinderMesh.new()
	m.bottom_radius = bottom
	m.top_radius = top
	m.height = h
	m.radial_segments = sides
	m.rings = 1
	return m

func _cube(x: float, y: float, z: float) -> BoxMesh:
	var m := BoxMesh.new()
	m.size = Vector3(x, y, z)
	return m

func _ring(inner: float, outer: float) -> TorusMesh:
	var m := TorusMesh.new()
	m.inner_radius = inner
	m.outer_radius = outer
	m.rings = 18
	m.ring_segments = 8
	return m

func _build() -> void:
	var red := SantaCastle.mk_mat(Color(0.48, 0.015, 0.03), 0.75)
	var red_dark := SantaCastle.mk_mat(Color(0.26, 0.0, 0.02), 0.85)
	var fur := SantaCastle.mk_mat(Color(0.82, 0.82, 0.84), 1.0)
	var fur_dirty := SantaCastle.mk_mat(Color(0.66, 0.65, 0.66), 1.0)
	var skin := SantaCastle.mk_mat(Color(0.56, 0.60, 0.68), 0.7)
	var black := SantaCastle.mk_mat(Color(0.035, 0.03, 0.035), 0.45)
	var gold := SantaCastle.mk_mat(Color(0.85, 0.62, 0.18), 0.3, 0.85)
	var sack := SantaCastle.mk_mat(Color(0.30, 0.19, 0.10), 0.95)
	var tooth := SantaCastle.mk_mat(Color(0.86, 0.80, 0.60), 0.5)
	var gum := SantaCastle.mk_mat(Color(0.20, 0.01, 0.03), 0.6)
	var steel := SantaCastle.mk_mat(Color(0.30, 0.33, 0.40), 0.25, 0.95)
	var frost := SantaCastle.mk_mat(Color(0.30, 0.72, 1.0), 0.3, 0.0, 2.2)
	var green := SantaCastle.mk_mat(Color(0.04, 0.30, 0.14), 0.7)
	_eye_mat = SantaCastle.mk_mat(Color(1.0, 0.05, 0.02), 0.4, 0.0, 3.0)
	_coat = red

	var body := _joint("body", self, Vector3.ZERO)
	var hips := _joint("hips", body, Vector3(0.0, 1.45, 0.0))
	_part(hips, _ball(0.46), red, Vector3(0.0, 0.05, 0.0), Vector3.ZERO, Vector3(1.05, 0.8, 0.9))
	_part(hips, _ring(0.43, 0.56), black, Vector3(0.0, 0.2, 0.0), Vector3.ZERO, Vector3(1.0, 1.5, 0.92))
	_part(hips, _cube(0.3, 0.24, 0.06), gold, Vector3(0.0, 0.2, 0.53))
	_part(hips, _cube(0.15, 0.11, 0.08), black, Vector3(0.0, 0.2, 0.55))

	# Ragged coat tails hanging in separate strips so they can swing.
	var tails := _joint("tails", hips, Vector3.ZERO)
	for i in 12:
		var a := TAU * i / 12.0
		if absf(wrapf(a, -PI, PI)) < 0.35:
			continue
		var strip := Node3D.new()
		strip.position = Vector3(sin(a) * 0.46, 0.08, cos(a) * 0.42)
		strip.rotation = Vector3(0.0, a, 0.0)
		tails.add_child(strip)
		var flare := Node3D.new()
		flare.rotation.x = -0.16
		strip.add_child(flare)
		var long: float = 0.82 if i % 2 == 0 else 0.68
		_part(flare, _cube(0.27, long, 0.05), red, Vector3(0.0, -long * 0.5, 0.0))
		_part(flare, _cube(0.30, 0.12, 0.09), fur, Vector3(0.0, -long, 0.0))

	for side in [1.0, -1.0]:
		var s: String = "l" if side > 0.0 else "r"
		var leg := _joint("leg_" + s, hips, Vector3(side * 0.26, -0.08, 0.0))
		_part(leg, _cap(0.2, 0.82), red_dark, Vector3(0.0, -0.32, 0.0))
		var knee := _joint("knee_" + s, leg, Vector3(0.0, -0.66, 0.0))
		_part(knee, _cap(0.17, 0.72), red_dark, Vector3(0.0, -0.28, 0.0))
		_part(knee, _cap(0.21, 0.5), black, Vector3(0.0, -0.48, 0.0))
		_part(knee, _ring(0.17, 0.28), fur, Vector3(0.0, -0.3, 0.0))
		_part(knee, _cube(0.36, 0.2, 0.56), black, Vector3(0.0, -0.66, 0.12))
		_part(knee, _ball(0.18), black, Vector3(0.0, -0.66, 0.40), Vector3.ZERO, Vector3(1.0, 0.7, 1.0))

	var spine := _joint("spine", hips, Vector3(0.0, 0.12, 0.0))
	_part(spine, _ball(0.55), red, Vector3(0.0, 0.28, 0.04), Vector3.ZERO, Vector3(1.0, 0.92, 0.95))
	_part(spine, _ball(0.58), red, Vector3(0.0, 0.76, -0.02), Vector3.ZERO, Vector3(1.18, 0.92, 0.92))
	for k in 5:
		var y: float = 0.08 + k * 0.22
		var z: float = [0.55, 0.57, 0.55, 0.56, 0.52][k]
		_part(spine, _cube(0.17, 0.2, 0.06), fur, Vector3(0.0, y, z))
		_part(spine, _ball(0.04), gold, Vector3(0.13, y, z))
	# The sack and what pokes out of it.
	_part(spine, _ball(0.6), sack, Vector3(0.12, 0.62, -0.78), Vector3(0.0, 0.0, 0.3), Vector3(0.95, 1.12, 0.85))
	_part(spine, _cone(0.34, 0.34, 0.14), sack, Vector3(-0.06, 1.3, -0.76), Vector3(0.0, 0.0, 0.3))
	_part(spine, _cube(0.34, 0.34, 0.34), green, Vector3(0.22, 1.38, -0.82), Vector3(0.3, 0.5, 0.4))
	_part(spine, _cube(0.36, 0.07, 0.36), gold, Vector3(0.22, 1.38, -0.82), Vector3(0.3, 0.5, 0.4))
	_part(spine, _cube(0.26, 0.26, 0.26), red_dark, Vector3(-0.3, 1.40, -0.72), Vector3(0.6, 0.2, -0.3))
	_part(spine, _cube(0.12, 0.95, 0.08), black, Vector3(0.36, 0.8, 0.46), Vector3(-0.15, 0.0, -0.5))
	# Fur mantle over the shoulders, with spikes of matted fur.
	_part(spine, _ring(0.2, 0.62), fur, Vector3(0.0, 1.13, -0.02), Vector3(0.12, 0.0, 0.0), Vector3(1.22, 0.85, 0.95))
	for i in 9:
		var a := PI * 0.55 + PI * 0.9 * i / 8.0
		_part(spine, _cone(0.09, 0.36), fur_dirty, Vector3(sin(a) * 0.74, 1.18, cos(a) * 0.55), Vector3(cos(a) * 1.0, 0.0, -sin(a) * 1.0))

	var neck := _joint("neck", spine, Vector3(0.0, 1.20, 0.10))
	var head := _joint("head", neck, Vector3(0.0, 0.22, 0.06))
	_part(head, _ball(0.29), skin, Vector3.ZERO, Vector3.ZERO, Vector3(1.0, 1.08, 0.98))
	for side in [1.0, -1.0]:
		_part(head, _ball(0.085), black, Vector3(side * 0.11, 0.04, 0.225))
		_part(head, _ball(0.042), _eye_mat, Vector3(side * 0.11, 0.035, 0.295))
		_part(head, _cube(0.2, 0.065, 0.09), fur, Vector3(side * 0.12, 0.135, 0.27), Vector3(0.0, side * 0.2, side * 0.45))
		_part(head, _ball(0.07), skin, Vector3(side * 0.17, -0.05, 0.22))
		# A long mustache swept out and down.
		_part(head, _cone(0.075, 0.34), fur, Vector3(side * 0.19, -0.12, 0.27), Vector3(0.0, 0.0, -side * 1.85))
		_part(head, _cone(0.05, 0.24), fur, Vector3(side * 0.37, -0.22, 0.24), Vector3(0.0, 0.0, -side * 2.6))
		_part(head, _cone(0.09, 0.42), fur_dirty, Vector3(side * 0.25, -0.17, 0.02), Vector3(PI, 0.0, side * 0.2))
		_part(head, _cone(0.05, 0.2), skin, Vector3(side * 0.31, 0.04, 0.0), Vector3(0.0, 0.0, -side * 1.25))
	_part(head, _cone(0.06, 0.2), skin, Vector3(0.0, -0.01, 0.30), Vector3(1.95, 0.0, 0.0))
	_part(head, _cube(0.24, 0.09, 0.06), gum, Vector3(0.0, -0.15, 0.24))
	for i in 6:
		var x: float = -0.1 + i * 0.04
		var long: float = 0.11 if i == 1 or i == 4 else 0.065
		_part(head, _cone(0.018, long, 0.0, 5), tooth, Vector3(x, -0.13 - long * 0.5, 0.265), Vector3(PI, 0.0, 0.0))

	var jaw := _joint("jaw", head, Vector3(0.0, -0.16, 0.06))
	_part(jaw, _cube(0.28, 0.09, 0.24), skin, Vector3(0.0, -0.08, 0.1))
	_part(jaw, _cube(0.22, 0.04, 0.18), gum, Vector3(0.0, -0.035, 0.12))
	for i in 5:
		_part(jaw, _cone(0.017, 0.085 if i == 0 or i == 4 else 0.055, 0.0, 5), tooth, Vector3(-0.08 + i * 0.04, -0.01, 0.21))
	# Beard: tapered locks of different lengths.
	for row in 3:
		var n: int = 7 - row
		for i in n:
			var x: float = (i - (n - 1) * 0.5) * 0.082
			var long: float = 0.34 + row * 0.16 - absf(x) * 0.7
			_part(jaw, _cone(0.075 - row * 0.008, long), fur if (i + row) % 2 == 0 else fur_dirty, Vector3(x, -0.12 - long * 0.5 - row * 0.04, 0.2 - row * 0.05), Vector3(PI, 0.0, x * 0.6))

	_part(head, _ring(0.22, 0.37), fur, Vector3(0.0, 0.2, -0.01), Vector3(-0.12, 0.0, 0.0), Vector3(1.0, 1.3, 1.0))
	var hat1 := _joint("hat1", head, Vector3(0.0, 0.24, -0.02))
	_part(hat1, _cone(0.29, 0.34, 0.2, 12), red, Vector3(0.0, 0.16, 0.0))
	var hat2 := _joint("hat2", hat1, Vector3(0.0, 0.32, 0.0))
	_part(hat2, _cone(0.2, 0.3, 0.11, 10), red, Vector3(0.0, 0.14, 0.0))
	var hat3 := _joint("hat3", hat2, Vector3(0.0, 0.27, 0.0))
	_part(hat3, _cone(0.11, 0.34, 0.03), red, Vector3(0.0, 0.16, 0.0))
	_part(hat3, _ball(0.12), fur, Vector3(0.0, 0.36, 0.0))
	for side in [1.0, -1.0]:
		# Small curved horns breaking through the hat band.
		_part(head, _cone(0.07, 0.22, 0.04), black, Vector3(side * 0.29, 0.29, 0.08), Vector3(0.2, 0.0, -side * 0.9))
		_part(head, _cone(0.042, 0.22), black, Vector3(side * 0.41, 0.42, 0.11), Vector3(0.35, 0.0, -side * 0.25))

	for side in [1.0, -1.0]:
		var s: String = "l" if side > 0.0 else "r"
		var arm := _joint("arm_" + s, spine, Vector3(side * 0.70, 0.95, 0.0))
		_part(arm, _ball(0.24), red, Vector3.ZERO)
		_part(arm, _cap(0.18, 0.72), red, Vector3(side * 0.02, -0.3, 0.0))
		var elbow := _joint("elbow_" + s, arm, Vector3(side * 0.04, -0.60, 0.0))
		_part(elbow, _cap(0.16, 0.6), red, Vector3(0.0, -0.22, 0.0))
		_part(elbow, _ring(0.12, 0.25), fur, Vector3(0.0, -0.45, 0.0))
		var hand := _joint("hand_" + s, elbow, Vector3(0.0, -0.62, 0.0))
		_part(hand, _ball(0.16), black, Vector3.ZERO, Vector3.ZERO, Vector3(0.95, 1.1, 0.95))
		for k in 3:
			_part(hand, _cone(0.035, 0.24, 0.0, 6), black, Vector3((k - 1) * 0.085, -0.2, 0.06), Vector3(PI - 0.35, 0.0, 0.0))

	var sword := _joint("sword", _j["hand_r"], Vector3(0.0, -0.02, 0.02))
	for k in 6:
		_part(sword, _cone(0.065, 0.1, 0.065), red if k % 2 == 0 else fur, Vector3(0.0, 0.0, -0.26 + k * 0.1), Vector3(PI * 0.5, 0.0, 0.0))
	_part(sword, _ball(0.11), gold, Vector3(0.0, 0.0, -0.38))
	_part(sword, _cube(0.14, 0.72, 0.1), gold, Vector3(0.0, 0.0, 0.37))
	for side in [1.0, -1.0]:
		_part(sword, _cone(0.07, 0.24), gold, Vector3(0.0, side * 0.45, 0.42), Vector3(side * 0.45 if side > 0.0 else PI - 0.45, 0.0, 0.0))
	_part(sword, _cube(0.055, 0.34, 1.9), steel, Vector3(0.0, 0.0, 1.38))
	_part(sword, _cube(0.07, 0.07, 1.86), frost, Vector3(0.0, 0.0, 1.38))
	for i in 6:
		var z: float = 0.68 + i * 0.3
		for side in [1.0, -1.0]:
			_part(sword, _cone(0.075, 0.2, 0.0, 4), steel, Vector3(0.0, side * 0.21, z), Vector3(side * 0.75 if side > 0.0 else PI - 0.75, 0.0, 0.0))
	_part(sword, _cone(0.17, 0.52, 0.0, 4), steel, Vector3(0.0, 0.0, 2.57), Vector3(PI * 0.5, 0.0, 0.0), Vector3(0.28, 1.0, 1.0))
	MeshMerge.merge(self)

# --------------------------------------------------------------- animation

# Every mode writes a full set of joint angles; joints then ease toward them.
# Negative x swings a limb forward, positive x leans the torso forward.
func _pose() -> Dictionary:
	var br: float = sin(_t * 1.9)
	var p := {
		"body": Vector3.ZERO, "hips_y": 1.45 + br * 0.015, "spine": Vector3(0.14 + br * 0.015, 0.0, 0.0),
		"neck": Vector3(0.06, 0.0, 0.0), "head": Vector3(0.0, sin(_t * 0.6) * 0.12, 0.0), "jaw": Vector3(0.08 + br * 0.03, 0.0, 0.0),
		"arm_l": Vector3(-0.1, 0.0, 0.2), "elbow_l": Vector3(-0.45, 0.0, 0.0),
		"arm_r": Vector3(-0.25, 0.0, -0.18), "elbow_r": Vector3(-0.35, 0.0, 0.0), "sword": Vector3(1.25, 0.0, 0.0),
		"leg_l": Vector3(-0.05, 0.0, 0.07), "knee_l": Vector3(0.1, 0.0, 0.0), "leg_r": Vector3(-0.05, 0.0, -0.07), "knee_r": Vector3(0.1, 0.0, 0.0),
	}
	match mode:
		"throne", "sit":
			p.hips_y = 1.12
			p.spine = Vector3(0.05 + br * 0.02, 0.0, 0.0)
			p.neck = Vector3(0.35 if mode == "throne" else 0.05, 0.0, 0.0)
			p.leg_l = Vector3(-1.5, 0.0, 0.2)
			p.leg_r = Vector3(-1.5, 0.0, -0.2)
			p.knee_l = Vector3(1.5, 0.0, 0.0)
			p.knee_r = Vector3(1.5, 0.0, 0.0)
			p.arm_l = Vector3(-0.35, 0.0, 0.32)
			p.elbow_l = Vector3(-1.2, 0.0, 0.0)
			p.arm_r = Vector3(-0.5, 0.0, -0.35)
			p.elbow_r = Vector3(-0.9, 0.0, 0.0)
			p.sword = Vector3(2.6, 0.0, 0.0)
		"walk":
			var run: float = clampf((walk_speed - 3.0) / 3.0, 0.0, 1.0)
			var ph: float = _t * lerpf(4.6, 7.2, run)
			var sw: float = sin(ph)
			var amp: float = lerpf(0.5, 0.8, run)
			p.hips_y = 1.42 + absf(cos(ph)) * 0.09
			p.spine = Vector3(lerpf(0.2, 0.42, run), sw * 0.14, sw * 0.05)
			p.neck = Vector3(-0.1, -sw * 0.1, 0.0)
			p.leg_l = Vector3(-sw * amp, 0.0, 0.07)
			p.leg_r = Vector3(sw * amp, 0.0, -0.07)
			p.knee_l = Vector3(0.12 + maxf(0.0, cos(ph)) * amp * 1.5, 0.0, 0.0)
			p.knee_r = Vector3(0.12 + maxf(0.0, -cos(ph)) * amp * 1.5, 0.0, 0.0)
			p.arm_l = Vector3(sw * amp * 0.9, 0.0, 0.28)
			p.elbow_l = Vector3(-0.6 - run * 0.5, 0.0, 0.0)
			# Dragged point-down when stalking, carried back when charging.
			p.arm_r = Vector3(lerpf(-0.15 - sw * 0.2, 0.5, run), 0.0, -0.3)
			p.elbow_r = Vector3(lerpf(-0.3, -0.6, run), 0.0, 0.0)
			p.sword = Vector3(lerpf(1.15, 2.5, run), 0.0, 0.0)
		"roar":
			var shake: float = sin(_t * 38.0) * 0.045
			p.hips_y = 1.34
			p.spine = Vector3(-0.22 + shake, shake, 0.0)
			p.neck = Vector3(-0.42, shake * 2.0, 0.0)
			p.head = Vector3(-0.18 + shake, shake, shake)
			p.jaw = Vector3(0.95 + shake * 2.0, 0.0, 0.0)
			p.arm_l = Vector3(-0.35, 0.0, 1.25)
			p.arm_r = Vector3(-0.35, 0.0, -1.25)
			p.elbow_l = Vector3(-0.9, 0.0, 0.0)
			p.elbow_r = Vector3(-0.9, 0.0, 0.0)
			p.sword = Vector3(0.2, 0.0, 0.0)
			p.leg_l = Vector3(-0.3, 0.0, 0.3)
			p.leg_r = Vector3(0.2, 0.0, -0.3)
			p.knee_l = Vector3(0.45, 0.0, 0.0)
		"laugh":
			var ha: float = absf(sin(_t * 9.0))
			p.hips_y = 1.42 - ha * 0.05
			p.spine = Vector3(-0.2 + ha * 0.16, 0.0, 0.0)
			p.neck = Vector3(-0.38 + ha * 0.14, 0.0, 0.0)
			p.jaw = Vector3(0.3 + ha * 0.5, 0.0, 0.0)
			p.arm_l = Vector3(-0.55 - ha * 0.08, 0.0, 0.25)
			p.elbow_l = Vector3(-1.55, 0.0, 0.0)
			p.arm_r = Vector3(-0.2, 0.0, -0.55)
			p.sword = Vector3(1.1, 0.0, 0.0)
		"talk":
			p.spine = Vector3(0.28, 0.0, 0.0)
			p.neck = Vector3(-0.12, 0.0, 0.0)
			p.head = Vector3(0.0, sin(_t * 2.2) * 0.1, 0.16)
			p.jaw = Vector3(0.1 + absf(sin(_t * 11.0) * sin(_t * 4.3)) * 0.55, 0.0, 0.0)
			p.arm_l = Vector3(-1.35, 0.0, 0.2)
			p.elbow_l = Vector3(-0.5, 0.0, 0.0)
	if mode == "fight":
		_fight_pose(p)
	elif mode == "dead":
		var k: float = smoothstep(0.0, 1.4, _dead_t)
		var fall: float = smoothstep(1.8, 2.8, _dead_t)
		p.hips_y = lerpf(1.45, 0.84, k)
		p.body = Vector3(fall * 1.35, 0.0, 0.0)
		p.spine = Vector3(0.25 + k * 0.3, 0.0, sin(_t * 17.0) * 0.05 * (1.0 - fall))
		p.neck = Vector3(k * 0.5, 0.0, 0.0)
		p.jaw = Vector3(0.6 - fall * 0.5, 0.0, 0.0)
		p.leg_l = Vector3(-0.1, 0.0, 0.1)
		p.knee_l = Vector3(k * 1.7, 0.0, 0.0)
		p.leg_r = Vector3(-0.1, 0.0, -0.1)
		p.knee_r = Vector3(k * 1.7, 0.0, 0.0)
		p.arm_l = Vector3(-k * 0.5, 0.0, 0.5)
		p.arm_r = Vector3(-k * 0.3, 0.0, -0.8)
		p.sword = Vector3(1.6, 0.0, 0.0)
	return p

func _fight_pose(p: Dictionary) -> void:
	var mirror: bool = _combo % 2 == 1
	match _state:
		"chase":
			if walk_speed > 0.3:
				var keep := mode
				mode = "walk"
				p.merge(_pose(), true)
				mode = keep
		"windup":
			p.spine = Vector3(0.06, 0.85 if mirror else -0.85, 0.0)
			p.neck = Vector3(0.0, -0.6 if mirror else 0.6, 0.0)
			p.arm_r = Vector3(-2.6 if not mirror else -1.5, 0.0, -0.5 if not mirror else 0.7)
			p.elbow_r = Vector3(-0.5, 0.0, 0.0)
			p.sword = Vector3(1.0 if not mirror else 1.7, 0.0, 0.0)
			p.arm_l = Vector3(-0.9, 0.0, 0.6)
			p.jaw = Vector3(0.35, 0.0, 0.0)
			p.leg_l = Vector3(-0.45, 0.0, 0.2)
			p.knee_l = Vector3(0.5, 0.0, 0.0)
		"strike":
			p.spine = Vector3(0.4, -0.75 if mirror else 0.75, 0.0)
			p.neck = Vector3(-0.2, 0.5 if mirror else -0.5, 0.0)
			p.arm_r = Vector3(-1.1, 0.0, -0.9 if mirror else 0.75)
			p.elbow_r = Vector3(-0.25, 0.0, 0.0)
			p.sword = Vector3(1.45, 0.0, 0.0)
			p.arm_l = Vector3(0.4, 0.0, 0.7)
			p.jaw = Vector3(0.6, 0.0, 0.0)
			p.leg_l = Vector3(-0.6, 0.0, 0.2)
			p.knee_l = Vector3(0.6, 0.0, 0.0)
			p.leg_r = Vector3(0.35, 0.0, -0.1)
		"crouch":
			p.hips_y = 1.05
			p.spine = Vector3(0.55, 0.0, 0.0)
			p.neck = Vector3(-0.45, 0.0, 0.0)
			p.leg_l = Vector3(-0.8, 0.0, 0.2)
			p.leg_r = Vector3(-0.8, 0.0, -0.2)
			p.knee_l = Vector3(1.4, 0.0, 0.0)
			p.knee_r = Vector3(1.4, 0.0, 0.0)
			p.arm_r = Vector3(0.6, 0.0, -0.3)
			p.arm_l = Vector3(0.6, 0.0, 0.3)
			p.sword = Vector3(1.9, 0.0, 0.0)
			p.jaw = Vector3(0.4, 0.0, 0.0)
		"air":
			p.spine = Vector3(-0.3, 0.0, 0.0)
			p.arm_r = Vector3(-2.9, 0.0, 0.15)
			p.elbow_r = Vector3(-0.5, 0.0, 0.0)
			p.arm_l = Vector3(-2.7, 0.0, -0.15)
			p.elbow_l = Vector3(-0.6, 0.0, 0.0)
			p.sword = Vector3(0.9, 0.0, 0.0)
			p.leg_l = Vector3(-1.0, 0.0, 0.2)
			p.knee_l = Vector3(1.6, 0.0, 0.0)
			p.leg_r = Vector3(-0.4, 0.0, -0.2)
			p.knee_r = Vector3(1.3, 0.0, 0.0)
			p.jaw = Vector3(0.8, 0.0, 0.0)
		"impact":
			p.hips_y = 1.0
			p.spine = Vector3(0.75, 0.0, 0.0)
			p.neck = Vector3(-0.5, 0.0, 0.0)
			p.arm_r = Vector3(-0.85, 0.0, 0.1)
			p.elbow_r = Vector3(-0.15, 0.0, 0.0)
			p.arm_l = Vector3(-0.85, 0.0, -0.25)
			p.sword = Vector3(1.75, 0.0, 0.0)
			p.leg_l = Vector3(-1.0, 0.0, 0.25)
			p.knee_l = Vector3(1.5, 0.0, 0.0)
			p.leg_r = Vector3(0.1, 0.0, -0.25)
			p.knee_r = Vector3(1.2, 0.0, 0.0)

func _apply_pose(w: float) -> void:
	var p := _pose()
	var fast: float = minf(1.0, w * 2.4) if _state == "strike" or _state == "impact" else w
	for key in p:
		if key == "hips_y":
			var hips: Node3D = _j["hips"]
			hips.position.y = lerpf(hips.position.y, float(p[key]), w)
			continue
		var n: Node3D = _j[key]
		var goal: Vector3 = p[key]
		var k: float = fast if key in ["arm_r", "elbow_r", "sword", "spine"] else w
		n.rotation = Vector3(lerp_angle(n.rotation.x, goal.x, k), lerp_angle(n.rotation.y, goal.y, k), lerp_angle(n.rotation.z, goal.z, k))
	# The hat tip and coat lag behind every step.
	var sway: float = sin(_t * 2.3) * 0.08 + walk_speed * 0.02
	_j["hat1"].rotation.x = -0.45 - sway * 0.4
	_j["hat2"].rotation.x = -0.6 - sway
	_j["hat3"].rotation = Vector3(-0.75 - sway * 1.3, 0.0, sin(_t * 1.7) * 0.15)
	_j["tails"].rotation.x = walk_speed * 0.025 + sin(_t * 9.0) * walk_speed * 0.006

# ------------------------------------------------------------------ combat

func _enter(next: String) -> void:
	_state = next
	_st = 0.0
	_hit_done = false

func _face(to: Vector3, delta: float, rate: float) -> float:
	var d := to - global_position
	var want: float = atan2(d.x, d.z)
	rotation.y = rotate_toward(rotation.y, want, rate * delta)
	return absf(wrapf(want - rotation.y, -PI, PI))

func _hurt_player(amount: float) -> void:
	if game.player.hp > 0.0:
		game.damage_player(amount)

func _fight(delta: float) -> void:
	var target: Vector3 = game.player.global_position
	var flat := Vector2(target.x - global_position.x, target.z - global_position.z)
	var dist: float = flat.length()
	var quick: float = 1.25 if _enraged else 1.0
	_st += delta * quick
	_atk_cd -= delta * quick
	_leap_cd -= delta * quick
	var move := Vector3.ZERO
	match _state:
		"chase":
			var off: float = _face(target, delta, 3.4 * quick)
			if dist > 3.2:
				move = Vector3(sin(rotation.y), 0.0, cos(rotation.y)) * (6.2 if _enraged else (5.0 if dist > 9.0 else 3.6))
			if dist < SWING_RANGE - 0.6 and _atk_cd <= 0.0 and off < 0.8:
				_combo = 0
				_enter("windup")
				say("grunt", -2.0)
			elif _leap_cd <= 0.0 and dist > 7.0:
				_enter("crouch")
				say("grunt", 3.0)
		"windup":
			if _st < 0.45:
				_face(target, delta, 4.0)
			if _st >= (0.62 if _combo == 0 else 0.34):
				_enter("strike")
				say("swing", 2.0)
		"strike":
			move = Vector3(sin(rotation.y), 0.0, cos(rotation.y)) * 3.0
			if not _hit_done and _st >= 0.09:
				_hit_done = true
				var ang: float = absf(wrapf(atan2(flat.x, flat.y) - rotation.y, -PI, PI))
				if dist < SWING_RANGE and ang < 1.5 and target.y - global_position.y < 2.6:
					_hurt_player(SWING_DMG)
					say("sword_hit")
			if _st >= 0.24:
				if _combo < (2 if _enraged else 1) and dist < SWING_RANGE + 1.0:
					_combo += 1
					_enter("windup")
				else:
					_enter("recover")
		"recover":
			if _st >= 0.75:
				_atk_cd = 0.9
				_enter("chase")
		"crouch":
			_face(target, delta, 5.0)
			if _st >= 0.6:
				_leap_from = global_position
				_leap_to = SantaBoss.arena_clamp(Vector3(target.x, floor_y, target.z) - Vector3(flat.x, 0.0, flat.y).normalized() * 2.7)
				_enter("air")
		"air":
			var u: float = clampf(_st / 0.95, 0.0, 1.0)
			global_position = _leap_from.lerp(_leap_to, u) + Vector3(0.0, sin(u * PI) * 5.0, 0.0)
			if u >= 1.0:
				global_position = _leap_to
				_enter("impact")
				slam_fx()
				var d := Vector2(target.x - _leap_to.x, target.z - _leap_to.z).length()
				if d < SLAM_RADIUS and target.y - floor_y < 1.6:
					_hurt_player(SLAM_DMG)
		"impact":
			if _st >= 1.25:
				_leap_cd = 7.0
				_atk_cd = 0.3
				_enter("chase")
		"roar":
			_face(target, delta, 2.0)
			if _st >= 2.2:
				_enter("chase")
	walk_speed = move.length()
	if _state != "air":
		velocity = move
		move_and_slide()
		global_position = SantaBoss.arena_clamp(Vector3(global_position.x, floor_y, global_position.z))

static func arena_clamp(p: Vector3) -> Vector3:
	var o := SantaCastle.world_origin()
	return Vector3(clampf(p.x, o.x - 37.0, o.x + 37.0), p.y, clampf(p.z, o.z - 43.0, o.z + 42.0))

func slam_fx() -> void:
	say("boom", 4.0)
	var near: float = global_position.distance_to(game.player.global_position)
	game.player.add_shake(clampf(1.0 - near / 30.0, 0.1, 1.0))
	var mat := SantaCastle.mk_mat(Color(0.75, 0.88, 1.0), 1.0, 0.0, 1.5)
	mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	var ring := MeshInstance3D.new()
	ring.mesh = _ring(0.82, 1.0)
	ring.material_override = mat
	get_parent().add_child(ring)
	ring.global_position = Vector3(global_position.x, floor_y + 0.25, global_position.z)
	_dust.append({"n": ring, "t": 0.0, "kind": "ring", "m": mat})
	for i in 14:
		var chunk := MeshInstance3D.new()
		chunk.mesh = _ball(randf_range(0.12, 0.3))
		chunk.material_override = mat
		get_parent().add_child(chunk)
		chunk.global_position = global_position + Vector3(0.0, 0.3, 0.0)
		var a := TAU * i / 14.0
		_dust.append({"n": chunk, "t": 0.0, "kind": "chunk", "m": mat, "v": Vector3(sin(a) * randf_range(3.0, 8.0), randf_range(2.0, 6.0), cos(a) * randf_range(3.0, 8.0))})

func _step_dust(delta: float) -> void:
	for i in range(_dust.size() - 1, -1, -1):
		var d: Dictionary = _dust[i]
		var n: MeshInstance3D = d.n
		d.t = float(d.t) + delta
		if not is_instance_valid(n) or d.t > 0.8:
			if is_instance_valid(n):
				n.queue_free()
			_dust.remove_at(i)
			continue
		(d.m as StandardMaterial3D).albedo_color.a = 1.0 - d.t / 0.8
		if d.kind == "ring":
			var s: float = 1.0 + d.t / 0.8 * SLAM_RADIUS
			n.scale = Vector3(s, 1.0, s)
		else:
			d.v.y -= 14.0 * delta
			n.global_position += d.v * delta

# Same signature as a zombie's, so bullets, blades and blasts all work.
func take_damage(dmg: float, _is_headshot: bool, _impulse: Vector3, hit_pos: Vector3, wid: String = "") -> bool:
	if mode != "fight":
		return false
	if wid == "vehicle":
		dmg = 60.0
	elif wid == "explosion":
		dmg *= 0.6
	hp = maxf(0.0, hp - dmg)
	_flash = 0.1
	if game.world != null:
		game.world.spawn_impact_burst(hit_pos, Color(0.55, 0.0, 0.04), 5)
	if hp <= 0.0:
		mode = "dead"
		_dead_t = 0.0
		walk_speed = 0.0
		velocity = Vector3.ZERO
		set_targetable(false)
		_col.set_deferred("disabled", true)
		global_position.y = floor_y
		say("line_death", 6.0)
		died.emit()
		return true
	if not _enraged and hp < MAX_HP * 0.5:
		_enraged = true
		_eye_mat.emission_energy_multiplier = 7.0
		_enter("roar")
		say("roar", 6.0)
	return false

func _process(delta: float) -> void:
	_t += delta
	_step_dust(delta)
	if _flash > 0.0:
		_flash -= delta
		_coat.albedo_color = Color(1.0, 0.45, 0.4) if _flash > 0.0 else Color(0.48, 0.015, 0.03)
	if mode == "dead":
		_dead_t += delta
		_eye_mat.emission_energy_multiplier = maxf(0.0, 3.0 - _dead_t)
	if mode == "fight" and _state == "roar":
		var keep := mode
		mode = "roar"
		_apply_pose(minf(1.0, delta * 10.0))
		mode = keep
		return
	_apply_pose(minf(1.0, delta * 10.0))

func _physics_process(delta: float) -> void:
	if mode == "fight" and game.is_playing:
		_fight(delta)
