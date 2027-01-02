extends Node3D
class_name CharacterRig

# Unified Spec-Ops Tactical Operator Rig (Lobby + In-Game 3rd-Person + Outfit-Matched 1st-Person Arms)
# Features:
# - Full outfit color sync (jacket, vest, pants, boots, pack, hair, skin) across Lobby, 3P & FP sleeves/hands
# - Exact analytical 2-bone Arm IK locking sculpted fingerless tactical gloves onto weapon grip/handguard sockets
# - Weapon-accurate holds: 1-hand extended forward Pistol, 1-hand right-shoulder Sniper carry (transitions to 2-hand aim),
#   forward-edge Axe/Machete/Cleaver + melee chop swing, 2-hand Rifles/LMG/Shotgun, Bow & Fists
# - Walk/run with real knee bend, crouch, fall, 360-degree forward landing roll, 10s idle weapon inspect & 8 dances!

const ARM_L1: float = 0.30
const ARM_L2: float = 0.29
const FP_ARM_L1: float = 0.36
const FP_ARM_L2: float = 0.36
# Where fresh magazines and arrows come from, in arm space.
const POUCH_3P := Vector3(-0.24, 0.02, -0.08)
const POUCH_FP := Vector3(-0.30, -0.52, -0.34)
const QUIVER_3P := Vector3(0.20, 0.70, 0.16)
const QUIVER_FP := Vector3(0.36, -0.18, 0.05)

var fp_mode: bool = false
var lobby_mode: bool = false
var current_outfit_id: String = "ranger"
var current_weapon_id: String = "m4"

# Outfit-driven materials
var _mat_skin: StandardMaterial3D
var _mat_jacket: StandardMaterial3D
var _mat_vest: StandardMaterial3D
var _mat_pants: StandardMaterial3D
var _mat_boots: StandardMaterial3D
var _mat_pack: StandardMaterial3D
var _mat_hair: StandardMaterial3D
var _mat_gear: StandardMaterial3D
var _mat_metal: StandardMaterial3D
var _mat_visor: StandardMaterial3D
var _mat_eye: StandardMaterial3D

# Body nodes (3P / Lobby)
var _roll_pivot: Node3D
var _body: Node3D
var _torso: Node3D
var _head: Node3D
var _leg_l: Node3D
var _shin_l: Node3D
var _leg_r: Node3D
var _shin_r: Node3D

# Arm & weapon nodes (shared between 3P and FP modes)
var _ik_space: Node3D
var _shoulder_l: Node3D
var _forearm_l: Node3D
var _shoulder_r: Node3D
var _forearm_r: Node3D
var _weapon_pivot: Node3D
var _weapon_visual: Node3D
var _sockets: Dictionary = {}

# Animation state
var _time: float = 0.0
var _walk_phase: float = 0.0
var _crouch_blend: float = 0.0
var _sniper_aim_blend: float = 0.0
var _wep_pos_cur: Vector3 = Vector3.ZERO
var _wep_rot_cur: Vector3 = Vector3.ZERO
var _wep_pose_init: bool = false

var stow: float = 0.0
var pose_prone: bool = false
var sprinting: bool = false
var guard: bool = false
var move_local: Vector2 = Vector2(0.0, 1.0) # x right, y forward
var ext_phase: float = -1.0
var reload_shells: int = 6 # rounds being fed, for the shotgun
var _run_b: float = 0.0
var _prone_b: float = 0.0

# Active Emote state
var active_emote_id: String = ""
var _emote_t: float = 0.0
var _emote_loop: bool = false
var _emote_dur: float = 2.4

func setup_full_body(outfit_id: String = "ranger", is_lobby: bool = false) -> void:
	fp_mode = false
	lobby_mode = is_lobby
	_init_materials()
	_build_full_body()
	if not lobby_mode:
		MeshMerge.merge(_roll_pivot, [_weapon_pivot])
	apply_outfit(outfit_id)
	equip_weapon(current_weapon_id)

# Static driving or riding pose for the character shown inside a vehicle.
func sit(driver: bool) -> void:
	_weapon_pivot.visible = false
	for leg in [[_leg_l, _shin_l, -0.135], [_leg_r, _shin_r, 0.135]]:
		var hip: Node3D = leg[0]
		hip.position = Vector3(leg[2], 0.88, 0.0)
		hip.rotation = Vector3(1.50, 0.0, leg[2] * 0.5)
		(leg[1] as Node3D).rotation = Vector3(-1.45, 0.0, 0.0)
	_torso.position = Vector3(0.0, 0.88, 0.0)
	_torso.rotation = Vector3(0.08, 0.0, 0.0)
	_head.rotation = Vector3(-0.05, 0.0, 0.0)
	var hand := Vector3(0.17, 0.34, -0.45) if driver else Vector3(0.18, 0.06, -0.30)
	_solve_arm_ik(_shoulder_r, _forearm_r, hand, Vector3(0.75, -0.6, 0.45), Vector3(-0.6, -0.3, -0.7).normalized(), ARM_L1, ARM_L2)
	_solve_arm_ik(_shoulder_l, _forearm_l, hand * Vector3(-1.0, 1.0, 1.0), Vector3(-0.75, -0.6, 0.45), Vector3(0.6, -0.3, -0.7).normalized(), ARM_L1, ARM_L2)

func setup_fp_arms(outfit_id: String = "ranger") -> void:
	fp_mode = true
	lobby_mode = false
	_init_materials()
	_build_fp_arms()
	MeshMerge.merge(self, [_weapon_pivot])
	apply_outfit(outfit_id)
	equip_weapon(current_weapon_id)

func _mk_mat(col: Color, rough: float = 0.80, metal: float = 0.05) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = _tone(col)
	m.roughness = rough
	m.metallic = metal if lobby_mode else minf(metal, 0.2)
	return m

# The world has no reflections or fill lights, so dark gear reads as a black
# cut-out there. Lift it a little; the lobby keeps the exact outfit colours.
func _tone(col: Color) -> Color:
	return col if lobby_mode else col.lightened(0.16)

func _init_materials() -> void:
	_mat_skin = _mk_mat(Color.html("#d2a37e"), 0.72, 0.0)
	_mat_jacket = _mk_mat(Color.html("#3b4f3a"), 0.82, 0.04)
	_mat_vest = _mk_mat(Color.html("#262c28"), 0.74, 0.12)
	_mat_pants = _mk_mat(Color.html("#2c343d"), 0.86, 0.04)
	_mat_boots = _mk_mat(Color.html("#1d1b19"), 0.86, 0.06)
	_mat_pack = _mk_mat(Color.html("#6b4e30"), 0.84, 0.04)
	_mat_hair = _mk_mat(Color.html("#26201a"), 0.88, 0.02)
	_mat_gear = _mk_mat(Color(0.10, 0.12, 0.15), 0.65, 0.28)
	_mat_metal = _mk_mat(Color(0.45, 0.50, 0.55), 0.34, 0.76)
	_mat_visor = _mk_mat(Color(0.08, 0.22, 0.34), 0.12, 0.88)
	_mat_eye = _mk_mat(Color(0.08, 0.09, 0.11), 0.40, 0.0)

func _add_box(parent: Node3D, sz: Vector3, pos: Vector3, mat: Material, rot_deg: Vector3 = Vector3.ZERO, shadows: bool = true) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var bm := BoxMesh.new()
	bm.size = sz
	mi.mesh = bm
	mi.material_override = mat
	mi.position = pos
	mi.rotation_degrees = rot_deg
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON if shadows else GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	parent.add_child(mi)
	return mi

func _add_cyl(parent: Node3D, r_top: float, r_bot: float, h: float, pos: Vector3, mat: Material, rot_deg: Vector3 = Vector3.ZERO, shadows: bool = true) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var cm := CylinderMesh.new()
	cm.top_radius = r_top
	cm.bottom_radius = r_bot
	cm.height = h
	cm.radial_segments = 8
	mi.mesh = cm
	mi.material_override = mat
	mi.position = pos
	mi.rotation_degrees = rot_deg
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON if shadows else GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	parent.add_child(mi)
	return mi

func _build_tactical_hand(parent: Node3D, thumb_side: float, hand_y: float, shadows: bool) -> Node3D:
	# Fingerless tactical glove hand centered at (0, hand_y, 0); curled fingertips wrap toward -Z
	var hand := Node3D.new()
	hand.position = Vector3(0.0, hand_y, 0.0)
	_add_box(hand, Vector3(0.100, 0.042, 0.086), Vector3(0.0, 0.040, 0.008), _mat_gear, Vector3.ZERO, shadows) # wrist cuff
	_add_box(hand, Vector3(0.092, 0.066, 0.036), Vector3(0.0, 0.002, 0.025), _mat_gear, Vector3.ZERO, shadows) # palm back
	_add_box(hand, Vector3(0.090, 0.022, 0.022), Vector3(0.0, -0.024, 0.038), _mat_metal, Vector3.ZERO, shadows) # knuckles

	var fx_list: Array[float] = [-0.032, -0.011, 0.011, 0.032]
	for i in range(4):
		var fx: float = fx_list[i]
		var boost: float = 0.005 if (i == 1 or i == 2) else 0.0
		_add_box(hand, Vector3(0.018, 0.024, 0.036 + boost), Vector3(fx, -0.033, 0.006), _mat_gear, Vector3(-14.0, 0.0, 0.0), shadows)
		_add_box(hand, Vector3(0.017, 0.032 + boost, 0.020), Vector3(fx, -0.018, -0.023 - boost * 0.4), _mat_skin, Vector3(18.0, 0.0, 0.0), shadows)

	# Opposing thumb (gloved base + visible skin thumbtip)
	_add_box(hand, Vector3(0.024, 0.026, 0.034), Vector3(thumb_side * 0.045, 0.016, 0.004), _mat_gear, Vector3(0.0, thumb_side * 20.0, 0.0), shadows)
	_add_box(hand, Vector3(0.022, 0.022, 0.030), Vector3(thumb_side * 0.031, 0.018, -0.022), _mat_skin, Vector3(0.0, thumb_side * 42.0, 0.0), shadows)

	parent.add_child(hand)
	return hand

