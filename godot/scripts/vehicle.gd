extends VehicleBody3D
class_name TacticalVehicle

# Vehicle Fleet V1.0.0
# By Jv Perm
# 03-19-2000
#
# Five hollow 4-wheel vehicles (2 to 6 seats) on VehicleBody3D + VehicleWheel3D:
# spring suspension, wheels that dig into sand and snow, hill climbing, tyre
# tracks, thrown sand/snow, a soft ground shadow and a seated driver.
# +Z is forward, +X is the driver's (left) side.

const SPECS: Array[Dictionary] = [
	{"id": "buggy", "name": "الباجي", "seats": 2, "len": 3.3, "wid": 1.72, "hood": 0.95, "mass": 640.0, "engine": 3100.0, "speed": 31.0, "color": 0xd9731f, "roof": false},
	{"id": "pickup", "name": "البيك أب", "seats": 3, "len": 4.8, "wid": 1.94, "hood": 1.30, "mass": 1050.0, "engine": 4500.0, "speed": 27.0, "color": 0x8e2b22, "roof": true},
	{"id": "jeep", "name": "الجيب", "seats": 4, "len": 4.0, "wid": 1.90, "hood": 1.10, "mass": 950.0, "engine": 4300.0, "speed": 28.0, "color": 0x55693f, "roof": true},
	{"id": "suv", "name": "الدفع الرباعي", "seats": 5, "len": 4.5, "wid": 1.96, "hood": 1.20, "mass": 1150.0, "engine": 5000.0, "speed": 29.0, "color": 0x24415f, "roof": true},
	{"id": "van", "name": "الناقلة", "seats": 6, "len": 5.4, "wid": 2.10, "hood": 1.05, "mass": 1450.0, "engine": 6000.0, "speed": 24.0, "color": 0xb9bcc0, "roof": true},
]

const WHEEL_R := 0.44
const SINK_R := 0.37 # physics radius on soft ground: the drawn tyre digs in
const MAX_BRAKE_FORCE: float = 110.0
const MAX_STEER: float = 0.50
const FLOOR_Y := 0.46
const SEAT_Y := 0.80
const FUEL_CAP_Z := 1.36 # metres ahead of the tail

var game = null
var spec: Dictionary = {}
var variant: String = "jeep"
var seat_count: int = 4
var seat_idx: int = 1 # 1 = driver
var _noise_cd: float = 0.0
var occupied: bool = false
var fuel: float = 100.0
var hp: float = 100.0
var max_hp: float = 100.0
var _arm_len: float = 7.8
var headlights_on: bool = false

var input_steer: float = 0.0
var input_throttle: float = 0.0
var input_brake: float = 0.0

var cam_pivot: Node3D
var cam_arm: SpringArm3D
var cam: Camera3D
var _headlight_spot: SpotLight3D = null
var _cam_yaw: float = 0.0
var _cam_pitch: float = -0.22
var _brake_mats: Array[StandardMaterial3D] = []
var _wheels: Array[VehicleWheel3D] = []
var _dust: Array[CPUParticles3D] = []
var _track_last: Array[Vector3] = []
var _seats: Array[Vector3] = []
var _rider: CharacterRig = null
var _shadow: MeshInstance3D = null
var remote_driver: String = "" # player id steering this car from another phone
var _remote_xf := Transform3D.IDENTITY
var _mates: Dictionary = {} # player id -> {"rig", "seat"}
var _surface: String = "grass"
var _surface_cd: float = 0.0

static var _mats: Dictionary = {}
static var _puff: ImageTexture
static var _blob: ImageTexture

static func spec_of(id: String) -> Dictionary:
	for s in SPECS:
		if str(s["id"]) == id:
			return s
	return SPECS[2]

func setup(g, start_pos: Vector3, type_id: String = "jeep") -> void:
	game = g
	spec = spec_of(type_id)
	variant = str(spec["id"])
	seat_count = int(spec["seats"])
	name = "Vehicle_" + variant
	mass = float(spec["mass"])
	center_of_mass_mode = RigidBody3D.CENTER_OF_MASS_MODE_CUSTOM
	center_of_mass = Vector3(0.0, 0.18, 0.0)
	linear_damp = 0.08
	angular_damp = 0.45
	continuous_cd = true
	collision_layer = 16 # Layer 5: Vehicle
	collision_mask = 1 | 4 | 8 | 16 | WorldBuilder.OBSTACLE_LAYER # World, zombies, props, vehicles, logs and stones
	set_meta("is_vehicle", true)
	_build_body()
	_build_wheels()
	_build_camera()
	_build_bumper_sensor()
	_build_shadow()
	global_position = start_pos

