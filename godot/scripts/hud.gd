extends CanvasLayer
class_name GameHUD

# Native Arabic Multi-Touch Gameplay HUD (v1.8.2 — Crisp IconGen Icons + Custom Layout + Mic/Speaker/Chat!)
# ZERO invisible Android emojis, ZERO blue focus squares, full custom drag-layout support!

var game = null

var _theme: Theme
var _sb_hotbar_active: StyleBoxFlat
var _root: Control
var _hud_group: Control
var _foot_group: Control
var _drive_group: Control
var _pause_overlay: Control
var _death_overlay: Control
var _scope_overlay: Control
var _hotbar_container: Control
var _emote_bar: Panel

var _lbl_engine: Label
var _lbl_stats: Label
var _lbl_ammo: Label
var _lbl_toast: Label
var _hp_fill: ColorRect
var _crosshair: Control
var _hitmarker: Label
var _hit_t: float = 0.0
var _toast_t: float = 0.0

# Virtual Joystick state
var _joy_ring: Panel
var _joy_knob: Panel
var _joy_finger: int = -1
var _joy_center: Vector2 = Vector2.ZERO
var _joy_radius: float = 78.0
var _look_finger: int = -1
var _mouse_captured: bool = false

# Voice/Chat toggle states (fully customizable in Settings; live Co-Op voice activates in Stage D)
var _mic_on: bool = false
var _spk_on: bool = true

# Multi-touch button registry
var _touch_btns: Array[Dictionary] = []
var _customizable_btns: Dictionary = {} # key -> {entry, base_sz}
var _finger_to_btn: Dictionary = {}
var _btn_car_enter: Dictionary = {}
var _btn_build_ref: Dictionary = {}
var _btn_rotate_ref: Dictionary = {}
var _btn_mat_ref: Dictionary = {}
var _btn_dismantle_ref: Dictionary = {}
var _trader_overlay: Control
var _trader_list: VBoxContainer
var _trader_info: Label
var _hotbar_btns: Array[Dictionary] = []

func setup(g) -> void:
	game = g
	layer = 10
	_build_theme()
	_sb_hotbar_active = _mk_style(Color(0.88, 0.44, 0.10, 0.94), Color(1.0, 0.88, 0.35, 1.0), 10, 3)
	_root = Control.new()
	_root.set_anchors_preset(Control.PRESET_FULL_RECT)
	_root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_root.focus_mode = Control.FOCUS_NONE
	_root.theme = _theme
	add_child(_root)

	_build_scope_overlay()
	_build_gameplay_hud()
	_build_pause_menu()
	_build_death_menu()
	_build_trader_menu()
	apply_custom_layout()
	set_hud_visible(false)

func _build_theme() -> void:
	_theme = Theme.new()
	var sf := SystemFont.new()
	sf.font_names = PackedStringArray(["Noto Sans Arabic", "Noto Naskh Arabic", "Droid Sans Arabic", "Roboto", "sans-serif"])
	sf.multichannel_signed_distance_field = false
	_theme.default_font = sf
	_theme.default_font_size = 20

func _mk_style(bg: Color, border_col: Color, radius: int = 16, border_w: int = 2) -> StyleBoxFlat:
	var sb := StyleBoxFlat.new()
	sb.bg_color = bg
	sb.border_color = border_col
	sb.set_border_width_all(border_w)
	sb.set_corner_radius_all(radius)
	return sb

func _add_touch_btn(parent: Control, id: String, text: String, icon_name: String, anchors: Array, offsets: Array, bg: Color, border: Color, font_sz: int, on_down: Callable, on_up: Callable = Callable(), radius: int = 22, icon_top: bool = false) -> Dictionary:
	var pnl := Panel.new()
	pnl.name = "Btn_" + id
	pnl.anchor_left = float(anchors[0]); pnl.anchor_top = float(anchors[1])
	pnl.anchor_right = float(anchors[2]); pnl.anchor_bottom = float(anchors[3])
	pnl.offset_left = float(offsets[0]); pnl.offset_top = float(offsets[1])
	pnl.offset_right = float(offsets[2]); pnl.offset_bottom = float(offsets[3])
	pnl.mouse_filter = Control.MOUSE_FILTER_IGNORE
	pnl.focus_mode = Control.FOCUS_NONE
	var sb_idle := _mk_style(bg, border, radius, 2)
	var sb_press := _mk_style(bg.lightened(0.25), Color(1.0, 0.85, 0.35), radius, 3)
	pnl.add_theme_stylebox_override("panel", sb_idle)
	parent.add_child(pnl)

	var ic_node: TextureRect = null
	if not icon_name.is_empty():
		ic_node = TextureRect.new()
		ic_node.texture = IconGen.get_icon(icon_name)
		ic_node.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
		ic_node.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
		if text.is_empty():
			ic_node.anchor_left = 0.18; ic_node.anchor_right = 0.82
			ic_node.anchor_top = 0.18; ic_node.anchor_bottom = 0.82
		elif icon_top:
			ic_node.anchor_left = 0.22; ic_node.anchor_right = 0.78
			ic_node.anchor_top = 0.08; ic_node.anchor_bottom = 0.56
		else:
			ic_node.anchor_left = 1.0; ic_node.anchor_right = 1.0
			ic_node.anchor_top = 0.5; ic_node.anchor_bottom = 0.5
			ic_node.offset_left = -34; ic_node.offset_right = -8; ic_node.offset_top = -13; ic_node.offset_bottom = 13
		ic_node.mouse_filter = Control.MOUSE_FILTER_IGNORE
		pnl.add_child(ic_node)

	var lbl: Label = null
	if not text.is_empty():
		lbl = Label.new()
		lbl.text = text
		lbl.set_anchors_preset(Control.PRESET_FULL_RECT)
		if icon_top:
			lbl.offset_top = 28
		elif not icon_name.is_empty():
			lbl.offset_right = -36
			lbl.offset_left = 6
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
		"icon": ic_node,
		"sb_idle": sb_idle,
		"sb_press": sb_press,
		"on_down": on_down,
		"on_up": on_up,
		"pressed": false,
		"base_bg": bg,
		"base_border": border,
	}
	_touch_btns.append(entry)
	return entry

func _register_customizable(key: String, entry: Dictionary, base_sz: float) -> void:
	_customizable_btns[key] = {"entry": entry, "base_sz": base_sz}

