extends Node3D
class_name LobbyManager

# 1:1 PUBG-Style Interactive 3D Lobby Stage + Full-Height Right-Side Vault (Matching v1.8.1 Screenshot 3!)
# Features:
# - 6-Player Widened Circular Platform (with 6 squad floor rings), Left Crates, Right Campfire + Embers
# - Illuminated 2027 Live Countdown Billboard, 3D Festive Christmas Tree (42 twinkling bulbs, golden star, 6 gifts, snow)
# - Open Recessed Moonlit Barred Window with 2 clearly visible animated Zombies waving & sprinting outside!
# - Left-Rear Tactical Wall Weapon Rack (Real GLB Weapons!) + Lobby MP3 Music + 360-degree Drag-to-Rotate Hero
# - 100% Crisp Native IconGen Icons (ZERO invisible Android emojis, ZERO focus squares!)

const STAGE_ORIGIN: Vector3 = Vector3(0.0, 0.0, 420.0)

var game = null
var profile: PlayerProfile = null

var active: bool = false
var vault_open: bool = false
var active_tab: String = "outfits" # "outfits" | "weapons" | "emotes"

# 3D Stage nodes
var _stage: Node3D
var camera: Camera3D
var hero: CharacterRig
var _fire_light: OmniLight3D
var _tree_light: OmniLight3D
var _flame: MeshInstance3D
var _tree_star: Node3D
var _tree_bulbs: Array[Dictionary] = []
var _embers: Array[Dictionary] = []
var _sparkles: Array[Dictionary] = []
var _window_zombies: Array[Dictionary] = []
var _music: AudioStreamPlayer

# Camera smooth glide (exact Screenshot 3 composition!)
var _cam_pos_cur: Vector3 = Vector3(0.0, 1.82, 5.95)
var _cam_look_cur: Vector3 = Vector3(0.0, 1.48, -0.80)
var _cam_pos_target: Vector3 = Vector3(0.0, 1.82, 5.95)
var _cam_look_target: Vector3 = Vector3(0.0, 1.48, -0.80)

# Hero rotation & 10-second idle weapon inspect
var _hero_yaw: float = PI + 0.16
var _hero_target_yaw: float = PI + 0.16
var _time: float = 0.0
var _idle_t: float = 0.0
var _inspect_t: float = 0.0
var _inspect_dur: float = 3.2
var _inspect_style: int = 0

# UI Layer
var _ui_layer: CanvasLayer
var _theme: Theme
var _root: Control
var _main_ui: Control
var _vault_ui: Control
var _vault_panel: Panel
var _tab_strip: Panel
var _list_clip: Control
var _list_content: Control
var _lbl_vault_title: Label
var _lbl_vault_sub: Label
var _lbl_prof_name: Label
var _lbl_prof_lv: Label
var _lbl_prof_xp: Label
var _lbl_prof_id: Label
var _lbl_prof_cloud: Label
var _xp_bar_fill: ColorRect
var _tex_prof_avatar: TextureRect
var _lbl_toast: Label
var _toast_t: float = 0.0

# Custom touch registry
var _btns: Array[Dictionary] = []
var _tab_btns: Dictionary = {}
var _item_cards: Array[Dictionary] = []
var _scroll_y: float = 0.0
var _scroll_max: float = 0.0

# Active gesture tracking
var _drag_finger: int = -1
var _drag_mode: String = "" # "rotate" | "scroll" | "btn"
var _drag_last_pos: Vector2 = Vector2.ZERO
var _drag_total_dist: float = 0.0
var _pressed_btn: Dictionary = {}

# Reusable StyleBoxes
var _sb_tab_idle: StyleBoxFlat
var _sb_tab_active: StyleBoxFlat
var _sb_item_idle: StyleBoxFlat
var _sb_item_active: StyleBoxFlat

func setup(g, prof: PlayerProfile) -> void:
	game = g
	profile = prof
	name = "LobbyManager"
	_build_3d_stage()
	_build_music()
	_build_ui()
	refresh_all_ui()
	_rebuild_vault_list()
	set_active(true)

func _mk_mat(col: Color, rough: float = 0.82, metal: float = 0.06, unshaded: bool = false, alpha: float = 1.0) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = Color(col.r, col.g, col.b, alpha)
	m.roughness = rough
	m.metallic = metal
	if unshaded:
		m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	if alpha < 0.99:
		m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	return m

func _add_box(parent: Node3D, sz: Vector3, pos: Vector3, mat: Material, rot_deg: Vector3 = Vector3.ZERO, shadows: bool = false) -> MeshInstance3D:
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

func _add_cyl(parent: Node3D, r_top: float, r_bot: float, h: float, pos: Vector3, mat: Material, rot_deg: Vector3 = Vector3.ZERO, segs: int = 20, shadows: bool = false) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var cm := CylinderMesh.new()
	cm.top_radius = r_top
	cm.bottom_radius = r_bot
	cm.height = h
	cm.radial_segments = segs
	mi.mesh = cm
	mi.material_override = mat
	mi.position = pos
	mi.rotation_degrees = rot_deg
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON if shadows else GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	parent.add_child(mi)
	return mi

func _add_torus(parent: Node3D, r_in: float, r_out: float, pos: Vector3, mat: Material, rings: int = 36) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var tm := TorusMesh.new()
	tm.inner_radius = r_in
	tm.outer_radius = r_out
	tm.rings = rings
	tm.ring_segments = 8
	mi.mesh = tm
	mi.material_override = mat
	mi.position = pos
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	parent.add_child(mi)
	return mi

func _days_until_2027() -> int:
	var now_sec: int = int(Time.get_unix_time_from_system())
	var target_sec: int = int(Time.get_unix_time_from_datetime_dict({"year": 2027, "month": 1, "day": 1, "hour": 0, "minute": 0, "second": 0}))
	var diff: int = target_sec - now_sec
	if diff <= 0:
		return 0
	return int(ceil(float(diff) / 86400.0))

func _build_3d_stage() -> void:
	_stage = Node3D.new()
	_stage.name = "LobbyStage3D"
	_stage.position = STAGE_ORIGIN
	add_child(_stage)

	# 3-Point Studio Lighting + Campfire Glow + Festive Tree Light
	var key := OmniLight3D.new()
	key.position = Vector3(2.8, 4.4, 4.6)
	key.light_color = Color(1.0, 0.94, 0.86)
	key.light_energy = 2.8
	key.omni_range = 20.0
	_stage.add_child(key)

	var fill := OmniLight3D.new()
	fill.position = Vector3(-2.4, 2.4, 4.8)
	fill.light_color = Color(0.78, 0.88, 1.0)
	fill.light_energy = 1.4
	fill.omni_range = 18.0
	_stage.add_child(fill)

	var rim := OmniLight3D.new()
	rim.position = Vector3(-3.8, 3.6, -2.5)
	rim.light_color = Color(0.28, 0.62, 1.0)
	rim.light_energy = 2.0
	rim.omni_range = 16.0
	_stage.add_child(rim)

	_fire_light = OmniLight3D.new()
	_fire_light.position = Vector3(3.75, 0.95, 0.55)
	_fire_light.light_color = Color(1.0, 0.48, 0.16)
	_fire_light.light_energy = 2.6
	_fire_light.omni_range = 12.0
	_stage.add_child(_fire_light)

	_tree_light = OmniLight3D.new()
	_tree_light.position = Vector3(3.0, 2.35, -2.65)
	_tree_light.light_color = Color(1.0, 0.84, 0.52)
	_tree_light.light_energy = 2.4
	_tree_light.omni_range = 10.5
	_stage.add_child(_tree_light)

	# Dark Survival Camp Floor & Side/Ceiling Enclosure
	var mat_floor := _mk_mat(Color(0.08, 0.11, 0.12), 0.96, 0.05)
	var mat_ped := _mk_mat(Color(0.20, 0.22, 0.26), 0.72, 0.26)
	var mat_orange := _mk_mat(Color(0.95, 0.47, 0.12), 0.3, 0.0, true)
	var mat_cyan := _mk_mat(Color(0.22, 0.74, 0.97), 0.3, 0.0, true)
	var mat_pad_host := _mk_mat(Color(1.0, 0.72, 0.30), 0.3, 0.0, true, 0.78)
	var mat_pad_slot := _mk_mat(Color(0.38, 0.66, 0.98), 0.3, 0.0, true, 0.38)
	var mat_dark_enc := _mk_mat(Color(0.06, 0.09, 0.13), 0.95, 0.05)

	_add_cyl(_stage, 16.0, 17.0, 0.5, Vector3(0.0, -0.25, 0.0), mat_floor, Vector3.ZERO, 32)
	_add_box(_stage, Vector3(0.4, 8.5, 16.0), Vector3(-9.0, 4.0, 1.0), mat_dark_enc)
	_add_box(_stage, Vector3(0.4, 8.5, 16.0), Vector3(9.0, 4.0, 1.0), mat_dark_enc)
	_add_box(_stage, Vector3(19.0, 0.4, 16.0), Vector3(0.0, 7.6, 1.0), mat_dark_enc)

	# Widened 6-Player Circular Pedestal + Glowing Rings + 6 Squad Floor Pads!
	_add_cyl(_stage, 3.45, 3.78, 0.20, Vector3(0.0, 0.10, -0.20), mat_ped, Vector3.ZERO, 44)
	_add_torus(_stage, 3.44, 3.52, Vector3(0.0, 0.208, -0.20), mat_orange, 48)
	_add_torus(_stage, 2.13, 2.17, Vector3(0.0, 0.205, -0.20), mat_cyan, 40)

	var squad_slots: Array[Vector3] = [
		Vector3( 0.00, 0.208,  0.85), # Slot 0: Host (Hero)
		Vector3(-1.45, 0.208,  0.15),
		Vector3( 1.45, 0.208,  0.15),
		Vector3(-2.45, 0.208, -0.85),
		Vector3( 2.45, 0.208, -0.85),
		Vector3( 0.00, 0.208, -1.35),
	]
	for si in range(squad_slots.size()):
		_add_torus(_stage, 0.31, 0.37, squad_slots[si], mat_pad_host if si == 0 else mat_pad_slot, 22)

	# Left Flanking Military Supply Crates
	var mat_c1 := _mk_mat(Color(0.24, 0.33, 0.22), 0.85)
	var mat_c2 := _mk_mat(Color(0.42, 0.29, 0.19), 0.90)
	var mat_c3 := _mk_mat(Color(0.61, 0.16, 0.14), 0.78)
	_add_box(_stage, Vector3(0.90, 0.68, 0.68), Vector3(-4.05, 0.34, -0.75), mat_c1, Vector3(0, 24, 0))
	_add_box(_stage, Vector3(0.70, 0.58, 0.58), Vector3(-3.75, 0.29, -1.75), mat_c2, Vector3(0, -18, 0))
	_add_box(_stage, Vector3(0.62, 0.44, 0.50), Vector3(-4.05, 0.90, -0.75), mat_c3, Vector3(0, 10, 0))

	# Right Flanking Flickering Campfire & Floating Embers
	var fire_pos := Vector3(3.75, 0.0, 0.55)
	var mat_stone := _mk_mat(Color(0.36, 0.35, 0.33), 0.95)
	for i in range(8):
		var a: float = (float(i) / 8.0) * TAU
		_add_box(_stage, Vector3(0.18, 0.14, 0.16), fire_pos + Vector3(cos(a) * 0.34, 0.07, sin(a) * 0.34), mat_stone, Vector3(0, rad_to_deg(a), 0))
	_flame = _add_cyl(_stage, 0.01, 0.20, 0.48, fire_pos + Vector3(0.0, 0.26, 0.0), _mk_mat(Color(1.0, 0.56, 0.14), 0.2, 0.0, true), Vector3.ZERO, 7)

	var mat_ember := _mk_mat(Color(1.0, 0.72, 0.26), 0.2, 0.0, true)
	var rng := RandomNumberGenerator.new()
	rng.seed = 2027
	for i in range(16):
		var em := _add_box(_stage, Vector3(0.036, 0.036, 0.036), fire_pos + Vector3(rng.randf_range(-0.5, 0.5), rng.randf_range(0.2, 2.5), rng.randf_range(-0.5, 0.5)), mat_ember)
		_embers.append({"node": em, "vy": rng.randf_range(0.28, 0.65), "ph": rng.randf_range(0.0, TAU)})

	# Softly Falling Festive Snow Sparkles
	var mat_sp := _mk_mat(Color(0.86, 0.96, 1.0), 0.2, 0.0, true, 0.80)
	for i in range(22):
		var sp := _add_box(_stage, Vector3(0.030, 0.030, 0.030), Vector3(rng.randf_range(-5.5, 5.5), rng.randf_range(0.3, 5.0), rng.randf_range(-4.5, 2.0)), mat_sp)
		_sparkles.append({"node": sp, "vy": rng.randf_range(0.14, 0.30), "ph": rng.randf_range(0.0, TAU)})

	# Build Exact Screenshot 3 Rear Backdrop:
	# 1. Fortified Rear Concrete Wall + Illuminated 2027 Live Countdown Billboard
	# 2. Open Moonlit Barred Window + 2 Animated Silhouetted Zombies Outside
	# 3. Left-Rear Tactical Wall Weapon Rack (Real GLBs!)
	# 4. Right-Rear 3D Christmas Tree (42 Twinkling Bulbs, Golden Star, 6 Wrapped Gifts!)
	_build_2027_wall()
	_build_zombie_window()
	_build_wall_weapon_rack()
	_build_christmas_tree()

	# Hero CharacterRig standing on Slot 0 facing camera!
	hero = CharacterRig.new()
	hero.name = "LobbyHero"
	hero.position = Vector3(0.0, 0.20, 0.85)
	hero.rotation.y = _hero_yaw
	_stage.add_child(hero)
	hero.setup_full_body(profile.outfit_id if profile != null else "ranger", true)
	hero.equip_weapon(profile.lobby_weapon_id if profile != null else "m4")

	camera = Camera3D.new()
	camera.name = "LobbyCamera"
	camera.fov = 47.0
	camera.far = 120.0
	camera.position = _cam_pos_cur
	_stage.add_child(camera)
	_apply_camera_look()