func _build_full_body() -> void:
	# Roll pivot centered at COM (0, 0.90, 0) so 360-degree forward somersault never clips ground
	_roll_pivot = Node3D.new()
	_roll_pivot.position = Vector3(0.0, 0.90, 0.0)
	add_child(_roll_pivot)

	_body = Node3D.new()
	_body.position = Vector3(0.0, -0.90, 0.0)
	_roll_pivot.add_child(_body)

	# Articulated Legs (facing -Z, boots at y = 0.0)
	_leg_l = _build_leg(-1.0)
	_leg_r = _build_leg(1.0)

	# Tactical Utility Belt & Buckle at waist
	_add_box(_body, Vector3(0.47, 0.09, 0.28), Vector3(0.0, 0.88, 0.0), _mat_gear)
	_add_box(_body, Vector3(0.095, 0.072, 0.045), Vector3(0.0, 0.88, -0.15), _mat_metal)
	_add_box(_body, Vector3(0.085, 0.13, 0.125), Vector3(-0.255, 0.87, 0.02), _mat_pack)

	# Torso + Plate Carrier + Pouches + Shoulder Radio + Assault Pack
	_torso = Node3D.new()
	_torso.position = Vector3(0.0, 0.88, 0.0)
	_body.add_child(_torso)
	_ik_space = _torso

	_add_box(_torso, Vector3(0.47, 0.58, 0.25), Vector3(0.0, 0.29, 0.0), _mat_jacket)
	_add_cyl(_torso, 0.11, 0.13, 0.105, Vector3(0.0, 0.59, 0.0), _mat_gear)
	_add_box(_torso, Vector3(0.50, 0.42, 0.29), Vector3(0.0, 0.31, 0.0), _mat_vest)
	_add_box(_torso, Vector3(0.34, 0.31, 0.048), Vector3(0.0, 0.33, -0.155), _mat_vest) # front plate
	_add_box(_torso, Vector3(0.088, 0.19, 0.28), Vector3(-0.15, 0.50, 0.0), _mat_gear) # left strap
	_add_box(_torso, Vector3(0.088, 0.19, 0.28), Vector3(0.15, 0.50, 0.0), _mat_gear) # right strap

	for mx in [-0.11, 0.0, 0.11]:
		_add_box(_torso, Vector3(0.088, 0.145, 0.068), Vector3(mx, 0.23, -0.18), _mat_gear)

	# Shoulder radio & antenna on left chest
	_add_box(_torso, Vector3(0.078, 0.135, 0.058), Vector3(-0.185, 0.46, -0.16), _mat_gear)
	_add_cyl(_torso, 0.006, 0.008, 0.30, Vector3(-0.195, 0.66, -0.16), _mat_metal)

	# Assault backpack on rear (+Z)
	_add_box(_torso, Vector3(0.35, 0.45, 0.18), Vector3(0.0, 0.31, 0.21), _mat_pack)
	_add_cyl(_torso, 0.07, 0.07, 0.36, Vector3(0.0, 0.55, 0.21), _mat_gear, Vector3(0.0, 0.0, 90.0))
	_add_box(_torso, Vector3(0.25, 0.19, 0.06), Vector3(0.0, 0.23, 0.31), _mat_vest)

	# Spec-Ops Head facing -Z: FAST Helmet, NVG Mount, Reflective Visor, Gaiter, Earcups, Back Hair
	_head = Node3D.new()
	_head.position = Vector3(0.0, 0.62, 0.0)
	_torso.add_child(_head)

	_add_box(_head, Vector3(0.265, 0.275, 0.265), Vector3(0.0, 0.135, 0.0), _mat_skin)
	_add_box(_head, Vector3(0.278, 0.120, 0.278), Vector3(0.0, 0.065, -0.005), _mat_gear) # face gaiter
	_add_box(_head, Vector3(0.305, 0.160, 0.315), Vector3(0.0, 0.245, 0.005), _mat_vest) # helmet dome
	_add_box(_head, Vector3(0.265, 0.052, 0.275), Vector3(0.0, 0.325, 0.005), _mat_vest) # helmet crown
	_add_box(_head, Vector3(0.320, 0.036, 0.330), Vector3(0.0, 0.182, 0.005), _mat_gear) # helmet rim
	_add_box(_head, Vector3(0.090, 0.068, 0.060), Vector3(0.0, 0.250, -0.175), _mat_metal) # NVG mount
	_add_box(_head, Vector3(0.265, 0.075, 0.052), Vector3(0.0, 0.160, -0.132), _mat_gear) # visor frame
	_add_box(_head, Vector3(0.228, 0.054, 0.028), Vector3(0.0, 0.160, -0.152), _mat_visor) # visor lens
	_add_box(_head, Vector3(0.048, 0.100, 0.090), Vector3(-0.162, 0.145, 0.01), _mat_gear) # earcup L
	_add_box(_head, Vector3(0.048, 0.100, 0.090), Vector3(0.162, 0.145, 0.01), _mat_gear) # earcup R
	_add_box(_head, Vector3(0.270, 0.085, 0.055), Vector3(0.0, 0.135, 0.122), _mat_hair) # back hair
	_add_box(_head, Vector3(0.040, 0.028, 0.020), Vector3(-0.06, 0.155, -0.135), _mat_eye)
	_add_box(_head, Vector3(0.040, 0.028, 0.020), Vector3(0.06, 0.155, -0.135), _mat_eye)

	# Articulated Arms (side = -1 is Left/-X, side = +1 is Right/+X)
	var arm_l: Dictionary = _build_arm(_torso, -1.0, Vector3(-0.295, 0.505, 0.0), ARM_L1, ARM_L2, true)
	_shoulder_l = arm_l["shoulder"]
	_forearm_l = arm_l["forearm"]

	var arm_r: Dictionary = _build_arm(_torso, 1.0, Vector3(0.295, 0.505, 0.0), ARM_L1, ARM_L2, true)
	_shoulder_r = arm_r["shoulder"]
	_forearm_r = arm_r["forearm"]

	# Weapon Pivot in torso local space
	_weapon_pivot = Node3D.new()
	_weapon_pivot.name = "WeaponPivot"
	_weapon_pivot.rotation_order = EULER_ORDER_YXZ
	_torso.add_child(_weapon_pivot)

func _build_leg(side: float) -> Node3D:
	var hip := Node3D.new()
	hip.position = Vector3(side * 0.135, 0.88, 0.0)
	_body.add_child(hip)

	_add_box(hip, Vector3(0.172, 0.44, 0.182), Vector3(0.0, -0.22, 0.0), _mat_pants)
	_add_box(hip, Vector3(0.048, 0.17, 0.135), Vector3(side * 0.095, -0.19, 0.0), _mat_gear if side > 0.0 else _mat_vest)
	_add_box(hip, Vector3(0.186, 0.042, 0.194), Vector3(0.0, -0.19, 0.0), _mat_gear)

	var shin := Node3D.new()
	shin.position = Vector3(0.0, -0.44, 0.0)
	hip.add_child(shin)

	_add_box(shin, Vector3(0.148, 0.105, 0.065), Vector3(0.0, -0.02, -0.08), _mat_gear) # knee pad front (-Z)
	_add_box(shin, Vector3(0.154, 0.37, 0.164), Vector3(0.0, -0.185, 0.0), _mat_pants)
	_add_box(shin, Vector3(0.168, 0.135, 0.185), Vector3(0.0, -0.32, -0.01), _mat_boots)
	_add_box(shin, Vector3(0.176, 0.115, 0.265), Vector3(0.0, -0.382, -0.05), _mat_boots) # boot toe forward (-Z)

	if side < 0.0:
		_shin_l = shin
	else:
		_shin_r = shin
	return hip

func _build_arm(parent: Node3D, side: float, shoulder_pos: Vector3, l1: float, l2: float, shadows: bool) -> Dictionary:
	var shoulder := Node3D.new()
	shoulder.position = shoulder_pos
	parent.add_child(shoulder)

	if not fp_mode:
		_add_box(shoulder, Vector3(0.172, 0.135, 0.185), Vector3(side * 0.01, -0.04, 0.0), _mat_vest, Vector3.ZERO, shadows) # pauldron
	_add_box(shoulder, Vector3(0.136, l1, 0.136), Vector3(0.0, -l1 * 0.5, 0.0), _mat_jacket, Vector3.ZERO, shadows)

	var forearm := Node3D.new()
	forearm.position = Vector3(0.0, -l1, 0.0)
	shoulder.add_child(forearm)

	_add_box(forearm, Vector3(0.132, 0.072, 0.138), Vector3(0.0, -0.02, 0.01), _mat_gear, Vector3.ZERO, shadows) # elbow pad
	_add_box(forearm, Vector3(0.118, l2 - 0.03, 0.118), Vector3(0.0, -(l2 - 0.03) * 0.5, 0.0), _mat_jacket, Vector3.ZERO, shadows)
	# Thumb faces inward toward character midline: left hand (-1) has thumb on +X, right hand (+1) has thumb on -X
	_build_tactical_hand(forearm, -side, -l2, shadows)

	return {"shoulder": shoulder, "forearm": forearm}