func apply_custom_layout() -> void:
	if game == null or game.settings == null:
		return
	var lay_map: Dictionary = game.settings.btn_layout
	for key in _customizable_btns.keys():
		if not lay_map.has(key):
			continue
		var lay: Dictionary = lay_map[key]
		var info: Dictionary = _customizable_btns[key]
		var entry: Dictionary = info["entry"]
		var pnl: Panel = entry["node"]
		if not is_instance_valid(pnl):
			continue
		var ax: float = clampf(float(lay["x"]), 0.05, 0.96)
		var ay: float = clampf(float(lay["y"]), 0.06, 0.94)
		var sc: float = clampf(float(lay["s"]), 0.65, 1.55)
		var half: float = float(info["base_sz"]) * sc * 0.5
		pnl.anchor_left = ax; pnl.anchor_right = ax
		pnl.anchor_top = ay; pnl.anchor_bottom = ay
		pnl.offset_left = -half; pnl.offset_right = half
		pnl.offset_top = -half; pnl.offset_bottom = half
		var rad: int = int(half) if key != "build" else 16
		var sb_i: StyleBoxFlat = _mk_style(entry["base_bg"] as Color, entry["base_border"] as Color, rad, 2)
		var sb_p: StyleBoxFlat = _mk_style((entry["base_bg"] as Color).lightened(0.25), Color(1.0, 0.85, 0.35), rad, 3)
		entry["sb_idle"] = sb_i
		entry["sb_press"] = sb_p
		pnl.add_theme_stylebox_override("panel", sb_i)

func _build_scope_overlay() -> void:
	_scope_overlay = Control.new()
	_scope_overlay.set_anchors_preset(Control.PRESET_FULL_RECT)
	_scope_overlay.visible = false
	_scope_overlay.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_root.add_child(_scope_overlay)

	var h_line := ColorRect.new()
	h_line.color = Color(0.05, 0.05, 0.05, 0.9)
	h_line.anchor_left = 0.0; h_line.anchor_right = 1.0
	h_line.anchor_top = 0.5; h_line.anchor_bottom = 0.5
	h_line.offset_top = -1.5; h_line.offset_bottom = 1.5
	h_line.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_scope_overlay.add_child(h_line)

	var v_line := ColorRect.new()
	v_line.color = Color(0.05, 0.05, 0.05, 0.9)
	v_line.anchor_left = 0.5; v_line.anchor_right = 0.5
	v_line.anchor_top = 0.0; v_line.anchor_bottom = 1.0
	v_line.offset_left = -1.5; v_line.offset_right = 1.5
	v_line.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_scope_overlay.add_child(v_line)

	var dot := ColorRect.new()
	dot.color = Color(1.0, 0.15, 0.12, 0.95)
	dot.anchor_left = 0.5; dot.anchor_right = 0.5
	dot.anchor_top = 0.5; dot.anchor_bottom = 0.5
	dot.offset_left = -4; dot.offset_right = 4; dot.offset_top = -4; dot.offset_bottom = 4
	dot.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_scope_overlay.add_child(dot)

