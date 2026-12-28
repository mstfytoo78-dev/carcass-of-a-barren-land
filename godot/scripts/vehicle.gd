extends VehicleBody3D
class_name TacticalVehicle

# True 4-Wheel Jolt Physics Tactical Off-Road SUV (VehicleBody3D + 4 VehicleWheel3D)
# Real spring suspension, AWD torque, front steering, drift brake, chase camera & zombie roadkill!

var game = null
var _noise_cd: float = 0.0
var occupied: bool = false
var fuel: float = 100.0
var hp: float = 100.0
var max_hp: float = 100.0
var variant: String = "suv" # "suv" | "pickup" | "buggy"
var seat_idx: int = 1 # 1=Driver, 2..5=Passengers
var window_attack: bool = false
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

const MAX_ENGINE_FORCE: float = 4200.0
const MAX_BRAKE_FORCE: float = 110.0
const MAX_STEER: float = 0.48
const MAX_SPEED: float = 28.0

func setup(g, start_pos: Vector3) -> void:
	game = g
	name = "TacticalSUV"
	mass = 950.0
	center_of_mass_mode = RigidBody3D.CENTER_OF_MASS_MODE_CUSTOM
	center_of_mass = Vector3(0.0, -0.38, 0.0)
	linear_damp = 0.08
	angular_damp = 0.35
	continuous_cd = true
	collision_layer = 16 # Layer 5: Vehicle
	collision_mask = 1 | 4 | 8 | 16 # World + Zombies + Props/Ragdolls + Vehicles
	set_meta("is_vehicle", true)

	_build_chassis()
	_build_wheels()
	_build_camera()
	_build_bumper_sensor()
	global_position = start_pos

func _mk_mat(col: Color, rough: float = 0.45, metal: float = 0.35, emit: Color = Color.BLACK) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = col
	m.roughness = rough
	m.metallic = metal
	if emit != Color.BLACK:
		m.emission_enabled = true
		m.emission = emit
		m.emission_energy_multiplier = 2.6
	return m

func _add_box(sz: Vector3, pos: Vector3, mat: Material, parent_node: Node = self) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var bm := BoxMesh.new()
	bm.size = sz
	mi.mesh = bm
	mi.material_override = mat
	mi.position = pos
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON
	parent_node.add_child(mi)
	return mi

func _build_chassis() -> void:
	var col := CollisionShape3D.new()
	var sh := BoxShape3D.new()
	sh.size = Vector3(1.92, 0.72, 4.25)
	col.shape = sh
	col.position = Vector3(0.0, 0.56, 0.0)
	add_child(col)

	var col_cab := CollisionShape3D.new()
	var sh_cab := BoxShape3D.new()
	sh_cab.size = Vector3(1.76, 0.68, 2.05)
	col_cab.shape = sh_cab
	col_cab.position = Vector3(0.0, 1.24, -0.15)
	add_child(col_cab)

	var mat_body := _mk_mat(Color(0.33, 0.41, 0.30), 0.52, 0.15) # Tactical Olive Drab
	var mat_dark := _mk_mat(Color(0.20, 0.22, 0.25), 0.70, 0.20)
	var mat_glass := _mk_mat(Color(0.10, 0.18, 0.24), 0.14, 0.75)
	var mat_head := _mk_mat(Color(1.0, 0.96, 0.80), 0.2, 0.1, Color(1.0, 0.94, 0.75))

	# Main armored lower hull (+Z is forward in Godot VehicleBody3D!)
	_add_box(Vector3(1.94, 0.68, 4.30), Vector3(0.0, 0.55, 0.0), mat_body)
	# Cabin + windshield + roof rack
	_add_box(Vector3(1.76, 0.68, 2.05), Vector3(0.0, 1.22, -0.15), mat_body)
	_add_box(Vector3(1.62, 0.52, 2.12), Vector3(0.0, 1.22, -0.15), mat_glass)
	_add_box(Vector3(1.82, 0.10, 2.10), Vector3(0.0, 1.58, -0.15), mat_dark)
	# Heavy steel front bullbar & rear bumper
	_add_box(Vector3(2.02, 0.34, 0.24), Vector3(0.0, 0.52, 2.22), mat_dark)
	_add_box(Vector3(1.98, 0.26, 0.22), Vector3(0.0, 0.46, -2.20), mat_dark)

	# Headlights (+Z front)
	for lx in [-0.66, 0.66]:
		_add_box(Vector3(0.32, 0.16, 0.08), Vector3(lx, 0.68, 2.16), mat_head)
		var bm := _mk_mat(Color(0.75, 0.08, 0.08), 0.25, 0.1, Color(0.85, 0.08, 0.08))
		_brake_mats.append(bm)
		_add_box(Vector3(0.34, 0.16, 0.08), Vector3(lx, 0.68, -2.16), bm)