func _build_fp_arms() -> void:
	_ik_space = self
	var arm_l: Dictionary = _build_arm(self, -1.0, Vector3(-0.24, -0.36, -0.06), FP_ARM_L1, FP_ARM_L2, false)
	_shoulder_l = arm_l["shoulder"]
	_forearm_l = arm_l["forearm"]

	var arm_r: Dictionary = _build_arm(self, 1.0, Vector3(0.32, -0.36, -0.02), FP_ARM_L1, FP_ARM_L2, false)
	_shoulder_r = arm_r["shoulder"]
	_forearm_r = arm_r["forearm"]

	_weapon_pivot = Node3D.new()
	_weapon_pivot.name = "FPWeaponPivot"
	_weapon_pivot.rotation_order = EULER_ORDER_YXZ
	add_child(_weapon_pivot)

var _armor_nodes: Array[Node3D] = []
var _armor := Vector2i.ZERO

# Worn helmet and vest sit over the outfit; tier 0 means none.
func set_armor(head_tier: int, body_tier: int) -> void:
	if fp_mode or _head == null or _armor == Vector2i(head_tier, body_tier):
		return
	_armor = Vector2i(head_tier, body_tier)
	for n in _armor_nodes:
		if is_instance_valid(n):
			n.get_parent().remove_child(n)
			n.queue_free()
	_armor_nodes.clear()
	if head_tier > 0:
		var h := _armor_root(_head)
		var m := _mk_mat(Color(0.31, 0.36, 0.17) if head_tier == 1 else Color(0.13, 0.15, 0.19), 0.55, 0.15)
		_add_box(h, Vector3(0.345, 0.170, 0.355), Vector3(0.0, 0.270, 0.006), m)
		_add_box(h, Vector3(0.290, 0.065, 0.300), Vector3(0.0, 0.378, 0.006), m)
		_add_box(h, Vector3(0.370, 0.044, 0.384), Vector3(0.0, 0.198, 0.006), _mat_gear)
		if head_tier >= 2:
			for side in [-1.0, 1.0]:
				_add_box(h, Vector3(0.040, 0.170, 0.210), Vector3(side * 0.182, 0.120, 0.040), m)
			_add_box(h, Vector3(0.330, 0.170, 0.050), Vector3(0.0, 0.110, 0.168), m)
			var glass := _mk_mat(Color(0.35, 0.62, 0.78), 0.15, 0.3)
			glass.albedo_color.a = 0.45
			glass.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
			_add_box(h, Vector3(0.300, 0.150, 0.014), Vector3(0.0, 0.112, -0.188), glass, Vector3.ZERO, false)
	if body_tier > 0:
		var b := _armor_root(_torso)
		var m := _mk_mat(Color(0.35, 0.33, 0.18) if body_tier == 1 else Color(0.14, 0.16, 0.20), 0.65, 0.12)
		var trim := _mk_mat(Color(0.47, 0.44, 0.27) if body_tier == 1 else Color(0.27, 0.30, 0.36), 0.6, 0.2)
		_add_box(b, Vector3(0.390, 0.210, 0.060), Vector3(0.0, 0.420, -0.196), m)
		_add_box(b, Vector3(0.300, 0.034, 0.066), Vector3(0.0, 0.462, -0.198), trim)
		for side in [-1.0, 1.0]:
			_add_box(b, Vector3(0.105, 0.075, 0.310), Vector3(side * 0.150, 0.592, 0.0), m)
			_add_box(b, Vector3(0.048, 0.270, 0.270), Vector3(side * 0.262, 0.230, 0.0), m)
		if body_tier >= 2:
			_add_box(b, Vector3(0.430, 0.250, 0.075), Vector3(0.0, 0.200, -0.212), m)
			_add_box(b, Vector3(0.340, 0.040, 0.082), Vector3(0.0, 0.205, -0.214), trim)
			_add_cyl(b, 0.135, 0.165, 0.080, Vector3(0.0, 0.615, 0.0), m)
			for sh in [[_shoulder_l, -1.0], [_shoulder_r, 1.0]]:
				var pad := _armor_root(sh[0])
				_add_box(pad, Vector3(0.225, 0.120, 0.235), Vector3(float(sh[1]) * 0.028, -0.015, 0.0), m)
				_add_box(pad, Vector3(0.235, 0.030, 0.245), Vector3(float(sh[1]) * 0.028, -0.080, 0.0), trim)

func _armor_root(parent: Node3D) -> Node3D:
	var n := Node3D.new()
	parent.add_child(n)
	_armor_nodes.append(n)
	return n

# Reddens the hurt parts, for the body view in the bag.
func tint_wounds(wounds: Dictionary) -> void:
	var roots := {"head": [_head], "torso": [_torso], "arm_l": [_shoulder_l], "arm_r": [_shoulder_r], "leg_l": [_leg_l], "leg_r": [_leg_r]}
	var others: Array = [_head, _shoulder_l, _shoulder_r, _weapon_pivot]
	for part in roots:
		var s := clampf(float(wounds.get(part, 0.0)) / 100.0, 0.0, 1.0)
		var mat: StandardMaterial3D = null
		if s > 0.0:
			mat = StandardMaterial3D.new()
			mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
			mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
			var c := Color(1.0, 0.72, 0.05).lerp(Color(1.0, 0.05, 0.03), clampf(s * 1.6, 0.0, 1.0))
			c.a = 0.20 + 0.32 * s
			mat.albedo_color = c
		_overlay(roots[part][0], mat, others if part == "torso" else [])

func _overlay(n: Node, mat: Material, skip: Array) -> void:
	if n is MeshInstance3D:
		(n as MeshInstance3D).material_overlay = mat
	for c in n.get_children():
		if not skip.has(c):
			_overlay(c, mat, skip)

func joints() -> Array:
	return [_roll_pivot, _body, _torso, _head, _shoulder_l, _forearm_l, _shoulder_r, _forearm_r, _leg_l, _shin_l, _leg_r, _shin_r]

# Going down: the knees give first (buckle), then the body sprawls (flat), both
# 0..1. side picks which way the head rolls and which arm ends up flung out.
func collapse_pose(buckle: float, flat: float, side: float) -> void:
	_roll_pivot.position = Vector3(0.0, 0.90, 0.0)
	_roll_pivot.rotation = Vector3.ZERO
	var k := buckle * (1.0 - flat)
	var air := sin(flat * PI)
	_body.position = Vector3(0.0, -0.90 - 0.30 * k, 0.0)
	_body.rotation = Vector3.ZERO
	_leg_l.rotation = Vector3(0.95 * k + 0.05 * flat, 0.0, -0.17 * flat)
	_shin_l.rotation = Vector3(-1.75 * k - 0.05 * flat, 0.0, 0.0)
	_leg_r.rotation = Vector3(0.65 * k + 0.55 * flat, 0.0, 0.20 * flat)
	_shin_r.rotation = Vector3(-1.40 * k - 1.10 * flat, 0.0, 0.0)
	_torso.position = Vector3(0.0, 0.88, 0.0)
	_torso.rotation = Vector3(0.30 * k, side * 0.20 * k, side * 0.14 * k)
	_head.rotation = Vector3(0.45 * k + 0.12 * flat, side * 0.65 * flat, side * 0.15 * flat)
	var wide := 1.45 if side > 0.0 else 0.55
	var near := 0.55 if side > 0.0 else 1.45
	_shoulder_l.rotation = Vector3(1.1 * k + 1.3 * air, 0.0, -(0.35 * k + wide * flat))
	_shoulder_r.rotation = Vector3(0.7 * k + 1.1 * air, 0.0, 0.35 * k + near * flat)
	_forearm_l.rotation = Vector3(0.7 * k + 0.25 * flat, 0.0, 0.0)
	_forearm_r.rotation = Vector3(0.5 * k + 0.45 * flat, 0.0, 0.0)

func apply_outfit(outfit_id: String) -> void:
	var o: Dictionary = GameData.get_outfit(outfit_id)
	current_outfit_id = str(o["id"])
	if _mat_jacket == null:
		return
	_mat_jacket.albedo_color = _tone(o["jacket"] as Color)
	_mat_vest.albedo_color = _tone(o["vest"] as Color)
	_mat_pants.albedo_color = _tone(o["pants"] as Color)
	_mat_boots.albedo_color = _tone(o["boots"] as Color)
	_mat_pack.albedo_color = _tone(o["pack"] as Color)
	_mat_hair.albedo_color = _tone(o["hair"] as Color)
	_mat_skin.albedo_color = _tone(o["skin"] as Color)

func get_jacket_color() -> Color:
	return _mat_jacket.albedo_color if _mat_jacket != null else Color.WHITE

func equip_weapon(wep_id: String) -> void:
	current_weapon_id = str(GameData.get_weapon(wep_id)["id"])
	_sockets = WeaponFactory.get_sockets(current_weapon_id)
	_wep_pose_init = false

	if _weapon_visual != null and is_instance_valid(_weapon_visual):
		_weapon_visual.queue_free()
		_weapon_visual = null

	if _weapon_pivot != null:
		_weapon_visual = WeaponFactory.create_weapon_visual(current_weapon_id, not fp_mode)
		_weapon_pivot.add_child(_weapon_visual)