func _build_2027_wall() -> void:
	var wall := Node3D.new()
	wall.position = Vector3(0.0, 0.0, -5.65)
	_stage.add_child(wall)

	var mat_w := _mk_mat(Color(0.10, 0.13, 0.17), 0.88, 0.14)
	var mat_tr := _mk_mat(Color(0.17, 0.22, 0.28), 0.68, 0.38)
	var mat_gold := _mk_mat(Color(0.98, 0.75, 0.18), 0.3, 0.0, true)
	var mat_cyan := _mk_mat(Color(0.22, 0.74, 0.97), 0.3, 0.0, true)
	var mat_board := _mk_mat(Color(0.06, 0.14, 0.24), 0.4, 0.2, true)

	# TRUE OPEN WINDOW CUTOUT in center (x = -1.72..+1.72, y = 1.05..2.95 is 100% OPEN!)
	_add_box(wall, Vector3(7.1, 6.4, 0.38), Vector3(-5.25, 3.2, 0.0), mat_w)
	_add_box(wall, Vector3(7.1, 6.4, 0.38), Vector3( 5.25, 3.2, 0.0), mat_w)
	_add_box(wall, Vector3(3.48, 1.05, 0.38), Vector3(0.0, 0.525, 0.0), mat_w)
	_add_box(wall, Vector3(3.48, 3.45, 0.38), Vector3(0.0, 4.675, 0.0), mat_w)
	_add_box(wall, Vector3(17.8, 0.22, 0.52), Vector3(0.0, 6.38, 0.0), mat_tr)

	for px in [-5.8, -1.82, 1.82, 5.8]:
		_add_box(wall, Vector3(0.34, 6.4, 0.50), Vector3(px, 3.2, 0.06), mat_tr)

	# Illuminated 2027 Live Countdown Billboard mounted high ABOVE window!
	var sign_y: float = 4.58
	_add_box(wall, Vector3(5.56, 1.72, 0.14), Vector3(0.0, sign_y, 0.22), mat_gold)
	_add_box(wall, Vector3(5.38, 1.54, 0.16), Vector3(0.0, sign_y, 0.24), mat_board)
	_add_box(wall, Vector3(5.16, 0.04, 0.18), Vector3(0.0, sign_y + 0.68, 0.26), mat_cyan)
	_add_box(wall, Vector3(5.16, 0.04, 0.18), Vector3(0.0, sign_y - 0.68, 0.26), mat_cyan)

	var days: int = _days_until_2027()
	var l_year := Label3D.new()
	l_year.text = "2027"
	l_year.font_size = 128
	l_year.pixel_size = 0.0056
	l_year.modulate = Color(1.0, 0.94, 0.54)
	l_year.outline_size = 10
	l_year.outline_modulate = Color(0.95, 0.58, 0.10, 0.85)
	l_year.position = Vector3(0.0, sign_y + 0.24, 0.34)
	wall.add_child(l_year)

	var l_sub := Label3D.new()
	l_sub.text = ("باقي %d يوماً على عام 2027" % days) if days > 0 else "أهلاً بعام 2027 السعيد!"
	l_sub.font_size = 48
	l_sub.pixel_size = 0.0046
	l_sub.modulate = Color(0.54, 0.86, 1.0)
	l_sub.outline_size = 6
	l_sub.outline_modulate = Color(0.04, 0.10, 0.18)
	l_sub.position = Vector3(0.0, sign_y - 0.26, 0.34)
	wall.add_child(l_sub)

	# Glowing Year Progress Bar along bottom of 2027 sign
	var prog: float = clampf(1.0 - float(days) / 365.0, 0.08, 1.0)
	_add_box(wall, Vector3(3.60, 0.09, 0.02), Vector3(0.0, sign_y - 0.54, 0.33), _mk_mat(Color(0.20, 0.28, 0.38), 0.5, 0.0, true))
	var fill_w: float = 3.60 * prog
	_add_box(wall, Vector3(fill_w, 0.09, 0.03), Vector3(-1.80 + fill_w * 0.5, sign_y - 0.54, 0.34), mat_gold)

func _build_zombie_window() -> void:
	var win := Node3D.new()
	win.position = Vector3(0.0, 2.00, -5.65)
	_stage.add_child(win)

	var mat_frame := _mk_mat(Color(0.16, 0.22, 0.28), 0.55, 0.55)
	var mat_bar := _mk_mat(Color(0.10, 0.12, 0.16), 0.42, 0.78)
	var mat_night := _mk_mat(Color(0.06, 0.13, 0.22), 0.95, 0.0, true)
	var mat_moon := _mk_mat(Color(0.88, 0.95, 1.0), 0.2, 0.0, true)

	# Window frame & steel security bars (ZERO opaque glass blocking view!)
	_add_box(win, Vector3(3.62, 0.16, 0.56), Vector3(0.0, 0.98, 0.0), mat_frame)
	_add_box(win, Vector3(3.62, 0.18, 0.60), Vector3(0.0, -0.98, 0.0), mat_frame)
	_add_box(win, Vector3(0.16, 2.06, 0.56), Vector3(-1.74, 0.0, 0.0), mat_frame)
	_add_box(win, Vector3(0.16, 2.06, 0.56), Vector3( 1.74, 0.0, 0.0), mat_frame)

	for i in range(6):
		var bx: float = -1.25 + float(i) * 0.50
		_add_cyl(win, 0.024, 0.024, 1.92, Vector3(bx, 0.0, 0.04), mat_bar, Vector3.ZERO, 8)
	_add_box(win, Vector3(3.40, 0.05, 0.06), Vector3(0.0, 0.06, 0.05), mat_bar)

	# Bright Moonlit Night Sky & Full Moon directly behind bars!
	_add_box(win, Vector3(7.4, 4.4, 0.10), Vector3(0.0, 0.1, -1.78), mat_night)
	_add_cyl(win, 0.44, 0.44, 0.04, Vector3(0.82, 0.48, -1.66), mat_moon, Vector3(90, 0, 0), 20)
	_add_box(win, Vector3(7.4, 0.24, 2.2), Vector3(0.0, -1.42, -0.95), _mk_mat(Color(0.09, 0.15, 0.20), 0.9, 0.0, true))

	# 2 Animated Bright-Silhouetted Zombies outside the window!
	var z_waver: Dictionary = _mk_window_zombie(win, Color.html("#688c5c"), Color.html("#4a3a32"), 1.05)
	var z_runner: Dictionary = _mk_window_zombie(win, Color.html("#587a52"), Color.html("#30404e"), 0.98)
	_window_zombies = [
		{"rig": z_waver, "role": "waver", "cycle": 2.8, "period": 11.0},
		{"rig": z_runner, "role": "runner", "cycle": 0.4, "period": 8.5},
	]