# ---------------------------------------------------------------- geometry ----

static func _mat(col: Color, rough: float = 0.45, metal: float = 0.3, emit: bool = false) -> StandardMaterial3D:
	var key: String = "%s_%.2f_%.2f_%s" % [col.to_html(), rough, metal, str(emit)]
	if _mats.has(key):
		return _mats[key]
	var m := StandardMaterial3D.new()
	m.albedo_color = col
	m.roughness = rough
	m.metallic = metal
	if col.a < 0.99:
		m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
		m.cull_mode = BaseMaterial3D.CULL_DISABLED
	if emit:
		m.emission_enabled = true
		m.emission = col
		m.emission_energy_multiplier = 2.4
	_mats[key] = m
	return m

func _box(sz: Vector3, pos: Vector3, mat: Material, rot: Vector3 = Vector3.ZERO, parent: Node = self) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var bm := BoxMesh.new()
	bm.size = sz
	mi.mesh = bm
	mi.material_override = mat
	mi.position = pos
	mi.rotation = rot
	parent.add_child(mi)
	return mi

func _shape(sz: Vector3, pos: Vector3) -> void:
	var col := CollisionShape3D.new()
	var sh := BoxShape3D.new()
	sh.size = sz
	col.shape = sh
	col.position = pos
	add_child(col)