func _build_gameplay_hud() -> void:
	_hud_group = Control.new()
	_hud_group.set_anchors_preset(Control.PRESET_FULL_RECT)
	_hud_group.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_root.add_child(_hud_group)

	# Top-Left Status Panel (World/Day + Kills/Wave + FPS + Heart Icon & HP Bar)
	var top_l := Panel.new()
	top_l.anchor_left = 0.0; top_l.anchor_top = 0.0
	top_l.offset_left = 20; top_l.offset_top = 14; top_l.offset_right = 330; top_l.offset_bottom = 112
	top_l.add_theme_stylebox_override("panel", _mk_style(Color(0.06, 0.09, 0.14, 0.80), Color(0.95, 0.52, 0.12, 0.62), 14, 2))
	top_l.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_hud_group.add_child(top_l)

	_lbl_engine = Label.new()
	_lbl_engine.text = "Jolt Physics • 60 FPS"
	_lbl_engine.position = Vector2(12, 8); _lbl_engine.size = Vector2(286, 22)
	_lbl_engine.add_theme_font_size_override("font_size", 14)
	_lbl_engine.add_theme_color_override("font_color", Color(0.98, 0.78, 0.25))
	top_l.add_child(_lbl_engine)

	_lbl_stats = Label.new()
	_lbl_stats.text = "القتل: 0  •  الموجة: 1  •  قنابل: 6"
	_lbl_stats.position = Vector2(12, 33); _lbl_stats.size = Vector2(286, 24)
	_lbl_stats.add_theme_font_size_override("font_size", 15)
	top_l.add_child(_lbl_stats)

	var heart_ic := TextureRect.new()
	heart_ic.texture = IconGen.get_icon("heart")
	heart_ic.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	heart_ic.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	heart_ic.position = Vector2(12, 62); heart_ic.size = Vector2(24, 24)
	heart_ic.mouse_filter = Control.MOUSE_FILTER_IGNORE
	top_l.add_child(heart_ic)

	var hp_bg := ColorRect.new()
	hp_bg.color = Color(0.15, 0.16, 0.18, 0.92)
	hp_bg.position = Vector2(42, 65); hp_bg.size = Vector2(252, 18)
	hp_bg.mouse_filter = Control.MOUSE_FILTER_IGNORE
	top_l.add_child(hp_bg)

	_hp_fill = ColorRect.new()
	_hp_fill.color = Color(0.90, 0.18, 0.18, 1.0)
	_hp_fill.position = Vector2(42, 65); _hp_fill.size = Vector2(252, 18)
	_hp_fill.mouse_filter = Control.MOUSE_FILTER_IGNORE
	top_l.add_child(_hp_fill)

	# Top-Center Ammo / Speed & Toast Banner
	_lbl_ammo = Label.new()
	_lbl_ammo.anchor_left = 0.5; _lbl_ammo.anchor_right = 0.5; _lbl_ammo.anchor_top = 0.0
	_lbl_ammo.offset_left = -210; _lbl_ammo.offset_right = 210; _lbl_ammo.offset_top = 14; _lbl_ammo.offset_bottom = 48
	_lbl_ammo.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_lbl_ammo.add_theme_font_size_override("font_size", 20)
	_lbl_ammo.add_theme_color_override("font_color", Color(1.0, 0.96, 0.85))
	_hud_group.add_child(_lbl_ammo)

	_lbl_toast = Label.new()
	_lbl_toast.anchor_left = 0.5; _lbl_toast.anchor_right = 0.5; _lbl_toast.anchor_top = 0.0
	_lbl_toast.offset_left = -280; _lbl_toast.offset_right = 280; _lbl_toast.offset_top = 52; _lbl_toast.offset_bottom = 88
	_lbl_toast.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_lbl_toast.add_theme_font_size_override("font_size", 17)
	_lbl_toast.add_theme_color_override("font_color", Color(0.45, 0.98, 0.62))
	_lbl_toast.visible = false
	_hud_group.add_child(_lbl_toast)

	# Top-Right Physics Sandbox & Pause Buttons (Crisp IconGen Icons!)
	_add_touch_btn(_hud_group, "pause", "", "pause", [1.0, 0.0, 1.0, 0.0], [-70, 14, -14, 68], Color(0.10, 0.14, 0.20, 0.86), Color(0.95, 0.72, 0.22, 0.72), 20, func(): game.toggle_pause(), Callable(), 14)
	_add_touch_btn(_hud_group, "barrels", "براميل", "barrel", [1.0, 0.0, 1.0, 0.0], [-192, 14, -78, 68], Color(0.62, 0.14, 0.12, 0.86), Color(1.0, 0.55, 0.2, 0.78), 15, func(): game.action_spawn_barrels(), Callable(), 14)
	_add_touch_btn(_hud_group, "wave", "موجة", "wave", [1.0, 0.0, 1.0, 0.0], [-308, 14, -200, 68], Color(0.16, 0.44, 0.20, 0.86), Color(0.4, 0.95, 0.45, 0.72), 15, func(): game.action_spawn_wave(), Callable(), 14)

	# Center Crosshair & Hitmarker
	_crosshair = Control.new()
	_crosshair.anchor_left = 0.5; _crosshair.anchor_right = 0.5
	_crosshair.anchor_top = 0.5; _crosshair.anchor_bottom = 0.5
	_crosshair.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_hud_group.add_child(_crosshair)
	for rect_spec in [[-14, -1.5, 9, 3], [5, -1.5, 9, 3], [-1.5, -14, 3, 9], [-1.5, 5, 3, 9]]:
		var cr := ColorRect.new()
		cr.color = Color(1.0, 1.0, 1.0, 0.92)
		cr.position = Vector2(rect_spec[0], rect_spec[1])
		cr.size = Vector2(rect_spec[2], rect_spec[3])
		cr.mouse_filter = Control.MOUSE_FILTER_IGNORE
		_crosshair.add_child(cr)

	_hitmarker = Label.new()
	_hitmarker.text = "✕"
	_hitmarker.anchor_left = 0.5; _hitmarker.anchor_right = 0.5
	_hitmarker.anchor_top = 0.5; _hitmarker.anchor_bottom = 0.5
	_hitmarker.offset_left = -22; _hitmarker.offset_right = 22; _hitmarker.offset_top = -22; _hitmarker.offset_bottom = 22
	_hitmarker.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_hitmarker.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	_hitmarker.add_theme_font_size_override("font_size", 32)
	_hitmarker.visible = false
	_hud_group.add_child(_hitmarker)

	# === ON-FOOT CONTROLS ===
	_foot_group = Control.new()
	_foot_group.set_anchors_preset(Control.PRESET_FULL_RECT)
	_foot_group.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_hud_group.add_child(_foot_group)

	# Bottom-Left Virtual Joystick
	_joy_ring = Panel.new()
	_joy_ring.anchor_left = 0.0; _joy_ring.anchor_top = 1.0; _joy_ring.anchor_right = 0.0; _joy_ring.anchor_bottom = 1.0
	_joy_ring.offset_left = 40; _joy_ring.offset_top = -202; _joy_ring.offset_right = 196; _joy_ring.offset_bottom = -46
	_joy_ring.add_theme_stylebox_override("panel", _mk_style(Color(0.08, 0.12, 0.18, 0.44), Color(1.0, 1.0, 1.0, 0.38), 78, 2))
	_joy_ring.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_foot_group.add_child(_joy_ring)

	_joy_knob = Panel.new()
	_joy_knob.size = Vector2(62, 62)
	_joy_knob.position = Vector2(47, 47)
	_joy_knob.add_theme_stylebox_override("panel", _mk_style(Color(0.96, 0.55, 0.14, 0.88), Color(1.0, 0.9, 0.6, 0.92), 31, 2))
	_joy_knob.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_joy_ring.add_child(_joy_knob)

	# Customizable Action Buttons (ALL with Crisp IconGen Icons!)
	var b_fire := _add_touch_btn(_foot_group, "fire", "", "fire", [0.91, 0.80, 0.91, 0.80], [-52, -52, 52, 52],
		Color(0.84, 0.22, 0.10, 0.88), Color(1.0, 0.72, 0.25, 0.96), 20,
		func():
			if game.player != null:
				game.player.fire_held = true
				game.player.fire_once(),
		func():
			if game.player != null:
				game.player.fire_held = false, 52)
	_register_customizable("fire", b_fire, 104.0)

	var b_scope := _add_touch_btn(_foot_group, "scope", "", "scope", [0.81, 0.69, 0.81, 0.69], [-35, -35, 35, 35],
		Color(0.10, 0.16, 0.24, 0.84), Color(0.45, 0.85, 1.0, 0.78), 18, func(): game.player.toggle_scope(), Callable(), 35)
	_register_customizable("scope", b_scope, 70.0)

	var b_jump := _add_touch_btn(_foot_group, "jump", "", "jump", [0.81, 0.85, 0.81, 0.85], [-35, -35, 35, 35],
		Color(0.10, 0.16, 0.24, 0.84), Color(0.90, 0.95, 1.0, 0.55), 18, func(): game.player.jump(), Callable(), 35)
	_register_customizable("jump", b_jump, 70.0)

	var b_crouch := _add_touch_btn(_foot_group, "crouch", "", "crouch", [0.74, 0.87, 0.74, 0.87], [-33, -33, 33, 33],
		Color(0.10, 0.16, 0.24, 0.84), Color(0.98, 0.78, 0.25, 0.65), 18, func(): game.player.toggle_crouch(), Callable(), 33)
	_register_customizable("crouch", b_crouch, 66.0)

	var b_reload := _add_touch_btn(_foot_group, "reload", "", "reload", [0.93, 0.63, 0.93, 0.63], [-34, -34, 34, 34],
		Color(0.10, 0.16, 0.24, 0.84), Color(0.45, 0.88, 1.0, 0.70), 18, func(): game.player.start_reload(), Callable(), 34)
	_register_customizable("reload", b_reload, 68.0)

	var b_gren := _add_touch_btn(_foot_group, "grenade", "", "grenade", [0.86, 0.54, 0.86, 0.54], [-33, -33, 33, 33],
		Color(0.48, 0.20, 0.08, 0.86), Color(1.0, 0.65, 0.2, 0.85), 18, func(): game.player.throw_grenade(), Callable(), 33)
	_register_customizable("grenade", b_gren, 66.0)

	var b_view := _add_touch_btn(_foot_group, "view", "", "eye", [0.96, 0.16, 0.96, 0.16], [-28, -28, 28, 28],
		Color(0.10, 0.16, 0.24, 0.84), Color(0.60, 0.85, 1.0, 0.72), 16, func(): game.player.toggle_view(), Callable(), 28)
	_register_customizable("view", b_view, 56.0)

	var b_em := _add_touch_btn(_foot_group, "emote_toggle", "", "dance", [0.96, 0.27, 0.96, 0.27], [-28, -28, 28, 28],
		Color(0.28, 0.12, 0.40, 0.88), Color(0.84, 0.52, 1.0, 0.88), 16, func(): toggle_emote_bar(), Callable(), 28)
	_register_customizable("emote_toggle", b_em, 56.0)

	_btn_build_ref = _add_touch_btn(_foot_group, "build", "بناء", "build", [0.88, 0.16, 0.88, 0.16], [-36, -28, 36, 28],
		Color(0.30, 0.20, 0.10, 0.86), Color(0.95, 0.65, 0.25, 0.78), 14, func(): game.action_toggle_build(), Callable(), 16, true)
	_register_customizable("build", _btn_build_ref, 64.0)

	var b_int := _add_touch_btn(_foot_group, "interact", "تفاعل", "", [0.88, 0.40, 0.88, 0.40], [-32, -26, 32, 26],
		Color(0.10, 0.28, 0.20, 0.86), Color(0.40, 0.95, 0.65, 0.78), 13, func(): game.action_interact(), Callable(), 15)
	_register_customizable("interact", b_int, 58.0)

	_btn_rotate_ref = _add_touch_btn(_foot_group, "build_rotate", "⟲", "", [0.74, 0.16, 0.74, 0.16], [-24, -24, 24, 24],
		Color(0.14, 0.14, 0.20, 0.86), Color(0.7, 0.7, 0.9, 0.7), 18, func(): game.action_build_rotate(), Callable(), 20)
	_btn_rotate_ref["node"].visible = false
	_btn_mat_ref = _add_touch_btn(_foot_group, "build_mat", "مادة", "", [0.74, 0.27, 0.74, 0.27], [-26, -22, 26, 22],
		Color(0.14, 0.14, 0.20, 0.86), Color(0.7, 0.7, 0.9, 0.7), 13, func(): game.action_build_cycle_mat(), Callable(), 18)
	_btn_mat_ref["node"].visible = false
	_btn_dismantle_ref = _add_touch_btn(_foot_group, "build_x", "فك", "", [0.74, 0.38, 0.74, 0.38], [-26, -22, 26, 22],
		Color(0.30, 0.08, 0.08, 0.86), Color(0.95, 0.4, 0.4, 0.78), 13, func(): game.action_build_dismantle(), Callable(), 18)
	_btn_dismantle_ref["node"].visible = false

	# Customizable Mic, Speaker & Chat Buttons (Ready & Movable in Control Settings!)
	var b_mic := _add_touch_btn(_foot_group, "mic", "", "mic", [0.78, 0.22, 0.78, 0.22], [-25, -25, 25, 25],
		Color(0.08, 0.24, 0.34, 0.84), Color(0.40, 0.85, 1.0, 0.72), 16,
		func():
			_mic_on = not _mic_on
			show_toast("المايك: %s (يعمل بالكامل في طور الأونلاين - المرحلة D)" % ("مفتوح" if _mic_on else "مكتوم"), 2.0), Callable(), 25)
	_register_customizable("mic", b_mic, 50.0)

	var b_spk := _add_touch_btn(_foot_group, "speaker", "", "speaker", [0.72, 0.22, 0.72, 0.22], [-25, -25, 25, 25],
		Color(0.08, 0.24, 0.34, 0.84), Color(0.40, 0.85, 1.0, 0.72), 16,
		func():
			_spk_on = not _spk_on
			show_toast("السماعة: %s" % ("مفعّلة" if _spk_on else "مكتومة"), 1.6), Callable(), 25)
	_register_customizable("speaker", b_spk, 50.0)

	var b_chat := _add_touch_btn(_foot_group, "chat", "", "chat", [0.66, 0.22, 0.66, 0.22], [-25, -25, 25, 25],
		Color(0.08, 0.24, 0.34, 0.84), Color(0.40, 0.85, 1.0, 0.72), 16,
		func():
			show_toast("الدردشة الجماعية ستتصل بالأصدقاء في المرحلة D!", 2.0), Callable(), 25)
	_register_customizable("chat", b_chat, 50.0)

	# Contextual Enter Car button
	_btn_car_enter = _add_touch_btn(_foot_group, "enter_car", "ركوب السيارة", "car", [0.5, 1.0, 0.5, 1.0], [-108, -182, 108, -128],
		Color(0.10, 0.56, 0.26, 0.94), Color(0.45, 1.0, 0.62, 0.95), 19, func(): game.toggle_vehicle(), Callable(), 18)
	_btn_car_enter["node"].visible = false

	_build_emote_bar()

	_hotbar_container = Control.new()
	_hotbar_container.set_anchors_preset(Control.PRESET_FULL_RECT)
	_hotbar_container.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_foot_group.add_child(_hotbar_container)
	rebuild_hotbar()

	# === DRIVING CONTROLS (4-Wheel Jolt SUV!) ===
	_drive_group = Control.new()
	_drive_group.set_anchors_preset(Control.PRESET_FULL_RECT)
	_drive_group.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_drive_group.visible = false
	_hud_group.add_child(_drive_group)

	_add_touch_btn(_drive_group, "steer_l", "◀", "", [0.0, 1.0, 0.0, 1.0], [36, -158, 136, -54], Color(0.10, 0.16, 0.24, 0.86), Color(0.7, 0.85, 1.0, 0.65), 34,
		func(): game.vehicle.input_steer = 1.0,
		func(): if game.vehicle.input_steer > 0.0: game.vehicle.input_steer = 0.0, 24)
	_add_touch_btn(_drive_group, "steer_r", "▶", "", [0.0, 1.0, 0.0, 1.0], [156, -158, 256, -54], Color(0.10, 0.16, 0.24, 0.86), Color(0.7, 0.85, 1.0, 0.65), 34,
		func(): game.vehicle.input_steer = -1.0,
		func(): if game.vehicle.input_steer < 0.0: game.vehicle.input_steer = 0.0, 24)

	_add_touch_btn(_drive_group, "gas", "انطلق", "jump", [1.0, 1.0, 1.0, 1.0], [-146, -186, -32, -54], Color(0.12, 0.58, 0.26, 0.90), Color(0.45, 1.0, 0.6, 0.95), 20,
		func(): game.vehicle.input_throttle = 1.0,
		func(): if game.vehicle.input_throttle > 0.0: game.vehicle.input_throttle = 0.0, 24, true)
	_add_touch_btn(_drive_group, "reverse", "رجوع", "", [1.0, 1.0, 1.0, 1.0], [-266, -148, -162, -54], Color(0.64, 0.18, 0.14, 0.88), Color(1.0, 0.55, 0.4, 0.88), 19,
		func(): game.vehicle.input_throttle = -0.85,
		func(): if game.vehicle.input_throttle < 0.0: game.vehicle.input_throttle = 0.0, 20)
	_add_touch_btn(_drive_group, "drift", "فرامل", "", [1.0, 1.0, 1.0, 1.0], [-266, -228, -162, -162], Color(0.50, 0.32, 0.08, 0.88), Color(1.0, 0.78, 0.3, 0.85), 17,
		func(): game.vehicle.input_brake = 1.0,
		func(): game.vehicle.input_brake = 0.0, 18)
	_add_touch_btn(_drive_group, "exit_car", "نزول", "exit", [1.0, 0.0, 1.0, 0.0], [-174, 82, -16, 138], Color(0.72, 0.20, 0.14, 0.92), Color(1.0, 0.65, 0.45, 0.92), 19, func(): game.toggle_vehicle(), Callable(), 16)