func _mk_window_zombie(parent: Node3D, skin_col: Color, shirt_col: Color, sc: float) -> Dictionary:
	var root := Node3D.new()
	root.scale = Vector3(sc, sc, sc)
	parent.add_child(root)

	var m_skin := _mk_mat(skin_col, 0.85, 0.0, true)
	var m_shirt := _mk_mat(shirt_col, 0.90, 0.0, true)
	var m_pants := _mk_mat(Color.html("#222b36"), 0.92, 0.0, true)
	var m_eye := _mk_mat(Color(1.0, 0.24, 0.20), 0.2, 0.0, true)

	var torso := Node3D.new()
	torso.position = Vector3(0.0, 0.88, 0.0)
	root.add_child(torso)
	_add_box(torso, Vector3(0.42, 0.56, 0.24), Vector3(0.0, 0.28, 0.0), m_shirt)

	var head := Node3D.new()
	head.position = Vector3(0.0, 0.60, 0.0)
	torso.add_child(head)
	_add_box(head, Vector3(0.28, 0.29, 0.28), Vector3(0.0, 0.14, 0.0), m_skin)
	_add_box(head, Vector3(0.060, 0.036, 0.03), Vector3(-0.06, 0.16, 0.145), m_eye)
	_add_box(head, Vector3(0.060, 0.036, 0.03), Vector3( 0.06, 0.16, 0.145), m_eye)

	var arm_l := Node3D.new()
	arm_l.position = Vector3(-0.27, 0.50, 0.0)
	_add_box(arm_l, Vector3(0.12, 0.52, 0.12), Vector3(0.0, -0.24, 0.0), m_skin)
	torso.add_child(arm_l)

	var arm_r := Node3D.new()
	arm_r.position = Vector3(0.27, 0.50, 0.0)
	_add_box(arm_r, Vector3(0.12, 0.52, 0.12), Vector3(0.0, -0.24, 0.0), m_skin)
	torso.add_child(arm_r)

	var leg_l := Node3D.new()
	leg_l.position = Vector3(-0.12, 0.88, 0.0)
	_add_box(leg_l, Vector3(0.15, 0.86, 0.16), Vector3(0.0, -0.43, 0.0), m_pants)
	root.add_child(leg_l)

	var leg_r := Node3D.new()
	leg_r.position = Vector3(0.12, 0.88, 0.0)
	_add_box(leg_r, Vector3(0.15, 0.86, 0.16), Vector3(0.0, -0.43, 0.0), m_pants)
	root.add_child(leg_r)

	return {"root": root, "torso": torso, "head": head, "arm_l": arm_l, "arm_r": arm_r, "leg_l": leg_l, "leg_r": leg_r}

func _build_wall_weapon_rack() -> void:
	# Mounted cleanly on the LEFT rear wall — EXACT Screenshot 3!
	var rack := Node3D.new()
	rack.position = Vector3(-3.82, 2.02, -5.40)
	_stage.add_child(rack)

	var mat_board := _mk_mat(Color(0.08, 0.10, 0.13), 0.72, 0.45)
	var mat_frame := _mk_mat(Color(0.20, 0.26, 0.34), 0.45, 0.72)
	var mat_led := _mk_mat(Color(1.0, 0.96, 0.78), 0.2, 0.0, true)

	_add_box(rack, Vector3(3.25, 2.35, 0.08), Vector3.ZERO, mat_board)
	_add_box(rack, Vector3(3.35, 0.10, 0.18), Vector3(0.0,  1.20, 0.05), mat_frame)
	_add_box(rack, Vector3(3.35, 0.10, 0.18), Vector3(0.0, -1.20, 0.05), mat_frame)
	_add_box(rack, Vector3(3.10, 0.035, 0.05), Vector3(0.0, 1.13, 0.11), mat_led)

	var items: Array[Dictionary] = [
		{"id": "sniper",  "pos": Vector3(-0.20,  0.74, 0.14), "rot": Vector3(0.0, 90.0, 0.0), "sc": 1.00},
		{"id": "m4",      "pos": Vector3(-0.28,  0.22, 0.14), "rot": Vector3(0.0, 90.0, 0.0), "sc": 1.04},
		{"id": "shotgun", "pos": Vector3(-0.25, -0.30, 0.14), "rot": Vector3(0.0, 90.0, 0.0), "sc": 1.04},
		{"id": "rifle",   "pos": Vector3(-0.28, -0.80, 0.14), "rot": Vector3(0.0, 90.0, 0.0), "sc": 1.02},
		{"id": "pistol",  "pos": Vector3( 1.12,  0.64, 0.14), "rot": Vector3(0.0, 90.0, 0.0), "sc": 1.18},
		{"id": "machete", "pos": Vector3( 1.12, -0.02, 0.14), "rot": Vector3(0.0,  0.0, -20.0), "sc": 1.06},
		{"id": "axe",     "pos": Vector3( 1.12, -0.70, 0.14), "rot": Vector3(0.0,  0.0, -20.0), "sc": 0.96},
	]
	for it in items:
		var wm: Node3D = WeaponFactory.create_weapon_visual(str(it["id"]), false)
		wm.position = it["pos"] as Vector3
		wm.rotation_degrees = it["rot"] as Vector3
		var sc: float = float(it["sc"])
		wm.scale = Vector3(sc, sc, sc)
		rack.add_child(wm)

func _build_christmas_tree() -> void:
	# Right-Rear Festive 3D Christmas Tree — EXACT Screenshot 3!
	var grp := Node3D.new()
	grp.position = Vector3(3.25, 0.0, -3.75)
	_stage.add_child(grp)

	_add_cyl(grp, 0.18, 0.25, 0.62, Vector3(0.0, 0.31, 0.0), _mk_mat(Color.html("#4e321e"), 0.92), Vector3.ZERO, 10)
	_add_cyl(grp, 1.05, 1.20, 0.07, Vector3(0.0, 0.035, 0.0), _mk_mat(Color.html("#991b22"), 0.80), Vector3.ZERO, 20)
	_add_torus(grp, 1.08, 1.16, Vector3(0.0, 0.07, 0.0), _mk_mat(Color.html("#f8fafc"), 0.92), 24)

	var pine_m := _mk_mat(Color.html("#136334"), 0.80)
	var pine_dark := _mk_mat(Color.html("#0d4c27"), 0.84)
	var frost_m := _mk_mat(Color.html("#dff2ff"), 0.92)
	var garland_m := _mk_mat(Color.html("#fbbf24"), 0.35, 0.72, true)

	var tiers: Array[Dictionary] = [
		{"y": 0.98, "r": 1.42, "h": 1.12, "mat": pine_dark},
		{"y": 1.62, "r": 1.18, "h": 0.98, "mat": pine_m},
		{"y": 2.18, "r": 0.92, "h": 0.86, "mat": pine_dark},
		{"y": 2.68, "r": 0.66, "h": 0.72, "mat": pine_m},
		{"y": 3.10, "r": 0.38, "h": 0.56, "mat": pine_dark},
	]
	for ti in tiers:
		var y: float = float(ti["y"])
		var r: float = float(ti["r"])
		var h: float = float(ti["h"])
		_add_cyl(grp, 0.02, r, h, Vector3(0.0, y, 0.0), ti["mat"] as Material, Vector3.ZERO, 14)
		_add_torus(grp, r * 0.90, r * 0.97, Vector3(0.0, y - h * 0.45, 0.0), frost_m, 18)
		_add_torus(grp, r * 0.70, r * 0.74, Vector3(0.0, y - h * 0.14, 0.0), garland_m, 18)

	# 42 Twinkling Multi-Color Glowing Lights spiraled around all 5 tiers!
	var palette: Array[Color] = [
		Color.html("#ff2e4c"), Color.html("#ffd700"), Color.html("#00e5ff"),
		Color.html("#39ff14"), Color.html("#ff44ee"), Color.html("#ff9500"), Color.WHITE
	]
	var bulb_mats: Array[StandardMaterial3D] = []
	for c in palette:
		bulb_mats.append(_mk_mat(c, 0.2, 0.0, true))
	var sphere := SphereMesh.new()
	sphere.radius = 0.056
	sphere.height = 0.112
	sphere.radial_segments = 8
	sphere.rings = 6

	for i in range(42):
		var frac: float = float(i) / 41.0
		var by: float = 0.52 + frac * 2.75
		var rad: float = (1.34 * (1.0 - frac * 0.78)) + 0.05
		var ang: float = frac * PI * 13.5
		var b := MeshInstance3D.new()
		b.mesh = sphere
		b.material_override = bulb_mats[i % bulb_mats.size()]
		b.position = Vector3(cos(ang) * rad, by, sin(ang) * rad)
		b.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		grp.add_child(b)
		_tree_bulbs.append({"node": b, "phase": float(i) * 0.62, "speed": 2.6 + float(i % 5) * 0.65})

	# Spinning Radiant Golden 3D Star Topper + Halo!
	_tree_star = Node3D.new()
	_tree_star.position = Vector3(0.0, 3.52, 0.0)
	_add_box(_tree_star, Vector3(0.28, 0.28, 0.28), Vector3.ZERO, _mk_mat(Color.html("#ffe45e"), 0.2, 0.0, true), Vector3(45, 45, 0))
	_add_box(_tree_star, Vector3(0.22, 0.22, 0.22), Vector3.ZERO, _mk_mat(Color.WHITE, 0.2, 0.0, true), Vector3(0, 45, 45))
	_add_torus(_tree_star, 0.26, 0.30, Vector3.ZERO, _mk_mat(Color.html("#fde047"), 0.2, 0.0, true, 0.75), 20)
	grp.add_child(_tree_star)

	# 6 Wrapped Festive Gift Boxes around tree base!
	var gifts: Array[Dictionary] = [
		{"x": -0.78, "z":  0.56, "sz": Vector3(0.36, 0.30, 0.36), "c": "#d62828", "r": "#ffd166"},
		{"x":  0.76, "z":  0.50, "sz": Vector3(0.40, 0.28, 0.34), "c": "#1d4ed8", "r": "#f8fafc"},
		{"x": -1.04, "z": -0.08, "sz": Vector3(0.32, 0.34, 0.32), "c": "#15803d", "r": "#fef08a"},
		{"x":  1.02, "z": -0.10, "sz": Vector3(0.34, 0.26, 0.36), "c": "#9333ea", "r": "#38bdf8"},
		{"x":  0.02, "z":  0.84, "sz": Vector3(0.30, 0.22, 0.28), "c": "#ea580c", "r": "#ffffff"},
		{"x": -0.34, "z":  0.78, "sz": Vector3(0.26, 0.28, 0.26), "c": "#0284c7", "r": "#fde047"},
	]
	for g in gifts:
		var sz: Vector3 = g["sz"]
		var bx := _add_box(grp, sz, Vector3(float(g["x"]), sz.y * 0.5, float(g["z"])), _mk_mat(Color.html(str(g["c"])), 0.62), Vector3(0, float(g["x"]) * 40.0, 0))
		var rmat := _mk_mat(Color.html(str(g["r"])), 0.3, 0.0, true)
		_add_box(bx, Vector3(sz.x + 0.02, sz.y + 0.02, 0.055), Vector3.ZERO, rmat)
		_add_box(bx, Vector3(0.055, sz.y + 0.02, sz.z + 0.02), Vector3.ZERO, rmat)