func _weapon_parts() -> Dictionary:
	if _weapon_visual != null and _weapon_visual.has_meta("parts"):
		return _weapon_visual.get_meta("parts")
	return {}

func get_muzzle_world_pos() -> Vector3:
	var local_m: Vector3 = _sockets.get("muzzle", Vector3(0.0, 0.0, -0.5)) as Vector3
	if _weapon_pivot != null and _weapon_pivot.is_inside_tree():
		return _weapon_pivot.to_global(local_m)
	return global_position + Vector3(0.0, 1.4, 0.0)

func play_emote(emote_id: String) -> void:
	var e: Dictionary = GameData.get_emote(emote_id)
	active_emote_id = str(e["id"])
	_emote_t = 0.001
	_emote_loop = bool(e["loop"])
	_emote_dur = float(e["dur"])

func stop_emote() -> void:
	active_emote_id = ""
	_emote_t = 0.0

func is_emoting() -> bool:
	return not active_emote_id.is_empty()

# Analytical 2-Bone Arm IK in _ik_space local coordinates.
# Places forearm hand center (0, -l2, 0) onto target_pos and aligns curled fingertips (-Z) with palm_dir.
func _solve_arm_ik(shoulder: Node3D, forearm: Node3D, target_pos: Vector3, pole_hint: Vector3, palm_dir: Vector3, l1: float, l2: float) -> void:
	var s_pos: Vector3 = shoulder.position
	var v: Vector3 = target_pos - s_pos
	var raw_d: float = v.length()
	if raw_d < 0.0002:
		return
	var u: Vector3 = v / raw_d
	var min_d: float = absf(l1 - l2) + 0.025
	var max_d: float = l1 + l2 - 0.004
	var d: float = clampf(raw_d, min_d, max_d)

	var a: float = (l1 * l1 - l2 * l2 + d * d) / (2.0 * d)
	var h: float = sqrt(maxf(0.0, l1 * l1 - a * a))

	var b: Vector3 = pole_hint - u * pole_hint.dot(u)
	if b.length_squared() < 0.0001:
		b = Vector3(0.0, -1.0, 0.0).cross(u)
		if b.length_squared() < 0.0001:
			b = Vector3(1.0, 0.0, 0.0)
	b = b.normalized()

	var elbow: Vector3 = s_pos + u * a + b * h

	# 1. Upper arm: local -Y points S -> E
	var dir1: Vector3 = (elbow - s_pos).normalized()
	var by1: Vector3 = -dir1
	var bz1: Vector3 = b - by1 * b.dot(by1)
	if bz1.length_squared() < 0.0001:
		bz1 = Vector3(0.0, 0.0, 1.0)
	bz1 = bz1.normalized()
	var bx1: Vector3 = by1.cross(bz1).normalized()
	bz1 = bx1.cross(by1).normalized()
	var q1: Quaternion = Basis(bx1, by1, bz1).orthonormalized().get_rotation_quaternion()
	shoulder.quaternion = q1

	# 2. Forearm: local -Y points E -> T, local -Z (fingertips) faces palm_dir -> local +Z faces -palm_dir
	var diff2: Vector3 = target_pos - elbow
	var dir2: Vector3 = diff2.normalized() if diff2.length_squared() > 0.00001 else dir1
	var by2: Vector3 = -dir2
	var neg_palm: Vector3 = -palm_dir
	var bz2: Vector3 = neg_palm - by2 * neg_palm.dot(by2)
	if bz2.length_squared() < 0.0001:
		bz2 = b - by2 * b.dot(by2)
		if bz2.length_squared() < 0.0001:
			bz2 = Vector3(0.0, 0.0, 1.0)
	bz2 = bz2.normalized()
	var bx2: Vector3 = by2.cross(bz2).normalized()
	bz2 = bx2.cross(by2).normalized()
	var q2: Quaternion = Basis(bx2, by2, bz2).orthonormalized().get_rotation_quaternion()
	forearm.quaternion = q1.inverse() * q2

# Crawl stroke and flutter kick while moving, a slow tread when still.
func update_swim(delta: float, stroke: float) -> void:
	if fp_mode:
		return
	_time += delta
	stop_emote()
	_walk_phase += delta * lerpf(2.6, 5.2, stroke)
	_weapon_pivot.visible = false
	_roll_pivot.position = Vector3(0.0, 0.90, 0.0)
	_roll_pivot.rotation = Vector3.ZERO
	_torso.position = Vector3(0.0, 0.88, 0.0)
	_torso.rotation = Vector3(0.0, sin(_walk_phase) * 0.22 * stroke, 0.0)
	_head.rotation = Vector3(0.75 * stroke, 0.0, 0.0)
	var kick: float = sin(_walk_phase * 2.4)
	var tread: float = sin(_walk_phase * 1.6)
	_leg_l.position = Vector3(-0.135, 0.88, 0.0)
	_leg_r.position = Vector3(0.135, 0.88, 0.0)
	_leg_l.rotation = Vector3(lerpf(0.35 + tread * 0.45, kick * 0.38, stroke), 0.0, -0.08)
	_leg_r.rotation = Vector3(lerpf(0.35 - tread * 0.45, -kick * 0.38, stroke), 0.0, 0.08)
	_shin_l.rotation = Vector3(lerpf(-0.8, -0.25 - maxf(0.0, -kick) * 0.4, stroke), 0.0, 0.0)
	_shin_r.rotation = Vector3(lerpf(-0.8, -0.25 - maxf(0.0, kick) * 0.4, stroke), 0.0, 0.0)
	var turn: float = fposmod(_walk_phase * 0.55, TAU)
	var idle_l := Vector3(0.55 + tread * 0.2, 0.0, -0.85 - tread * 0.25)
	var idle_r := Vector3(0.55 + tread * 0.2, 0.0, 0.85 + tread * 0.25)
	_shoulder_l.quaternion = Quaternion.from_euler(idle_l).slerp(Quaternion(Vector3.RIGHT, turn), stroke)
	_shoulder_r.quaternion = Quaternion.from_euler(idle_r).slerp(Quaternion(Vector3.RIGHT, turn + PI), stroke)
	_forearm_l.rotation = Vector3(lerpf(0.9, 0.25 + maxf(0.0, sin(turn)) * 0.8, stroke), 0.0, 0.0)
	_forearm_r.rotation = Vector3(lerpf(0.9, 0.25 + maxf(0.0, -sin(turn)) * 0.8, stroke), 0.0, 0.0)