func _build_emote_bar() -> void:
	var emotes: Array[Dictionary] = GameData.get_emotes()
	var n: int = emotes.size()
	var btn_w: float = 76.0
	var gap: float = 5.0
	var total_w: float = float(n) * btn_w + float(n - 1) * gap + 16.0

	_emote_bar = Panel.new()
	_emote_bar.anchor_left = 0.5; _emote_bar.anchor_right = 0.5; _emote_bar.anchor_top = 1.0; _emote_bar.anchor_bottom = 1.0
	_emote_bar.offset_left = -total_w * 0.5; _emote_bar.offset_right = total_w * 0.5
	_emote_bar.offset_top = -140; _emote_bar.offset_bottom = -78
	_emote_bar.add_theme_stylebox_override("panel", _mk_style(Color(0.06, 0.09, 0.16, 0.94), Color(0.84, 0.52, 1.0, 0.82), 16, 2))
	_emote_bar.visible = false
	_emote_bar.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_foot_group.add_child(_emote_bar)

	for i in range(n):
		var em: Dictionary = emotes[i]
		var eid: String = str(em["id"])
		var x0: float = 8.0 + float(i) * (btn_w + gap)
		_add_touch_btn(_emote_bar, "em_" + eid, str(em["name"]), "", [0.0, 0.0, 0.0, 1.0], [x0, 7, x0 + btn_w, -7],
			Color(0.18, 0.14, 0.30, 0.94), Color(0.78, 0.54, 1.0, 0.68), 14,
			func():
				_emote_bar.visible = false
				if game != null and game.player != null:
					game.player.play_emote(eid), Callable(), 10)