func _build_body() -> void:
	var length: float = spec["len"]
	var wid: float = spec["wid"]
	var hood: float = spec["hood"]
	var roofed: bool = spec["roof"]
	var rows: int = 1 if seat_count <= 2 else (3 if seat_count >= 6 else 2)
	var front: float = length * 0.5
	var cab_front: float = front - hood
	var cab_len: float = minf(rows * 0.92 + 0.35, length - hood - 0.15)
	var cab_back: float = cab_front - cab_len
	var side_x: float = wid * 0.5 - 0.06

	var body := _mat(Color.hex((int(spec["color"]) << 8) | 0xff), 0.38, 0.35)
	var trim := _mat(Color(0.13, 0.14, 0.16), 0.75, 0.15)
	var seat_m := _mat(Color(0.26, 0.19, 0.13), 0.9, 0.0)
	var glass := _mat(Color(0.55, 0.78, 0.90, 0.22), 0.08, 0.4)
	var lamp := _mat(Color(1.0, 0.95, 0.78), 0.2, 0.0, true)

	# A tub, not a block: floor, two low sides, front hood and tail gate.
	_box(Vector3(wid - 0.10, 0.10, length - 0.20), Vector3(0.0, FLOOR_Y, 0.0), trim)
	var side_h: float = 0.50
	var side_y: float = FLOOR_Y + side_h * 0.5
	for sx in [-1.0, 1.0]:
		_box(Vector3(0.10, side_h, cab_len), Vector3(sx * side_x, side_y, cab_front - cab_len * 0.5), body)
		_box(Vector3(0.11, 0.05, cab_len), Vector3(sx * side_x, side_y + side_h * 0.5, cab_front - cab_len * 0.5), trim)
		# Door seam and handle.
		_box(Vector3(0.115, side_h - 0.08, 0.025), Vector3(sx * side_x, side_y, cab_front - 0.95), trim)
		_box(Vector3(0.13, 0.035, 0.14), Vector3(sx * side_x, side_y + 0.12, cab_front - 0.75), trim)
		var tail_len: float = cab_back + front
		if tail_len > 0.1:
			_box(Vector3(0.10, side_h * 0.85, tail_len), Vector3(sx * side_x, FLOOR_Y + side_h * 0.42, -front + tail_len * 0.5), body)
		# Fenders over each wheel.
		for wz in [front - 0.72, -front + 0.72]:
			_box(Vector3(0.34, 0.09, 1.02), Vector3(sx * (wid * 0.5 + 0.06), 0.93, wz), trim)
	_box(Vector3(wid - 0.08, 0.40, hood), Vector3(0.0, FLOOR_Y + 0.22, front - hood * 0.5), body)
	_box(Vector3(wid - 0.30, 0.07, hood - 0.14), Vector3(0.0, FLOOR_Y + 0.45, front - hood * 0.5), body)
	for gx in range(-3, 4):
		_box(Vector3(0.07, 0.24, 0.04), Vector3(gx * 0.14, FLOOR_Y + 0.22, front + 0.01), trim)
	_box(Vector3(wid - 0.12, side_h * 0.85, 0.10), Vector3(0.0, FLOOR_Y + side_h * 0.42, -front + 0.05), body)
	_box(Vector3(wid + 0.10, 0.20, 0.22), Vector3(0.0, FLOOR_Y + 0.02, front + 0.10), trim)
	_box(Vector3(wid + 0.04, 0.18, 0.18), Vector3(0.0, FLOOR_Y + 0.02, -front - 0.06), trim)

	for lx in [-wid * 0.34, wid * 0.34]:
		_box(Vector3(0.28, 0.15, 0.05), Vector3(lx, FLOOR_Y + 0.30, front + 0.02), lamp)
		var bm := _mat(Color(0.80, 0.07, 0.07), 0.3, 0.0, true).duplicate() as StandardMaterial3D
		_brake_mats.append(bm)
		_box(Vector3(0.26, 0.14, 0.05), Vector3(lx, FLOOR_Y + 0.28, -front - 0.01), bm)

	# Dashboard, wheel, windscreen and frame.
	_box(Vector3(wid - 0.22, 0.18, 0.26), Vector3(0.0, 1.02, cab_front - 0.12), trim)
	var sw := MeshInstance3D.new()
	var tor := TorusMesh.new()
	tor.inner_radius = 0.15
	tor.outer_radius = 0.20
	tor.rings = 16
	tor.ring_segments = 6
	sw.mesh = tor
	sw.material_override = trim
	sw.position = Vector3(0.45, 1.13, cab_front - 0.34)
	sw.rotation = Vector3(-1.05, 0.0, 0.0)
	add_child(sw)

	var top_y: float = 1.92
	var pillar_z: Array[float] = [cab_front - 0.06, cab_back + 0.06]
	if rows > 1:
		pillar_z.append(cab_front - cab_len * 0.52)
	for sx in [-1.0, 1.0]:
		for pz in pillar_z:
			_box(Vector3(0.08, top_y - 0.96, 0.08), Vector3(sx * side_x, (top_y + 0.96) * 0.5, pz), body if roofed else trim)
		_box(Vector3(0.09, 0.09, cab_len), Vector3(sx * side_x, top_y, cab_front - cab_len * 0.5), body if roofed else trim)
	for pz in [cab_front - 0.06, cab_back + 0.06]:
		_box(Vector3(wid - 0.12, 0.09, 0.09), Vector3(0.0, top_y, pz), body if roofed else trim)
	if roofed:
		_box(Vector3(wid - 0.02, 0.09, cab_len + 0.06), Vector3(0.0, top_y + 0.07, cab_front - cab_len * 0.5), body)
		_box(Vector3(wid - 0.30, 0.06, cab_len * 0.6), Vector3(0.0, top_y + 0.15, cab_front - cab_len * 0.5), trim)
		_box(Vector3(wid - 0.22, top_y - 1.18, 0.02), Vector3(0.0, (top_y + 1.14) * 0.5, cab_front - 0.05), glass)
	else:
		# Buggy roll cage braces down to the tail.
		for sx in [-1.0, 1.0]:
			_box(Vector3(0.07, 0.07, 1.25), Vector3(sx * side_x, 1.38, cab_back - 0.40), trim, Vector3(-0.86, 0.0, 0.0))
		_box(Vector3(0.70, 0.34, 0.50), Vector3(0.0, FLOOR_Y + 0.28, -front + 0.40), trim)

	_seats.clear()
	var row_z: float = cab_front - 0.78
	var layout: Array = [[0.45, 0], [-0.45, 0]]
	match seat_count:
		3: layout.append([0.0, 1])
		4: layout.append_array([[0.45, 1], [-0.45, 1]])
		5: layout.append_array([[0.56, 1], [0.0, 1], [-0.56, 1]])
		6: layout.append_array([[0.48, 1], [-0.48, 1], [0.48, 2], [-0.48, 2]])
	for s in layout:
		var p := Vector3(s[0], SEAT_Y, row_z - float(s[1]) * 0.84)
		_seats.append(p)
		var w: float = 0.48 if seat_count == 5 and int(s[1]) == 1 else 0.60
		_box(Vector3(w, 0.16, 0.50), Vector3(p.x, p.y - 0.12, p.z), seat_m)
		_box(Vector3(w, 0.68, 0.13), Vector3(p.x, p.y + 0.24, p.z - 0.30), seat_m, Vector3(-0.12, 0.0, 0.0))
		_box(Vector3(w * 0.5, 0.20, 0.10), Vector3(p.x, p.y + 0.68, p.z - 0.35), seat_m)
		_box(Vector3(0.10, p.y - 0.18 - FLOOR_Y, 0.30), Vector3(p.x, (p.y - 0.18 + FLOOR_Y) * 0.5, p.z), trim)

	# Filler cap on the left flank, ahead of the rear wheel.
	var cap_z: float = -front + FUEL_CAP_Z
	_box(Vector3(0.03, 0.22, 0.22), Vector3(wid * 0.5 - 0.005, 0.74, cap_z), _mat(Color(0.85, 0.70, 0.10), 0.35, 0.6))
	_box(Vector3(0.05, 0.12, 0.12), Vector3(wid * 0.5, 0.74, cap_z), _mat(Color(0.05, 0.05, 0.06), 0.5, 0.2))

	if variant == "pickup":
		_box(Vector3(wid - 0.2, 0.34, 0.5), Vector3(0.0, FLOOR_Y + 0.22, -front + 0.45), _mat(Color(0.40, 0.30, 0.18), 0.95, 0.0))

	# The box that collides sits above the wheels so rocks and logs pass under
	# the belly; a second thin one keeps a rolled car off its seats.
	_shape(Vector3(wid - 0.04, 0.50, length - 0.1), Vector3(0.0, 0.80, 0.0))
	_shape(Vector3(wid - 0.2, 0.14, cab_len), Vector3(0.0, top_y + 0.04, cab_front - cab_len * 0.5))

