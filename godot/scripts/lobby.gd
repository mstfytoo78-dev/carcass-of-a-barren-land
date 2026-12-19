extends Node3D
class_name LobbyManager

# PUBG-Style Interactive 3D Lobby Stage + Full-Height Right-Side Vault (Outfits / Weapons / Dances)
# Isolated at Z = +420m from the combat arena with studio lighting, circular pedestal, campfire + embers,
# wall weapon rack (real GLBs), moonlit barred window with animated passing/waving zombies, lobby music,
# 360-degree drag-to-rotate hero, 10s idle weapon inspection, and custom multi-touch UI (ZERO focus marks!).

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
var _flame: MeshInstance3D
var _embers: Array[Dictionary] = []
var _window_zombies: Array[Dictionary] = []
var _music: AudioStreamPlayer

# Camera smooth glide
var _cam_pos_cur: Vector3 = Vector3(0.0, 1.44, 4.35)
var _cam_look_cur: Vector3 = Vector3(0.0, 1.06, 0.0)
var _cam_pos_target: Vector3 = Vector3(0.0, 1.44, 4.35)
var _cam_look_target: Vector3 = Vector3(0.0, 1.06, 0.0)

# Hero rotation & 10-second idle weapon inspect
var _hero_yaw: float = PI
var _hero_target_yaw: float = PI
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
var _lbl_prof_meta: Label
var _lbl_prof_avatar: Label
var _lbl_hero_wep: Label
var _lbl_toast: Label
var _toast_t: float = 0.0

# Custom touch registry (works natively with emulate_mouse_from_touch=false!)
var _btns: Array[Dictionary] = []
var _tab_btns: Dictionary = {}
var _item_cards: Array[Dictionary] = []
var _scroll_y: float = 0.0
var _scroll_max: float = 0.0

# Active gesture tracking
var _drag_finger: int = -1
var _drag_mode: String = "" # "rotate" | "scroll" | "btn"
var _drag_start_pos: Vector2 = Vector2.ZERO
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
	_refresh_profile_labels()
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

func _add_cyl(parent: Node3D, r_top: float, r_bot: float, h: float, pos: Vector3, mat: Material, rot_deg: Vector3 = Vector3.ZERO, segs: int = 24, shadows: bool = true) -> MeshInstance3D:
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

func _build_3d_stage() -> void:
	_stage = Node3D.new()
	_stage.name = "LobbyStage3D"
	_stage.position = STAGE_ORIGIN
	add_child(_stage)

	# 3-Point Tactical Studio Lighting + Campfire Glow
	var key := OmniLight3D.new()
	key.position = Vector3(2.4, 3.6, 3.8)
	key.light_color = Color(1.0, 0.94, 0.86)
	key.light_energy = 2.6
	key.omni_range = 18.0
	_stage.add_child(key)

	var fill := OmniLight3D.new()
	fill.position = Vector3(-2.6, 2.2, 3.6)
	fill.light_color = Color(0.76, 0.88, 1.0)
	fill.light_energy = 1.45
	fill.omni_range = 16.0
	_stage.add_child(fill)

	var rim := OmniLight3D.new()
	rim.position = Vector3(-2.8, 3.2, -2.5)
	rim.light_color = Color(0.28, 0.62, 1.0)
	rim.light_energy = 2.1
	rim.omni_range = 14.0
	_stage.add_child(rim)

	_fire_light = OmniLight3D.new()
	_fire_light.position = Vector3(2.85, 0.95, 0.45)
	_fire_light.light_color = Color(1.0, 0.48, 0.16)
	_fire_light.light_energy = 2.4
	_fire_light.omni_range = 10.5
	_stage.add_child(_fire_light)

	# Dark enclosed tactical bunker floor & side enclosure so combat world never bleeds in
	var mat_floor := _mk_mat(Color(0.11, 0.14, 0.13), 0.94, 0.05)
	var mat_wall := _mk_mat(Color(0.13, 0.16, 0.19), 0.88, 0.12)
	var mat_ped := _mk_mat(Color(0.22, 0.24, 0.27), 0.72, 0.28)
	var mat_orange := _mk_mat(Color(0.96, 0.48, 0.12), 0.3, 0.0, true)
	var mat_cyan := _mk_mat(Color(0.22, 0.75, 0.98), 0.3, 0.0, true)

	_add_cyl(_stage, 12.5, 13.0, 0.4, Vector3(0.0, -0.2, 0.0), mat_floor, Vector3.ZERO, 32, false)
	# Side & rear dark concrete bunker backdrop
	_add_box(_stage, Vector3(16.0, 7.5, 0.4), Vector3(-6.2, 3.5, -4.4), mat_wall, Vector3.ZERO, false) # rear left wall
	_add_box(_stage, Vector3(16.0, 7.5, 0.4), Vector3(6.2, 3.5, -4.4), mat_wall, Vector3.ZERO, false) # rear right wall
	_add_box(_stage, Vector3(4.0, 2.2, 0.4), Vector3(0.0, 5.1, -4.4), mat_wall, Vector3.ZERO, false) # above window
	_add_box(_stage, Vector3(4.0, 1.15, 0.4), Vector3(0.0, 0.55, -4.4), mat_wall, Vector3.ZERO, false) # below window
	_add_box(_stage, Vector3(0.4, 7.5, 14.0), Vector3(-7.5, 3.5, 1.5), mat_wall, Vector3.ZERO, false) # left side wall
	_add_box(_stage, Vector3(0.4, 7.5, 14.0), Vector3(7.5, 3.5, 1.5), mat_wall, Vector3.ZERO, false) # right side wall
	_add_box(_stage, Vector3(16.0, 0.4, 14.0), Vector3(0.0, 6.8, 1.5), mat_wall, Vector3.ZERO, false) # ceiling

	# Circular Raised Tactical Pedestal + Glowing Orange & Cyan Rings
	_add_cyl(_stage, 2.45, 2.75, 0.22, Vector3(0.0, 0.11, 0.0), mat_ped, Vector3.ZERO, 36, false)
	var outer_ring := MeshInstance3D.new()
	var tm1 := TorusMesh.new()
	tm1.inner_radius = 2.42
	tm1.outer_radius = 2.50
	tm1.rings = 40
	tm1.ring_segments = 8
	outer_ring.mesh = tm1
	outer_ring.material_override = mat_orange
	outer_ring.position = Vector3(0.0, 0.225, 0.0)
	_stage.add_child(outer_ring)

	var inner_ring := MeshInstance3D.new()
	var tm2 := TorusMesh.new()
	tm2.inner_radius = 1.48
	tm2.outer_radius = 1.52
	tm2.rings = 32
	tm2.ring_segments = 8
	inner_ring.mesh = tm2
	inner_ring.material_override = mat_cyan
	inner_ring.position = Vector3(0.0, 0.223, 0.0)
	_stage.add_child(inner_ring)

	# Left Flanking Military Supply Crates
	var mat_c1 := _mk_mat(Color(0.24, 0.34, 0.22), 0.85)
	var mat_c2 := _mk_mat(Color(0.42, 0.30, 0.19), 0.90)
	var mat_c3 := _mk_mat(Color(0.62, 0.16, 0.14), 0.78)
	_add_box(_stage, Vector3(0.90, 0.68, 0.68), Vector3(-3.15, 0.34, -0.55), mat_c1, Vector3(0, 24, 0))
	_add_box(_stage, Vector3(0.70, 0.58, 0.58), Vector3(-2.85, 0.29, -1.55), mat_c2, Vector3(0, -18, 0))
	_add_box(_stage, Vector3(0.62, 0.44, 0.50), Vector3(-3.15, 0.90, -0.55), mat_c3, Vector3(0, 10, 0))

	# Right Flanking Flickering Campfire & Floating Embers
	var fire_pos := Vector3(2.85, 0.0, 0.45)
	var mat_stone := _mk_mat(Color(0.36, 0.35, 0.33), 0.95)
	for i in range(8):
		var a: float = (float(i) / 8.0) * TAU
		_add_box(_stage, Vector3(0.18, 0.14, 0.16), fire_pos + Vector3(cos(a) * 0.34, 0.07, sin(a) * 0.34), mat_stone, Vector3(0, rad_to_deg(a), 0))
	_flame = _add_cyl(_stage, 0.01, 0.20, 0.48, fire_pos + Vector3(0.0, 0.26, 0.0), _mk_mat(Color(1.0, 0.56, 0.14), 0.2, 0.0, true), Vector3.ZERO, 7, false)

	var mat_ember := _mk_mat(Color(1.0, 0.72, 0.26), 0.2, 0.0, true)
	var rng := RandomNumberGenerator.new()
	rng.seed = 2027
	for i in range(14):
		var em := _add_box(_stage, Vector3(0.036, 0.036, 0.036), fire_pos + Vector3(rng.randf_range(-0.45, 0.45), rng.randf_range(0.2, 2.4), rng.randf_range(-0.45, 0.45)), mat_ember, Vector3.ZERO, false)
		_embers.append({"node": em, "vy": rng.randf_range(0.30, 0.65), "ph": rng.randf_range(0.0, TAU)})

	# Rear Tactical Wall Weapon Rack (Real GLB Weapons!) & Moonlit Zombie Window
	_build_wall_weapon_rack()
	_build_zombie_window()

	# Hero CharacterRig on center of pedestal facing +Z (toward Lobby Camera!)
	hero = CharacterRig.new()
	hero.name = "LobbyHero"
	hero.position = Vector3(0.0, 0.22, 0.0)
	hero.rotation.y = PI
	_stage.add_child(hero)
	hero.setup_full_body(profile.outfit_id if profile != null else "ranger", true)
	hero.equip_weapon(profile.lobby_weapon_id if profile != null else "m4")

	# Lobby Showcase Camera
	camera = Camera3D.new()
	camera.name = "LobbyCamera"
	camera.fov = 44.0
	camera.far = 120.0
	camera.position = _cam_pos_cur
	_stage.add_child(camera)
	_apply_camera_look()