func toggle_emote_bar() -> void:
	if _emote_bar != null:
		_emote_bar.visible = not _emote_bar.visible

func rebuild_hotbar() -> void:
	if _hotbar_container == null:
		return
	for hb in _hotbar_btns:
		_touch_btns.erase(hb)
		var nd: Node = hb["node"]
		if is_instance_valid(nd):
			nd.queue_free()
	_hotbar_btns.clear()

	if game == null or game.player == null:
		return
	var weps: Array[Dictionary] = game.player.weapons
	var n: int = weps.size()
	if n <= 0:
		return

	var slot_w: float = 64.0 if n <= 8 else 58.0
	var gap: float = 5.0
	var total_w: float = float(n) * slot_w + float(n - 1) * gap
	var start_x: float = -total_w * 0.5

	for i in range(n):
		var idx: int = i
		var w: Dictionary = weps[i]
		var x0: float = start_x + float(i) * (slot_w + gap)
		var ic_nm: String = IconGen.weapon_icon_name(str(w["id"]))
		var hb := _add_touch_btn(_hotbar_container, "wep_" + str(i), str(w["short"]), ic_nm,
			[0.5, 1.0, 0.5, 1.0], [x0, -70, x0 + slot_w, -10],
			Color(0.08, 0.12, 0.18, 0.86), Color(0.6, 0.7, 0.8, 0.48), 13,
			func(): game.player.select_weapon(idx), Callable(), 10, true)
		_hotbar_btns.append(hb)

func _build_pause_menu() -> void:
	_pause_overlay = Control.new()
	_pause_overlay.set_anchors_preset(Control.PRESET_FULL_RECT)
	_pause_overlay.visible = false
	_pause_overlay.mouse_filter = Control.MOUSE_FILTER_STOP
	_root.add_child(_pause_overlay)

	var dim := ColorRect.new()
	dim.set_anchors_preset(Control.PRESET_FULL_RECT)
	dim.color = Color(0.03, 0.05, 0.09, 0.76)
	dim.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_pause_overlay.add_child(dim)

	var card := Panel.new()
	card.anchor_left = 0.5; card.anchor_right = 0.5; card.anchor_top = 0.5; card.anchor_bottom = 0.5
	card.offset_left = -235; card.offset_right = 235; card.offset_top = -180; card.offset_bottom = 180
	card.add_theme_stylebox_override("panel", _mk_style(Color(0.07, 0.10, 0.16, 0.96), Color(0.96, 0.54, 0.14, 0.85), 22, 3))
	card.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_pause_overlay.add_child(card)

	var title := Label.new()
	title.text = "إيقاف مؤقت"
	title.set_anchors_preset(Control.PRESET_TOP_WIDE)
	title.offset_top = 20; title.offset_bottom = 66
	title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	title.add_theme_font_size_override("font_size", 28)
	title.add_theme_color_override("font_color", Color(1.0, 0.96, 0.88))
	card.add_child(title)

	_add_touch_btn(card, "resume_game", "متابعة اللعب", "play", [0.5, 0.0, 0.5, 0.0], [-170, 86, 170, 146],
		Color(0.14, 0.62, 0.28, 0.96), Color(0.55, 1.0, 0.65, 0.95), 21, func(): game.resume_game(), Callable(), 16)

	_add_touch_btn(card, "pause_settings", "الإعدادات وتخصيص الأزرار", "settings", [0.5, 0.0, 0.5, 0.0], [-170, 162, 170, 222],
		Color(0.14, 0.22, 0.34, 0.96), Color(0.52, 0.80, 1.0, 0.88), 19,
		func():
			if game != null and game.modals != null:
				game.modals.open_modal("settings"), Callable(), 16)

	_add_touch_btn(card, "back_lobby", "حفظ والعودة للوبي", "exit", [0.5, 0.0, 0.5, 0.0], [-170, 238, 170, 298],
		Color(0.86, 0.42, 0.08, 0.96), Color(1.0, 0.85, 0.35, 0.95), 21, func(): game.return_to_lobby(), Callable(), 16)