func _build_wheels() -> void:
	var tire_m := _mat(Color(0.07, 0.07, 0.08), 0.95, 0.0)
	var rim_m := _mat(Color(0.62, 0.65, 0.70), 0.30, 0.8)
	var hx: float = float(spec["wid"]) * 0.5 + 0.06
	var hz: float = float(spec["len"]) * 0.5 - 0.72
	for s in [[1.0, 1.0], [-1.0, 1.0], [1.0, -1.0], [-1.0, -1.0]]:
		var front_w: bool = s[1] > 0.0
		var w := VehicleWheel3D.new()
		w.name = "Wheel%d%d" % [int(s[0]), int(s[1])]
		w.position = Vector3(s[0] * hx, 0.52, s[1] * hz)
		w.use_as_steering = front_w
		w.use_as_traction = true
		w.wheel_radius = WHEEL_R
		w.wheel_rest_length = 0.26
		w.suspension_travel = 0.34
		w.suspension_stiffness = 34.0
		w.suspension_max_force = float(spec["mass"]) * 14.0
		w.damping_compression = 2.4
		w.damping_relaxation = 3.2
		w.wheel_friction_slip = 3.4 if front_w else 3.1
		w.wheel_roll_influence = 0.12

		var tire := MeshInstance3D.new()
		var cm := CylinderMesh.new()
		cm.top_radius = WHEEL_R
		cm.bottom_radius = WHEEL_R
		cm.height = 0.34
		cm.radial_segments = 18
		cm.rings = 1
		tire.mesh = cm
		tire.material_override = tire_m
		tire.rotation = Vector3(0.0, 0.0, PI * 0.5)
		w.add_child(tire)
		for k in 10:
			var a: float = TAU * k / 10.0
			_box(Vector3(0.36, 0.07, 0.11), Vector3(0.0, cos(a) * WHEEL_R, sin(a) * WHEEL_R), tire_m, Vector3(a, 0.0, 0.0), w)
		var rim := MeshInstance3D.new()
		var rm := CylinderMesh.new()
		rm.top_radius = 0.23
		rm.bottom_radius = 0.23
		rm.height = 0.36
		rm.radial_segments = 10
		rm.rings = 1
		rim.mesh = rm
		rim.material_override = rim_m
		rim.rotation = Vector3(0.0, 0.0, PI * 0.5)
		w.add_child(rim)
		for k in 3:
			_box(Vector3(0.38, 0.05, 0.34), Vector3.ZERO, tire_m, Vector3(TAU * k / 6.0, 0.0, 0.0), w)
		add_child(w)
		_wheels.append(w)
		_track_last.append(Vector3.INF)
		if not front_w:
			_dust.append(_make_dust(Vector3(s[0] * hx, 0.16, s[1] * hz - 0.35)))