func _build_wall_weapon_rack() -> void:
	var rack := Node3D.new()
	rack.position = Vector3(3.15, 2.15, -4.12)
	_stage.add_child(rack)

	var mat_board := _mk_mat(Color(0.16, 0.19, 0.22), 0.75, 0.35)
	var mat_frame := _mk_mat(Color(0.92, 0.48, 0.12), 0.45, 0.25)
	_add_box(rack, Vector3(2.85, 2.05, 0.08), Vector3.ZERO, mat_board, Vector3.ZERO, false)
	_add_box(rack, Vector3(2.92, 0.06, 0.10), Vector3(0.0, 1.04, 0.01), mat_frame, Vector3.ZERO, false)
	_add_box(rack, Vector3(2.92, 0.06, 0.10), Vector3(0.0, -1.04, 0.01), mat_frame, Vector3.ZERO, false)

	var items: Array[Dictionary] = [
		{"id": "m4",      "pos": Vector3(-0.35,  0.65, 0.14), "rot": Vector3(0.0, 90.0, 0.0), "sc": 1.05},
		{"id": "sniper",  "pos": Vector3(-0.35,  0.18, 0.14), "rot": Vector3(0.0, 90.0, 0.0), "sc": 0.92},
		{"id": "rifle",   "pos": Vector3(-0.35, -0.32, 0.14), "rot": Vector3(0.0, 90.0, 0.0), "sc": 1.02},
		{"id": "m60",     "pos": Vector3(-0.35, -0.78, 0.14), "rot": Vector3(0.0, 90.0, 0.0), "sc": 0.85},
		{"id": "pistol",  "pos": Vector3( 0.92,  0.62, 0.14), "rot": Vector3(0.0, 90.0, 0.0), "sc": 1.15},
		{"id": "machete", "pos": Vector3( 0.92,  0.00, 0.14), "rot": Vector3(0.0,  0.0, -20.0), "sc": 1.05},
		{"id": "axe",     "pos": Vector3( 0.92, -0.66, 0.14), "rot": Vector3(0.0,  0.0, -20.0), "sc": 0.96},
	]
	for it in items:
		var wm: Node3D = WeaponFactory.create_weapon_visual(str(it["id"]), false)
		wm.position = it["pos"] as Vector3
		wm.rotation_degrees = it["rot"] as Vector3
		var sc: float = float(it["sc"])
		wm.scale = Vector3(sc, sc, sc)
		rack.add_child(wm)