func _build_death_menu() -> void:
	_death_overlay = Control.new()
	_death_overlay.set_anchors_preset(Control.PRESET_FULL_RECT)
	_death_overlay.visible = false
	_death_overlay.mouse_filter = Control.MOUSE_FILTER_STOP
	_root.add_child(_death_overlay)

	var dim := ColorRect.new()
	dim.set_anchors_preset(Control.PRESET_FULL_RECT)
	dim.color = Color(0.28, 0.02, 0.02, 0.74)
	dim.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_death_overlay.add_child(dim)

	var card := Panel.new()
	card.anchor_left = 0.5; card.anchor_right = 0.5; card.anchor_top = 0.5; card.anchor_bottom = 0.5
	card.offset_left = -230; card.offset_right = 230; card.offset_top = -145; card.offset_bottom = 145
	card.add_theme_stylebox_override("panel", _mk_style(Color(0.10, 0.05, 0.07, 0.96), Color(0.95, 0.25, 0.20, 0.88), 22, 3))
	card.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_death_overlay.add_child(card)

	var title := Label.new()
	title.text = "لقد سقطت في المعركة!"
	title.set_anchors_preset(Control.PRESET_TOP_WIDE)
	title.offset_top = 28; title.offset_bottom = 78
	title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	title.add_theme_font_size_override("font_size", 28)
	title.add_theme_color_override("font_color", Color(1.0, 0.35, 0.30))
	card.add_child(title)

	_add_touch_btn(card, "respawn", "عودة للقتال", "reload", [0.5, 0.0, 0.5, 0.0], [-160, 100, 160, 162],
		Color(0.14, 0.62, 0.28, 0.95), Color(0.55, 1.0, 0.65, 0.95), 22, func(): game.respawn_player(), Callable(), 16)

	_add_touch_btn(card, "death_lobby", "العودة للوبي", "exit", [0.5, 0.0, 0.5, 0.0], [-160, 182, 160, 242],
		Color(0.22, 0.26, 0.36, 0.94), Color(0.75, 0.84, 0.96, 0.85), 20, func(): game.return_to_lobby(), Callable(), 16)

func _build_trader_menu() -> void:
	_trader_overlay = Control.new()
	_trader_overlay.set_anchors_preset(Control.PRESET_FULL_RECT)
	_trader_overlay.visible = false
	_trader_overlay.mouse_filter = Control.MOUSE_FILTER_STOP
	_root.add_child(_trader_overlay)

	var dim := ColorRect.new()
	dim.set_anchors_preset(Control.PRESET_FULL_RECT)
	dim.color = Color(0.03, 0.05, 0.09, 0.78)
	dim.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_trader_overlay.add_child(dim)

	var card := Panel.new()
	card.anchor_left = 0.5; card.anchor_right = 0.5; card.anchor_top = 0.5; card.anchor_bottom = 0.5
	card.offset_left = -300; card.offset_right = 300; card.offset_top = -260; card.offset_bottom = 260
	card.add_theme_stylebox_override("panel", _mk_style(Color(0.08, 0.07, 0.05, 0.97), Color(0.96, 0.74, 0.20, 0.88), 20, 3))
	card.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_trader_overlay.add_child(card)

	var title := Label.new()
	title.text = "التاجر المتجول"
	title.set_anchors_preset(Control.PRESET_TOP_WIDE)
	title.offset_top = 14; title.offset_bottom = 48
	title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	title.add_theme_font_size_override("font_size", 24)
	title.add_theme_color_override("font_color", Color(1.0, 0.92, 0.70))
	card.add_child(title)

	_trader_info = Label.new()
	_trader_info.set_anchors_preset(Control.PRESET_TOP_WIDE)
	_trader_info.offset_top = 48; _trader_info.offset_bottom = 76
	_trader_info.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_trader_info.add_theme_font_size_override("font_size", 14)
	_trader_info.add_theme_color_override("font_color", Color(0.75, 0.95, 0.80))
	card.add_child(_trader_info)

	var scroll := ScrollContainer.new()
	scroll.set_anchors_preset(Control.PRESET_FULL_RECT)
	scroll.offset_top = 80; scroll.offset_bottom = -58
	scroll.offset_left = 14; scroll.offset_right = -14
	card.add_child(scroll)

	_trader_list = VBoxContainer.new()
	_trader_list.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_trader_list.add_theme_constant_override("separation", 6)
	scroll.add_child(_trader_list)

	_add_touch_btn(card, "trader_close", "إغلاق", "exit", [0.5, 1.0, 0.5, 1.0], [-110, -46, 110, -8],
		Color(0.30, 0.10, 0.08, 0.95), Color(0.95, 0.4, 0.35, 0.9), 16, func(): show_trader(false), Callable(), 14)

func show_trader(flag: bool) -> void:
	if _trader_overlay == null:
		return
	_trader_overlay.visible = flag
	if flag:
		_refresh_trader_list()

func _refresh_trader_list() -> void:
	if _trader_list == null or game == null or game.world == null or game.world.trader == null:
		return
	var tr: WorldTrader = game.world.trader
	for c in _trader_list.get_children():
		c.queue_free()
	_trader_info.text = "اليوم %d — خصم %d%%" % [tr.trader_day, tr.trader_discount]
	var cats: Dictionary = {}
	for d in ItemData.TRADER_DEALS:
		var cat: String = str(d.cat)
		if not cats.has(cat):
			cats[cat] = []
		(cats[cat] as Array).append(d)
	for cat in cats.keys():
		var hdr := Label.new()
		hdr.text = str(cat)
		hdr.add_theme_font_size_override("font_size", 15)
		hdr.add_theme_color_override("font_color", Color(1.0, 0.78, 0.30))
		_trader_list.add_child(hdr)
		for d in cats[cat]:
			_trader_list.add_child(_make_deal_row(d, tr))

func _make_deal_row(d: Dictionary, tr: WorldTrader) -> Control:
	var row := PanelContainer.new()
	row.add_theme_stylebox_override("panel", _mk_style(Color(0.14, 0.12, 0.10, 0.85), Color(0.5, 0.45, 0.35, 0.4), 10, 1))
	var hb := HBoxContainer.new()
	hb.add_theme_constant_override("separation", 8)
	row.add_child(hb)

	var info := Label.new()
	var cost: Dictionary = tr.get_deal_cost(d)
	var cost_s := ""
	for k in cost.keys():
		cost_s += "%s%d " % [ItemData.item_icon(str(k)), int(cost[k])]
	var stock: int = tr.get_deal_stock(str(d.id))
	info.text = "%s %s — %s (متبقي %d)" % [str(d.preview), str(d.label), cost_s, stock]
	info.add_theme_font_size_override("font_size", 13)
	info.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	info.add_theme_color_override("font_color", Color(1, 1, 1) if stock > 0 else Color(0.6, 0.5, 0.5))
	hb.add_child(info)

	var btn := Button.new()
	btn.text = "بيع" if bool(d.get("sell", false)) else "شراء"
	btn.custom_minimum_size = Vector2(64, 0)
	btn.disabled = stock <= 0
	btn.pressed.connect(func():
		var msg: String = tr.execute_trade(str(d.id), game.inv)
		show_toast(msg, 1.8)
		_refresh_trader_list()
	)
	hb.add_child(btn)
	return row

func set_hud_visible(flag: bool) -> void:
	visible = flag
	if _hud_group != null:
		_hud_group.visible = flag
	if not flag:
		if _pause_overlay != null:
			_pause_overlay.visible = false
		if _death_overlay != null:
			_death_overlay.visible = false
		if _scope_overlay != null:
			_scope_overlay.visible = false
		if _emote_bar != null:
			_emote_bar.visible = false
		_release_all_touches()
	else:
		apply_custom_layout()