func _make_dust(at: Vector3) -> CPUParticles3D:
	if _puff == null:
		_puff = _radial_texture(32, 0.9)
	var p := CPUParticles3D.new()
	p.position = at
	p.emitting = false
	p.amount = 22
	p.lifetime = 0.9
	p.local_coords = false
	p.direction = Vector3(0.0, 0.6, -1.0)
	p.spread = 28.0
	p.initial_velocity_min = 1.6
	p.initial_velocity_max = 4.2
	p.gravity = Vector3(0.0, -5.5, 0.0)
	p.scale_amount_min = 0.5
	p.scale_amount_max = 1.5
	var fade := Gradient.new()
	fade.set_color(0, Color(1.0, 1.0, 1.0, 0.85))
	fade.set_color(1, Color(1.0, 1.0, 1.0, 0.0))
	p.color_ramp = fade
	var q := QuadMesh.new()
	q.size = Vector2(0.45, 0.45)
	var m := StandardMaterial3D.new()
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	m.billboard_mode = BaseMaterial3D.BILLBOARD_PARTICLES
	m.vertex_color_use_as_albedo = true
	m.albedo_texture = _puff
	q.material = m
	p.mesh = q
	p.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(p)
	return p

static func _radial_texture(n: int, strength: float) -> ImageTexture:
	var img := Image.create(n, n, false, Image.FORMAT_RGBA8)
	for y in n:
		for x in n:
			var d: float = Vector2(x - n * 0.5 + 0.5, y - n * 0.5 + 0.5).length() / (n * 0.5)
			img.set_pixel(x, y, Color(1.0, 1.0, 1.0, clampf(1.0 - d, 0.0, 1.0) * strength))
	return ImageTexture.create_from_image(img)

# A soft contact shadow that stays on the ground under the body.
func _build_shadow() -> void:
	if _blob == null:
		var n := 64
		var img := Image.create(n, n, false, Image.FORMAT_RGBA8)
		for y in n:
			for x in n:
				var u: float = absf((x + 0.5) / n * 2.0 - 1.0)
				var v: float = absf((y + 0.5) / n * 2.0 - 1.0)
				var d: float = pow(pow(u, 4.0) + pow(v, 4.0), 0.25)
				img.set_pixel(x, y, Color(0.0, 0.0, 0.0, smoothstep(1.0, 0.45, d) * 0.55))
		_blob = ImageTexture.create_from_image(img)
	_shadow = MeshInstance3D.new()
	var pm := PlaneMesh.new()
	pm.size = Vector2(float(spec["wid"]) + 1.0, float(spec["len"]) + 0.9)
	_shadow.mesh = pm
	var m := StandardMaterial3D.new()
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	m.albedo_texture = _blob
	m.render_priority = -1
	_shadow.material_override = m
	_shadow.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_shadow.top_level = true
	add_child(_shadow)

func _build_camera() -> void:
	cam_pivot = Node3D.new()
	cam_pivot.position = Vector3(0.0, 2.05, 0.0)
	add_child(cam_pivot)

	cam_arm = SpringArm3D.new()
	cam_arm.collision_mask = 1
	cam_arm.spring_length = 7.8
	cam_arm.margin = 0.25
	cam_pivot.add_child(cam_arm)

	cam = Camera3D.new()
	cam.fov = 72.0
	cam.far = 420.0
	cam_arm.add_child(cam)

	_headlight_spot = SpotLight3D.new()
	_headlight_spot.light_color = Color(1.0, 0.96, 0.84)
	_headlight_spot.light_energy = 0.0
	_headlight_spot.visible = false
	_headlight_spot.spot_range = 48.0
	_headlight_spot.spot_angle = 44.0
	_headlight_spot.position = Vector3(0.0, 0.85, float(spec["len"]) * 0.5 + 0.1)
	_headlight_spot.rotation_degrees = Vector3(-6.0, 180.0, 0.0)
	add_child(_headlight_spot)