func _update_window_zombies(delta: float) -> void:
	for wz in _window_zombies:
		wz["cycle"] = fmod(float(wz["cycle"]) + delta, float(wz["period"]))
		var t: float = float(wz["cycle"])
		var r: Dictionary = wz["rig"]
		var zroot: Node3D = r["root"]
		var torso: Node3D = r["torso"]
		var head: Node3D = r["head"]
		var arm_l: Node3D = r["arm_l"]
		var arm_r: Node3D = r["arm_r"]
		var leg_l: Node3D = r["leg_l"]
		var leg_r: Node3D = r["leg_r"]

		if str(wz["role"]) == "waver":
			if t < 2.6:
				var u: float = t / 2.6
				zroot.visible = true
				zroot.position = Vector3(-2.95 + u * 2.95, -1.28 + absf(sin(t * 9.5)) * 0.06, -0.56)
				zroot.rotation.y = PI * 0.5
				var sw: float = sin(t * 9.5)
				leg_l.rotation.x = sw * 0.72; leg_r.rotation.x = -sw * 0.72
				arm_l.rotation = Vector3(-1.1 + sw * 0.35, 0.0, 0.0); arm_r.rotation = Vector3(-1.1 - sw * 0.35, 0.0, 0.0)
				torso.rotation = Vector3(0.16, 0.0, 0.0); head.rotation = Vector3.ZERO
			elif t < 6.4:
				var wt: float = t - 2.6
				zroot.visible = true
				zroot.position = Vector3(0.0, -1.28 + sin(wt * 4.5) * 0.03, -0.44)
				zroot.rotation.y = sin(wt * 2.2) * 0.14
				leg_l.rotation.x = 0.08; leg_r.rotation.x = -0.08
				torso.rotation = Vector3(0.10, sin(wt * 3.0) * 0.08, 0.0)
				head.rotation = Vector3(-0.08 + sin(wt * 5.0) * 0.08, sin(wt * 2.4) * 0.22, sin(wt * 3.8) * 0.16)
				arm_r.rotation = Vector3(-2.45, 0.0, 0.35 + sin(wt * 9.5) * 0.42)
				arm_l.rotation = Vector3(-1.45 + sin(wt * 7.5) * 0.32, 0.0, -0.15)
			elif t < 9.0:
				var u: float = (t - 6.4) / 2.6
				zroot.visible = true
				zroot.position = Vector3(u * 3.05, -1.28 + absf(sin(t * 10.5)) * 0.07, -0.58)
				zroot.rotation.y = PI * 0.5
				var sw: float = sin(t * 10.5)
				leg_l.rotation.x = sw * 0.80; leg_r.rotation.x = -sw * 0.80
				arm_l.rotation = Vector3(-1.2 + sw * 0.4, 0.0, 0.0); arm_r.rotation = Vector3(-1.2 - sw * 0.4, 0.0, 0.0)
				torso.rotation = Vector3(0.22, 0.0, 0.0); head.rotation = Vector3.ZERO
			else:
				zroot.visible = false
		else:
			if t < 3.1:
				var u: float = t / 3.1
				zroot.visible = true
				zroot.position = Vector3(3.25 - u * 6.50, -1.28 + absf(sin(t * 13.5)) * 0.08, -1.16)
				zroot.rotation.y = -PI * 0.5
				var sw: float = sin(t * 13.5)
				leg_l.rotation.x = sw * 0.88; leg_r.rotation.x = -sw * 0.88
				arm_l.rotation = Vector3(-1.35 + sw * 0.5, 0.0, 0.0); arm_r.rotation = Vector3(-1.35 - sw * 0.5, 0.0, 0.0)
				torso.rotation = Vector3(0.28, 0.0, 0.0)
			else:
				zroot.visible = false

func _build_music() -> void:
	_music = AudioStreamPlayer.new()
	_music.volume_db = -10.0
	var music_path: String = "res://assets/lobby_music.mp3"
	if ResourceLoader.exists(music_path):
		var res: Resource = ResourceLoader.load(music_path)
		if res is AudioStreamMP3:
			(res as AudioStreamMP3).loop = true
			_music.stream = res
		elif res is AudioStream:
			_music.stream = res as AudioStream
	add_child(_music)

func apply_audio_settings() -> void:
	if _music != null and game != null and game.settings != null:
		_music.volume_db = game.settings.get_music_db(-10.0)

func _mk_style(bg: Color, border_col: Color, radius: int = 16, border_w: int = 2) -> StyleBoxFlat:
	var sb := StyleBoxFlat.new()
	sb.bg_color = bg
	sb.border_color = border_col
	sb.set_border_width_all(border_w)
	sb.set_corner_radius_all(radius)
	return sb

func _add_btn(parent: Control, id: String, text: String, icon_name: String, anchors: Array, offsets: Array, bg: Color, border: Color, font_sz: int, on_tap: Callable, radius: int = 16, icon_top: bool = false) -> Dictionary:
	var pnl := Panel.new()
	pnl.name = "LBtn_" + id
	pnl.anchor_left = float(anchors[0]); pnl.anchor_top = float(anchors[1])
	pnl.anchor_right = float(anchors[2]); pnl.anchor_bottom = float(anchors[3])
	pnl.offset_left = float(offsets[0]); pnl.offset_top = float(offsets[1])
	pnl.offset_right = float(offsets[2]); pnl.offset_bottom = float(offsets[3])
	pnl.mouse_filter = Control.MOUSE_FILTER_IGNORE
	pnl.focus_mode = Control.FOCUS_NONE
	var sb_idle := _mk_style(bg, border, radius, 2)
	var sb_press := _mk_style(bg.lightened(0.22), Color(1.0, 0.88, 0.35), radius, 3)
	pnl.add_theme_stylebox_override("panel", sb_idle)
	parent.add_child(pnl)

	if not icon_name.is_empty():
		var ic := TextureRect.new()
		ic.texture = IconGen.get_icon(icon_name)
		ic.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
		ic.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
		if text.is_empty():
			ic.anchor_left = 0.20; ic.anchor_right = 0.80; ic.anchor_top = 0.20; ic.anchor_bottom = 0.80
		elif icon_top:
			ic.anchor_left = 0.5; ic.anchor_right = 0.5; ic.anchor_top = 0.0; ic.anchor_bottom = 0.0
			ic.offset_left = -20; ic.offset_right = 20; ic.offset_top = 12; ic.offset_bottom = 52
		else:
			ic.anchor_left = 1.0; ic.anchor_right = 1.0; ic.anchor_top = 0.5; ic.anchor_bottom = 0.5
			ic.offset_left = -38; ic.offset_right = -10; ic.offset_top = -14; ic.offset_bottom = 14
		ic.mouse_filter = Control.MOUSE_FILTER_IGNORE
		pnl.add_child(ic)

	if not text.is_empty():
		var lbl := Label.new()
		lbl.text = text
		lbl.set_anchors_preset(Control.PRESET_FULL_RECT)
		if icon_top:
			lbl.offset_top = 54
		elif not icon_name.is_empty():
			lbl.offset_right = -42
			lbl.offset_left = 10
		lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		lbl.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
		lbl.add_theme_font_size_override("font_size", font_sz)
		lbl.add_theme_color_override("font_color", Color.WHITE)
		lbl.mouse_filter = Control.MOUSE_FILTER_IGNORE
		pnl.add_child(lbl)

	var entry: Dictionary = {
		"id": id,
		"node": pnl,
		"sb_idle": sb_idle,
		"sb_press": sb_press,
		"on_tap": on_tap,
	}
	_btns.append(entry)
	return entry