func update_full_body(
	delta: float,
	speed: float,
	on_floor: bool,
	crouching: bool,
	aim_pitch: float,
	recoil: float,
	swing_t: float,
	sniper_aiming: bool,
	roll_u: float,
	inspect_u: float,
	inspect_style: int,
	reload_u: float
) -> void:
	if fp_mode:
		return
	_time += delta

	# Advance active emote
	if is_emoting():
		_emote_t += delta
		if not _emote_loop and _emote_t >= _emote_dur:
			stop_emote()

	# Smooth blends
	var k_fast: float = minf(1.0, delta * 12.0)
	_crouch_blend = lerpf(_crouch_blend, 1.0 if crouching else 0.0, k_fast)
	_sniper_aim_blend = lerpf(_sniper_aim_blend, 1.0 if sniper_aiming else 0.0, minf(1.0, delta * 10.0))

	# 1. Landing Roll (360-degree forward tactical somersault!)
	if roll_u > 0.0 and roll_u < 1.0:
		stop_emote()
		var tuck: float = sin(roll_u * PI)
		_roll_pivot.position = Vector3(0.0, 0.90 - tuck * 0.34, 0.0)
		_roll_pivot.rotation = Vector3(-roll_u * TAU, 0.0, 0.0)
		_torso.position = Vector3(0.0, 0.88, 0.0)
		_torso.rotation = Vector3(-0.35 * tuck, 0.0, 0.0)
		_head.rotation = Vector3(-0.45 * tuck, 0.0, 0.0)
		_leg_l.rotation = Vector3(1.25 * tuck, 0.0, 0.0)
		_shin_l.rotation = Vector3(-2.05 * tuck, 0.0, 0.0)
		_leg_r.rotation = Vector3(1.15 * tuck, 0.0, 0.0)
		_shin_r.rotation = Vector3(-1.95 * tuck, 0.0, 0.0)
		_shoulder_l.rotation = Vector3(1.1 * tuck, 0.0, -0.35 * tuck)
		_forearm_l.rotation = Vector3(1.2 * tuck, 0.0, 0.0)
		_shoulder_r.rotation = Vector3(1.1 * tuck, 0.0, 0.35 * tuck)
		_forearm_r.rotation = Vector3(1.2 * tuck, 0.0, 0.0)
		_weapon_pivot.visible = false
		return

	_roll_pivot.position = Vector3(0.0, 0.90, 0.0)
	_roll_pivot.rotation = Vector3.ZERO

	# 2. Full-Body Emote / Dance Override!
	if is_emoting():
		_weapon_pivot.visible = false
		_animate_emote(_emote_t)
		return

	_weapon_pivot.visible = (current_weapon_id != "hands")

	# 3. Legs & Torso locomotion / stance
	_run_b = lerpf(_run_b, 1.0 if (sprinting and speed > 6.5) else 0.0, minf(1.0, delta * 7.0))
	_prone_b = lerpf(_prone_b, 1.0 if pose_prone else 0.0, minf(1.0, delta * 8.0))
	var breath: float = sin(_time * 2.2) * 0.010
	var crouch_drop: float = _crouch_blend * 0.36
	var bob: float = 0.0
	var twist: float = 0.0
	var sway: float = 0.0
	var moving: bool = speed > 0.25
	if moving:
		_walk_phase = ext_phase if ext_phase >= 0.0 else _walk_phase + delta * (4.6 + speed * 1.35)

	if lobby_mode:
		# Heroic bladed lobby stance: left foot slightly forward (-Z), right foot braced back (+Z)
		_set_leg(_leg_l, _shin_l, Vector3(-0.135, 0.88, -0.04), Vector3(0.16, -0.14, -0.05), -0.18, 1.0)
		_set_leg(_leg_r, _shin_r, Vector3(0.135, 0.88, 0.04), Vector3(-0.14, 0.14, 0.05), -0.10, 1.0)
	elif pose_prone:
		# Belly crawl: one knee at a time slides out to the side.
		var s: float = sin(_walk_phase) if moving else 0.0
		var pl: float = maxf(0.0, s)
		var pr: float = maxf(0.0, -s)
		_set_leg(_leg_l, _shin_l, Vector3(-0.135, 0.88, 0.0), Vector3(pl * 0.35, 0.0, -0.10 - pl * 0.62), -0.08 - pl * 0.55, k_fast)
		_set_leg(_leg_r, _shin_r, Vector3(0.135, 0.88, 0.0), Vector3(pr * 0.35, 0.0, 0.10 + pr * 0.62), -0.08 - pr * 0.55, k_fast)
		twist = s * 0.16
		sway = -s * 0.07
		bob = absf(s) * 0.02
	elif not on_floor:
		# Airborne / falling brace
		_set_leg(_leg_l, _shin_l, Vector3(-0.135, 0.88, 0.0), Vector3(0.55, 0.0, -0.06), -0.85, k_fast)
		_set_leg(_leg_r, _shin_r, Vector3(0.135, 0.88, 0.0), Vector3(-0.22, 0.0, 0.06), -0.50, k_fast)
	elif moving:
		var fwd: float = move_local.y
		var side: float = move_local.x
		var amp: float = clampf(speed / 6.0, 0.35, 1.0)
		var s: float = sin(_walk_phase)
		var c: float = cos(_walk_phase) * (-1.0 if fwd < -0.35 else 1.0)
		var stride: float = lerpf(0.60, 0.92, _run_b) * amp * (1.0 - _crouch_blend * 0.45)
		var lift: float = lerpf(0.90, 1.60, _run_b) * amp * (1.0 - _crouch_blend * 0.55)
		var lead: float = _crouch_blend * 1.05 + _run_b * 0.16
		var knee_base: float = -0.08 - _crouch_blend * 1.77 - _run_b * 0.18
		var hip_y: float = 0.88 - crouch_drop
		_set_leg(_leg_l, _shin_l, Vector3(-0.135, hip_y, 0.0), Vector3(s * stride * fwd + lead, 0.0, s * stride * side * 0.42), knee_base - maxf(0.0, c) * lift, minf(1.0, delta * 22.0))
		_set_leg(_leg_r, _shin_r, Vector3(0.135, hip_y, 0.0), Vector3(-s * stride * fwd + lead, 0.0, -s * stride * side * 0.42), knee_base - maxf(0.0, -c) * lift, minf(1.0, delta * 22.0))
		bob = absf(cos(_walk_phase)) * lerpf(0.035, 0.085, _run_b) * amp
		twist = s * lerpf(0.09, 0.06, _run_b) * amp
		sway = s * 0.035 * amp
	else:
		var hip_y: float = 0.88 - crouch_drop
		_set_leg(_leg_l, _shin_l, Vector3(-0.135, hip_y, 0.0), Vector3(_crouch_blend * 1.12, -0.06, -0.035), -_crouch_blend * 1.92, k_fast)
		_set_leg(_leg_r, _shin_r, Vector3(0.135, hip_y, 0.0), Vector3(_crouch_blend * 0.96, 0.06, 0.035), -_crouch_blend * 1.74, k_fast)

	var hold: String = str(GameData.get_weapon(current_weapon_id)["hold"])
	var torso_ry_target: float = 0.0
	if lobby_mode:
		torso_ry_target = -0.12 if (hold == "sniper" or hold == "pistol") else -0.20
	elif hold == "rifle" or hold == "lmg" or (hold == "sniper" and _sniper_aim_blend > 0.35):
		torso_ry_target = -0.14
	var torso_rx_target: float = lerpf(-_crouch_blend * 0.40 - _run_b * 0.30, 0.34, _prone_b)
	if moving and not lobby_mode and not pose_prone:
		torso_rx_target -= 0.05 * clampf(speed / 6.0, 0.0, 1.0)
	torso_ry_target += twist

	var head_rx_target: float = 0.02 if lobby_mode else clampf(aim_pitch * 0.65, -0.55, 0.55)
	var head_ry_target: float = (0.14 + sin(_time * 0.7) * 0.10) if lobby_mode else -torso_ry_target * 0.7
	if not lobby_mode:
		head_rx_target = lerpf(head_rx_target - torso_rx_target * 0.7, 0.95, _prone_b)

	# 4. Weapon Pose & 2-Bone Arm IK!
	_apply_weapon_pose_3p(
		delta, hold, speed, aim_pitch, recoil, swing_t,
		inspect_u, inspect_style, reload_u,
		torso_rx_target, torso_ry_target, head_rx_target, head_ry_target,
		breath + bob - crouch_drop
	)
	_torso.rotation.z = lerpf(_torso.rotation.z, sway, k_fast)

func _set_leg(hip: Node3D, shin: Node3D, pos: Vector3, rot: Vector3, knee: float, k: float) -> void:
	hip.position = pos
	hip.rotation = hip.rotation.lerp(rot, k)
	shin.rotation = shin.rotation.lerp(Vector3(knee, 0.0, 0.0), k)