# ---------------------------------------------------------------- controls ----

func apply_camera_settings() -> void:
	if game == null or game.settings == null:
		return
	if cam_arm != null:
		_arm_len = clampf(game.settings.vehicle_cam_dist, 4.5, 12.0) + float(spec["len"]) - 4.3
		cam_arm.spring_length = _arm_len
	if cam != null:
		cam.fov = game.settings.fov
		cam.far = 260.0 if game.settings.render_dist <= 50 else (380.0 if game.settings.render_dist <= 75 else 540.0)

func toggle_headlights() -> void:
	headlights_on = not headlights_on
	_headlight_spot.visible = headlights_on
	_headlight_spot.light_energy = 6.5 if headlights_on else 0.0

func select_seat(idx: int) -> void:
	var want: int = clampi(idx, 1, seat_count)
	if seat_taken(want):
		return
	seat_idx = want
	if seat_idx != 1:
		input_steer = 0.0
		input_throttle = 0.0
		input_brake = 0.0
	_place_rider()

func seat_taken(n: int) -> bool:
	for id in _mates:
		if int(_mates[id]["seat"]) == n:
			return true
	return false

# 0 when the car is full of squad mates.
func first_free_seat() -> int:
	for n in range(1, seat_count + 1):
		if not seat_taken(n):
			return n
	return 0

func net_seat(id: String, seat: int, outfit: String) -> void:
	if not _mates.has(id):
		var rig := CharacterRig.new()
		add_child(rig)
		rig.setup_full_body(outfit, false)
		_mates[id] = {"rig": rig, "seat": 0}
	if int(_mates[id]["seat"]) != seat:
		_mates[id]["seat"] = seat
		_sit(_mates[id]["rig"], seat)
	if seat != 1 and remote_driver == id:
		remote_driver = ""

func net_drive(id: String, xf: Transform3D) -> void:
	remote_driver = id
	_remote_xf = xf

func net_unseat(id: String) -> void:
	if _mates.has(id):
		(_mates[id]["rig"] as Node).queue_free()
		_mates.erase(id)
	if remote_driver == id:
		remote_driver = ""

func fuel_port() -> Vector3:
	return global_transform * Vector3(float(spec["wid"]) * 0.5 + 0.03, 0.74, -float(spec["len"]) * 0.5 + FUEL_CAP_Z)

func refuel(amount: float = 50.0) -> void:
	fuel = clampf(fuel + amount, 0.0, 100.0)

func _build_bumper_sensor() -> void:
	var area := Area3D.new()
	area.collision_layer = 0
	area.collision_mask = 4 | 8 # Zombies + Explosive Barrels
	var col := CollisionShape3D.new()
	var sh := BoxShape3D.new()
	sh.size = Vector3(float(spec["wid"]) + 0.3, 1.25, float(spec["len"]) + 0.45)
	col.shape = sh
	col.position = Vector3(0.0, 0.85, 0.0)
	area.add_child(col)
	add_child(area)
	area.body_entered.connect(_on_body_hit)

func _on_body_hit(body: Node3D) -> void:
	var spd: float = linear_velocity.length()
	if spd < 3.6:
		return
	if body.get_meta("is_zombie", false) and body.has_method("take_damage"):
		var imp: Vector3 = linear_velocity * 22.0 + Vector3(0.0, 190.0 + spd * 15.0, 0.0)
		body.call("take_damage", 999.0, false, imp, body.global_position + Vector3(0.0, 1.0, 0.0), "vehicle")
	elif body.get_meta("explosive_barrel", false) and spd > 7.5:
		if game != null and game.world != null:
			game.world.damage_barrel(body as RigidBody3D, 999.0)

func look_delta(dx: float, dy: float) -> void:
	_cam_yaw -= dx
	_cam_pitch = clampf(_cam_pitch - dy, -0.75, 0.35)

func set_occupied(flag: bool) -> void:
	occupied = flag
	if cam != null:
		cam.current = flag
	if flag:
		freeze = false
		seat_idx = maxi(1, first_free_seat())
		apply_camera_settings()
		_seat_rider()
	else:
		input_steer = 0.0
		input_throttle = 0.0
		input_brake = 0.0
		if _rider != null:
			_rider.queue_free()
			_rider = null