func _build_ui() -> void:
	_ui_layer = CanvasLayer.new()
	_ui_layer.layer = 12
	add_child(_ui_layer)

	_theme = Theme.new()
	var sf := SystemFont.new()
	sf.font_names = PackedStringArray(["Noto Sans Arabic", "Noto Naskh Arabic", "Droid Sans Arabic", "Roboto", "sans-serif"])
	sf.multichannel_signed_distance_field = false
	_theme.default_font = sf
	_theme.default_font_size = 19

	_sb_tab_idle = _mk_style(Color(0.08, 0.11, 0.17, 0.92), Color(0.45, 0.55, 0.68, 0.38), 14, 2)
	_sb_tab_active = _mk_style(Color(0.88, 0.44, 0.10, 0.96), Color(1.0, 0.88, 0.38, 1.0), 14, 3)
	_sb_item_idle = _mk_style(Color(0.09, 0.13, 0.19, 0.90), Color(0.42, 0.52, 0.66, 0.36), 14, 2)
	_sb_item_active = _mk_style(Color(0.24, 0.16, 0.08, 0.96), Color(0.98, 0.64, 0.16, 1.0), 14, 3)

	_root = Control.new()
	_root.set_anchors_preset(Control.PRESET_FULL_RECT)
	_root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_root.focus_mode = Control.FOCUS_NONE
	_root.theme = _theme
	_ui_layer.add_child(_root)

	# === MAIN LOBBY OVERLAY (EXACT MATCH TO SCREENSHOT 3!) ===
	_main_ui = Control.new()
	_main_ui.set_anchors_preset(Control.PRESET_FULL_RECT)
	_main_ui.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_root.add_child(_main_ui)

	# 1. Top-Left Rich Profile Card (Avatar Emblem + Name + Lv + Cloud Pill + XP Bar + ID + Edit Icon!)
	var prof_btn := _add_btn(_main_ui, "profile_card", "", "", [0.0, 0.0, 0.0, 0.0], [18, 16, 366, 108],
		Color(0.06, 0.09, 0.14, 0.88), Color(0.96, 0.58, 0.14, 0.78), 18,
		func():
			_play_click()
			if game != null and game.modals != null:
				game.modals.open_modal("profile"), 22)
	var prof_pnl: Panel = prof_btn["node"]

	# Edit pencil icon at left edge
	var ed_ic := TextureRect.new()
	ed_ic.texture = IconGen.get_icon("edit")
	ed_ic.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	ed_ic.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	ed_ic.position = Vector2(14, 14); ed_ic.size = Vector2(20, 20)
	ed_ic.mouse_filter = Control.MOUSE_FILTER_IGNORE
	prof_pnl.add_child(ed_ic)

	# Cloud pill (green)
	var cld_pill := Panel.new()
	cld_pill.position = Vector2(40, 12); cld_pill.size = Vector2(72, 24)
	cld_pill.mouse_filter = Control.MOUSE_FILTER_IGNORE
	cld_pill.add_theme_stylebox_override("panel", _mk_style(Color(0.08, 0.34, 0.22, 0.94), Color(0.32, 0.90, 0.54, 0.85), 10, 1))
	prof_pnl.add_child(cld_pill)
	_lbl_prof_cloud = Label.new()
	_lbl_prof_cloud.text = "Cloud"
	_lbl_prof_cloud.set_anchors_preset(Control.PRESET_FULL_RECT)
	_lbl_prof_cloud.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_lbl_prof_cloud.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	_lbl_prof_cloud.add_theme_font_size_override("font_size", 13)
	_lbl_prof_cloud.add_theme_color_override("font_color", Color(0.55, 1.0, 0.72))
	cld_pill.add_child(_lbl_prof_cloud)

	# Golden Level pill (Lv.1)
	var lv_pill := Panel.new()
	lv_pill.position = Vector2(118, 12); lv_pill.size = Vector2(54, 24)
	lv_pill.mouse_filter = Control.MOUSE_FILTER_IGNORE
	lv_pill.add_theme_stylebox_override("panel", _mk_style(Color(0.92, 0.56, 0.08, 0.98), Color(1.0, 0.88, 0.42, 1.0), 10, 1))
	prof_pnl.add_child(lv_pill)
	_lbl_prof_lv = Label.new()
	_lbl_prof_lv.text = "Lv.1"
	_lbl_prof_lv.set_anchors_preset(Control.PRESET_FULL_RECT)
	_lbl_prof_lv.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_lbl_prof_lv.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	_lbl_prof_lv.add_theme_font_size_override("font_size", 13)
	_lbl_prof_lv.add_theme_color_override("font_color", Color(0.08, 0.06, 0.04))
	lv_pill.add_child(_lbl_prof_lv)

	# Player Name
	_lbl_prof_name = Label.new()
	_lbl_prof_name.position = Vector2(176, 10); _lbl_prof_name.size = Vector2(96, 28)
	_lbl_prof_name.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	_lbl_prof_name.add_theme_font_size_override("font_size", 18)
	_lbl_prof_name.add_theme_color_override("font_color", Color.WHITE)
	prof_pnl.add_child(_lbl_prof_name)

	# XP Text & Progress Bar
	_lbl_prof_xp = Label.new()
	_lbl_prof_xp.position = Vector2(14, 42); _lbl_prof_xp.size = Vector2(126, 20)
	_lbl_prof_xp.add_theme_font_size_override("font_size", 13)
	_lbl_prof_xp.add_theme_color_override("font_color", Color(1.0, 0.86, 0.42))
	prof_pnl.add_child(_lbl_prof_xp)

	var xp_bg := ColorRect.new()
	xp_bg.color = Color(0.18, 0.22, 0.28, 0.95)
	xp_bg.position = Vector2(142, 48); xp_bg.size = Vector2(128, 8)
	xp_bg.mouse_filter = Control.MOUSE_FILTER_IGNORE
	prof_pnl.add_child(xp_bg)
	_xp_bar_fill = ColorRect.new()
	_xp_bar_fill.color = Color(0.32, 0.92, 0.45, 1.0)
	_xp_bar_fill.position = Vector2(142, 48); _xp_bar_fill.size = Vector2(20, 8)
	_xp_bar_fill.mouse_filter = Control.MOUSE_FILTER_IGNORE
	prof_pnl.add_child(_xp_bar_fill)

	# Player ID
	_lbl_prof_id = Label.new()
	_lbl_prof_id.position = Vector2(118, 64); _lbl_prof_id.size = Vector2(152, 22)
	_lbl_prof_id.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	_lbl_prof_id.add_theme_font_size_override("font_size", 13)
	_lbl_prof_id.add_theme_color_override("font_color", Color(0.54, 0.78, 0.96))
	prof_pnl.add_child(_lbl_prof_id)

	# Circular Orange-Bordered Avatar Emblem on right of profile card (EXACT Screenshot 3!)
	var av_ring := Panel.new()
	av_ring.position = Vector2(280, 14); av_ring.size = Vector2(64, 64)
	av_ring.mouse_filter = Control.MOUSE_FILTER_IGNORE
	av_ring.add_theme_stylebox_override("panel", _mk_style(Color(0.10, 0.14, 0.22, 0.96), Color(1.0, 0.56, 0.12, 1.0), 32, 3))
	prof_pnl.add_child(av_ring)
	_tex_prof_avatar = TextureRect.new()
	_tex_prof_avatar.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	_tex_prof_avatar.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	_tex_prof_avatar.anchor_left = 0.16; _tex_prof_avatar.anchor_right = 0.84; _tex_prof_avatar.anchor_top = 0.16; _tex_prof_avatar.anchor_bottom = 0.84
	_tex_prof_avatar.mouse_filter = Control.MOUSE_FILTER_IGNORE
	av_ring.add_child(_tex_prof_avatar)

	# 2. Top-Center Version Pill (Zombie Dayjur 3D • v1.8.2.H)
	var ver_bar := Panel.new()
	ver_bar.anchor_left = 0.5; ver_bar.anchor_right = 0.5; ver_bar.anchor_top = 0.0; ver_bar.anchor_bottom = 0.0
	ver_bar.offset_left = -142; ver_bar.offset_right = 142; ver_bar.offset_top = 14; ver_bar.offset_bottom = 48
	ver_bar.mouse_filter = Control.MOUSE_FILTER_IGNORE
	ver_bar.add_theme_stylebox_override("panel", _mk_style(Color(0.14, 0.10, 0.08, 0.82), Color(0.86, 0.46, 0.16, 0.72), 16, 2))
	_main_ui.add_child(ver_bar)
	var ver_lbl := Label.new()
	ver_lbl.text = "Zombie Dayjur 3D • v1.8.2.H"
	ver_lbl.set_anchors_preset(Control.PRESET_FULL_RECT)
	ver_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	ver_lbl.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	ver_lbl.add_theme_font_size_override("font_size", 16)
	ver_lbl.add_theme_color_override("font_color", Color(1.0, 0.92, 0.80))
	ver_bar.add_child(ver_lbl)

	# 3. Top-Right Update Info Pill (معلومات التحديث • v1.8.2.H)
	var up_btn := _add_btn(_main_ui, "update_info", "معلومات التحديث • v1.8.2.H", "info", [1.0, 0.0, 1.0, 0.0], [-280, 16, -18, 66],
		Color(0.06, 0.11, 0.18, 0.88), Color(0.32, 0.52, 0.74, 0.72), 15,
		func():
			_play_click()
			if game != null and game.modals != null:
				game.modals.open_modal("update_info"), 22)
	# A newer release turns the pill orange.
	game.cloud.update_check_finished.connect(func(_ok: bool, _msg: String, _tag: String):
		if game.cloud.update_url.is_empty():
			return
		for c in (up_btn["node"] as Control).get_children():
			if c is Label:
				(c as Label).text = "تحديث جديد • " + game.cloud.update_tag
		(up_btn["node"] as Control).modulate = Color(1.6, 1.05, 0.45))
	if not OS.get_cmdline_user_args().has("--selftest"):
		game.cloud.check_for_updates.call_deferred()

	# 4. Right Vertical Menu Stack (EXACT Screenshot 3: التصنيف / الإعدادات / خزنة / الإنجازات / أونلاين / خروج!)
	var rx0: float = -184.0
	var rx1: float = -18.0
	_add_btn(_main_ui, "btn_ranks", "التصنيف", "rankings", [1.0, 0.0, 1.0, 0.0], [rx0, 78, rx1, 134],
		Color(0.18, 0.15, 0.09, 0.90), Color(0.95, 0.72, 0.22, 0.78), 19,
		func(): _play_click(); game.modals.open_modal("rankings"), 16)

	_add_btn(_main_ui, "btn_settings", "الإعدادات", "settings", [1.0, 0.0, 1.0, 0.0], [rx0, 144, rx1, 200],
		Color(0.08, 0.12, 0.18, 0.90), Color(0.38, 0.48, 0.62, 0.65), 19,
		func(): _play_click(); game.modals.open_modal("settings"), 16)

	_add_btn(_main_ui, "btn_vault", "خزنة", "vault", [1.0, 0.0, 1.0, 0.0], [rx0, 210, rx1, 266],
		Color(0.08, 0.12, 0.18, 0.90), Color(0.38, 0.48, 0.62, 0.65), 19,
		func(): _play_click(); open_vault(true), 16)

	_add_btn(_main_ui, "btn_achieve", "الإنجازات", "achievements", [1.0, 0.0, 1.0, 0.0], [rx0, 276, rx1, 332],
		Color(0.17, 0.14, 0.08, 0.90), Color(0.90, 0.68, 0.20, 0.72), 19,
		func(): _play_click(); game.modals.open_modal("achievements"), 16)

	var on_btn := _add_btn(_main_ui, "btn_online", "أونلاين", "online", [1.0, 0.0, 1.0, 0.0], [rx0, 342, rx1, 404],
		Color(0.07, 0.13, 0.20, 0.92), Color(0.28, 0.68, 0.88, 0.78), 18,
		func(): _play_click(); game.modals.open_modal("online"), 16)
	# Green "تجريبي" pill inside Online button (matching Screenshot 3!)
	var beta_p := Panel.new()
	beta_p.position = Vector2(-10, -9); beta_p.size = Vector2(48, 22)
	beta_p.mouse_filter = Control.MOUSE_FILTER_IGNORE
	beta_p.add_theme_stylebox_override("panel", _mk_style(Color(0.08, 0.36, 0.22, 0.95), Color(0.32, 0.92, 0.56, 0.90), 12, 1))
	(on_btn["node"] as Panel).add_child(beta_p)
	var beta_l := Label.new()
	beta_l.text = "تجريبي"
	beta_l.set_anchors_preset(Control.PRESET_FULL_RECT)
	beta_l.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	beta_l.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	beta_l.add_theme_font_size_override("font_size", 11)
	beta_l.add_theme_color_override("font_color", Color(0.55, 1.0, 0.72))
	beta_p.add_child(beta_l)

	_add_btn(_main_ui, "btn_exit", "خروج", "exit", [1.0, 0.0, 1.0, 0.0], [rx0, 414, rx1, 470],
		Color(0.28, 0.09, 0.11, 0.92), Color(0.86, 0.30, 0.28, 0.78), 19,
		func():
			_play_click()
			get_tree().quit(), 16)

	# 5. Bottom-Left Big Glowing Orange "▶ العب الآن" Button (EXACT Screenshot 3 -> Opens Saved Worlds!)
	_add_btn(_main_ui, "play_now", "العب الآن", "play", [0.0, 1.0, 0.0, 1.0], [28, -104, 248, -24],
		Color(0.95, 0.48, 0.06, 0.98), Color(1.0, 0.86, 0.34, 1.0), 27,
		func():
			_play_click()
			if game != null and game.modals != null:
				game.modals.open_modal("worlds"), 20)

	# 6. Bottom-Center Drag-to-Rotate Pill + Compact Quick Dance Button
	var drag_bar := Panel.new()
	drag_bar.anchor_left = 0.5; drag_bar.anchor_right = 0.5; drag_bar.anchor_top = 1.0; drag_bar.anchor_bottom = 1.0
	drag_bar.offset_left = -126; drag_bar.offset_right = 126; drag_bar.offset_top = -54; drag_bar.offset_bottom = -18
	drag_bar.mouse_filter = Control.MOUSE_FILTER_IGNORE
	drag_bar.add_theme_stylebox_override("panel", _mk_style(Color(0.05, 0.08, 0.14, 0.76), Color(0.55, 0.72, 0.92, 0.35), 18, 1))
	_main_ui.add_child(drag_bar)
	var dlbl := Label.new()
	dlbl.text = "↔ اسحب لتدوير الشخصية"
	dlbl.set_anchors_preset(Control.PRESET_FULL_RECT)
	dlbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	dlbl.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	dlbl.add_theme_font_size_override("font_size", 15)
	dlbl.add_theme_color_override("font_color", Color(0.88, 0.94, 1.0))
	drag_bar.add_child(dlbl)

	_add_btn(_main_ui, "quick_dance", "", "dance", [0.5, 1.0, 0.5, 1.0], [138, -62, 188, -12],
		Color(0.24, 0.12, 0.36, 0.92), Color(0.84, 0.52, 1.0, 0.90), 18,
		func():
			_play_click()
			var eid: String = profile.emote_id if profile != null else "hiphop"
			if hero.is_emoting():
				hero.stop_emote()
			else:
				trigger_emote(eid), 25)

	# === FULL-HEIGHT RIGHT-SIDE VAULT MENU (100% Top-to-Bottom, Crisp IconGen Icons!) ===
	_vault_ui = Control.new()
	_vault_ui.set_anchors_preset(Control.PRESET_FULL_RECT)
	_vault_ui.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_vault_ui.visible = false
	_root.add_child(_vault_ui)

	_tab_strip = Panel.new()
	_tab_strip.anchor_left = 1.0; _tab_strip.anchor_right = 1.0; _tab_strip.anchor_top = 0.0; _tab_strip.anchor_bottom = 1.0
	_tab_strip.offset_left = -98; _tab_strip.offset_right = 0; _tab_strip.offset_top = 0; _tab_strip.offset_bottom = 0
	_tab_strip.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_tab_strip.add_theme_stylebox_override("panel", _mk_style(Color(0.04, 0.07, 0.12, 0.95), Color(0.96, 0.54, 0.14, 0.55), 0, 2))
	_vault_ui.add_child(_tab_strip)

	_add_btn(_tab_strip, "vault_close", "", "close", [0.0, 0.0, 1.0, 0.0], [12, 14, -12, 74],
		Color(0.68, 0.14, 0.14, 0.94), Color(1.0, 0.55, 0.45, 0.90), 22,
		func(): _play_click(); open_vault(false), 14)

	_tab_btns["outfits"] = _add_btn(_tab_strip, "tab_outfits", "ملابس", "clothes", [0.0, 0.0, 1.0, 0.0], [8, 96, -8, 194],
		Color(0.08, 0.11, 0.17, 0.92), Color(0.45, 0.55, 0.68, 0.38), 16,
		func(): _play_click(); select_vault_tab("outfits"), 14, true)

	_tab_btns["weapons"] = _add_btn(_tab_strip, "tab_weapons", "أسلحة", "gun", [0.0, 0.0, 1.0, 0.0], [8, 210, -8, 308],
		Color(0.08, 0.11, 0.17, 0.92), Color(0.45, 0.55, 0.68, 0.38), 16,
		func(): _play_click(); select_vault_tab("weapons"), 14, true)

	_tab_btns["emotes"] = _add_btn(_tab_strip, "tab_emotes", "رقصات", "dance", [0.0, 0.0, 1.0, 0.0], [8, 324, -8, 422],
		Color(0.08, 0.11, 0.17, 0.92), Color(0.45, 0.55, 0.68, 0.38), 16,
		func(): _play_click(); select_vault_tab("emotes"), 14, true)

	_vault_panel = Panel.new()
	_vault_panel.anchor_left = 1.0; _vault_panel.anchor_right = 1.0; _vault_panel.anchor_top = 0.0; _vault_panel.anchor_bottom = 1.0
	_vault_panel.offset_left = -430; _vault_panel.offset_right = -100; _vault_panel.offset_top = 0; _vault_panel.offset_bottom = 0
	_vault_panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_vault_panel.add_theme_stylebox_override("panel", _mk_style(Color(0.05, 0.08, 0.13, 0.92), Color(0.96, 0.54, 0.14, 0.55), 0, 2))
	_vault_ui.add_child(_vault_panel)

	var header := Panel.new()
	header.anchor_left = 0.0; header.anchor_right = 1.0; header.anchor_top = 0.0; header.anchor_bottom = 0.0
	header.offset_left = 10; header.offset_right = -10; header.offset_top = 10; header.offset_bottom = 78
	header.mouse_filter = Control.MOUSE_FILTER_IGNORE
	header.add_theme_stylebox_override("panel", _mk_style(Color(0.09, 0.14, 0.22, 0.94), Color(1.0, 0.72, 0.24, 0.55), 14, 2))
	_vault_panel.add_child(header)

	_lbl_vault_title = Label.new()
	_lbl_vault_title.anchor_left = 0.0; _lbl_vault_title.anchor_right = 1.0; _lbl_vault_title.offset_top = 6; _lbl_vault_title.offset_bottom = 38
	_lbl_vault_title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_lbl_vault_title.add_theme_font_size_override("font_size", 22)
	_lbl_vault_title.add_theme_color_override("font_color", Color(1.0, 0.94, 0.80))
	header.add_child(_lbl_vault_title)

	_lbl_vault_sub = Label.new()
	_lbl_vault_sub.anchor_left = 0.0; _lbl_vault_sub.anchor_right = 1.0; _lbl_vault_sub.offset_top = 38; _lbl_vault_sub.offset_bottom = 64
	_lbl_vault_sub.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_lbl_vault_sub.add_theme_font_size_override("font_size", 14)
	_lbl_vault_sub.add_theme_color_override("font_color", Color(0.68, 0.86, 1.0))
	header.add_child(_lbl_vault_sub)

	_list_clip = Control.new()
	_list_clip.anchor_left = 0.0; _list_clip.anchor_right = 1.0; _list_clip.anchor_top = 0.0; _list_clip.anchor_bottom = 1.0
	_list_clip.offset_left = 10; _list_clip.offset_right = -10; _list_clip.offset_top = 86; _list_clip.offset_bottom = -12
	_list_clip.clip_contents = true
	_list_clip.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_vault_panel.add_child(_list_clip)

	_list_content = Control.new()
	_list_content.anchor_left = 0.0; _list_content.anchor_right = 1.0; _list_content.anchor_top = 0.0; _list_content.anchor_bottom = 0.0
	_list_content.offset_left = 0.0; _list_content.offset_right = 0.0
	_list_content.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_list_clip.add_child(_list_content)

	_add_btn(_vault_ui, "vault_back_l", "رجوع للوبي", "back", [0.0, 0.0, 0.0, 0.0], [20, 18, 178, 68],
		Color(0.08, 0.12, 0.18, 0.88), Color(0.82, 0.88, 0.96, 0.55), 17,
		func(): _play_click(); open_vault(false), 16)

	var rot_hint := Panel.new()
	rot_hint.anchor_left = 0.0; rot_hint.anchor_right = 0.0; rot_hint.anchor_top = 1.0; rot_hint.anchor_bottom = 1.0
	rot_hint.offset_left = 22; rot_hint.offset_right = 270; rot_hint.offset_top = -54; rot_hint.offset_bottom = -16
	rot_hint.mouse_filter = Control.MOUSE_FILTER_IGNORE
	rot_hint.add_theme_stylebox_override("panel", _mk_style(Color(0.05, 0.08, 0.14, 0.74), Color(0.55, 0.75, 0.95, 0.35), 14, 1))
	_vault_ui.add_child(rot_hint)
	var lbl_rh := Label.new()
	lbl_rh.text = "↔ اسحب هنا لتدوير الشخصية"
	lbl_rh.set_anchors_preset(Control.PRESET_FULL_RECT)
	lbl_rh.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	lbl_rh.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	lbl_rh.add_theme_font_size_override("font_size", 15)
	rot_hint.add_child(lbl_rh)

	# Lobby Toast Label
	_lbl_toast = Label.new()
	_lbl_toast.anchor_left = 0.0; _lbl_toast.anchor_right = 0.65; _lbl_toast.anchor_top = 0.0; _lbl_toast.anchor_bottom = 0.0
	_lbl_toast.offset_left = 20; _lbl_toast.offset_top = 114; _lbl_toast.offset_bottom = 148
	_lbl_toast.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_lbl_toast.add_theme_font_size_override("font_size", 18)
	_lbl_toast.add_theme_color_override("font_color", Color(0.45, 0.98, 0.62))
	_lbl_toast.visible = false
	_lbl_toast.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_root.add_child(_lbl_toast)

	_sync_tab_styles()