func _build_wheels() -> void:
	var mat_tire := _mk_mat(Color(0.09, 0.10, 0.11), 0.92, 0.05)
	var mat_rim := _mk_mat(Color(0.55, 0.58, 0.62), 0.32, 0.78)
	var wheel_specs: Array = [
		["WheelFL", Vector3(0.98, 0.34, 1.38), true, true],
		["WheelFR", Vector3(-0.98, 0.34, 1.38), true, true],
		["WheelRL", Vector3(0.98, 0.34, -1.38), false, true],
		["WheelRR", Vector3(-0.98, 0.34, -1.38), false, true],
	]
	for ws in wheel_specs:
		var w := VehicleWheel3D.new()
		w.name = ws[0]
		w.position = ws[1]
		w.use_as_steering = ws[2]
		w.use_as_traction = ws[3]
		w.wheel_radius = 0.44
		w.wheel_rest_length = 0.30
		w.suspension_travel = 0.38
		w.suspension_stiffness = 46.0
		w.suspension_max_force = 12000.0
		w.damping_compression = 3.8
		w.damping_relaxation = 4.6
		w.wheel_friction_slip = 3.5 if ws[2] else 3.1
		w.wheel_roll_influence = 0.18

		var tire := MeshInstance3D.new()
		var cm := CylinderMesh.new()
		cm.top_radius = 0.44
		cm.bottom_radius = 0.44
		cm.height = 0.32
		cm.radial_segments = 16
		tire.mesh = cm
		tire.material_override = mat_tire
		tire.rotation_degrees = Vector3(0.0, 0.0, 90.0)
		w.add_child(tire)

		var rim := MeshInstance3D.new()
		var rm := CylinderMesh.new()
		rm.top_radius = 0.24
		rm.bottom_radius = 0.24
		rm.height = 0.34
		rm.radial_segments = 10
		rim.mesh = rm
		rim.material_override = mat_rim
		rim.rotation_degrees = Vector3(0.0, 0.0, 90.0)
		w.add_child(rim)

		add_child(w)

func _build_camera() -> void:
	cam_pivot = Node3D.new()
	cam_pivot.position = Vector3(0.0, 1.75, 0.0)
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
	_headlight_spot.spot_range = 48.0
	_headlight_spot.spot_angle = 44.0
	_headlight_spot.position = Vector3(0.0, 0.85, 2.25)
	_headlight_spot.rotation_degrees = Vector3(-6.0, 180.0, 0.0)
	add_child(_headlight_spot)

func apply_camera_settings() -> void:
	if game == null or game.settings == null:
		return
	if cam_arm != null:
		cam_arm.spring_length = clampf(game.settings.vehicle_cam_dist, 4.5, 12.0)
	if cam != null:
		cam.fov = game.settings.fov
		cam.far = 260.0 if game.settings.render_dist <= 50 else (380.0 if game.settings.render_dist <= 75 else 540.0)

func toggle_headlights() -> void:
	headlights_on = not headlights_on
	if _headlight_spot != null:
		_headlight_spot.light_energy = 6.5 if headlights_on else 0.0
	if game != null and game.hud != null:
		game.hud.show_toast("أضواء المركبة: تشغيل" if headlights_on else "أضواء المركبة: إيقاف", 1.4)