func _seat_rider() -> void:
	if _rider == null:
		var outfit: String = game.profile.outfit_id if game != null and game.profile != null else "ranger"
		_rider = CharacterRig.new()
		add_child(_rider)
		_rider.setup_full_body(outfit, false)
	_place_rider()

func _place_rider() -> void:
	if _rider != null:
		_sit(_rider, seat_idx)

func _sit(rig: CharacterRig, seat: int) -> void:
	var p: Vector3 = _seats[seat - 1]
	rig.position = Vector3(p.x, p.y - 0.86, p.z - 0.04)
	rig.rotation = Vector3(0.0, PI, 0.0)
	rig.sit(seat == 1)

# Teleports the car. A moving body would otherwise have its old physics state
# written back over the new transform on the next step.
func park(xf: Transform3D) -> void:
	freeze = true
	global_transform = xf
	PhysicsServer3D.body_set_state(get_rid(), PhysicsServer3D.BODY_STATE_TRANSFORM, xf)
	linear_velocity = Vector3.ZERO
	angular_velocity = Vector3.ZERO
	_track_last.fill(Vector3.INF)

func get_speed_kmh() -> int:
	return int(round(linear_velocity.length() * 3.6))

func get_exit_position() -> Vector3:
	var side: Vector3 = global_transform.basis.x * (float(spec["wid"]) * 0.5 + 1.35)
	return global_position + side + Vector3(0.0, 0.65, 0.0)

# How close someone on foot must be to climb in.
func reach() -> float:
	return float(spec["len"]) * 0.5 + 2.6

func _physics_process(delta: float) -> void:
	if game == null or game.world == null or game.world.terrain == null:
		freeze = true
		return
	if not remote_driver.is_empty():
		# Someone else is driving: follow their car instead of simulating it.
		freeze = true
		global_transform = global_transform.interpolate_with(_remote_xf, minf(1.0, delta * 12.0))
		PhysicsServer3D.body_set_state(get_rid(), PhysicsServer3D.BODY_STATE_TRANSFORM, global_transform)
		_track_last.fill(Vector3.INF)
		_update_shadow()
		_update_camera(delta)
		return
	# Parked cars far from the player cost nothing.
	var near: bool = occupied or (game.player != null and game.player.global_position.distance_squared_to(global_position) < 3600.0)
	if freeze == near:
		freeze = not near
	_update_shadow()
	if not near:
		return

	_update_camera(delta)

	var spd: float = linear_velocity.length()
	_surface_cd -= delta
	if _surface_cd <= 0.0:
		_surface_cd = 0.2
		_surface = game.world.surface_at(global_position.x, global_position.z)
		var soft: bool = _surface == "sand" or _surface == "snow"
		for w in _wheels:
			w.wheel_radius = SINK_R if soft else WHEEL_R

	_noise_cd -= delta
	if occupied and _noise_cd <= 0.0 and (spd > 1.0 or absf(input_throttle) > 0.1):
		_noise_cd = 0.5
		game.emit_noise(global_position, minf(55.0, 28.0 + spd * 1.2))

	var grounded := 0
	for w in _wheels:
		if w.is_in_contact():
			grounded += 1

	if occupied and seat_idx == 1 and fuel > 0.0 and hp > 0.0:
		steering = move_toward(steering, input_steer * MAX_STEER / (1.0 + spd * 0.025), delta * 3.2)
		if input_brake > 0.5:
			engine_force = 0.0
			brake = MAX_BRAKE_FORCE
		else:
			brake = 0.0
			if spd < float(spec["speed"]) or input_throttle < 0.0:
				engine_force = input_throttle * float(spec["engine"])
				if absf(input_throttle) > 0.1:
					fuel = maxf(0.0, fuel - delta * 0.28)
			else:
				engine_force = 0.0
			# Low gear: cancel most of the slope so hills and mountains are
			# climbable instead of stalling half way.
			var fwd: Vector3 = global_transform.basis.z
			var dir: float = signf(input_throttle)
			var rise: float = fwd.y * dir
			if grounded >= 2 and absf(input_throttle) > 0.1 and rise > 0.04 and spd < 14.0:
				apply_central_force(fwd * dir * mass * 9.8 * minf(rise, 0.75) * 0.92)
		if global_transform.basis.y.y < 0.2 and spd < 1.5 and absf(input_throttle) > 0.1:
			apply_torque_impulse(global_transform.basis.z * mass * 2.7)
	else:
		steering = move_toward(steering, 0.0, delta * 3.0)
		engine_force = 0.0
		brake = 18.0

	_update_effects(spd)

	var inside := WorldTerrain.clamp_playable(global_position)
	if inside != global_position:
		global_position = inside

	var braking_now: bool = occupied and (input_brake > 0.5 or input_throttle < -0.1)
	for bm in _brake_mats:
		bm.emission_energy_multiplier = 4.2 if braking_now else 0.7