func _play_click() -> void:
	if game != null and game.sfx != null:
		game.sfx.play("ui_click", -6.0, 0.04)

func show_toast(msg: String, dur: float = 2.2) -> void:
	if _lbl_toast == null:
		return
	_lbl_toast.text = msg
	_lbl_toast.visible = true
	_toast_t = dur

func refresh_all_ui() -> void:
	if profile == null:
		return
	var lv: Dictionary = profile.get_level_info()
	if _tex_prof_avatar != null:
		_tex_prof_avatar.texture = IconGen.get_icon(profile.avatar_icon)
	if _lbl_prof_name != null:
		_lbl_prof_name.text = profile.player_name
	if _lbl_prof_lv != null:
		_lbl_prof_lv.text = "Lv.%d" % int(lv["level"])
	if _lbl_prof_xp != null:
		_lbl_prof_xp.text = "XP %d / %d" % [int(lv["xp_in_level"]), int(lv["xp_needed"])]
	if _xp_bar_fill != null:
		_xp_bar_fill.size.x = maxf(6.0, 128.0 * float(lv["progress"]))
	if _lbl_prof_id != null:
		_lbl_prof_id.text = "ID: %s" % profile.player_id
	if _lbl_prof_cloud != null:
		_lbl_prof_cloud.text = profile.cloud_provider.capitalize() if not profile.cloud_provider.is_empty() else "Cloud"