func toggle_window_attack() -> void:
	window_attack = not window_attack
	if game != null and game.hud != null:
		game.hud.show_toast("وضع هجوم من النافذة: مفعّل" if window_attack else "العودة لداخل المركبة", 1.6)

func select_seat(idx: int) -> void:
	seat_idx = clampi(idx, 1, 5)
	if game != null and game.hud != null:
		game.hud.show_toast("المقعد %d (%s)" % [seat_idx, "السائق" if seat_idx == 1 else "راكب"], 1.4)

func refuel(amount: float = 50.0) -> void:
	fuel = clampf(fuel + amount, 0.0, 100.0)

func _build_bumper_sensor() -> void:
	var area := Area3D.new()
	area.collision_layer = 0
	area.collision_mask = 4 | 8 # Zombies + Explosive Barrels
	var col := CollisionShape3D.new()
	var sh := BoxShape3D.new()
	sh.size = Vector3(2.25, 1.25, 4.75)
	col.shape = sh
	col.position = Vector3(0.0, 0.72, 0.0)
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
		apply_camera_settings()
	else:
		window_attack = false
		input_steer = 0.0
		input_throttle = 0.0
		input_brake = 0.0

func get_speed_kmh() -> int:
	return int(round(linear_velocity.length() * 3.6))

func get_exit_position() -> Vector3:
	var side: Vector3 = global_transform.basis.x * 2.35
	return global_position + side + Vector3(0.0, 0.65, 0.0)

func _physics_process(delta: float) -> void:
	if occupied and is_instance_valid(cam_pivot):
		_cam_yaw = lerp_angle(_cam_yaw, 0.0, minf(1.0, delta * 2.2))
		cam_pivot.rotation = Vector3(_cam_pitch, PI + _cam_yaw, 0.0)

	var spd: float = linear_velocity.length()
	_noise_cd -= delta
	if occupied and game != null and _noise_cd <= 0.0 and (spd > 1.0 or absf(input_throttle) > 0.1):
		_noise_cd = 0.5
		game.emit_noise(global_position, minf(55.0, 28.0 + spd * 1.2))
	if occupied and seat_idx == 1 and fuel > 0.0:
		steering = move_toward(steering, input_steer * MAX_STEER, delta * 3.2)
		if input_brake > 0.5:
			engine_force = 0.0
			brake = MAX_BRAKE_FORCE
		else:
			brake = 0.0
			if spd < MAX_SPEED or input_throttle < 0.0:
				engine_force = input_throttle * MAX_ENGINE_FORCE
				if absf(input_throttle) > 0.1:
					fuel = maxf(0.0, fuel - delta * 0.28)
			else:
				engine_force = 0.0
		if global_transform.basis.y.y < 0.2 and spd < 1.5 and absf(input_throttle) > 0.1:
			apply_torque_impulse(global_transform.basis.z * 2600.0)
	else:
		steering = move_toward(steering, 0.0, delta * 3.0)
		engine_force = 0.0
		brake = 18.0

	# Keep vehicle cleanly inside playable world limits
	if absf(global_position.x) > WorldBuilder.PLAYABLE_LIMIT or absf(global_position.z) > WorldBuilder.PLAYABLE_LIMIT:
		global_position.x = clampf(global_position.x, -WorldBuilder.PLAYABLE_LIMIT, WorldBuilder.PLAYABLE_LIMIT)
		global_position.z = clampf(global_position.z, -WorldBuilder.PLAYABLE_LIMIT, WorldBuilder.PLAYABLE_LIMIT)

	var braking_now: bool = occupied and (input_brake > 0.5 or input_throttle < -0.1)
	for bm in _brake_mats:
		bm.emission_energy_multiplier = 4.2 if braking_now else 0.9


func take_vehicle_damage(amt: float) -> void:
	hp = maxf(0.0, hp - amt)
	if hp <= 0.0 and occupied and game != null and game.has_method("toggle_vehicle"):
		game.toggle_vehicle()
		if game.hud != null:
			game.hud.show_toast("تضررت المركبة بالكامل — أصلحها بالخردة!", 2.6)

func repair(amt: float = 45.0) -> void:
	hp = minf(max_hp, hp + amt)