func _update_camera(delta: float) -> void:
	if occupied and is_instance_valid(cam_pivot):
		# The driver's view swings back behind the car. A passenger looks around
		# freely, from closer in and over their own seat.
		var riding: bool = seat_idx > 1
		if not riding:
			_cam_yaw = lerp_angle(_cam_yaw, 0.0, minf(1.0, delta * 2.2))
		cam_pivot.rotation = Vector3(_cam_pitch, PI + _cam_yaw, 0.0)
		var at := Vector3(0.0, 2.05, 0.0)
		if riding:
			var seat: Vector3 = _seats[seat_idx - 1]
			at = Vector3(seat.x * 1.5, 1.85, seat.z)
		var w: float = minf(1.0, delta * 6.0)
		cam_pivot.position = cam_pivot.position.lerp(at, w)
		cam_arm.spring_length = lerpf(cam_arm.spring_length, _arm_len * (0.55 if riding else 1.0), w)

# Thrown sand or snow and tyre tracks.
func _update_effects(spd: float) -> void:
	var soft: bool = _surface == "sand" or _surface == "snow"
	var digging: bool = occupied and (spd > 2.5 or (absf(input_throttle) > 0.1 and spd < 6.0))
	for i in _dust.size():
		var d: CPUParticles3D = _dust[i]
		var on: bool = digging and _surface != "road" and _wheels[2 + i].is_in_contact()
		if d.emitting != on:
			d.emitting = on
		if on:
			d.color = Color(0.86, 0.74, 0.50) if _surface == "sand" else (Color(0.95, 0.97, 1.0) if _surface == "snow" else Color(0.45, 0.36, 0.24, 0.55))
	if not soft or game.world.tracks == null or spd < 0.4:
		return
	for i in _wheels.size():
		var w: VehicleWheel3D = _wheels[i]
		if not w.is_in_contact():
			_track_last[i] = Vector3.INF
			continue
		var at: Vector3 = w.global_position
		if _track_last[i] == Vector3.INF:
			_track_last[i] = at
			continue
		var step: Vector3 = at - _track_last[i]
		step.y = 0.0
		if step.length() >= 0.55:
			game.world.tracks.add_tyre(at, atan2(step.x, step.z), step.length(), _surface == "snow")
			_track_last[i] = at

func _update_shadow() -> void:
	if _shadow == null:
		return
	var p: Vector3 = global_position
	var t: WorldTerrain = game.world.terrain
	var gy: float = t.get_height(p.x, p.z)
	if p.y - gy > 3.5 or p.y < gy - 2.0:
		_shadow.visible = false
		return
	_shadow.visible = true
	var up := Vector3(t.get_height(p.x - 1.2, p.z) - t.get_height(p.x + 1.2, p.z), 2.4, t.get_height(p.x, p.z - 1.2) - t.get_height(p.x, p.z + 1.2)).normalized()
	var fwd: Vector3 = global_transform.basis.z
	var side: Vector3 = up.cross(fwd).normalized()
	if side.length() < 0.5:
		return
	_shadow.global_transform = Transform3D(Basis(side, up, side.cross(up)), Vector3(p.x, gy + 0.07, p.z))

func take_vehicle_damage(amt: float) -> void:
	hp = maxf(0.0, hp - amt)
	if hp <= 0.0 and occupied and game != null and game.has_method("toggle_vehicle"):
		game.toggle_vehicle()

func repair(amt: float = 45.0) -> void:
	hp = minf(max_hp, hp + amt)