func _sync_tab_styles() -> void:
	for k in _tab_btns.keys():
		var tb: Dictionary = _tab_btns[k]
		(tb["node"] as Panel).add_theme_stylebox_override("panel", _sb_tab_active if str(k) == active_tab else _sb_tab_idle)

func _rebuild_vault_list() -> void:
	if _list_content == null:
		return
	for ch in _list_content.get_children():
		ch.queue_free()
	_item_cards.clear()
	_scroll_y = 0.0

	var items: Array[Dictionary] = []
	var equipped_id: String = ""
	if active_tab == "outfits":
		items = GameData.get_outfits()
		equipped_id = profile.outfit_id if profile != null else "ranger"
		var cur_o: Dictionary = GameData.get_outfit(equipped_id)
		_lbl_vault_title.text = "الملابس التكتيكية"
		_lbl_vault_sub.text = "المجهّز حالياً: %s" % str(cur_o["name"])
	elif active_tab == "weapons":
		items = GameData.get_weapons()
		equipped_id = profile.lobby_weapon_id if profile != null else "m4"
		var cur_w: Dictionary = GameData.get_weapon(equipped_id)
		_lbl_vault_title.text = "ترسانة الأسلحة (%d)" % items.size()
		_lbl_vault_sub.text = "المجهّز حالياً: %s" % str(cur_w["name"])
	else:
		items = GameData.get_emotes()
		equipped_id = profile.emote_id if profile != null else "hiphop"
		var cur_e: Dictionary = GameData.get_emote(equipped_id)
		_lbl_vault_title.text = "الرقصات والحركات (%d)" % items.size()
		_lbl_vault_sub.text = "الرقصة السريعة: %s" % str(cur_e["name"])

	var card_h: float = 76.0
	var gap: float = 9.0
	var y_cursor: float = 4.0

	for it in items:
		var item_id: String = str(it["id"])
		var is_eq: bool = (item_id == equipped_id)

		var card := Panel.new()
		card.anchor_left = 0.0; card.anchor_right = 1.0; card.anchor_top = 0.0; card.anchor_bottom = 0.0
		card.offset_left = 0.0; card.offset_right = 0.0
		card.offset_top = y_cursor; card.offset_bottom = y_cursor + card_h
		card.mouse_filter = Control.MOUSE_FILTER_IGNORE
		card.focus_mode = Control.FOCUS_NONE
		card.add_theme_stylebox_override("panel", _sb_item_active if is_eq else _sb_item_idle)
		_list_content.add_child(card)

		# Right-side Crisp Icon Box (IconGen TextureRect — 100% visible on Android!)
		var ic_box := Panel.new()
		ic_box.anchor_left = 1.0; ic_box.anchor_right = 1.0
		ic_box.offset_left = -64; ic_box.offset_right = -10; ic_box.offset_top = 11; ic_box.offset_bottom = 65
		ic_box.mouse_filter = Control.MOUSE_FILTER_IGNORE
		ic_box.add_theme_stylebox_override("panel", _mk_style(Color(0.14, 0.19, 0.27, 0.94), Color(0.65, 0.78, 0.95, 0.35), 12, 1))
		card.add_child(ic_box)

		var ic_tex := TextureRect.new()
		ic_tex.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
		ic_tex.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
		ic_tex.anchor_left = 0.12; ic_tex.anchor_right = 0.88; ic_tex.anchor_top = 0.12; ic_tex.anchor_bottom = 0.88
		if active_tab == "outfits":
			ic_tex.texture = IconGen.get_icon("clothes")
			ic_tex.modulate = (it["jacket"] as Color).lightened(0.28)
		elif active_tab == "weapons":
			ic_tex.texture = IconGen.get_icon(IconGen.weapon_icon_name(item_id))
		else:
			ic_tex.texture = IconGen.get_icon("dance")
		ic_tex.mouse_filter = Control.MOUSE_FILTER_IGNORE
		ic_box.add_child(ic_tex)

		var name_lbl := Label.new()
		name_lbl.text = str(it["name"])
		name_lbl.anchor_left = 0.0; name_lbl.anchor_right = 1.0
		name_lbl.offset_left = 80; name_lbl.offset_right = -74; name_lbl.offset_top = 10; name_lbl.offset_bottom = 38
		name_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
		name_lbl.add_theme_font_size_override("font_size", 19)
		name_lbl.add_theme_color_override("font_color", Color(1.0, 0.97, 0.88))
		card.add_child(name_lbl)

		if active_tab == "outfits":
			var sw_cols: Array[Color] = [it["jacket"] as Color, it["vest"] as Color, it["pants"] as Color, it["pack"] as Color]
			for si in range(sw_cols.size()):
				var sw := ColorRect.new()
				sw.color = sw_cols[si]
				sw.anchor_left = 1.0; sw.anchor_right = 1.0
				sw.offset_left = -102 - float(si) * 28; sw.offset_right = -80 - float(si) * 28
				sw.offset_top = 44; sw.offset_bottom = 62
				sw.mouse_filter = Control.MOUSE_FILTER_IGNORE
				card.add_child(sw)
		else:
			var sub_lbl := Label.new()
			if active_tab == "weapons":
				var dmg_i: int = int(float(it["dmg"]) * float(it["pellets"]))
				sub_lbl.text = "%s • ضرر %d" % [str(it["desc"]), dmg_i]
			else:
				sub_lbl.text = "%s • %s" % [str(it["desc"]), "متواصلة" if bool(it["loop"]) else "حركة"]
			sub_lbl.anchor_left = 0.0; sub_lbl.anchor_right = 1.0
			sub_lbl.offset_left = 12; sub_lbl.offset_right = -74; sub_lbl.offset_top = 40; sub_lbl.offset_bottom = 66
			sub_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
			sub_lbl.add_theme_font_size_override("font_size", 13)
			sub_lbl.add_theme_color_override("font_color", Color(0.72, 0.82, 0.94))
			card.add_child(sub_lbl)

		if is_eq:
			var badge := Label.new()
			badge.text = "مجهّز ✓"
			badge.position = Vector2(10, 12); badge.size = Vector2(72, 26)
			badge.add_theme_font_size_override("font_size", 14)
			badge.add_theme_color_override("font_color", Color(0.42, 0.98, 0.56))
			card.add_child(badge)

		_item_cards.append({"id": item_id, "node": card, "tab": active_tab})
		y_cursor += card_h + gap

	_list_content.offset_left = 0.0
	_list_content.offset_right = 0.0
	_list_content.custom_minimum_size = Vector2(0.0, y_cursor + 16.0)
	_list_content.offset_top = 0.0
	_list_content.offset_bottom = y_cursor + 16.0
	_update_scroll_bounds()

func _update_scroll_bounds() -> void:
	if _list_clip == null or _list_content == null:
		return
	var view_h: float = maxf(240.0, _list_clip.size.y)
	var content_h: float = maxf(_list_content.custom_minimum_size.y, _list_content.size.y)
	_scroll_max = maxf(0.0, content_h - view_h)
	_scroll_y = clampf(_scroll_y, 0.0, _scroll_max)
	_list_content.offset_top = -_scroll_y
	_list_content.offset_bottom = content_h - _scroll_y

func set_ui_visible(flag: bool) -> void:
	if _ui_layer != null:
		_ui_layer.visible = flag

func set_active(flag: bool) -> void:
	active = flag
	if _stage != null:
		_stage.visible = flag
	if _ui_layer != null:
		_ui_layer.visible = flag
	if flag:
		if camera != null:
			camera.current = true
		open_vault(false)
		_idle_t = 0.0
		_inspect_t = 0.0
		if profile != null and hero != null:
			hero.apply_outfit(profile.outfit_id)
			hero.equip_weapon(profile.lobby_weapon_id)
		refresh_all_ui()
		apply_audio_settings()
		if _music != null and _music.stream != null and not _music.playing:
			_music.play()
	else:
		_drag_finger = -1
		_drag_mode = ""
		_pressed_btn = {}
		if _music != null and _music.playing:
			_music.stop()

func open_vault(flag: bool) -> void:
	vault_open = flag
	if _main_ui != null:
		_main_ui.visible = not flag
	if _vault_ui != null:
		_vault_ui.visible = flag
	if flag:
		# Smooth camera glide so ENTIRE 3D Hero frames head-to-toe on the LEFT while Full-Height Vault sits on the RIGHT!
		_cam_pos_target = Vector3(1.18, 1.34, 4.35)
		_cam_look_target = Vector3(1.12, 1.12, 0.85)
		_sync_tab_styles()
		_rebuild_vault_list()
	else:
		_cam_pos_target = Vector3(0.0, 1.82, 5.95)
		_cam_look_target = Vector3(0.0, 1.48, -0.80)
		if hero != null and hero.is_emoting() and not bool(GameData.get_emote(hero.active_emote_id)["loop"]):
			hero.stop_emote()