func _build_zombie_window() -> void:
	var win := Node3D.new()
	win.position = Vector3(0.0, 2.35, -4.35)
	_stage.add_child(win)

	var mat_frame := _mk_mat(Color(0.15, 0.20, 0.25), 0.55, 0.55)
	var mat_bar := _mk_mat(Color(0.10, 0.12, 0.16), 0.42, 0.78)
	var mat_night := _mk_mat(Color(0.05, 0.11, 0.18), 0.95, 0.0, true)
	var mat_moon := _mk_mat(Color(0.82, 0.92, 1.0), 0.2, 0.0, true)
	var mat_glass := _mk_mat(Color(0.48, 0.82, 0.98), 0.2, 0.0, true, 0.10)

	# Window frame & steel security bars
	_add_box(win, Vector3(3.80, 0.16, 0.52), Vector3(0.0, 1.12, 0.0), mat_frame, Vector3.ZERO, false)
	_add_box(win, Vector3(3.80, 0.18, 0.56), Vector3(0.0, -1.12, 0.0), mat_frame, Vector3.ZERO, false)
	_add_box(win, Vector3(0.16, 2.34, 0.52), Vector3(-1.82, 0.0, 0.0), mat_frame, Vector3.ZERO, false)
	_add_box(win, Vector3(0.16, 2.34, 0.52), Vector3(1.82, 0.0, 0.0), mat_frame, Vector3.ZERO, false)

	for i in range(6):
		var bx: float = -1.25 + float(i) * 0.50
		_add_cyl(win, 0.022, 0.022, 2.16, Vector3(bx, 0.0, 0.04), mat_bar, Vector3.ZERO, 8, false)
	_add_box(win, Vector3(3.56, 0.05, 0.06), Vector3(0.0, 0.06, 0.05), mat_bar, Vector3.ZERO, false)
	_add_box(win, Vector3(3.54, 2.12, 0.02), Vector3(0.0, 0.0, 0.10), mat_glass, Vector3.ZERO, false)

	# Moonlit exterior night backdrop behind bars
	_add_box(win, Vector3(7.6, 4.4, 0.10), Vector3(0.0, 0.1, -1.85), mat_night, Vector3.ZERO, false)
	_add_cyl(win, 0.42, 0.42, 0.04, Vector3(0.95, 0.58, -1.72), mat_moon, Vector3(90, 0, 0), 18, false)
	_add_box(win, Vector3(7.6, 0.22, 2.2), Vector3(0.0, -1.48, -0.95), _mk_mat(Color(0.09, 0.14, 0.18)), Vector3.ZERO, false)

	# 2 Animated Silhouetted Zombies outside the window!
	var z_waver: Dictionary = _mk_window_zombie(win, Color.html("#5b7a52"), Color.html("#3b2f2a"), 1.02)
	var z_runner: Dictionary = _mk_window_zombie(win, Color.html("#4c6848"), Color.html("#26323d"), 0.96)
	_window_zombies = [
		{"rig": z_waver, "role": "waver", "cycle": 0.0, "period": 11.0},
		{"rig": z_runner, "role": "runner", "cycle": 3.5, "period": 8.5},
	]

func _mk_window_zombie(parent: Node3D, skin_col: Color, shirt_col: Color, sc: float) -> Dictionary:
	var root := Node3D.new()
	root.scale = Vector3(sc, sc, sc)
	parent.add_child(root)

	var m_skin := _mk_mat(skin_col, 0.85, 0.0, true)
	var m_shirt := _mk_mat(shirt_col, 0.90, 0.0, true)
	var m_pants := _mk_mat(Color.html("#1e252e"), 0.92, 0.0, true)
	var m_eye := _mk_mat(Color(0.96, 0.24, 0.22), 0.2, 0.0, true)

	var torso := Node3D.new()
	torso.position = Vector3(0.0, 0.88, 0.0)
	root.add_child(torso)
	_add_box(torso, Vector3(0.42, 0.56, 0.24), Vector3(0.0, 0.28, 0.0), m_shirt, Vector3.ZERO, false)

	var head := Node3D.new()
	head.position = Vector3(0.0, 0.60, 0.0)
	torso.add_child(head)
	_add_box(head, Vector3(0.27, 0.28, 0.27), Vector3(0.0, 0.14, 0.0), m_skin, Vector3.ZERO, false)
	_add_box(head, Vector3(0.055, 0.032, 0.03), Vector3(-0.06, 0.16, 0.135), m_eye, Vector3.ZERO, false)
	_add_box(head, Vector3(0.055, 0.032, 0.03), Vector3(0.06, 0.16, 0.135), m_eye, Vector3.ZERO, false)

	var arm_l := Node3D.new()
	arm_l.position = Vector3(-0.27, 0.50, 0.0)
	_add_box(arm_l, Vector3(0.12, 0.52, 0.12), Vector3(0.0, -0.24, 0.0), m_skin, Vector3.ZERO, false)
	torso.add_child(arm_l)

	var arm_r := Node3D.new()
	arm_r.position = Vector3(0.27, 0.50, 0.0)
	_add_box(arm_r, Vector3(0.12, 0.52, 0.12), Vector3(0.0, -0.24, 0.0), m_skin, Vector3.ZERO, false)
	torso.add_child(arm_r)

	var leg_l := Node3D.new()
	leg_l.position = Vector3(-0.12, 0.88, 0.0)
	_add_box(leg_l, Vector3(0.15, 0.86, 0.16), Vector3(0.0, -0.43, 0.0), m_pants, Vector3.ZERO, false)
	root.add_child(leg_l)

	var leg_r := Node3D.new()
	leg_r.position = Vector3(0.12, 0.88, 0.0)
	_add_box(leg_r, Vector3(0.15, 0.86, 0.16), Vector3(0.0, -0.43, 0.0), m_pants, Vector3.ZERO, false)
	root.add_child(leg_r)

	return {"root": root, "torso": torso, "head": head, "arm_l": arm_l, "arm_r": arm_r, "leg_l": leg_l, "leg_r": leg_r}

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
				zroot.position = Vector3(-2.95 + u * 2.95, -1.36 + absf(sin(t * 9.5)) * 0.06, -0.58)
				zroot.rotation.y = PI * 0.5
				var sw: float = sin(t * 9.5)
				leg_l.rotation.x = sw * 0.72
				leg_r.rotation.x = -sw * 0.72
				arm_l.rotation = Vector3(-1.1 + sw * 0.35, 0.0, 0.0)
				arm_r.rotation = Vector3(-1.1 - sw * 0.35, 0.0, 0.0)
				torso.rotation = Vector3(0.16, 0.0, 0.0)
				head.rotation = Vector3.ZERO
			elif t < 6.4:
				var wt: float = t - 2.6
				zroot.visible = true
				zroot.position = Vector3(0.0, -1.36 + sin(wt * 4.5) * 0.03, -0.46)
				zroot.rotation.y = sin(wt * 2.2) * 0.14
				leg_l.rotation.x = 0.08
				leg_r.rotation.x = -0.08
				torso.rotation = Vector3(0.10, sin(wt * 3.0) * 0.08, 0.0)
				head.rotation = Vector3(-0.08 + sin(wt * 5.0) * 0.08, sin(wt * 2.4) * 0.22, sin(wt * 3.8) * 0.16)
				arm_r.rotation = Vector3(-2.45, 0.0, 0.35 + sin(wt * 9.5) * 0.42)
				arm_l.rotation = Vector3(-1.45 + sin(wt * 7.5) * 0.32, 0.0, -0.15)
			elif t < 9.0:
				var u: float = (t - 6.4) / 2.6
				zroot.visible = true
				zroot.position = Vector3(u * 3.05, -1.36 + absf(sin(t * 10.5)) * 0.07, -0.58)
				zroot.rotation.y = PI * 0.5
				var sw: float = sin(t * 10.5)
				leg_l.rotation.x = sw * 0.80
				leg_r.rotation.x = -sw * 0.80
				arm_l.rotation = Vector3(-1.2 + sw * 0.4, 0.0, 0.0)
				arm_r.rotation = Vector3(-1.2 - sw * 0.4, 0.0, 0.0)
				torso.rotation = Vector3(0.22, 0.0, 0.0)
				head.rotation = Vector3.ZERO
			else:
				zroot.visible = false
		else:
			if t < 3.1:
				var u: float = t / 3.1
				zroot.visible = true
				zroot.position = Vector3(3.25 - u * 6.50, -1.36 + absf(sin(t * 13.5)) * 0.08, -1.18)
				zroot.rotation.y = -PI * 0.5
				var sw: float = sin(t * 13.5)
				leg_l.rotation.x = sw * 0.88
				leg_r.rotation.x = -sw * 0.88
				arm_l.rotation = Vector3(-1.35 + sw * 0.5, 0.0, 0.0)
				arm_r.rotation = Vector3(-1.35 - sw * 0.5, 0.0, 0.0)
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