func show_pause(flag: bool) -> void:
	if _pause_overlay != null:
		_pause_overlay.visible = flag
	if _hud_group != null:
		_hud_group.visible = not flag
	if flag:
		if _emote_bar != null:
			_emote_bar.visible = false
		_scope_overlay.visible = false
		_release_all_touches()

func show_death(flag: bool) -> void:
	if _death_overlay != null:
		_death_overlay.visible = flag
	if flag:
		if _emote_bar != null:
			_emote_bar.visible = false
		_scope_overlay.visible = false
		_release_all_touches()

func show_toast(msg: String, dur: float = 2.6) -> void:
	if _lbl_toast == null:
		return
	_lbl_toast.text = msg
	_lbl_toast.visible = true
	_toast_t = dur

func show_hitmarker(is_headshot: bool) -> void:
	_hit_t = 0.16
	_hitmarker.visible = true
	_hitmarker.add_theme_color_override("font_color", Color(1.0, 0.82, 0.12) if is_headshot else Color(1.0, 0.28, 0.24))

func _release_all_touches() -> void:
	_joy_finger = -1
	_look_finger = -1
	for b in _touch_btns:
		if bool(b["pressed"]):
			b["pressed"] = false
			var nd: Panel = b["node"]
			if is_instance_valid(nd):
				nd.add_theme_stylebox_override("panel", b["sb_idle"])
			var cb: Callable = b["on_up"]
			if cb.is_valid():
				cb.call()
	_finger_to_btn.clear()
	if game != null and game.player != null:
		game.player.move_input = Vector2.ZERO
		game.player.fire_held = false

func _hit_test_btn(pos: Vector2) -> Dictionary:
	for i in range(_touch_btns.size() - 1, -1, -1):
		var b: Dictionary = _touch_btns[i]
		var nd: Control = b["node"]
		if is_instance_valid(nd) and nd.is_visible_in_tree() and nd.get_global_rect().has_point(pos):
			return b
	return {}

func _input(event: InputEvent) -> void:
	if not visible or game == null or game.in_lobby:
		return
	if game.modals != null and game.modals.is_open():
		return

	var sens_mult: float = game.settings.look_sens if game.settings != null else 1.0

	if event is InputEventScreenTouch:
		var ev := event as InputEventScreenTouch
		if ev.pressed:
			var btn := _hit_test_btn(ev.position)
			if not btn.is_empty():
				_finger_to_btn[ev.index] = btn
				btn["pressed"] = true
				(btn["node"] as Panel).add_theme_stylebox_override("panel", btn["sb_press"])
				var cb: Callable = btn["on_down"]
				if cb.is_valid():
					cb.call()
				return
			if not game.is_playing:
				return
			var vw: float = get_viewport().get_visible_rect().size.x
			if not game.in_vehicle and ev.position.x < vw * 0.45 and _joy_finger == -1:
				_joy_finger = ev.index
				_joy_center = _joy_ring.get_global_rect().get_center()
				_update_joystick(ev.position)
			elif _look_finger == -1:
				_look_finger = ev.index
		else:
			if _finger_to_btn.has(ev.index):
				var btn: Dictionary = _finger_to_btn[ev.index]
				_finger_to_btn.erase(ev.index)
				btn["pressed"] = false
				var nd: Panel = btn["node"]
				if is_instance_valid(nd):
					nd.add_theme_stylebox_override("panel", btn["sb_idle"])
				var cb_up: Callable = btn["on_up"]
				if cb_up.is_valid():
					cb_up.call()
				return
			if ev.index == _joy_finger:
				_joy_finger = -1
				_reset_joystick()
			elif ev.index == _look_finger:
				_look_finger = -1

	elif event is InputEventScreenDrag:
		var dg := event as InputEventScreenDrag
		if dg.index == _joy_finger:
			_update_joystick(dg.position)
		elif dg.index == _look_finger and game.is_playing:
			if game.in_vehicle and game.vehicle != null:
				game.vehicle.look_delta(dg.relative.x * 0.005 * sens_mult, dg.relative.y * 0.005 * sens_mult)
			elif game.player != null:
				game.player.look_delta(dg.relative.x * 0.0055 * sens_mult, dg.relative.y * 0.0055 * sens_mult)

	elif event is InputEventMouseButton:
		var mb := event as InputEventMouseButton
		if mb.button_index == MOUSE_BUTTON_LEFT:
			if mb.pressed:
				var btn := _hit_test_btn(mb.position)
				if not btn.is_empty():
					_finger_to_btn[-99] = btn
					btn["pressed"] = true
					(btn["node"] as Panel).add_theme_stylebox_override("panel", btn["sb_press"])
					var cb: Callable = btn["on_down"]
					if cb.is_valid():
						cb.call()
					return
				if game.is_playing and not game.in_vehicle and not _trader_overlay.visible:
					game.player.fire_held = true
					game.player.fire_once()
			else:
				if _finger_to_btn.has(-99):
					var btn: Dictionary = _finger_to_btn[-99]
					_finger_to_btn.erase(-99)
					btn["pressed"] = false
					var nd: Panel = btn["node"]
					if is_instance_valid(nd):
						nd.add_theme_stylebox_override("panel", btn["sb_idle"])
					var cb_up: Callable = btn["on_up"]
					if cb_up.is_valid():
						cb_up.call()
				elif game.player != null:
					game.player.fire_held = false
		elif mb.button_index == MOUSE_BUTTON_RIGHT and mb.pressed:
			if game.is_playing and not game.in_vehicle:
				if game.player.build_mode:
					game.action_build_dismantle()
				else:
					game.player.toggle_scope()
		elif mb.button_index == MOUSE_BUTTON_WHEEL_UP and mb.pressed and game.is_playing and game.player.build_mode:
			game.action_build_cycle_piece(1)
		elif mb.button_index == MOUSE_BUTTON_WHEEL_DOWN and mb.pressed and game.is_playing and game.player.build_mode:
			game.action_build_cycle_piece(-1)

	elif event is InputEventMouseMotion:
		if _mouse_captured and game.is_playing:
			var mm := event as InputEventMouseMotion
			if game.in_vehicle and game.vehicle != null:
				game.vehicle.look_delta(mm.relative.x * 0.003 * sens_mult, mm.relative.y * 0.003 * sens_mult)
			elif game.player != null:
				game.player.look_delta(mm.relative.x * 0.003 * sens_mult, mm.relative.y * 0.003 * sens_mult)

	elif event is InputEventKey and event.pressed and not event.echo:
		var ke := event as InputEventKey
		if not game.is_playing:
			if ke.keycode == KEY_ESCAPE and _pause_overlay.visible:
				game.resume_game()
			return
		if ke.keycode == KEY_ESCAPE and _trader_overlay != null and _trader_overlay.visible:
			show_trader(false)
			return
		match ke.keycode:
			KEY_SPACE: game.player.jump()
			KEY_C: game.player.toggle_crouch()
			KEY_R: game.player.start_reload()
			KEY_G: game.player.throw_grenade()
			KEY_V: game.player.toggle_view()
			KEY_E: game.toggle_vehicle()
			KEY_B: game.action_toggle_build()
			KEY_Q:
				if game.player.build_mode:
					game.action_build_rotate()
			KEY_M:
				if game.player.build_mode:
					game.action_build_cycle_mat()
			KEY_X:
				if game.player.build_mode:
					game.action_build_dismantle()
			KEY_F: game.action_interact()
			KEY_H: toggle_emote_bar()
			KEY_1: game.player.select_weapon(0)
			KEY_2: game.player.select_weapon(1)
			KEY_3: game.player.select_weapon(2)
			KEY_4: game.player.select_weapon(3)
			KEY_5: game.player.select_weapon(4)
			KEY_6: game.player.select_weapon(5)
			KEY_7: game.player.select_weapon(6)
			KEY_8: game.player.select_weapon(7)
			KEY_9: game.player.select_weapon(8)
			KEY_ESCAPE: game.toggle_pause()