func select_vault_tab(tab_name: String) -> void:
	if tab_name not in ["outfits", "weapons", "emotes"]:
		return
	active_tab = tab_name
	_sync_tab_styles()
	_rebuild_vault_list()

func equip_outfit(outfit_id: String) -> void:
	var o: Dictionary = GameData.get_outfit(outfit_id)
	var oid: String = str(o["id"])
	if profile != null:
		profile.outfit_id = oid
		profile.save_profile()
	if hero != null:
		hero.apply_outfit(oid)
	if game != null and game.player != null:
		game.player.apply_outfit(oid)
	refresh_all_ui()
	if vault_open and active_tab == "outfits":
		_rebuild_vault_list()
	show_toast("تم تجهيز بدلة: %s" % str(o["name"]))

func equip_weapon(weapon_id: String) -> void:
	var w: Dictionary = GameData.get_weapon(weapon_id)
	var wid: String = str(w["id"])
	if profile != null:
		profile.lobby_weapon_id = wid
		profile.save_profile()
	if hero != null:
		hero.stop_emote()
		hero.equip_weapon(wid)
	_idle_t = 0.0
	_inspect_t = 0.0
	refresh_all_ui()
	if vault_open and active_tab == "weapons":
		_rebuild_vault_list()
	show_toast("تم تجهيز السلاح: %s" % str(w["name"]))

func trigger_emote(emote_id: String) -> void:
	var e: Dictionary = GameData.get_emote(emote_id)
	var eid: String = str(e["id"])
	if profile != null:
		profile.emote_id = eid
		profile.save_profile()
	if hero != null:
		hero.play_emote(eid)
	_idle_t = 0.0
	_inspect_t = 0.0
	if vault_open and active_tab == "emotes":
		_rebuild_vault_list()
	show_toast("رقصة: %s" % str(e["name"]))

func rotate_hero(delta_rad: float) -> void:
	_hero_target_yaw += delta_rad
	if absf(delta_rad) > 0.004:
		_idle_t = 0.0
		_inspect_t = 0.0

func _hit_test_btn(pos: Vector2) -> Dictionary:
	for i in range(_btns.size() - 1, -1, -1):
		var b: Dictionary = _btns[i]
		var nd: Control = b["node"]
		if not is_instance_valid(nd) or not nd.is_visible_in_tree():
			continue
		if nd.get_global_rect().has_point(pos):
			return b
	return {}

func _is_point_in_vault_list(pos: Vector2) -> bool:
	return vault_open and _list_clip != null and _list_clip.is_visible_in_tree() and _list_clip.get_global_rect().has_point(pos)

func _is_point_in_vault_chrome(pos: Vector2) -> bool:
	if not vault_open:
		return false
	if _vault_panel != null and _vault_panel.is_visible_in_tree() and _vault_panel.get_global_rect().has_point(pos):
		return true
	if _tab_strip != null and _tab_strip.is_visible_in_tree() and _tab_strip.get_global_rect().has_point(pos):
		return true
	return false

func _tap_item_at(pos: Vector2) -> void:
	if not _is_point_in_vault_list(pos):
		return
	for entry in _item_cards:
		var card: Control = entry["node"]
		if is_instance_valid(card) and card.is_visible_in_tree() and card.get_global_rect().has_point(pos):
			_play_click()
			var tab: String = str(entry["tab"])
			var item_id: String = str(entry["id"])
			if tab == "outfits":
				equip_outfit(item_id)
			elif tab == "weapons":
				equip_weapon(item_id)
			elif tab == "emotes":
				trigger_emote(item_id)
			return

func _begin_pointer(idx: int, pos: Vector2) -> void:
	if _drag_finger != -1:
		return
	var btn: Dictionary = _hit_test_btn(pos)
	if not btn.is_empty():
		_drag_finger = idx
		_drag_mode = "btn"
		_pressed_btn = btn
		if not _tab_btns.values().has(btn):
			(btn["node"] as Panel).add_theme_stylebox_override("panel", btn["sb_press"])
		return
	_drag_finger = idx
	_drag_last_pos = pos
	_drag_total_dist = 0.0
	if _is_point_in_vault_list(pos):
		_drag_mode = "scroll"
	elif not _is_point_in_vault_chrome(pos):
		_drag_mode = "rotate"
	else:
		_drag_mode = "none"

func _move_pointer(idx: int, pos: Vector2) -> void:
	if idx != _drag_finger:
		return
	var rel: Vector2 = pos - _drag_last_pos
	_drag_last_pos = pos
	_drag_total_dist += rel.length()
	if _drag_mode == "rotate":
		rotate_hero(rel.x * 0.0115)
	elif _drag_mode == "scroll":
		_scroll_y -= rel.y
		_update_scroll_bounds()

func _end_pointer(idx: int, pos: Vector2) -> void:
	if idx != _drag_finger:
		return
	if _drag_mode == "btn" and not _pressed_btn.is_empty():
		var nd: Panel = _pressed_btn["node"]
		if is_instance_valid(nd) and not _tab_btns.values().has(_pressed_btn):
			nd.add_theme_stylebox_override("panel", _pressed_btn["sb_idle"])
		if is_instance_valid(nd) and nd.is_visible_in_tree() and nd.get_global_rect().has_point(pos):
			var cb: Callable = _pressed_btn["on_tap"]
			if cb.is_valid():
				cb.call()
	elif _drag_mode == "scroll" and _drag_total_dist < 18.0:
		_tap_item_at(pos)
	_drag_finger = -1
	_drag_mode = ""
	_pressed_btn = {}

func _input(event: InputEvent) -> void:
	if not active:
		return
	if game != null and game.modals != null and game.modals.is_open():
		return
	if event is InputEventScreenTouch:
		var ev := event as InputEventScreenTouch
		if ev.pressed:
			_begin_pointer(ev.index, ev.position)
		else:
			_end_pointer(ev.index, ev.position)
	elif event is InputEventScreenDrag:
		var dg := event as InputEventScreenDrag
		_move_pointer(dg.index, dg.position)
	elif event is InputEventMouseButton:
		var mb := event as InputEventMouseButton
		if mb.button_index == MOUSE_BUTTON_LEFT:
			if mb.pressed:
				_begin_pointer(-99, mb.position)
			else:
				_end_pointer(-99, mb.position)
		elif mb.button_index == MOUSE_BUTTON_WHEEL_DOWN and mb.pressed and _is_point_in_vault_list(mb.position):
			_scroll_y += 44.0
			_update_scroll_bounds()
		elif mb.button_index == MOUSE_BUTTON_WHEEL_UP and mb.pressed and _is_point_in_vault_list(mb.position):
			_scroll_y -= 44.0
			_update_scroll_bounds()
	elif event is InputEventMouseMotion and _drag_finger == -99:
		_move_pointer(-99, (event as InputEventMouseMotion).position)

func _apply_camera_look() -> void:
	if camera == null or not camera.is_inside_tree():
		return
	var target_global: Vector3 = _stage.to_global(_cam_look_cur)
	if camera.global_position.distance_squared_to(target_global) > 0.0001:
		camera.look_at(target_global, Vector3.UP)

func _process(delta: float) -> void:
	if _toast_t > 0.0:
		_toast_t -= delta
		if _toast_t <= 0.0 and _lbl_toast != null:
			_lbl_toast.visible = false

	if not active:
		return

	_time += delta

	var cam_k: float = minf(1.0, delta * 7.5)
	_cam_pos_cur = _cam_pos_cur.lerp(_cam_pos_target, cam_k)
	_cam_look_cur = _cam_look_cur.lerp(_cam_look_target, cam_k)
	camera.position = _cam_pos_cur
	_apply_camera_look()

	_hero_yaw = lerpf(_hero_yaw, _hero_target_yaw, minf(1.0, delta * 10.0))
	hero.rotation.y = _hero_yaw

	# 10-Second Idle Weapon Inspection Timer
	var inspect_u: float = 0.0
	if hero.is_emoting():
		_idle_t = 0.0
		_inspect_t = 0.0
	elif _inspect_t > 0.0:
		_inspect_t += delta
		inspect_u = clampf(_inspect_t / _inspect_dur, 0.0, 1.0)
		if _inspect_t >= _inspect_dur:
			_inspect_t = 0.0
			_idle_t = 0.0
	else:
		_idle_t += delta
		if _idle_t >= 10.0:
			_idle_t = 0.0
			_inspect_t = 0.001
			_inspect_style = (_inspect_style + 1) % 3

	hero.update_full_body(delta, 0.0, true, false, 0.0, 0.0, 0.0, false, 0.0, inspect_u, _inspect_style, 0.0)

	# Campfire flicker, embers, tree bulbs, star & festive snow sparkles
	if _fire_light != null:
		_fire_light.light_energy = 2.4 + sin(_time * 13.0) * 0.45 + cos(_time * 21.0) * 0.25
	if _tree_light != null:
		_tree_light.light_energy = 2.3 + sin(_time * 3.1) * 0.35
	if _flame != null:
		_flame.scale = Vector3(1.0 + sin(_time * 11.0) * 0.14, 1.0 + cos(_time * 15.0) * 0.20, 1.0 + sin(_time * 9.0) * 0.14)
	if _tree_star != null:
		_tree_star.rotation.y = _time * 1.15
		var ss: float = 0.94 + 0.12 * sin(_time * 4.2)
		_tree_star.scale = Vector3(ss, ss, ss)
	for b in _tree_bulbs:
		var pulse: float = 0.72 + 0.48 * (0.5 + 0.5 * sin(_time * float(b["speed"]) + float(b["phase"])))
		(b["node"] as MeshInstance3D).scale = Vector3(pulse, pulse, pulse)
	for em in _embers:
		var nd: MeshInstance3D = em["node"]
		nd.position.y += float(em["vy"]) * delta
		nd.position.x += sin(_time * 1.9 + float(em["ph"])) * 0.16 * delta
		if nd.position.y > 2.6:
			nd.position = Vector3(3.75 + sin(_time + float(em["ph"])) * 0.35, 0.16, 0.55 + cos(_time + float(em["ph"])) * 0.35)
	for sp in _sparkles:
		var nd: MeshInstance3D = sp["node"]
		nd.position.y -= float(sp["vy"]) * delta
		nd.position.x += sin(_time * 0.9 + float(sp["ph"])) * 0.12 * delta
		if nd.position.y < 0.15:
			nd.position.y = 4.9

	_update_window_zombies(delta)