func _apply_weapon_pose_3p(
	delta: float,
	hold: String,
	speed: float,
	aim_pitch: float,
	recoil: float,
	swing_t: float,
	inspect_u: float,
	inspect_style: int,
	reload_u: float,
	torso_rx: float,
	torso_ry: float,
	head_rx: float,
	head_ry: float,
	torso_y_off: float
) -> void:
	var k: float = 1.0 if not _wep_pose_init else minf(1.0, delta * 12.0)
	_wep_pose_init = true

	# Unarmed fighter guard pose + punch swing + idle knuckle weave
	if hold == "hands":
		_torso.position = Vector3(0.0, 0.88 + torso_y_off, 0.0)
		_torso.rotation = _torso.rotation.lerp(Vector3(torso_rx, torso_ry, 0.0), k)
		_head.rotation = _head.rotation.lerp(Vector3(head_rx, head_ry, 0.0), k)
		var punch: float = sin(swing_t * PI) * 0.34 if swing_t > 0.0 else 0.0
		var t_r: Vector3
		var t_l: Vector3
		if guard or swing_t > 0.0:
			t_r = Vector3(0.18, 0.38, -0.34 - punch)
			t_l = Vector3(-0.18, 0.39, -0.36)
		else:
			# Relaxed open hands at the sides, swinging opposite to the legs.
			var sw2: float = sin(_walk_phase) * clampf(speed / 7.0, 0.0, 1.0) * (0.30 if speed > 0.25 else 0.0) * move_local.y
			var up: float = _run_b * 0.26
			t_r = Vector3(0.34, -0.04 + up + absf(sw2) * 0.2, -0.04 + sw2 - _run_b * 0.10)
			t_l = Vector3(-0.34, -0.04 + up + absf(sw2) * 0.2, -0.04 - sw2 - _run_b * 0.10)
		if _prone_b > 0.5:
			var crawl: float = sin(_walk_phase) * (0.16 if speed > 0.15 else 0.0)
			t_r = Vector3(0.22, 0.62 + crawl, -0.16)
			t_l = Vector3(-0.22, 0.62 - crawl, -0.16)
		_solve_arm_ik(_shoulder_r, _forearm_r, t_r, Vector3(0.75, -0.55, 0.45), Vector3(-0.8, 0.1, -0.5).normalized(), ARM_L1, ARM_L2)
		_solve_arm_ik(_shoulder_l, _forearm_l, t_l, Vector3(-0.75, -0.55, 0.45), Vector3(0.8, 0.1, -0.5).normalized(), ARM_L1, ARM_L2)
		return

	var wpos := Vector3.ZERO
	var wrot := Vector3.ZERO
	var use_left_ik: bool = false
	var use_carry_grip: bool = false
	var mag_tap_blend: float = 0.0

	if hold == "sniper":
		# 1-Hand Right-Shoulder Carry (muzzle UP & BACK, appears on viewer's LEFT in Lobby!)
		var carry_pos := Vector3(0.28, 0.61, -0.10)
		var carry_rot := Vector3(0.38, PI + 0.20, 0.04)
		# 2-Hand Aim Pose (in-game when firing or scoping!)
		var aim_pos := Vector3(0.11, 0.39, -0.15)
		var aim_rot := Vector3(0.0, 0.16, 0.0)
		var b: float = 0.0 if lobby_mode else _sniper_aim_blend
		wpos = carry_pos.lerp(aim_pos, b)
		# Lerp Euler smoothly along shortest path
		wrot = Vector3(
			lerpf(carry_rot.x, aim_rot.x, b),
			lerp_angle(carry_rot.y, aim_rot.y, b),
			lerpf(carry_rot.z, aim_rot.z, b)
		)
		use_left_ik = (b > 0.38)
		use_carry_grip = (b <= 0.38)
	elif hold == "pistol":
		# 1-Handed Pistol / Flare Gun seated cleanly at chest/hand height (v1.8.2.C fix)
		if lobby_mode:
			wpos = Vector3(0.20, 0.33, -0.34)
			wrot = Vector3(-0.06, 0.18, 0.0)
		else:
			wpos = Vector3(0.22, 0.37, -0.42)
			wrot = Vector3(0.0, 0.04, 0.0)
		use_left_ik = false
	elif hold == "melee":
		# Sharp cutting edge (local -Z) faces strictly FORWARD (-Z), blade leans slightly forward away from face!
		wpos = Vector3(0.29, 0.26, -0.34)
		wrot = Vector3(-0.22, -0.06, 0.06)
		use_left_ik = false
		if swing_t > 0.0:
			# Crisp overhead-to-forward chop swing with blade edge leading forward!
			var chop: float
			if swing_t < 0.30:
				chop = lerpf(0.0, 1.15, swing_t / 0.30)
			else:
				var u_s: float = (swing_t - 0.30) / 0.70
				chop = lerpf(1.15, -1.45, sin(u_s * PI * 0.68))
			wpos.y += maxf(0.0, chop) * 0.20
			wpos.z -= (1.0 - absf(chop) * 0.25) * 0.10
			wrot.x += chop
	elif hold == "spear":
		wpos = Vector3(0.08, 0.31, -0.30)
		wrot = Vector3(-1.05, 0.32, -0.22)
		use_left_ik = true
		if swing_t > 0.0:
			var thrust: float = sin(swing_t * PI)
			wpos.z -= thrust * 0.28
	elif hold == "bow":
		wpos = Vector3(-0.18, 0.42, -0.44)
		wrot = Vector3(0.02, -0.18, 0.14)
		use_left_ik = true
	else:
		# Two-handed Rifles (M4A1, AKM, Shotgun) & LMG (PKM)
		if lobby_mode:
			wpos = Vector3(0.03, 0.30 if hold == "rifle" else 0.27, -0.25)
			wrot = Vector3(-0.08, 0.96, -0.08)
		else:
			wpos = Vector3(0.11, 0.38 if hold == "rifle" else 0.31, -0.16)
			wrot = Vector3(0.0, 0.16, 0.0)
		use_left_ik = true

	# Reload: this gun's own choreography.
	var rl: Dictionary = ReloadAnim.sample(current_weapon_id, reload_u, reload_shells) if not lobby_mode else {}
	if not rl.is_empty():
		wpos += rl["pos"]
		wrot += rl["rot"]
		use_left_ik = true
		use_carry_grip = false

	# 10-Second Idle Inspection Fidgets (Lobby & In-Game!)
	if inspect_u > 0.0:
		var env: float = sin(inspect_u * PI)
		var osc: float = sin(inspect_u * TAU)
		if hold == "sniper" and use_carry_grip:
			wpos.y += 0.06 * env
			wpos.z -= 0.05 * env
			wrot.x -= 0.18 * env - osc * 0.12 * env
			wrot.y -= 0.24 * env
			head_rx -= 0.08 * env
			head_ry -= 0.26 * env - osc * 0.12 * env
		elif hold == "pistol":
			wpos.x -= 0.08 * env
			wpos.y += 0.04 * env
			wpos.z += 0.08 * env
			wrot.y += 0.38 * env + osc * 0.26 * env
			wrot.z += osc * 0.46 * env
			head_rx -= 0.12 * env
			head_ry -= 0.12 * env
		elif hold == "melee":
			wpos.x -= 0.07 * env
			wpos.y += 0.14 * env
			wpos.z -= 0.06 * env
			wrot.x += 0.14 * env + osc * 0.12 * env
			wrot.y += osc * 0.25 * env
			wrot.z += osc * 0.20 * env
			head_rx -= 0.10 * env
			head_ry -= 0.14 * env
		else:
			if inspect_style == 0:
				wpos.y += 0.08 * env
				wpos.z -= 0.05 * env
				wrot.x += 0.20 * env + osc * 0.22 * env
				wrot.y += 0.28 * env
				wrot.z += osc * 0.24 * env
				head_rx -= 0.16 * env
				head_ry += osc * 0.14 * env
			elif inspect_style == 1 and use_left_ik:
				var tap: float = pow(maxf(0.0, sin(inspect_u * PI * 3.0)), 4.0)
				mag_tap_blend = sin(clampf((inspect_u - 0.15) / 0.70, 0.0, 1.0) * PI)
				wpos.y += 0.09 * env - tap * 0.025
				wrot.x += 0.26 * env - tap * 0.08
				wrot.z -= 0.28 * env
				head_rx -= 0.20 * env
			else:
				wpos.y += 0.09 * env
				wrot.y += 0.36 * env + osc * 0.20 * env
				wrot.z += 0.18 * env
				head_ry += 0.18 * env

	# Sprinting carries the gun across the chest; crawling pushes it out ahead.
	var run_carry: float = _run_b if (recoil < 0.01 and reload_u <= 0.0 and hold != "sniper") else 0.0
	if run_carry > 0.001:
		if hold == "melee" or hold == "pistol":
			var pump: float = sin(_walk_phase) * 0.22 * run_carry
			wpos += Vector3(0.05, -0.10, 0.10 - pump) * run_carry
			wrot.x += 0.5 * run_carry + pump
		else:
			wpos += Vector3(-0.05, -0.08, -0.02) * run_carry
			wrot += Vector3(0.34, 0.72, 0.10) * run_carry
	if _prone_b > 0.001 and not lobby_mode:
		var reach: float = sin(_walk_phase) * (0.07 if speed > 0.15 else 0.0)
		wpos = wpos.lerp(Vector3(0.12, 0.60 + reach, -0.24), _prone_b)
		wrot = wrot.lerp(Vector3(1.22, 0.0, 0.0), _prone_b)
		aim_pitch = 0.0
		use_left_ik = use_left_ik or hold != "pistol" and hold != "melee"
	if stow > 0.001:
		wpos += Vector3(0.06, -0.42, 0.20) * stow
		wrot.x -= 1.3 * stow

	# Recoil kickback
	if recoil > 0.001 and not lobby_mode:
		wpos.z += recoil * 0.55
		wrot.x += recoil * 1.15

	# Apply Aim Pitch around shoulder pivot (0.15, 0.46, 0.0) in-game (except sniper resting on shoulder)
	if not lobby_mode and not (hold == "sniper" and use_carry_grip) and absf(aim_pitch) > 0.001:
		var pivot := Vector3(0.15, 0.46, 0.0)
		var clamped_p: float = clampf(aim_pitch, -0.85, 0.85)
		var pitch_basis := Basis(Vector3.RIGHT, clamped_p)
		wpos = pivot + pitch_basis * (wpos - pivot)
		wrot.x += clamped_p

	# Smooth pose interpolation
	_wep_pos_cur = _wep_pos_cur.lerp(wpos, k)
	_wep_rot_cur = Vector3(
		lerpf(_wep_rot_cur.x, wrot.x, k),
		lerp_angle(_wep_rot_cur.y, wrot.y, k),
		lerpf(_wep_rot_cur.z, wrot.z, k)
	)
	_weapon_pivot.position = _wep_pos_cur
	_weapon_pivot.rotation = _wep_rot_cur

	_torso.position = Vector3(0.0, 0.88 + torso_y_off, 0.0)
	_torso.rotation = _torso.rotation.lerp(Vector3(torso_rx, torso_ry, 0.0), k)
	_head.rotation = _head.rotation.lerp(Vector3(head_rx, head_ry, 0.0), k)

	# Compute exact weapon-to-torso transform for IK sockets!
	var wep_basis: Basis = Basis.from_euler(_weapon_pivot.rotation, EULER_ORDER_YXZ)
	var wep_xform := Transform3D(wep_basis, _weapon_pivot.position)

	# Right Hand IK -> weapon grip socket
	var grip_r_local: Vector3 = (_sockets.get("carry_grip_r", _sockets["grip_r"]) if use_carry_grip else _sockets["grip_r"]) as Vector3
	var palm_r_local: Vector3 = _sockets["palm_r"] as Vector3
	var target_r: Vector3 = wep_xform * grip_r_local
	var palm_r: Vector3 = (wep_basis * palm_r_local).normalized()
	var pole_r := Vector3(0.75, -0.65, 0.55) if not use_carry_grip else Vector3(0.85, -0.65, -0.15)
	var hand_l := Vector3.ZERO
	if not rl.is_empty():
		target_r = ReloadAnim.hand(current_weapon_id, "r", rl, _sockets, wep_xform, POUCH_3P, QUIVER_3P)
		hand_l = ReloadAnim.hand(current_weapon_id, "l", rl, _sockets, wep_xform, POUCH_3P, QUIVER_3P)
	ReloadAnim.pose_parts(_weapon_parts(), current_weapon_id, rl, wep_xform, hand_l)
	_solve_arm_ik(_shoulder_r, _forearm_r, target_r, pole_r, palm_r, ARM_L1, ARM_L2)

	# Left Hand IK (2-handed weapons) OR natural relaxed left arm (1-handed Pistol, Shoulder Sniper, Melee)
	if use_left_ik:
		var grip_l_local: Vector3 = _sockets["grip_l"] as Vector3
		if mag_tap_blend > 0.01:
			grip_l_local = grip_l_local.lerp(_sockets["mag"] as Vector3, mag_tap_blend)
		var palm_l_local: Vector3 = _sockets["palm_l"] as Vector3
		var target_l: Vector3 = wep_xform * grip_l_local if rl.is_empty() else hand_l
		var palm_l: Vector3 = (wep_basis * palm_l_local).normalized()
		_solve_arm_ik(_shoulder_l, _forearm_l, target_l, Vector3(-0.78, -0.65, 0.45), palm_l, ARM_L1, ARM_L2)
	else:
		var sw: float = sin(_walk_phase) * clampf(speed / 7.5, 0.0, 1.0) * 0.42 if (not lobby_mode and speed > 0.25) else sin(_time * 1.5) * 0.035
		var l_rx: float = (0.10 if hold == "sniper" else (0.14 if hold == "pistol" else 0.18)) + sw
		_shoulder_l.rotation = _shoulder_l.rotation.lerp(Vector3(l_rx, 0.08, -0.10), k)
		_forearm_l.rotation = _forearm_l.rotation.lerp(Vector3(0.28, 0.0, 0.0), k)