func _update_joystick(touch_pos: Vector2) -> void:
	var diff: Vector2 = touch_pos - _joy_center
	var len_d: float = diff.length()
	var clamped: Vector2 = diff if len_d <= _joy_radius else (diff / len_d) * _joy_radius
	var norm: Vector2 = clamped / _joy_radius
	_joy_knob.position = Vector2(47, 47) + clamped * 0.72
	if game != null and game.player != null:
		game.player.move_input = norm
		var auto_sp: bool = game.settings.auto_sprint if game.settings != null else true
		game.player.sprint_pressed = auto_sp and (norm.y < -0.78)

func _reset_joystick() -> void:
	_joy_knob.position = Vector2(47, 47)
	if game != null and game.player != null:
		game.player.move_input = Vector2.ZERO
		game.player.sprint_pressed = false

func _process(delta: float) -> void:
	if _hit_t > 0.0:
		_hit_t -= delta
		if _hit_t <= 0.0:
			_hitmarker.visible = false
	if _toast_t > 0.0:
		_toast_t -= delta
		if _toast_t <= 0.0:
			_lbl_toast.visible = false

	if not visible or game == null or not game.is_playing:
		return

	if _joy_finger == -1 and game.player != null and not (_trader_overlay != null and _trader_overlay.visible):
		if not game.in_vehicle:
			var kx: float = (1.0 if Input.is_key_pressed(KEY_D) else 0.0) - (1.0 if Input.is_key_pressed(KEY_A) else 0.0)
			var ky: float = (1.0 if Input.is_key_pressed(KEY_S) else 0.0) - (1.0 if Input.is_key_pressed(KEY_W) else 0.0)
			game.player.move_input = Vector2(kx, ky)
			game.player.sprint_pressed = Input.is_key_pressed(KEY_SHIFT)
		elif game.vehicle != null and not _finger_to_btn.values().any(func(b): return b["id"] in ["steer_l", "steer_r", "gas", "reverse", "drift"]):
			var ks: float = (1.0 if Input.is_key_pressed(KEY_A) else 0.0) - (1.0 if Input.is_key_pressed(KEY_D) else 0.0)
			var kt: float = (1.0 if Input.is_key_pressed(KEY_W) else 0.0) - (1.0 if Input.is_key_pressed(KEY_S) else 0.0)
			game.vehicle.input_steer = ks
			game.vehicle.input_throttle = kt
			game.vehicle.input_brake = 1.0 if Input.is_key_pressed(KEY_SPACE) else 0.0
	elif _trader_overlay != null and _trader_overlay.visible and game.player != null:
		game.player.move_input = Vector2.ZERO
		game.player.fire_held = false

	var fps: int = int(Engine.get_frames_per_second())
	var w_name: String = str(game.active_world.get("name", "عالم البقاء")) if not game.active_world.is_empty() else "عالم البقاء"
	_lbl_engine.text = "%s • اليوم %d • %d FPS" % [w_name, game.day_num, fps]
	_lbl_stats.text = "القتل: %d  •  الموجة: %d  •  قنابل: %d" % [game.kills, game.wave, game.player._grenades]
	_hp_fill.size.x = 252.0 * clampf(game.player.hp / game.player.max_hp, 0.0, 1.0)

	_foot_group.visible = not game.in_vehicle
	_drive_group.visible = game.in_vehicle

	if game.in_vehicle and game.vehicle != null:
		_lbl_ammo.text = "السرعة: %d كم/س  •  Jolt 4x4" % game.vehicle.get_speed_kmh()
		_scope_overlay.visible = false
		_crosshair.visible = false
	else:
		var w: Dictionary = game.player.current_weapon()
		var wid: String = str(w["id"])
		if game.player.build_mode:
			var s: Structures = game.world.structures if game.world != null else null
			_lbl_ammo.text = s.ghost_info if s != null else "وضع البناء"
			if _btn_build_ref["label"] != null:
				(_btn_build_ref["label"] as Label).text = "إنهاء"
			_btn_rotate_ref["node"].visible = true
			_btn_mat_ref["node"].visible = s != null and s.sel_place == ""
			_btn_dismantle_ref["node"].visible = true
		else:
			if _btn_build_ref["label"] != null:
				(_btn_build_ref["label"] as Label).text = "بناء"
			_btn_rotate_ref["node"].visible = false
			_btn_mat_ref["node"].visible = false
			_btn_dismantle_ref["node"].visible = false
			if game.player._reload_t > 0.0:
				_lbl_ammo.text = "جاري التلقيم..."
			elif GameData.is_melee_weapon(wid):
				_lbl_ammo.text = "%s (قتال قريب)" % str(w["name"])
			else:
				_lbl_ammo.text = "%s  •  %d / %d" % [str(w["name"]), int(w["cur"]), int(w["res"])]

		var show_scope: bool = game.player.scoped and wid == "sniper"
		_scope_overlay.visible = show_scope
		_crosshair.visible = not show_scope

		var near_car: bool = game.vehicle != null and game.player.global_position.distance_to(game.vehicle.global_position) < 4.8
		(_btn_car_enter["node"] as Control).visible = near_car

		for i in range(_hotbar_btns.size()):
			var hb: Dictionary = _hotbar_btns[i]
			var active: bool = (i == game.player.cur_wep_idx)
			var pnl: Panel = hb["node"]
			if active:
				pnl.add_theme_stylebox_override("panel", _sb_hotbar_active)
			elif not bool(hb["pressed"]):
				pnl.add_theme_stylebox_override("panel", hb["sb_idle"])