func _mk_style(bg: Color, border_col: Color, radius: int = 16, border_w: int = 2) -> StyleBoxFlat:
	var sb := StyleBoxFlat.new()
	sb.bg_color = bg
	sb.border_color = border_col
	sb.set_border_width_all(border_w)
	sb.set_corner_radius_all(radius)
	return sb

func _add_btn(parent: Control, id: String, text: String, anchors: Array, offsets: Array, bg: Color, border: Color, font_sz: int, on_tap: Callable, radius: int = 18) -> Dictionary:
	var pnl := Panel.new()
	pnl.name = "LBtn_" + id
	pnl.anchor_left = float(anchors[0])
	pnl.anchor_top = float(anchors[1])
	pnl.anchor_right = float(anchors[2])
	pnl.anchor_bottom = float(anchors[3])
	pnl.offset_left = float(offsets[0])
	pnl.offset_top = float(offsets[1])
	pnl.offset_right = float(offsets[2])
	pnl.offset_bottom = float(offsets[3])
	pnl.mouse_filter = Control.MOUSE_FILTER_IGNORE
	pnl.focus_mode = Control.FOCUS_NONE
	var sb_idle := _mk_style(bg, border, radius, 2)
	var sb_press := _mk_style(bg.lightened(0.22), Color(1.0, 0.88, 0.35), radius, 3)
	pnl.add_theme_stylebox_override("panel", sb_idle)
	parent.add_child(pnl)

	var lbl := Label.new()
	lbl.text = text
	lbl.set_anchors_preset(Control.PRESET_FULL_RECT)
	lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	lbl.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	lbl.add_theme_font_size_override("font_size", font_sz)
	lbl.add_theme_color_override("font_color", Color.WHITE)
	lbl.mouse_filter = Control.MOUSE_FILTER_IGNORE
	pnl.add_child(lbl)

	var entry: Dictionary = {
		"id": id,
		"node": pnl,
		"label": lbl,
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
	sf.font_names = PackedStringArray(["Noto Sans Arabic", "Noto Naskh Arabic", "Droid Sans Arabic", "Noto Color Emoji", "Roboto", "sans-serif"])
	sf.multichannel_signed_distance_field = false
	_theme.default_font = sf
	_theme.default_font_size = 19

	_sb_tab_idle = _mk_style(Color(0.08, 0.11, 0.17, 0.90), Color(0.45, 0.55, 0.68, 0.38), 14, 2)
	_sb_tab_active = _mk_style(Color(0.88, 0.44, 0.10, 0.96), Color(1.0, 0.88, 0.38, 1.0), 14, 3)
	_sb_item_idle = _mk_style(Color(0.09, 0.13, 0.19, 0.88), Color(0.42, 0.52, 0.66, 0.36), 14, 2)
	_sb_item_active = _mk_style(Color(0.24, 0.16, 0.08, 0.95), Color(0.98, 0.64, 0.16, 1.0), 14, 3)

	_root = Control.new()
	_root.set_anchors_preset(Control.PRESET_FULL_RECT)
	_root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_root.focus_mode = Control.FOCUS_NONE
	_root.theme = _theme
	_ui_layer.add_child(_root)

	# === MAIN LOBBY OVERLAY ===
	_main_ui = Control.new()
	_main_ui.set_anchors_preset(Control.PRESET_FULL_RECT)
	_main_ui.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_root.add_child(_main_ui)

	# Top-Left Profile Card (Avatar + Name + ID + Outfit)
	var prof_btn := _add_btn(_main_ui, "profile", "", [0.0, 0.0, 0.0, 0.0], [22, 18, 290, 96],
		Color(0.06, 0.09, 0.15, 0.84), Color(0.96, 0.56, 0.14, 0.72), 18,
		func():
			if profile != null:
				profile.cycle_avatar()
				_refresh_profile_labels()
				_play_click()
				show_toast("✨ تم تغيير الصورة الرمزية إلى %s" % profile.avatar), 16)
	var prof_pnl: Panel = prof_btn["node"]

	var av_bg := Panel.new()
	av_bg.position = Vector2(10, 10)
	av_bg.size = Vector2(58, 58)
	av_bg.mouse_filter = Control.MOUSE_FILTER_IGNORE
	av_bg.add_theme_stylebox_override("panel", _mk_style(Color(0.14, 0.20, 0.30, 0.95), Color(1.0, 0.76, 0.24, 0.85), 14, 2))
	prof_pnl.add_child(av_bg)

	_lbl_prof_avatar = Label.new()
	_lbl_prof_avatar.set_anchors_preset(Control.PRESET_FULL_RECT)
	_lbl_prof_avatar.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_lbl_prof_avatar.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	_lbl_prof_avatar.add_theme_font_size_override("font_size", 30)
	_lbl_prof_avatar.mouse_filter = Control.MOUSE_FILTER_IGNORE
	av_bg.add_child(_lbl_prof_avatar)

	_lbl_prof_name = Label.new()
	_lbl_prof_name.position = Vector2(80, 10)
	_lbl_prof_name.size = Vector2(178, 30)
	_lbl_prof_name.add_theme_font_size_override("font_size", 20)
	_lbl_prof_name.add_theme_color_override("font_color", Color(1.0, 0.97, 0.90))
	_lbl_prof_name.mouse_filter = Control.MOUSE_FILTER_IGNORE
	prof_pnl.add_child(_lbl_prof_name)

	_lbl_prof_meta = Label.new()
	_lbl_prof_meta.position = Vector2(80, 42)
	_lbl_prof_meta.size = Vector2(180, 26)
	_lbl_prof_meta.add_theme_font_size_override("font_size", 14)
	_lbl_prof_meta.add_theme_color_override("font_color", Color(0.68, 0.82, 0.96))
	_lbl_prof_meta.mouse_filter = Control.MOUSE_FILTER_IGNORE
	prof_pnl.add_child(_lbl_prof_meta)

	# Top-Center Title Badge
	var title_bar := Panel.new()
	title_bar.anchor_left = 0.5; title_bar.anchor_right = 0.5; title_bar.anchor_top = 0.0; title_bar.anchor_bottom = 0.0
	title_bar.offset_left = -185; title_bar.offset_right = 185; title_bar.offset_top = 16; title_bar.offset_bottom = 74
	title_bar.mouse_filter = Control.MOUSE_FILTER_IGNORE
	title_bar.add_theme_stylebox_override("panel", _mk_style(Color(0.05, 0.08, 0.14, 0.78), Color(0.96, 0.52, 0.12, 0.55), 16, 2))
	_main_ui.add_child(title_bar)

	var lbl_t := Label.new()
	lbl_t.text = "🧟 ZOMBIE DAYJUR 2.0"
	lbl_t.set_anchors_preset(Control.PRESET_TOP_WIDE)
	lbl_t.offset_top = 4; lbl_t.offset_bottom = 34
	lbl_t.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	lbl_t.add_theme_font_size_override("font_size", 21)
	lbl_t.add_theme_color_override("font_color", Color(1.0, 0.95, 0.84))
	lbl_t.mouse_filter = Control.MOUSE_FILTER_IGNORE
	title_bar.add_child(lbl_t)

	var lbl_s := Label.new()
	lbl_s.text = "⚡ Godot 4 + Jolt Physics"
	lbl_s.set_anchors_preset(Control.PRESET_BOTTOM_WIDE)
	lbl_s.offset_top = -24; lbl_s.offset_bottom = -3
	lbl_s.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	lbl_s.add_theme_font_size_override("font_size", 13)
	lbl_s.add_theme_color_override("font_color", Color(1.0, 0.76, 0.25))
	lbl_s.mouse_filter = Control.MOUSE_FILTER_IGNORE
	title_bar.add_child(lbl_s)

	# Right-Side Action Buttons (Vault + Quick Emote)
	_add_btn(_main_ui, "vault_open", "🧰  الخزنة", [1.0, 0.0, 1.0, 0.0], [-194, 22, -22, 84],
		Color(0.11, 0.17, 0.27, 0.90), Color(1.0, 0.72, 0.22, 0.92), 22,
		func():
			_play_click()
			open_vault(true), 18)

	_add_btn(_main_ui, "quick_dance", "💃  رقصة", [1.0, 0.0, 1.0, 0.0], [-194, 98, -22, 154],
		Color(0.24, 0.12, 0.34, 0.88), Color(0.84, 0.52, 1.0, 0.85), 20,
		func():
			_play_click()
			var eid: String = profile.emote_id if profile != null else "hiphop"
			if hero.is_emoting():
				hero.stop_emote()
			else:
				trigger_emote(eid), 18)

	# Bottom-Center Equipped Weapon & Drag Hint Pill
	var hint_bar := Panel.new()
	hint_bar.anchor_left = 0.5; hint_bar.anchor_right = 0.5; hint_bar.anchor_top = 1.0; hint_bar.anchor_bottom = 1.0
	hint_bar.offset_left = -185; hint_bar.offset_right = 185; hint_bar.offset_top = -62; hint_bar.offset_bottom = -18
	hint_bar.mouse_filter = Control.MOUSE_FILTER_IGNORE
	hint_bar.add_theme_stylebox_override("panel", _mk_style(Color(0.05, 0.08, 0.14, 0.74), Color(0.55, 0.72, 0.92, 0.35), 14, 1))
	_main_ui.add_child(hint_bar)

	_lbl_hero_wep = Label.new()
	_lbl_hero_wep.set_anchors_preset(Control.PRESET_FULL_RECT)
	_lbl_hero_wep.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_lbl_hero_wep.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	_lbl_hero_wep.add_theme_font_size_override("font_size", 16)
	_lbl_hero_wep.add_theme_color_override("font_color", Color(0.90, 0.95, 1.0))
	_lbl_hero_wep.mouse_filter = Control.MOUSE_FILTER_IGNORE
	hint_bar.add_child(_lbl_hero_wep)

	# Bottom-Right Big Glowing PUBG START Button
	_add_btn(_main_ui, "start_match", "▶  ابدأ اللعب", [1.0, 1.0, 1.0, 1.0], [-256, -98, -24, -22],
		Color(0.92, 0.42, 0.08, 0.96), Color(1.0, 0.88, 0.38, 1.0), 27,
		func():
			_play_click()
			if game != null:
				game.start_game(), 20)

	# === FULL-HEIGHT RIGHT-SIDE VAULT MENU (100% Top-to-Bottom!) ===
	_vault_ui = Control.new()
	_vault_ui.set_anchors_preset(Control.PRESET_FULL_RECT)
	_vault_ui.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_vault_ui.visible = false
	_root.add_child(_vault_ui)

	# Far-Right Vertical Tab Strip (Full Height, anchored at right edge)
	_tab_strip = Panel.new()
	_tab_strip.anchor_left = 1.0; _tab_strip.anchor_right = 1.0; _tab_strip.anchor_top = 0.0; _tab_strip.anchor_bottom = 1.0
	_tab_strip.offset_left = -98; _tab_strip.offset_right = 0; _tab_strip.offset_top = 0; _tab_strip.offset_bottom = 0
	_tab_strip.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_tab_strip.add_theme_stylebox_override("panel", _mk_style(Color(0.04, 0.07, 0.12, 0.94), Color(0.96, 0.54, 0.14, 0.55), 0, 2))
	_vault_ui.add_child(_tab_strip)

	# Close Vault button at top of right tab strip
	_add_btn(_tab_strip, "vault_close", "✕", [0.0, 0.0, 1.0, 0.0], [10, 14, -10, 74],
		Color(0.68, 0.14, 0.14, 0.94), Color(1.0, 0.55, 0.45, 0.90), 26,
		func():
			_play_click()
			open_vault(false), 14)

	# 3 Vertical Category Tabs on the RIGHT Edge (Clothes / Weapons / Dances)
	_tab_btns["outfits"] = _add_btn(_tab_strip, "tab_outfits", "👕\nملابس", [0.0, 0.0, 1.0, 0.0], [8, 96, -8, 194],
		Color(0.08, 0.11, 0.17, 0.90), Color(0.45, 0.55, 0.68, 0.38), 18,
		func():
			_play_click()
			select_vault_tab("outfits"), 14)

	_tab_btns["weapons"] = _add_btn(_tab_strip, "tab_weapons", "🔫\nأسلحة", [0.0, 0.0, 1.0, 0.0], [8, 210, -8, 308],
		Color(0.08, 0.11, 0.17, 0.90), Color(0.45, 0.55, 0.68, 0.38), 18,
		func():
			_play_click()
			select_vault_tab("weapons"), 14)

	_tab_btns["emotes"] = _add_btn(_tab_strip, "tab_emotes", "💃\nرقصات", [0.0, 0.0, 1.0, 0.0], [8, 324, -8, 422],
		Color(0.08, 0.11, 0.17, 0.90), Color(0.45, 0.55, 0.68, 0.38), 18,
		func():
			_play_click()
			select_vault_tab("emotes"), 14)

	# Full-Height Item List Panel (Just in front / to the left of the right-edge tabs!)
	_vault_panel = Panel.new()
	_vault_panel.anchor_left = 1.0; _vault_panel.anchor_right = 1.0; _vault_panel.anchor_top = 0.0; _vault_panel.anchor_bottom = 1.0
	_vault_panel.offset_left = -430; _vault_panel.offset_right = -100; _vault_panel.offset_top = 0; _vault_panel.offset_bottom = 0
	_vault_panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_vault_panel.add_theme_stylebox_override("panel", _mk_style(Color(0.05, 0.08, 0.13, 0.90), Color(0.96, 0.54, 0.14, 0.55), 0, 2))
	_vault_ui.add_child(_vault_panel)

	# Header inside Full-Height Item List Panel
	var header := Panel.new()
	header.anchor_left = 0.0; header.anchor_right = 1.0; header.anchor_top = 0.0; header.anchor_bottom = 0.0
	header.offset_left = 10; header.offset_right = -10; header.offset_top = 10; header.offset_bottom = 78
	header.mouse_filter = Control.MOUSE_FILTER_IGNORE
	header.add_theme_stylebox_override("panel", _mk_style(Color(0.09, 0.14, 0.22, 0.92), Color(1.0, 0.72, 0.24, 0.55), 14, 2))
	_vault_panel.add_child(header)

	_lbl_vault_title = Label.new()
	_lbl_vault_title.anchor_left = 0.0; _lbl_vault_title.anchor_right = 1.0; _lbl_vault_title.offset_top = 6; _lbl_vault_title.offset_bottom = 38
	_lbl_vault_title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_lbl_vault_title.add_theme_font_size_override("font_size", 22)
	_lbl_vault_title.add_theme_color_override("font_color", Color(1.0, 0.94, 0.80))
	_lbl_vault_title.mouse_filter = Control.MOUSE_FILTER_IGNORE
	header.add_child(_lbl_vault_title)

	_lbl_vault_sub = Label.new()
	_lbl_vault_sub.anchor_left = 0.0; _lbl_vault_sub.anchor_right = 1.0; _lbl_vault_sub.offset_top = 38; _lbl_vault_sub.offset_bottom = 64
	_lbl_vault_sub.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_lbl_vault_sub.add_theme_font_size_override("font_size", 14)
	_lbl_vault_sub.add_theme_color_override("font_color", Color(0.68, 0.86, 1.0))
	_lbl_vault_sub.mouse_filter = Control.MOUSE_FILTER_IGNORE
	header.add_child(_lbl_vault_sub)

	# Clipped Custom-Scrollable Item List Container (stretches all the way to bottom edge!)
	_list_clip = Control.new()
	_list_clip.anchor_left = 0.0; _list_clip.anchor_right = 1.0; _list_clip.anchor_top = 0.0; _list_clip.anchor_bottom = 1.0
	_list_clip.offset_left = 10; _list_clip.offset_right = -10; _list_clip.offset_top = 86; _list_clip.offset_bottom = -12
	_list_clip.clip_contents = true
	_list_clip.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_vault_panel.add_child(_list_clip)

	_list_content = Control.new()
	_list_content.anchor_left = 0.0; _list_content.anchor_right = 1.0; _list_content.anchor_top = 0.0; _list_content.anchor_bottom = 0.0
	_list_content.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_list_clip.add_child(_list_content)

	# Bottom-Left Quick Back / Drag Hint when Vault is open
	_add_btn(_vault_ui, "vault_back_l", "◀ رجوع للوبي", [0.0, 0.0, 0.0, 0.0], [20, 18, 178, 68],
		Color(0.08, 0.12, 0.18, 0.86), Color(0.82, 0.88, 0.96, 0.55), 18,
		func():
			_play_click()
			open_vault(false), 16)

	var rot_hint := Panel.new()
	rot_hint.anchor_left = 0.0; rot_hint.anchor_right = 0.0; rot_hint.anchor_top = 1.0; rot_hint.anchor_bottom = 1.0
	rot_hint.offset_left = 22; rot_hint.offset_right = 270; rot_hint.offset_top = -54; rot_hint.offset_bottom = -16
	rot_hint.mouse_filter = Control.MOUSE_FILTER_IGNORE
	rot_hint.add_theme_stylebox_override("panel", _mk_style(Color(0.05, 0.08, 0.14, 0.72), Color(0.55, 0.75, 0.95, 0.35), 12, 1))
	_vault_ui.add_child(rot_hint)

	var lbl_rh := Label.new()
	lbl_rh.text = "👆 اسحب هنا لتدوير الشخصية"
	lbl_rh.set_anchors_preset(Control.PRESET_FULL_RECT)
	lbl_rh.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	lbl_rh.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	lbl_rh.add_theme_font_size_override("font_size", 15)
	lbl_rh.add_theme_color_override("font_color", Color(0.88, 0.94, 1.0))
	lbl_rh.mouse_filter = Control.MOUSE_FILTER_IGNORE
	rot_hint.add_child(lbl_rh)

	# Lobby Toast Label
	_lbl_toast = Label.new()
	_lbl_toast.anchor_left = 0.0; _lbl_toast.anchor_right = 0.6; _lbl_toast.anchor_top = 0.0; _lbl_toast.anchor_bottom = 0.0
	_lbl_toast.offset_left = 20; _lbl_toast.offset_top = 104; _lbl_toast.offset_bottom = 138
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

func _refresh_profile_labels() -> void:
	if profile == null:
		return
	var outfit: Dictionary = GameData.get_outfit(profile.outfit_id)
	var wep: Dictionary = GameData.get_weapon(profile.lobby_weapon_id)
	if _lbl_prof_avatar != null:
		_lbl_prof_avatar.text = profile.avatar
	if _lbl_prof_name != null:
		_lbl_prof_name.text = profile.player_name
	if _lbl_prof_meta != null:
		_lbl_prof_meta.text = "%s  •  %s %s" % [profile.player_id, str(outfit["icon"]), str(outfit["name"])]
	if _lbl_hero_wep != null:
		_lbl_hero_wep.text = "%s %s  •  👆 اسحب لتدوير الشخصية" % [str(wep["icon"]), str(wep["name"])]

func _sync_tab_styles() -> void:
	for k in _tab_btns.keys():
		var tb: Dictionary = _tab_btns[k]
		var pnl: Panel = tb["node"]
		pnl.add_theme_stylebox_override("panel", _sb_tab_active if str(k) == active_tab else _sb_tab_idle)

func _rebuild_vault_list() -> void:
	if _list_content == null:
		return
	for ch in _list_content.get_children():
		ch.queue_free()
	_item_cards.clear()
	_scroll_y = 0.0
	_list_content.position.y = 0.0

	var items: Array[Dictionary] = []
	var equipped_id: String = ""
	if active_tab == "outfits":
		items = GameData.get_outfits()
		equipped_id = profile.outfit_id if profile != null else "ranger"
		var cur_o: Dictionary = GameData.get_outfit(equipped_id)
		_lbl_vault_title.text = "👕 الملابس التكتيكية"
		_lbl_vault_sub.text = "المجهّز حالياً: %s %s" % [str(cur_o["icon"]), str(cur_o["name"])]
	elif active_tab == "weapons":
		items = GameData.get_weapons()
		equipped_id = profile.lobby_weapon_id if profile != null else "m4"
		var cur_w: Dictionary = GameData.get_weapon(equipped_id)
		_lbl_vault_title.text = "🔫 ترسانة الأسلحة (%d)" % items.size()
		_lbl_vault_sub.text = "المجهّز حالياً: %s %s" % [str(cur_w["icon"]), str(cur_w["name"])]
	else:
		items = GameData.get_emotes()
		equipped_id = profile.emote_id if profile != null else "hiphop"
		var cur_e: Dictionary = GameData.get_emote(equipped_id)
		_lbl_vault_title.text = "💃 الرقصات والحركات (%d)" % items.size()
		_lbl_vault_sub.text = "الرقصة السريعة: %s %s" % [str(cur_e["icon"]), str(cur_e["name"])]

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

		# Right-side icon box (RTL Arabic friendly layout!)
		var ic_box := Panel.new()
		ic_box.anchor_left = 1.0; ic_box.anchor_right = 1.0
		ic_box.offset_left = -64; ic_box.offset_right = -10; ic_box.offset_top = 11; ic_box.offset_bottom = 65
		ic_box.mouse_filter = Control.MOUSE_FILTER_IGNORE
		ic_box.add_theme_stylebox_override("panel", _mk_style(Color(0.14, 0.19, 0.27, 0.92), Color(0.65, 0.78, 0.95, 0.35), 12, 1))
		card.add_child(ic_box)

		var ic_lbl := Label.new()
		ic_lbl.text = str(it["icon"])
		ic_lbl.set_anchors_preset(Control.PRESET_FULL_RECT)
		ic_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		ic_lbl.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
		ic_lbl.add_theme_font_size_override("font_size", 28)
		ic_lbl.mouse_filter = Control.MOUSE_FILTER_IGNORE
		ic_box.add_child(ic_lbl)

		# Item Name
		var name_lbl := Label.new()
		name_lbl.text = str(it["name"])
		name_lbl.anchor_left = 0.0; name_lbl.anchor_right = 1.0
		name_lbl.offset_left = 80; name_lbl.offset_right = -74; name_lbl.offset_top = 10; name_lbl.offset_bottom = 38
		name_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
		name_lbl.add_theme_font_size_override("font_size", 19)
		name_lbl.add_theme_color_override("font_color", Color(1.0, 0.97, 0.88))
		name_lbl.mouse_filter = Control.MOUSE_FILTER_IGNORE
		card.add_child(name_lbl)

		# Secondary info / Color Swatches
		if active_tab == "outfits":
			var sw_cols: Array[Color] = [it["jacket"] as Color, it["vest"] as Color, it["pants"] as Color, it["pack"] as Color]
			for si in range(sw_cols.size()):
				var sw := ColorRect.new()
				sw.color = sw_cols[si]
				sw.anchor_left = 1.0; sw.anchor_right = 1.0
				sw.offset_left = -102 - float(si) * 28
				sw.offset_right = -80 - float(si) * 28
				sw.offset_top = 44; sw.offset_bottom = 62
				sw.mouse_filter = Control.MOUSE_FILTER_IGNORE
				card.add_child(sw)
		else:
			var sub_lbl := Label.new()
			if active_tab == "weapons":
				var dmg_i: int = int(float(it["dmg"]) * float(it["pellets"]))
				sub_lbl.text = "%s  •  ضرر %d" % [str(it["desc"]), dmg_i]
			else:
				sub_lbl.text = "%s  •  %s" % [str(it["desc"]), "متواصلة" if bool(it["loop"]) else "حركة"]
			sub_lbl.anchor_left = 0.0; sub_lbl.anchor_right = 1.0
			sub_lbl.offset_left = 12; sub_lbl.offset_right = -74; sub_lbl.offset_top = 40; sub_lbl.offset_bottom = 66
			sub_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
			sub_lbl.add_theme_font_size_override("font_size", 13)
			sub_lbl.add_theme_color_override("font_color", Color(0.72, 0.82, 0.94))
			sub_lbl.mouse_filter = Control.MOUSE_FILTER_IGNORE
			card.add_child(sub_lbl)

		# Equipped Badge on left side of card
		if is_eq:
			var badge := Label.new()
			badge.text = "✓ مجهّز"
			badge.position = Vector2(10, 12)
			badge.size = Vector2(70, 26)
			badge.add_theme_font_size_override("font_size", 14)
			badge.add_theme_color_override("font_color", Color(0.42, 0.98, 0.56))
			badge.mouse_filter = Control.MOUSE_FILTER_IGNORE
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
		_refresh_profile_labels()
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
		# Smooth camera glide so Hero frames 100% head-to-boots on the LEFT while full-height Vault sits on the RIGHT!
		_cam_pos_target = Vector3(0.92, 1.38, 3.65)
		_cam_look_target = Vector3(0.86, 1.06, 0.0)
		_sync_tab_styles()
		_rebuild_vault_list()
	else:
		_cam_pos_target = Vector3(0.0, 1.44, 4.35)
		_cam_look_target = Vector3(0.0, 1.06, 0.0)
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
	_refresh_profile_labels()
	if vault_open and active_tab == "outfits":
		_rebuild_vault_list()
	show_toast("👕 تم تجهيز بدلة: %s %s" % [str(o["icon"]), str(o["name"])])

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
	_refresh_profile_labels()
	if vault_open and active_tab == "weapons":
		_rebuild_vault_list()
	show_toast("🔫 تم تجهيز السلاح: %s %s" % [str(w["icon"]), str(w["name"])])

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
	show_toast("💃 رقصة: %s %s" % [str(e["icon"]), str(e["name"])])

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
	if not vault_open or _list_clip == null or not _list_clip.is_visible_in_tree():
		return false
	return _list_clip.get_global_rect().has_point(pos)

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
		if not is_instance_valid(card) or not card.is_visible_in_tree():
			continue
		if card.get_global_rect().has_point(pos):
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
		var is_tab: bool = _tab_btns.values().has(btn)
		if not is_tab:
			(btn["node"] as Panel).add_theme_stylebox_override("panel", btn["sb_press"])
		return

	_drag_finger = idx
	_drag_start_pos = pos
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
		var is_tab: bool = _tab_btns.values().has(_pressed_btn)
		if is_instance_valid(nd) and not is_tab:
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
		var mm := event as InputEventMouseMotion
		_move_pointer(-99, mm.position)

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

	# Smooth camera glide between Main Lobby & Full-Height Vault framing
	var cam_k: float = minf(1.0, delta * 7.5)
	_cam_pos_cur = _cam_pos_cur.lerp(_cam_pos_target, cam_k)
	_cam_look_cur = _cam_look_cur.lerp(_cam_look_target, cam_k)
	camera.position = _cam_pos_cur
	_apply_camera_look()

	# Smooth Hero yaw rotation
	_hero_yaw = lerpf(_hero_yaw, _hero_target_yaw, minf(1.0, delta * 10.0))
	hero.rotation.y = _hero_yaw

	# 10-Second Idle Weapon Inspection Timer in Lobby!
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

	# Campfire flicker & floating embers
	if _fire_light != null:
		_fire_light.light_energy = 2.2 + sin(_time * 13.0) * 0.45 + cos(_time * 21.0) * 0.25
	if _flame != null:
		_flame.scale = Vector3(1.0 + sin(_time * 11.0) * 0.14, 1.0 + cos(_time * 15.0) * 0.20, 1.0 + sin(_time * 9.0) * 0.14)
	for em in _embers:
		var nd: MeshInstance3D = em["node"]
		nd.position.y += float(em["vy"]) * delta
		nd.position.x += sin(_time * 1.9 + float(em["ph"])) * 0.16 * delta
		if nd.position.y > 2.6:
			nd.position = Vector3(2.85 + sin(_time + float(em["ph"])) * 0.32, 0.16, 0.45 + cos(_time + float(em["ph"])) * 0.32)

	# Animated Back-Window Zombies!
	_update_window_zombies(delta)