func update_fp_arms(
	delta: float,
	speed: float,
	recoil: float,
	swing_t: float,
	sniper_aiming: bool,
	inspect_u: float,
	inspect_style: int,
	reload_u: float
) -> void:
	if not fp_mode:
		return
	_time += delta
	_sniper_aim_blend = lerpf(_sniper_aim_blend, 1.0 if sniper_aiming else 0.0, minf(1.0, delta * 12.0))

	var hold: String = str(GameData.get_weapon(current_weapon_id)["hold"])
	_run_b = lerpf(_run_b, 1.0 if (sprinting and speed > 6.5) else 0.0, minf(1.0, delta * 7.0))
	var ph: float = ext_phase if ext_phase >= 0.0 else _time * 8.0
	var mv: float = clampf(speed / 7.0, 0.0, 1.0)
	var walk_sway_x: float = sin(ph) * mv * lerpf(0.018, 0.038, _run_b)
	var walk_sway_y: float = absf(sin(ph)) * mv * lerpf(0.018, 0.036, _run_b)
	var breath_y: float = sin(_time * 2.0) * 0.005

	if hold == "hands":
		_weapon_pivot.visible = false
		_shoulder_l.visible = true
		_shoulder_r.visible = true
		var punch: float = sin(swing_t * PI) * 0.26 if swing_t > 0.0 else 0.0
		var rest: float = 0.0 if (guard or swing_t > 0.0) else 0.10
		var t_r := Vector3(0.22 + walk_sway_x + rest, -0.22 - walk_sway_y + breath_y - rest - stow * 0.3, -0.40 - punch - walk_sway_x * 2.5)
		var t_l := Vector3(-0.22 + walk_sway_x - rest, -0.23 - walk_sway_y + breath_y - rest - stow * 0.3, -0.42 + walk_sway_x * 2.5)
		_solve_arm_ik(_shoulder_r, _forearm_r, t_r, Vector3(0.75, -0.65, 0.35), Vector3(-0.7, 0.1, -0.7).normalized(), FP_ARM_L1, FP_ARM_L2)
		_solve_arm_ik(_shoulder_l, _forearm_l, t_l, Vector3(-0.75, -0.65, 0.35), Vector3(0.7, 0.1, -0.7).normalized(), FP_ARM_L1, FP_ARM_L2)
		return

	_weapon_pivot.visible = true
	var wpos := Vector3(0.20, -0.22, -0.32)
	var wrot := Vector3(0.0, 0.03, 0.0)
	var show_left: bool = true

	if hold == "pistol":
		wpos = Vector3(0.20, -0.20, -0.44)
		wrot = Vector3(0.0, 0.02, 0.0)
		show_left = false
	elif hold == "sniper":
		var carry_p := Vector3(0.28, -0.28, -0.24)
		var carry_r := Vector3(0.22, -0.28, 0.25)
		var aim_p := Vector3(0.18, -0.21, -0.30)
		var aim_r := Vector3(0.0, 0.02, 0.0)
		wpos = carry_p.lerp(aim_p, _sniper_aim_blend)
		wrot = carry_r.lerp(aim_r, _sniper_aim_blend)
		show_left = (_sniper_aim_blend > 0.30)
	elif hold == "melee":
		wpos = Vector3(0.28, -0.28, -0.44)
		wrot = Vector3(-0.18, -0.06, 0.08)
		show_left = false
		if swing_t > 0.0:
			var chop: float
			if swing_t < 0.28:
				chop = lerpf(0.0, 0.95, swing_t / 0.28)
			else:
				chop = lerpf(0.95, -1.50, sin(((swing_t - 0.28) / 0.72) * PI * 0.65))
			wpos.x -= clampf(-chop, 0.0, 1.0) * 0.16
			wpos.y += chop * 0.12
			wpos.z -= clampf(-chop, 0.0, 1.0) * 0.12
			wrot.x += chop
			wrot.z += clampf(-chop, 0.0, 1.0) * 0.35
	elif hold == "spear":
		wpos = Vector3(0.18, -0.26, -0.42)
		wrot = Vector3(-1.32, 0.08, -0.10)
		if swing_t > 0.0:
			wpos.z -= sin(swing_t * PI) * 0.28
	elif hold == "bow":
		wpos = Vector3(-0.14, -0.18, -0.46)
		wrot = Vector3(0.0, -0.08, 0.15)
	elif hold == "lmg":
		wpos = Vector3(0.22, -0.25, -0.34)
		wrot = Vector3(0.0, 0.03, 0.0)

	# Reload: brought up into view while the hands work.
	var rl: Dictionary = ReloadAnim.sample(current_weapon_id, reload_u, reload_shells)
	if not rl.is_empty():
		var lift := clampf((rl["rot"] as Vector3).length() * 3.0, 0.0, 1.0)
		wpos += Vector3(-0.11, 0.11, -0.09) * lift
		wrot += (rl["rot"] as Vector3) * Vector3(0.9, 1.0, 1.5) + Vector3(0.0, 0.14, 0.0) * lift
		show_left = true

	# 10s Idle Inspection in First-Person!
	if inspect_u > 0.0:
		var env: float = sin(inspect_u * PI)
		var osc: float = sin(inspect_u * TAU)
		wpos.x -= 0.06 * env
		wpos.y += 0.05 * env
		wrot.y += 0.42 * env + osc * 0.24 * env
		wrot.z += osc * 0.36 * env
		if inspect_style == 1:
			wrot.x += 0.20 * env

	if _run_b > 0.001 and recoil < 0.01 and reload_u <= 0.0:
		wpos += Vector3(-0.05, -0.06, 0.04) * _run_b
		wrot += Vector3(0.10, 0.45 if (hold != "melee" and hold != "pistol") else 0.0, 0.12) * _run_b
	wpos.y -= 0.45 * stow
	wrot.x -= 1.1 * stow

	# Sway & recoil
	wpos.x += walk_sway_x
	wpos.y += -walk_sway_y + breath_y
	wpos.z += recoil * 0.65
	wrot.x += recoil * 1.45

	var k: float = 1.0 if not _wep_pose_init else minf(1.0, delta * 16.0)
	_wep_pose_init = true
	_wep_pos_cur = _wep_pos_cur.lerp(wpos, k)
	_wep_rot_cur = _wep_rot_cur.lerp(wrot, k)
	_weapon_pivot.position = _wep_pos_cur
	_weapon_pivot.rotation = _wep_rot_cur

	var wep_basis: Basis = Basis.from_euler(_weapon_pivot.rotation, EULER_ORDER_YXZ)
	var wep_xform := Transform3D(wep_basis, _weapon_pivot.position)

	_shoulder_r.visible = true
	var t_r: Vector3 = wep_xform * (_sockets["grip_r"] as Vector3)
	var p_r: Vector3 = (wep_basis * (_sockets["palm_r"] as Vector3)).normalized()
	var hand_l := Vector3.ZERO
	if not rl.is_empty():
		t_r = ReloadAnim.hand(current_weapon_id, "r", rl, _sockets, wep_xform, POUCH_FP, QUIVER_FP)
		hand_l = ReloadAnim.hand(current_weapon_id, "l", rl, _sockets, wep_xform, POUCH_FP, QUIVER_FP)
	ReloadAnim.pose_parts(_weapon_parts(), current_weapon_id, rl, wep_xform, hand_l)
	_solve_arm_ik(_shoulder_r, _forearm_r, t_r, Vector3(0.75, -0.75, 0.35), p_r, FP_ARM_L1, FP_ARM_L2)

	_shoulder_l.visible = show_left
	if show_left:
		var t_l: Vector3 = wep_xform * (_sockets["grip_l"] as Vector3) if rl.is_empty() else hand_l
		var p_l: Vector3 = (wep_basis * (_sockets["palm_l"] as Vector3)).normalized()
		_solve_arm_ik(_shoulder_l, _forearm_l, t_l, Vector3(-0.75, -0.75, 0.35), p_l, FP_ARM_L1, FP_ARM_L2)

func _animate_emote(t: float) -> void:
	# Reset base leg & pivot positions cleanly
	_roll_pivot.position = Vector3(0.0, 0.90, 0.0)
	_leg_l.position = Vector3(-0.135, 0.88, 0.0)
	_leg_r.position = Vector3(0.135, 0.88, 0.0)
	_torso.position = Vector3(0.0, 0.88, 0.0)
	_torso.rotation = Vector3.ZERO
	_head.rotation = Vector3.ZERO
	_leg_l.rotation = Vector3.ZERO
	_shin_l.rotation = Vector3.ZERO
	_leg_r.rotation = Vector3.ZERO
	_shin_r.rotation = Vector3.ZERO

	match active_emote_id:
		"wave":
			var env: float = sin(clampf(t / _emote_dur, 0.0, 1.0) * PI)
			var w: float = sin(t * 10.0) * 0.38
			_torso.rotation = Vector3(0.0, -0.10 * env, 0.06 * env)
			_head.rotation = Vector3(0.05 * env, 0.10 * env, -0.12 * env)
			_shoulder_r.rotation = Vector3(2.65 * env, 0.0, 0.55 * env + w * env)
			_forearm_r.rotation = Vector3(0.45 * env, 0.0, w * 0.5 * env)
			_shoulder_l.rotation = Vector3(0.15, 0.0, -0.14)
			_forearm_l.rotation = Vector3(0.30, 0.0, 0.0)
		"salute":
			var env: float = clampf(sin(clampf(t / _emote_dur, 0.0, 1.0) * PI) * 1.8, 0.0, 1.0)
			_torso.position.y = 0.89
			_head.rotation = Vector3(0.04 * env, 0.0, 0.0)
			var sal_t := Vector3(0.19, 0.78, -0.18)
			_solve_arm_ik(_shoulder_r, _forearm_r, sal_t.lerp(Vector3(0.32, 0.05, 0.0), 1.0 - env), Vector3(0.95, -0.15, 0.10), Vector3(-0.9, 0.0, -0.3).normalized(), ARM_L1, ARM_L2)
			_shoulder_l.rotation = Vector3(0.05, 0.0, -0.06)
			_forearm_l.rotation = Vector3(0.10, 0.0, 0.0)
		"clap":
			var c: float = 0.5 + 0.5 * sin(t * 11.5)
			var bounce: float = absf(sin(t * 5.75)) * 0.06
			_torso.position.y = 0.88 - bounce
			_leg_l.rotation = Vector3(bounce * 3.0, 0.0, -0.04)
			_shin_l.rotation = Vector3(-bounce * 5.5, 0.0, 0.0)
			_leg_r.rotation = Vector3(bounce * 3.0, 0.0, 0.04)
			_shin_r.rotation = Vector3(-bounce * 5.5, 0.0, 0.0)
			var sep: float = 0.03 + (1.0 - c) * 0.18
			_solve_arm_ik(_shoulder_r, _forearm_r, Vector3(sep, 0.36, -0.36), Vector3(0.75, -0.6, 0.35), Vector3(-1.0, 0.0, 0.0), ARM_L1, ARM_L2)
			_solve_arm_ik(_shoulder_l, _forearm_l, Vector3(-sep, 0.36, -0.36), Vector3(-0.75, -0.6, 0.35), Vector3(1.0, 0.0, 0.0), ARM_L1, ARM_L2)
		"hiphop":
			var beat: float = t * 6.4
			var groove: float = sin(beat)
			var bob: float = absf(sin(beat)) * 0.09
			_torso.position.y = 0.88 - bob
			_torso.rotation = Vector3(-0.10, groove * 0.32, groove * 0.14)
			_head.rotation = Vector3(sin(beat * 2.0) * 0.14, -groove * 0.22, -groove * 0.12)
			_leg_l.rotation = Vector3(0.25 + maxf(0.0, groove) * 0.45, 0.0, -0.10)
			_shin_l.rotation = Vector3(-0.45 - maxf(0.0, groove) * 0.55, 0.0, 0.0)
			_leg_r.rotation = Vector3(0.25 + maxf(0.0, -groove) * 0.45, 0.0, 0.10)
			_shin_r.rotation = Vector3(-0.45 - maxf(0.0, -groove) * 0.55, 0.0, 0.0)
			_shoulder_r.rotation = Vector3(1.15 + groove * 0.75, 0.25, 0.35 + groove * 0.3)
			_forearm_r.rotation = Vector3(1.10 - groove * 0.4, 0.0, 0.0)
			_shoulder_l.rotation = Vector3(1.15 - groove * 0.75, -0.25, -0.35 + groove * 0.3)
			_forearm_l.rotation = Vector3(1.10 + groove * 0.4, 0.0, 0.0)
		"robot":
			var st: float = floor(t * 3.8) / 3.8
			var step_i: int = int(floor(t * 3.8)) % 4
			_torso.rotation = Vector3(0.0, sin(st * 4.0) * 0.25, 0.0)
			_head.rotation = Vector3(0.0, (0.42 if step_i % 2 == 0 else -0.42), 0.12 if step_i < 2 else -0.12)
			var r_up: float = 1.55 if (step_i == 0 or step_i == 3) else 0.35
			var l_up: float = 1.55 if (step_i == 1 or step_i == 2) else 0.35
			_shoulder_r.rotation = Vector3(r_up, 0.0, 0.20)
			_forearm_r.rotation = Vector3(1.45 if step_i % 2 == 0 else 0.15, 0.0, 0.0)
			_shoulder_l.rotation = Vector3(l_up, 0.0, -0.20)
			_forearm_l.rotation = Vector3(1.45 if step_i % 2 == 1 else 0.15, 0.0, 0.0)
		"victory":
			var u: float = clampf(t / _emote_dur, 0.0, 1.0)
			var hop: float = maxf(0.0, sin(u * PI * 3.0)) * 0.24
			_roll_pivot.position.y = 0.90 + hop
			_torso.rotation = Vector3(0.12, sin(u * TAU) * 0.22, 0.0)
			_head.rotation = Vector3(0.18, 0.0, 0.0)
			var pump: float = 2.65 + sin(t * 11.0) * 0.28
			_shoulder_r.rotation = Vector3(pump, 0.0, 0.42)
			_forearm_r.rotation = Vector3(0.32, 0.0, 0.0)
			_shoulder_l.rotation = Vector3(pump, 0.0, -0.42)
			_forearm_l.rotation = Vector3(0.32, 0.0, 0.0)
			_leg_l.rotation = Vector3(hop * 1.4, 0.0, -0.08)
			_shin_l.rotation = Vector3(-hop * 2.2, 0.0, 0.0)
			_leg_r.rotation = Vector3(hop * 1.4, 0.0, 0.08)
			_shin_r.rotation = Vector3(-hop * 2.2, 0.0, 0.0)
		"shuffle":
			var ph: float = t * 9.5
			var s: float = sin(ph)
			var c: float = cos(ph)
			_torso.position.y = 0.88 - absf(s) * 0.07
			_torso.rotation = Vector3(-0.08, s * 0.26, -s * 0.10)
			_leg_l.rotation = Vector3(s * 0.78, 0.0, -0.10 + c * 0.12)
			_shin_l.rotation = Vector3(-maxf(0.0, -c) * 1.05 - 0.15, 0.0, 0.0)
			_leg_r.rotation = Vector3(-s * 0.78, 0.0, 0.10 - c * 0.12)
			_shin_r.rotation = Vector3(-maxf(0.0, c) * 1.05 - 0.15, 0.0, 0.0)
			_shoulder_r.rotation = Vector3(-s * 0.85 + 0.35, 0.0, 0.28)
			_forearm_r.rotation = Vector3(1.05, 0.0, 0.0)
			_shoulder_l.rotation = Vector3(s * 0.85 + 0.35, 0.0, -0.28)
			_forearm_l.rotation = Vector3(1.05, 0.0, 0.0)
		"disco":
			var ph: float = t * 5.2
			var s: float = sin(ph)
			var up_r: bool = s >= 0.0
			_torso.position.y = 0.88 - absf(s) * 0.06
			_torso.rotation = Vector3(0.0, s * 0.36, -s * 0.16)
			_head.rotation = Vector3(0.10 * absf(s), -s * 0.25, 0.0)
			_leg_l.rotation = Vector3(maxf(0.0, s) * 0.35, 0.0, -0.10)
			_shin_l.rotation = Vector3(-maxf(0.0, s) * 0.55, 0.0, 0.0)
			_leg_r.rotation = Vector3(maxf(0.0, -s) * 0.35, 0.0, 0.10)
			_shin_r.rotation = Vector3(-maxf(0.0, -s) * 0.55, 0.0, 0.0)
			if up_r:
				_shoulder_r.rotation = Vector3(2.75, 0.0, 0.45)
				_forearm_r.rotation = Vector3(0.10, 0.0, 0.0)
				_shoulder_l.rotation = Vector3(0.45, 0.35, -0.35)
				_forearm_l.rotation = Vector3(0.65, 0.0, 0.0)
			else:
				_shoulder_l.rotation = Vector3(2.75, 0.0, -0.45)
				_forearm_l.rotation = Vector3(0.10, 0.0, 0.0)
				_shoulder_r.rotation = Vector3(0.45, -0.35, 0.35)
				_forearm_r.rotation = Vector3(0.65, 0.0, 0.0)
