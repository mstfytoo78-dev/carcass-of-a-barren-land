extends CanvasLayer
class_name GameHUD

# Native Arabic Multi-Touch Survival HUD (v1.8.2.C — Exact Screenshots 3, 4, 14, 15!)
# - 4 Survival Vitals (HP, Hunger, Thirst, Stamina) + Squad Kills Pill
# - Top-Right Day/Clock/Biome/Kills/FPS + Circular Minimap/Radar (tap to open World Map!)
# - Top-Center Golden Achievement Unlock Popup Toast Banner
# - Craft, Flashlight, Auto-Sprint, Crouch, Sleep/Bed, Context Interact, Durability/Ammo Pill
# - Full Vehicle HUD (Steer L/R, Window Attack, Brake, Reverse, Gas, Exit, Lights, 5-Seat Selector!)
# - Respects ALL custom Foot & Vehicle layouts (position, size, opacity) + Touch Controls toggle!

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

# Vitals & Top-Right Info
var _hp_fill: ColorRect
var _hunger_fill: ColorRect
var _thirst_fill: ColorRect
var _stamina_fill: ColorRect
var _lbl_squad: Label
var _tex_squad_av: TextureRect
var _lbl_day_time: Label
var _lbl_biome_fps: Label
var _tex_time_ic: TextureRect
var _tex_biome_ic: TextureRect
var _minimap_panel: Panel
var _minimap_ctrl: Control

# Durability / Ammo Pill + Toast + Golden Achievement Banner
var _pill_dur: Panel
var _lbl_dur: Label
var _tex_dur_ic: TextureRect
var _ach_banner: Panel
var _lbl_ach_sub: Label
var _lbl_ach_xp: Label
var _ach_t: float = 0.0

var _crosshair: Control
var _hitmarker: Label
var _hit_t: float = 0.0

# Virtual Joystick
var _joy_ring: Panel
var _joy_knob: Panel
var _joy_finger: int = -1
var _joy_center: Vector2 = Vector2.ZERO
var _joy_radius: float = 78.0
var _look_finger: int = -1
var _mouse_captured: bool = false

# Voice/Chat states
var _mic_on: bool = false
var _spk_on: bool = true
var _voice_btns: Array[Dictionary] = []

# Multi-touch button registries
var _touch_btns: Array[Dictionary] = []
var _customizable_foot: Dictionary = {}
var _customizable_veh: Dictionary = {}
var _finger_to_btn: Dictionary = {}
var _btn_interact: Dictionary = {}
var _btn_give_up: Dictionary = {}
var _lbl_down: Label
var _btn_piece_ref: Dictionary = {}
var _btn_rotate_ref: Dictionary = {}
var _btn_mat_ref: Dictionary = {}
var _btn_dismantle_ref: Dictionary = {}
var _trader_overlay: Control
var _trader_list: VBoxContainer
var _trader_info: Label
var _drive_only: Array[Dictionary] = []
var _sb_seat_taken: StyleBoxFlat
var _seat_btns: Array[Dictionary] = []
var _hotbar_btns: Array[Dictionary] = []
var _active_interact: Dictionary = {}
var _minimap_redraw_t: float = 0.0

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
	_theme.default_font_size = 19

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
			ic_node.offset_left = -32; ic_node.offset_right = -8; ic_node.offset_top = -12; ic_node.offset_bottom = 12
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
			lbl.offset_right = -36; lbl.offset_left = 6
		lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		lbl.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
		lbl.add_theme_font_size_override("font_size", font_sz)
		lbl.add_theme_color_override("font_color", Color.WHITE)
		lbl.mouse_filter = Control.MOUSE_FILTER_IGNORE
		pnl.add_child(lbl)

	var entry: Dictionary = {
		"id": id, "node": pnl, "label": lbl, "icon": ic_node,
		"sb_idle": sb_idle, "sb_press": sb_press,
		"on_down": on_down, "on_up": on_up, "pressed": false,
		"base_bg": bg, "base_border": border,
	}
	_touch_btns.append(entry)
	return entry

func _reg_foot(key: String, entry: Dictionary, bw: float, bh: float, pill: bool = false) -> void:
	_customizable_foot[key] = {"entry": entry, "bw": bw, "bh": bh, "pill": pill}

func _reg_veh(key: String, entry: Dictionary, bw: float, bh: float, pill: bool = false) -> void:
	_customizable_veh[key] = {"entry": entry, "bw": bw, "bh": bh, "pill": pill}

func apply_custom_layout() -> void:
	if game == null or game.settings == null:
		return
	var touch_on: bool = game.settings.touch_controls
	if _joy_ring != null:
		_joy_ring.visible = touch_on
	_apply_map(_customizable_foot, game.settings.btn_layout, touch_on)
	_apply_map(_customizable_veh, game.settings.veh_layout, touch_on)

func _apply_map(reg: Dictionary, lay_map: Dictionary, show_touch: bool) -> void:
	for key in reg.keys():
		if not lay_map.has(key):
			continue
		var lay: Dictionary = lay_map[key]
		var info: Dictionary = reg[key]
		var entry: Dictionary = info["entry"]
		var pnl: Panel = entry["node"]
		if not is_instance_valid(pnl):
			continue
		var ax: float = clampf(float(lay["x"]), 0.04, 0.96)
		var ay: float = clampf(float(lay["y"]), 0.05, 0.95)
		var sc: float = clampf(float(lay["s"]), 0.55, 1.65)
		var al: float = clampf(float(lay.get("a", 0.90)), 0.25, 1.0)
		var hw: float = float(info["bw"]) * sc * 0.5
		var hh: float = float(info["bh"]) * sc * 0.5
		pnl.anchor_left = ax; pnl.anchor_right = ax
		pnl.anchor_top = ay; pnl.anchor_bottom = ay
		pnl.offset_left = -hw; pnl.offset_right = hw
		pnl.offset_top = -hh; pnl.offset_bottom = hh
		pnl.modulate = Color(1.0, 1.0, 1.0, al)
		if key != "interact":
			pnl.visible = show_touch or key in ["pause", "view", "craft"]
		var rad: int = 16 if bool(info["pill"]) else int(minf(hw, hh))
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
	h_line.anchor_left = 0.0; h_line.anchor_right = 1.0; h_line.anchor_top = 0.5; h_line.anchor_bottom = 0.5
	h_line.offset_top = -1.5; h_line.offset_bottom = 1.5; h_line.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_scope_overlay.add_child(h_line)

	var v_line := ColorRect.new()
	v_line.color = Color(0.05, 0.05, 0.05, 0.9)
	v_line.anchor_left = 0.5; v_line.anchor_right = 0.5; v_line.anchor_top = 0.0; v_line.anchor_bottom = 1.0
	v_line.offset_left = -1.5; v_line.offset_right = 1.5; v_line.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_scope_overlay.add_child(v_line)

	var dot := ColorRect.new()
	dot.color = Color(1.0, 0.15, 0.12, 0.95)
	dot.anchor_left = 0.5; dot.anchor_right = 0.5; dot.anchor_top = 0.5; dot.anchor_bottom = 0.5
	dot.offset_left = -4; dot.offset_right = 4; dot.offset_top = -4; dot.offset_bottom = 4; dot.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_scope_overlay.add_child(dot)

func _add_vital_row(parent: Control, y: float, col: Color, icon_name: String) -> ColorRect:
	var bg := ColorRect.new()
	bg.color = Color(0.10, 0.12, 0.16, 0.90)
	bg.position = Vector2(10, y + 3); bg.size = Vector2(146, 10)
	bg.mouse_filter = Control.MOUSE_FILTER_IGNORE
	parent.add_child(bg)

	var fill := ColorRect.new()
	fill.color = col
	fill.position = Vector2(10, y + 3); fill.size = Vector2(146, 10)
	fill.mouse_filter = Control.MOUSE_FILTER_IGNORE
	parent.add_child(fill)

	var ic := TextureRect.new()
	ic.texture = IconGen.get_icon(icon_name)
	ic.expand_mode = TextureRect.EXPAND_IGNORE_SIZE; ic.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	ic.position = Vector2(162, y - 1); ic.size = Vector2(18, 18)
	ic.mouse_filter = Control.MOUSE_FILTER_IGNORE
	parent.add_child(ic)
	return fill

func _build_gameplay_hud() -> void:
	_hud_group = Control.new()
	_hud_group.set_anchors_preset(Control.PRESET_FULL_RECT)
	_hud_group.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_root.add_child(_hud_group)

	# 1. TOP-LEFT 4 SURVIVAL VITALS BOX (Exact Screenshots 14 & 15!)
	var vit_box := Panel.new()
	vit_box.anchor_left = 0.0; vit_box.anchor_top = 0.0
	vit_box.offset_left = 12; vit_box.offset_top = 10; vit_box.offset_right = 202; vit_box.offset_bottom = 112
	vit_box.add_theme_stylebox_override("panel", _mk_style(Color(0.06, 0.09, 0.14, 0.78), Color(0.32, 0.42, 0.56, 0.45), 12, 1))
	vit_box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_hud_group.add_child(vit_box)

	_hp_fill = _add_vital_row(vit_box, 10, Color(0.92, 0.22, 0.24), "heart")
	_hunger_fill = _add_vital_row(vit_box, 34, Color(0.95, 0.62, 0.14), "food")
	_thirst_fill = _add_vital_row(vit_box, 58, Color(0.18, 0.68, 0.96), "water")
	_stamina_fill = _add_vital_row(vit_box, 82, Color(0.22, 0.86, 0.44), "bolt")

	# Squad Kill Strip under Vitals (Mustafa • 0)
	var sq_pnl := Panel.new()
	sq_pnl.anchor_left = 0.0; sq_pnl.anchor_top = 0.0
	sq_pnl.offset_left = 12; sq_pnl.offset_top = 122; sq_pnl.offset_right = 202; sq_pnl.offset_bottom = 156
	sq_pnl.add_theme_stylebox_override("panel", _mk_style(Color(0.06, 0.09, 0.14, 0.80), Color(0.95, 0.52, 0.14, 0.68), 16, 2))
	sq_pnl.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_hud_group.add_child(sq_pnl)

	_tex_squad_av = TextureRect.new()
	_tex_squad_av.texture = IconGen.get_icon("skull")
	_tex_squad_av.expand_mode = TextureRect.EXPAND_IGNORE_SIZE; _tex_squad_av.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	_tex_squad_av.position = Vector2(162, 6); _tex_squad_av.size = Vector2(22, 22)
	_tex_squad_av.mouse_filter = Control.MOUSE_FILTER_IGNORE
	sq_pnl.add_child(_tex_squad_av)

	_lbl_squad = Label.new()
	_lbl_squad.text = ""
	_lbl_squad.position = Vector2(10, 4); _lbl_squad.size = Vector2(148, 26)
	_lbl_squad.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	_lbl_squad.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	_lbl_squad.add_theme_font_size_override("font_size", 14)
	sq_pnl.add_child(_lbl_squad)

	# 2. TOP-RIGHT CIRCULAR MINIMAP + DAY/CLOCK/BIOME/FPS WIDGET (Exact Screenshots 14 & 15!)
	_minimap_panel = Panel.new()
	_minimap_panel.anchor_left = 1.0; _minimap_panel.anchor_right = 1.0; _minimap_panel.anchor_top = 0.0
	_minimap_panel.offset_left = -126; _minimap_panel.offset_right = -12; _minimap_panel.offset_top = 10; _minimap_panel.offset_bottom = 124
	_minimap_panel.add_theme_stylebox_override("panel", _mk_style(Color(0.04, 0.07, 0.12, 0.85), Color(0.65, 0.78, 0.92, 0.65), 57, 2))
	_minimap_panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_hud_group.add_child(_minimap_panel)

	if game != null and game.world_map != null:
		_minimap_ctrl = game.world_map.create_minimap_widget()
		_minimap_ctrl.set_anchors_preset(Control.PRESET_FULL_RECT)
		_minimap_panel.add_child(_minimap_ctrl)

	# Register minimap as tappable to open full World Map!
	var mm_entry: Dictionary = {
		"id": "minimap_open", "node": _minimap_panel,
		"sb_idle": _minimap_panel.get_theme_stylebox("panel"),
		"sb_press": _mk_style(Color(0.10, 0.16, 0.24, 0.92), Color(1.0, 0.84, 0.30, 1.0), 57, 3),
		"on_down": func(): game.open_world_map(), "on_up": Callable(), "pressed": false,
	}
	_touch_btns.append(mm_entry)

	var info_box := Panel.new()
	info_box.anchor_left = 1.0; info_box.anchor_right = 1.0; info_box.anchor_top = 0.0
	info_box.offset_left = -336; info_box.offset_right = -134; info_box.offset_top = 10; info_box.offset_bottom = 82
	info_box.add_theme_stylebox_override("panel", _mk_style(Color(0.06, 0.09, 0.14, 0.80), Color(0.32, 0.44, 0.58, 0.50), 12, 1))
	info_box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_hud_group.add_child(info_box)

	_tex_time_ic = TextureRect.new()
	_tex_time_ic.texture = IconGen.get_icon("sun")
	_tex_time_ic.expand_mode = TextureRect.EXPAND_IGNORE_SIZE; _tex_time_ic.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	_tex_time_ic.position = Vector2(174, 9); _tex_time_ic.size = Vector2(18, 18)
	_tex_time_ic.mouse_filter = Control.MOUSE_FILTER_IGNORE
	info_box.add_child(_tex_time_ic)

	_lbl_day_time = Label.new()
	_lbl_day_time.text = "اليوم 1 • 08:00"
	_lbl_day_time.position = Vector2(10, 6); _lbl_day_time.size = Vector2(158, 24)
	_lbl_day_time.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	_lbl_day_time.add_theme_font_size_override("font_size", 14)
	info_box.add_child(_lbl_day_time)

	_tex_biome_ic = TextureRect.new()
	_tex_biome_ic.texture = IconGen.get_icon("tree")
	_tex_biome_ic.expand_mode = TextureRect.EXPAND_IGNORE_SIZE; _tex_biome_ic.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	_tex_biome_ic.position = Vector2(174, 41); _tex_biome_ic.size = Vector2(18, 18)
	_tex_biome_ic.mouse_filter = Control.MOUSE_FILTER_IGNORE
	info_box.add_child(_tex_biome_ic)

	_lbl_biome_fps = Label.new()
	_lbl_biome_fps.text = "FPS 60  •  0  •  الغابة"
	_lbl_biome_fps.position = Vector2(8, 38); _lbl_biome_fps.size = Vector2(160, 24)
	_lbl_biome_fps.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	_lbl_biome_fps.add_theme_font_size_override("font_size", 13)
	_lbl_biome_fps.add_theme_color_override("font_color", Color(0.45, 0.90, 1.0))
	info_box.add_child(_lbl_biome_fps)

	# 3. TOP-CENTER GOLDEN ACHIEVEMENT POPUP TOAST (EXACT SCREENSHOT 15!)
	_ach_banner = Panel.new()
	_ach_banner.anchor_left = 0.5; _ach_banner.anchor_right = 0.5; _ach_banner.anchor_top = 0.0
	_ach_banner.offset_left = -215; _ach_banner.offset_right = 215; _ach_banner.offset_top = 12; _ach_banner.offset_bottom = 86
	_ach_banner.add_theme_stylebox_override("panel", _mk_style(Color(0.08, 0.12, 0.20, 0.96), Color(1.0, 0.80, 0.18, 1.0), 16, 2))
	_ach_banner.visible = false
	_ach_banner.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_hud_group.add_child(_ach_banner)

	var ach_ic := TextureRect.new()
	ach_ic.texture = IconGen.get_icon("trophy")
	ach_ic.expand_mode = TextureRect.EXPAND_IGNORE_SIZE; ach_ic.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	ach_ic.position = Vector2(372, 16); ach_ic.size = Vector2(40, 40)
	ach_ic.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_ach_banner.add_child(ach_ic)

	var ach_t1 := Label.new()
	ach_t1.text = "تم إتمام إنجاز!"
	ach_t1.position = Vector2(110, 8); ach_t1.size = Vector2(252, 26)
	ach_t1.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	ach_t1.add_theme_font_size_override("font_size", 15)
	ach_t1.add_theme_color_override("font_color", Color(1.0, 0.80, 0.24))
	_ach_banner.add_child(ach_t1)

	_lbl_ach_sub = Label.new()
	_lbl_ach_sub.text = "خفيف الحركة — الرتبة 1"
	_lbl_ach_sub.position = Vector2(110, 36); _lbl_ach_sub.size = Vector2(252, 30)
	_lbl_ach_sub.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	_lbl_ach_sub.add_theme_font_size_override("font_size", 17)
	_ach_banner.add_child(_lbl_ach_sub)

	var xp_pill := Panel.new()
	xp_pill.position = Vector2(14, 20); xp_pill.size = Vector2(88, 34)
	xp_pill.add_theme_stylebox_override("panel", _mk_style(Color(0.24, 0.20, 0.08, 0.95), Color(1.0, 0.80, 0.22, 0.90), 14, 1))
	_ach_banner.add_child(xp_pill)

	_lbl_ach_xp = Label.new()
	_lbl_ach_xp.text = "+25 XP"
	_lbl_ach_xp.set_anchors_preset(Control.PRESET_FULL_RECT)
	_lbl_ach_xp.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_lbl_ach_xp.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	_lbl_ach_xp.add_theme_font_size_override("font_size", 15)
	_lbl_ach_xp.add_theme_color_override("font_color", Color(1.0, 0.86, 0.28))
	xp_pill.add_child(_lbl_ach_xp)


	# 4. TOP ACTION BUTTONS (View Eye, Pause, Emotes)
	var b_view := _add_touch_btn(_hud_group, "view", "", "eye", [0.62, 0.08, 0.62, 0.08], [-25, -25, 25, 25],
		Color(0.10, 0.14, 0.22, 0.88), Color(0.65, 0.78, 0.95, 0.65), 14, func(): game.player.toggle_view(), Callable(), 12)
	_reg_foot("view", b_view, 50.0, 50.0, true)

	var b_pause := _add_touch_btn(_hud_group, "pause", "", "pause", [0.67, 0.08, 0.67, 0.08], [-25, -25, 25, 25],
		Color(0.10, 0.14, 0.22, 0.88), Color(0.96, 0.72, 0.22, 0.72), 14, func(): game.toggle_pause(), Callable(), 12)
	_reg_foot("pause", b_pause, 50.0, 50.0, true)

	var b_em := _add_touch_btn(_hud_group, "emote_toggle", "", "dance", [0.57, 0.08, 0.57, 0.08], [-24, -24, 24, 24],
		Color(0.28, 0.12, 0.42, 0.88), Color(0.86, 0.56, 1.0, 0.75), 14, func(): toggle_emote_bar(), Callable(), 12)
	_reg_foot("emote_toggle", b_em, 48.0, 48.0, true)

	# 5. FOOT COMBAT & SURVIVAL GROUP
	_foot_group = Control.new()
	_foot_group.set_anchors_preset(Control.PRESET_FULL_RECT)
	_foot_group.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_hud_group.add_child(_foot_group)

	# Crosshair + Hitmarker
	_crosshair = Control.new()
	_crosshair.anchor_left = 0.5; _crosshair.anchor_right = 0.5; _crosshair.anchor_top = 0.5; _crosshair.anchor_bottom = 0.5
	_crosshair.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_foot_group.add_child(_crosshair)
	for r_off in [Rect2(-12, -1, 8, 2), Rect2(4, -1, 8, 2), Rect2(-1, -12, 2, 8), Rect2(-1, 4, 2, 8)]:
		var bar := ColorRect.new()
		bar.color = Color(1.0, 1.0, 1.0, 0.90)
		bar.position = r_off.position; bar.size = r_off.size
		bar.mouse_filter = Control.MOUSE_FILTER_IGNORE
		_crosshair.add_child(bar)

	_hitmarker = Label.new()
	_hitmarker.text = "X"
	_hitmarker.anchor_left = 0.5; _hitmarker.anchor_right = 0.5; _hitmarker.anchor_top = 0.5; _hitmarker.anchor_bottom = 0.5
	_hitmarker.offset_left = -16; _hitmarker.offset_right = 16; _hitmarker.offset_top = -18; _hitmarker.offset_bottom = 18
	_hitmarker.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER; _hitmarker.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	_hitmarker.add_theme_font_size_override("font_size", 24)
	_hitmarker.visible = false
	_foot_group.add_child(_hitmarker)

	# Virtual Joystick (bottom-left)
	_joy_ring = Panel.new()
	_joy_ring.anchor_left = 0.0; _joy_ring.anchor_top = 1.0; _joy_ring.anchor_bottom = 1.0
	_joy_ring.offset_left = 44; _joy_ring.offset_right = 194; _joy_ring.offset_top = -194; _joy_ring.offset_bottom = -44
	_joy_ring.add_theme_stylebox_override("panel", _mk_style(Color(0.08, 0.11, 0.16, 0.35), Color(0.85, 0.92, 1.0, 0.45), 75, 2))
	_joy_ring.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_foot_group.add_child(_joy_ring)

	_joy_knob = Panel.new()
	_joy_knob.size = Vector2(56, 56); _joy_knob.position = Vector2(47, 47)
	_joy_knob.add_theme_stylebox_override("panel", _mk_style(Color(0.85, 0.92, 1.0, 0.62), Color(1.0, 1.0, 1.0, 0.90), 28, 2))
	_joy_knob.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_joy_ring.add_child(_joy_knob)

	# Customizable Foot HUD Buttons (exact Screenshot 3, 14, 15!)
	var b_fire := _add_touch_btn(_foot_group, "fire", "", "fire", [0.23, 0.18, 0.23, 0.18], [-55, -55, 55, 55],
		Color(0.86, 0.24, 0.12, 0.78), Color(1.0, 0.72, 0.45, 0.92), 20,
		func(): game.player.fire_held = true; game.player.fire_once(),
		func(): game.player.fire_held = false, 55)
	_reg_foot("fire", b_fire, 110.0, 110.0)

	var b_scope := _add_touch_btn(_foot_group, "scope", "", "scope", [0.68, 0.27, 0.68, 0.27], [-34, -34, 34, 34],
		Color(0.10, 0.14, 0.22, 0.68), Color(0.65, 0.85, 1.0, 0.65), 14, func(): game.player.toggle_scope(), Callable(), 34)
	_reg_foot("scope", b_scope, 68.0, 68.0)

	var b_jump := _add_touch_btn(_foot_group, "jump", "", "jump", [0.78, 0.84, 0.78, 0.84], [-34, -34, 34, 34],
		Color(0.10, 0.14, 0.22, 0.72), Color(0.75, 0.88, 1.0, 0.65), 14, func(): game.player.jump_down(), func(): game.player.jump_up(), 34)
	_reg_foot("jump", b_jump, 68.0, 68.0)

	var b_crouch := _add_touch_btn(_foot_group, "crouch", "", "crouch", [0.66, 0.56, 0.66, 0.56], [-30, -30, 30, 30],
		Color(0.10, 0.14, 0.22, 0.72), Color(0.95, 0.76, 0.28, 0.65), 14, func(): game.player.crouch_down(), func(): game.player.crouch_up(), 30)
	_reg_foot("crouch", b_crouch, 60.0, 60.0)

	var b_prone := _add_touch_btn(_foot_group, "prone", "", "prone", [0.67, 0.72, 0.67, 0.72], [-30, -30, 30, 30],
		Color(0.10, 0.14, 0.22, 0.72), Color(0.95, 0.75, 0.30, 0.70), 14, func(): game.player.toggle_prone(), Callable(), 40)
	_reg_foot("prone", b_prone, 60.0, 60.0)

	var b_reload := _add_touch_btn(_foot_group, "reload", "", "reload", [0.86, 0.54, 0.86, 0.54], [-32, -32, 32, 32],
		Color(0.10, 0.14, 0.22, 0.72), Color(0.55, 0.88, 1.0, 0.65), 14, func(): game.player.start_reload(), Callable(), 32)
	_reg_foot("reload", b_reload, 64.0, 64.0)

	var b_gren := _add_touch_btn(_foot_group, "grenade", "", "grenade", [0.88, 0.72, 0.88, 0.72], [-28, -28, 28, 28],
		Color(0.45, 0.18, 0.08, 0.78), Color(1.0, 0.62, 0.25, 0.75), 14, func(): game.player.throw_grenade(), Callable(), 28)
	_reg_foot("grenade", b_gren, 56.0, 56.0)

	var b_craft := _add_touch_btn(_foot_group, "craft", "صناعة", "backpack", [0.85, 0.24, 0.85, 0.24], [-54, -22, 54, 22],
		Color(0.10, 0.14, 0.22, 0.86), Color(0.95, 0.54, 0.22, 0.72), 15, func(): game.open_crafting("craft"), Callable(), 14)
	_reg_foot("craft", b_craft, 108.0, 44.0, true)

	_btn_rotate_ref = _add_touch_btn(_foot_group, "build_rotate", "⟲", "", [0.74, 0.16, 0.74, 0.16], [-24, -24, 24, 24],
		Color(0.14, 0.14, 0.20, 0.86), Color(0.7, 0.7, 0.9, 0.7), 18, func(): game.action_build_rotate(), Callable(), 20)
	_btn_rotate_ref["node"].visible = false
	_btn_piece_ref = _add_touch_btn(_foot_group, "build_piece", "قطعة", "", [0.74, 0.49, 0.74, 0.49], [-30, -22, 30, 22],
		Color(0.14, 0.14, 0.20, 0.86), Color(0.95, 0.70, 0.28, 0.78), 13, func(): game.action_build_cycle_piece(1), Callable(), 18)
	_btn_piece_ref["node"].visible = false
	_btn_mat_ref = _add_touch_btn(_foot_group, "build_mat", "مادة", "", [0.74, 0.27, 0.74, 0.27], [-26, -22, 26, 22],
		Color(0.14, 0.14, 0.20, 0.86), Color(0.7, 0.7, 0.9, 0.7), 13, func(): game.action_build_cycle_mat(), Callable(), 18)
	_btn_mat_ref["node"].visible = false
	_btn_dismantle_ref = _add_touch_btn(_foot_group, "build_x", "فك", "", [0.74, 0.38, 0.74, 0.38], [-26, -22, 26, 22],
		Color(0.30, 0.08, 0.08, 0.86), Color(0.95, 0.4, 0.4, 0.78), 13, func(): game.action_build_dismantle(), Callable(), 18)
	_btn_dismantle_ref["node"].visible = false

	var b_fl := _add_touch_btn(_foot_group, "flashlight", "", "flashlight", [0.87, 0.35, 0.87, 0.35], [-24, -24, 24, 24],
		Color(0.10, 0.14, 0.22, 0.78), Color(1.0, 0.88, 0.42, 0.65), 14, func(): game.player.toggle_flashlight(), Callable(), 14)
	_reg_foot("flashlight", b_fl, 48.0, 48.0, true)

	var b_sp := _add_touch_btn(_foot_group, "sprint", "", "sprint", [0.94, 0.37, 0.94, 0.37], [-28, -28, 28, 28],
		Color(0.10, 0.14, 0.22, 0.76), Color(0.45, 0.90, 0.55, 0.68), 14, func(): game.player.toggle_auto_run(), Callable(), 28)
	_reg_foot("sprint", b_sp, 56.0, 56.0)

	# Context-Sensitive Green Interact Button (Vehicle, Loot Crates, Doors, Gas Pumps, Ores, Trader!)
	_btn_interact = _add_touch_btn(_foot_group, "interact", "تفاعل", "hand", [0.75, 0.44, 0.75, 0.44], [-78, -26, 78, 26],
		Color(0.12, 0.58, 0.28, 0.92), Color(0.50, 1.0, 0.66, 0.95), 15, func(): game.action_interact(), Callable(), 22)
	(_btn_interact["node"] as Control).visible = false
	_reg_foot("interact", _btn_interact, 156.0, 52.0, true)

	_lbl_down = Label.new()
	_lbl_down.anchor_left = 0.2; _lbl_down.anchor_right = 0.8
	_lbl_down.anchor_top = 0.2; _lbl_down.anchor_bottom = 0.2
	_lbl_down.offset_bottom = 40
	_lbl_down.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_lbl_down.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_lbl_down.add_theme_font_size_override("font_size", 26)
	_lbl_down.add_theme_constant_override("outline_size", 8)
	_lbl_down.add_theme_color_override("font_outline_color", Color.BLACK)
	_lbl_down.add_theme_color_override("font_color", Color(1.0, 0.42, 0.34))
	_lbl_down.visible = false
	_hud_group.add_child(_lbl_down)
	_btn_give_up = _add_touch_btn(_hud_group, "give_up", "استسلم", "", [0.5, 0.3, 0.5, 0.3], [-70, -22, 70, 22],
		Color(0.42, 0.08, 0.08, 0.90), Color(1.0, 0.45, 0.40, 0.9), 17, func(): game.give_up())
	(_btn_give_up["node"] as Control).visible = false

	# Mic, Speaker & Chat buttons (customizable!)
	var b_mic := _add_touch_btn(_hud_group, "mic", "", "mic", [0.52, 0.08, 0.52, 0.08], [-22, -22, 22, 22],
		Color(0.10, 0.24, 0.36, 0.84), Color(0.42, 0.85, 1.0, 0.72), 14,
		func(): _set_mic(not _mic_on), Callable(), 12)
	_reg_foot("mic", b_mic, 44.0, 44.0, true)

	var b_spk := _add_touch_btn(_hud_group, "speaker", "", "speaker", [0.47, 0.08, 0.47, 0.08], [-22, -22, 22, 22],
		Color(0.10, 0.24, 0.36, 0.84), Color(0.42, 0.85, 1.0, 0.72), 14,
		func(): _set_speaker(not _spk_on), Callable(), 12)
	_reg_foot("speaker", b_spk, 44.0, 44.0, true)

	var b_chat := _add_touch_btn(_hud_group, "chat", "", "chat", [0.42, 0.08, 0.42, 0.08], [-22, -22, 22, 22],
		Color(0.10, 0.24, 0.36, 0.84), Color(0.42, 0.85, 1.0, 0.72), 14,
		func(): game.open_chat(), Callable(), 12)
	_reg_foot("chat", b_chat, 44.0, 44.0, true)
	_voice_btns = [b_mic, b_spk, b_chat]
	_set_btn_icon(b_mic, "mic_off")
	for vb in _voice_btns:
		(vb["node"] as Control).visible = false
	_build_chat()

	# 6. DURABILITY / AMMO PILL ABOVE HOTBAR (Exact Screenshots 14 & 15: "45 / 45 🪓"!)
	_pill_dur = Panel.new()
	_pill_dur.anchor_left = 0.5; _pill_dur.anchor_right = 0.5; _pill_dur.anchor_top = 1.0; _pill_dur.anchor_bottom = 1.0
	_pill_dur.offset_left = -74; _pill_dur.offset_right = 74; _pill_dur.offset_top = -114; _pill_dur.offset_bottom = -82
	_pill_dur.add_theme_stylebox_override("panel", _mk_style(Color(0.06, 0.08, 0.13, 0.86), Color(0.40, 0.50, 0.64, 0.50), 16, 1))
	_pill_dur.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_foot_group.add_child(_pill_dur)

	_tex_dur_ic = TextureRect.new()
	_tex_dur_ic.texture = IconGen.get_icon("axe")
	_tex_dur_ic.expand_mode = TextureRect.EXPAND_IGNORE_SIZE; _tex_dur_ic.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	_tex_dur_ic.position = Vector2(114, 5); _tex_dur_ic.size = Vector2(22, 22)
	_tex_dur_ic.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_pill_dur.add_child(_tex_dur_ic)

	_lbl_dur = Label.new()
	_lbl_dur.text = "45 / 45"
	_lbl_dur.position = Vector2(10, 2); _lbl_dur.size = Vector2(100, 28)
	_lbl_dur.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER; _lbl_dur.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	_lbl_dur.add_theme_font_size_override("font_size", 15)
	_pill_dur.add_child(_lbl_dur)

	# Hotbar container (bottom-center)
	_hotbar_container = Control.new()
	_hotbar_container.anchor_left = 0.5; _hotbar_container.anchor_right = 0.5; _hotbar_container.anchor_top = 1.0; _hotbar_container.anchor_bottom = 1.0
	_hotbar_container.offset_left = -310; _hotbar_container.offset_right = 310; _hotbar_container.offset_top = -78; _hotbar_container.offset_bottom = -10
	_hotbar_container.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_foot_group.add_child(_hotbar_container)
	rebuild_hotbar()

	# Emote popup bar
	_build_emote_bar()

	# 7. VEHICLE DRIVING HUD (EXACT SCREENSHOT 4!)
	_drive_group = Control.new()
	_drive_group.set_anchors_preset(Control.PRESET_FULL_RECT)
	_drive_group.visible = false
	_drive_group.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_hud_group.add_child(_drive_group)

	var v_sl := _add_touch_btn(_drive_group, "steer_l", "", "arrow_left", [0.11, 0.81, 0.11, 0.81], [-40, -40, 40, 40],
		Color(0.10, 0.14, 0.22, 0.82), Color(0.75, 0.85, 0.96, 0.65), 18,
		func(): game.vehicle.input_steer = 1.0, func(): game.vehicle.input_steer = 0.0, 40)
	_reg_veh("steer_l", v_sl, 80.0, 80.0)

	var v_sr := _add_touch_btn(_drive_group, "steer_r", "", "arrow_right", [0.24, 0.81, 0.24, 0.81], [-40, -40, 40, 40],
		Color(0.10, 0.14, 0.22, 0.82), Color(0.75, 0.85, 0.96, 0.65), 18,
		func(): game.vehicle.input_steer = -1.0, func(): game.vehicle.input_steer = 0.0, 40)
	_reg_veh("steer_r", v_sr, 80.0, 80.0)

	var v_brk := _add_touch_btn(_drive_group, "brake", "", "brake", [0.66, 0.83, 0.66, 0.83], [-32, -32, 32, 32],
		Color(0.16, 0.14, 0.18, 0.84), Color(0.95, 0.34, 0.28, 0.82), 16,
		func(): game.vehicle.input_brake = 1.0, func(): game.vehicle.input_brake = 0.0, 32)
	_reg_veh("brake", v_brk, 64.0, 64.0)

	var v_rev := _add_touch_btn(_drive_group, "reverse", "", "arrow_down", [0.77, 0.80, 0.77, 0.80], [-36, -36, 36, 36],
		Color(0.10, 0.14, 0.22, 0.84), Color(0.75, 0.85, 0.96, 0.65), 16,
		func(): game.vehicle.input_throttle = -0.85, func(): game.vehicle.input_throttle = 0.0, 36)
	_reg_veh("reverse", v_rev, 72.0, 72.0)

	var v_gas := _add_touch_btn(_drive_group, "gas", "", "fire", [0.90, 0.76, 0.90, 0.76], [-44, -44, 44, 44],
		Color(0.74, 0.20, 0.12, 0.86), Color(1.0, 0.66, 0.32, 0.92), 18,
		func(): game.vehicle.input_throttle = 1.0, func(): game.vehicle.input_throttle = 0.0, 44)
	_reg_veh("gas", v_gas, 88.0, 88.0)
	_drive_only = [v_sl, v_sr, v_brk, v_rev, v_gas]

	var v_ex := _add_touch_btn(_drive_group, "veh_exit", "نزول", "exit", [0.76, 0.55, 0.76, 0.55], [-52, -24, 52, 24],
		Color(0.56, 0.14, 0.14, 0.90), Color(1.0, 0.48, 0.42, 0.88), 16,
		func(): game.toggle_vehicle(), Callable(), 20)
	_reg_veh("veh_exit", v_ex, 104.0, 48.0, true)

	var v_lt := _add_touch_btn(_drive_group, "veh_lights", "", "flashlight", [0.89, 0.56, 0.89, 0.56], [-28, -28, 28, 28],
		Color(0.10, 0.16, 0.24, 0.84), Color(1.0, 0.86, 0.36, 0.75), 14,
		func(): game.vehicle.toggle_headlights(), Callable(), 28)
	_reg_veh("veh_lights", v_lt, 56.0, 56.0)

	# Seat selector, bottom right
	_sb_seat_taken = _mk_style(Color(0.02, 0.02, 0.03, 0.96), Color(0.30, 0.30, 0.33, 0.90), 10, 2)
	_seat_btns.clear()
	for s_i in range(6):
		var seat_no: int = s_i + 1
		var col_x: float = -46.0 if (s_i % 2 == 0) else -94.0
		var row_y: float = -132.0 + float(s_i / 2) * 44.0
		var sb := _add_touch_btn(_drive_group, "seat_" + str(seat_no), str(seat_no), "", [1.0, 1.0, 1.0, 1.0], [col_x - 36, row_y, col_x, row_y + 38],
			Color(0.12, 0.18, 0.28, 0.86), Color(0.50, 0.74, 0.96, 0.65), 15,
			func(): game.vehicle.select_seat(seat_no), Callable(), 10)
		_seat_btns.append(sb)

func _build_emote_bar() -> void:
	_emote_bar = Panel.new()
	_emote_bar.anchor_left = 0.5; _emote_bar.anchor_right = 0.5; _emote_bar.anchor_top = 0.5; _emote_bar.anchor_bottom = 0.5
	_emote_bar.offset_left = -260; _emote_bar.offset_right = 260; _emote_bar.offset_top = -125; _emote_bar.offset_bottom = 125
	_emote_bar.add_theme_stylebox_override("panel", _mk_style(Color(0.06, 0.08, 0.14, 0.94), Color(0.84, 0.48, 1.0, 0.85), 18, 2))
	_emote_bar.visible = false
	_emote_bar.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_foot_group.add_child(_emote_bar)

	var ems: Array[Dictionary] = GameData.get_emotes()
	for i in range(ems.size()):
		var em: Dictionary = ems[i]
		var eid: String = str(em["id"])
		var col_i: int = i % 4
		var row_i: int = i / 4
		var x0: float = 14.0 + float(col_i) * 124.0
		var y0: float = 18.0 + float(row_i) * 108.0
		_add_touch_btn(_emote_bar, "em_" + eid, str(em["name"]), "dance", [0.0, 0.0, 0.0, 0.0], [x0, y0, x0 + 114, y0 + 92],
			Color(0.14, 0.12, 0.24, 0.94), Color(0.75, 0.50, 1.0, 0.72), 13,
			func(): _emote_bar.visible = false; game.player.play_emote(eid), Callable(), 12, true)

func toggle_emote_bar() -> void:
	if _emote_bar != null:
		_emote_bar.visible = not _emote_bar.visible

func rebuild_hotbar() -> void:
	if _hotbar_container == null or game == null or game.player == null:
		return
	for hb in _hotbar_btns:
		_touch_btns.erase(hb)
		var nd: Node = hb["node"]
		if is_instance_valid(nd):
			nd.queue_free()
	_hotbar_btns.clear()

	var weps: Array[Dictionary] = game.player.weapons
	var n: int = weps.size()
	if n <= 0:
		return
	var gap: float = 6.0
	var slot_w: float = minf(64.0, (660.0 - float(n - 1) * gap) / float(n))
	var total_w: float = float(n) * slot_w + float(n - 1) * gap
	var start_x: float = 310.0 - total_w * 0.5
	for i in range(n):
		var w: Dictionary = weps[i]
		var wid: String = str(w["id"])
		var x0: float = start_x + float(i) * (slot_w + gap)
		var idx: int = i
		var e: Dictionary = _add_touch_btn(_hotbar_container, "wep_" + str(i), str(w["short"]), IconGen.weapon_icon_name(wid),
			[0.0, 0.0, 0.0, 0.0], [x0, 4, x0 + slot_w, 64],
			Color(0.08, 0.11, 0.17, 0.84), Color(0.45, 0.55, 0.68, 0.58), 11,
			func(): game.player.select_weapon(idx), Callable(), 10, true)
		_hotbar_btns.append(e)

func _build_pause_menu() -> void:
	_pause_overlay = Control.new()
	_pause_overlay.set_anchors_preset(Control.PRESET_FULL_RECT)
	_pause_overlay.visible = false
	_pause_overlay.mouse_filter = Control.MOUSE_FILTER_STOP
	_root.add_child(_pause_overlay)

	var dim := ColorRect.new()
	dim.set_anchors_preset(Control.PRESET_FULL_RECT)
	dim.color = Color(0.02, 0.04, 0.08, 0.78)
	dim.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_pause_overlay.add_child(dim)

	var card := Panel.new()
	card.anchor_left = 0.5; card.anchor_right = 0.5; card.anchor_top = 0.5; card.anchor_bottom = 0.5
	card.offset_left = -220; card.offset_right = 220; card.offset_top = -195; card.offset_bottom = 195
	card.add_theme_stylebox_override("panel", _mk_style(Color(0.07, 0.10, 0.16, 0.96), Color(0.95, 0.52, 0.14, 0.85), 20, 2))
	card.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_pause_overlay.add_child(card)

	var title := Label.new()
	title.text = "إيقاف مؤقت — تم حفظ العالم"
	title.set_anchors_preset(Control.PRESET_TOP_WIDE); title.offset_top = 18; title.offset_bottom = 58
	title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	title.add_theme_font_size_override("font_size", 22)
	title.add_theme_color_override("font_color", Color(1.0, 0.82, 0.30))
	card.add_child(title)

	_add_touch_btn(card, "p_resume", "استئناف اللعب", "play", [0.5, 0.0, 0.5, 0.0], [-165, 68, 165, 120],
		Color(0.14, 0.62, 0.28, 0.95), Color(0.55, 1.0, 0.65, 0.95), 19, func(): game.resume_game(), Callable(), 14)
	_add_touch_btn(card, "p_map", "خريطة العالم", "map", [0.5, 0.0, 0.5, 0.0], [-165, 130, 165, 182],
		Color(0.12, 0.44, 0.68, 0.95), Color(0.45, 0.85, 1.0, 0.90), 18, func(): game.resume_game(); game.open_world_map(), Callable(), 14)
	_add_touch_btn(card, "p_set", "الإعدادات", "settings", [0.5, 0.0, 0.5, 0.0], [-165, 192, 165, 244],
		Color(0.16, 0.22, 0.32, 0.95), Color(0.65, 0.78, 0.96, 0.75), 18, func(): game.modals.open_modal("settings"), Callable(), 14)
	_add_touch_btn(card, "p_lobby", "حفظ والعودة للوبي", "exit", [0.5, 0.0, 0.5, 0.0], [-165, 254, 165, 306],
		Color(0.60, 0.16, 0.14, 0.95), Color(1.0, 0.48, 0.42, 0.90), 18, func(): game.return_to_lobby(), Callable(), 14)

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
	card.offset_left = -220; card.offset_right = 220; card.offset_top = -135; card.offset_bottom = 135
	card.add_theme_stylebox_override("panel", _mk_style(Color(0.10, 0.05, 0.07, 0.96), Color(0.95, 0.25, 0.20, 0.88), 20, 3))
	card.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_death_overlay.add_child(card)

	var title := Label.new()
	title.text = "لقد سقطت في المعركة!"
	title.set_anchors_preset(Control.PRESET_TOP_WIDE); title.offset_top = 24; title.offset_bottom = 72
	title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	title.add_theme_font_size_override("font_size", 26)
	title.add_theme_color_override("font_color", Color(1.0, 0.35, 0.30))
	card.add_child(title)

	_add_touch_btn(card, "respawn", "عودة للقتال", "reload", [0.5, 0.0, 0.5, 0.0], [-155, 92, 155, 152],
		Color(0.14, 0.62, 0.28, 0.95), Color(0.55, 1.0, 0.65, 0.95), 20, func(): game.respawn_player(), Callable(), 14)
	_add_touch_btn(card, "death_lobby", "العودة للوبي", "exit", [0.5, 0.0, 0.5, 0.0], [-155, 170, 155, 228],
		Color(0.22, 0.26, 0.36, 0.94), Color(0.75, 0.84, 0.96, 0.85), 18, func(): game.return_to_lobby(), Callable(), 14)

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
		if _pause_overlay != null: _pause_overlay.visible = false
		if _death_overlay != null: _death_overlay.visible = false
		if _scope_overlay != null: _scope_overlay.visible = false
		if _emote_bar != null: _emote_bar.visible = false
		_release_all_touches()
	else:
		apply_custom_layout()

func show_pause(flag: bool) -> void:
	if _pause_overlay != null: _pause_overlay.visible = flag
	if _hud_group != null: _hud_group.visible = not flag
	if flag:
		if _emote_bar != null: _emote_bar.visible = false
		_scope_overlay.visible = false
		_release_all_touches()

# Clears the controls for a cutscene; show_death still works on top of it.
func hide_for_cinematic() -> void:
	if _hud_group != null: _hud_group.visible = false
	if _scope_overlay != null: _scope_overlay.visible = false
	if _emote_bar != null: _emote_bar.visible = false
	if _pause_overlay != null: _pause_overlay.visible = false
	_release_all_touches()

func show_death(flag: bool) -> void:
	if _death_overlay != null: _death_overlay.visible = flag
	if flag:
		if _emote_bar != null: _emote_bar.visible = false
		_scope_overlay.visible = false
		_release_all_touches()

# In-game text popups were removed; callers stay so the messages can be routed
# elsewhere without touching them.
func show_toast(_msg: String, _dur: float = 2.4) -> void:
	pass

func show_achievement_toast(subtitle: String, xp_reward: int) -> void:
	if _ach_banner == null:
		return
	_lbl_ach_sub.text = subtitle
	_lbl_ach_xp.text = "+%d XP" % xp_reward
	_ach_banner.visible = true
	_ach_t = 4.2
	if game != null and game.sfx != null:
		game.sfx.play("achievement", -3.0, 0.0)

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

func _set_mic(on: bool) -> void:
	_mic_on = on
	_set_btn_icon(_voice_btns[0], "mic" if on else "mic_off")
	if game.voice != null:
		game.voice.set_mic(on)

func _set_speaker(on: bool) -> void:
	_spk_on = on
	_set_btn_icon(_voice_btns[1], "speaker" if on else "speaker_off")
	if game.voice != null:
		game.voice.set_speaker(on)

const CHAT_PHRASES: Array[String] = ["تعال هنا", "انتبه! زومبي", "اركب السيارة", "أحتاج مساعدة", "يلا نمشي", "تمام"]

var _chat_panel: Control
var _chat_log: Label
var _chat_lines: Array = [] # [text, seconds left]

func _build_chat() -> void:
	_chat_log = Label.new()
	_chat_log.position = Vector2(14, 160)
	_chat_log.size = Vector2(300, 100)
	_chat_log.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_chat_log.add_theme_font_size_override("font_size", 14)
	_chat_log.add_theme_color_override("font_outline_color", Color(0.0, 0.0, 0.0, 0.85))
	_chat_log.add_theme_constant_override("outline_size", 4)
	_hud_group.add_child(_chat_log)
	_chat_panel = Control.new()
	_chat_panel.set_anchors_preset(Control.PRESET_FULL_RECT)
	_chat_panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_chat_panel.visible = false
	_hud_group.add_child(_chat_panel)
	for i in CHAT_PHRASES.size():
		var text: String = CHAT_PHRASES[i]
		var x: float = -158.0 + float(i % 2) * 160.0
		var y: float = -90.0 + float(i / 2) * 52.0
		_add_touch_btn(_chat_panel, "say_%d" % i, text, "", [0.5, 0.45, 0.5, 0.45], [x, y, x + 156.0, y + 46.0],
			Color(0.07, 0.11, 0.18, 0.94), Color(0.42, 0.85, 1.0, 0.72), 15,
			func():
				_chat_panel.visible = false
				game.send_chat(text), Callable(), 12)

func toggle_chat() -> void:
	_chat_panel.visible = not _chat_panel.visible

func show_chat(who: String, text: String) -> void:
	_chat_lines.append([who + ": " + text, 6.0])
	while _chat_lines.size() > 4:
		_chat_lines.pop_front()

func _update_chat(delta: float, friends: bool) -> void:
	for line in _chat_lines:
		line[1] -= delta
	_chat_lines = _chat_lines.filter(func(l): return l[1] > 0.0)
	_chat_log.text = "\n".join(_chat_lines.map(func(l): return l[0]))
	if not friends:
		_chat_panel.visible = false

func _set_btn_icon(entry: Dictionary, icon: String) -> void:
	for c in (entry["node"] as Control).get_children():
		if c is TextureRect:
			(c as TextureRect).texture = IconGen.get_icon(icon)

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
	if (game.modals != null and game.modals.is_open()) or (game.world_map != null and game.world_map.is_map_open) or (game.crafting_ui != null and game.crafting_ui.is_open_flag):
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
				if cb.is_valid(): cb.call()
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
				if is_instance_valid(nd): nd.add_theme_stylebox_override("panel", btn["sb_idle"])
				var cb_up: Callable = btn["on_up"]
				if cb_up.is_valid(): cb_up.call()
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
					if cb.is_valid(): cb.call()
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
					if is_instance_valid(nd): nd.add_theme_stylebox_override("panel", btn["sb_idle"])
					var cb_up: Callable = btn["on_up"]
					if cb_up.is_valid(): cb_up.call()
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

	elif event is InputEventKey and event.pressed and not event.echo:
		var ke := event as InputEventKey
		if not game.is_playing:
			if ke.keycode == KEY_ESCAPE and _pause_overlay.visible:
				game.resume_game()
			return
		if ke.keycode == KEY_ESCAPE and _trader_overlay != null and _trader_overlay.visible:
			show_trader(false)
			return
		var kb: Dictionary = game.settings.keybinds if game.settings != null else GameSettings.default_keybinds()
		if game.player.build_mode and ke.keycode == KEY_Q: game.action_build_rotate()
		elif game.player.build_mode and ke.keycode == KEY_M: game.action_build_cycle_mat()
		elif game.player.build_mode and ke.keycode == KEY_X: game.action_build_dismantle()
		elif ke.keycode == int(kb.get("jump", KEY_SPACE)): game.player.jump()
		elif ke.keycode == int(kb.get("crouch", KEY_C)): game.player.toggle_crouch()
		elif ke.keycode == int(kb.get("prone", KEY_Z)): game.player.toggle_prone()
		elif ke.keycode == int(kb.get("reload", KEY_R)): game.player.start_reload()
		elif ke.keycode == int(kb.get("grenade", KEY_G)): game.player.throw_grenade()
		elif ke.keycode == int(kb.get("view", KEY_V)): game.player.toggle_view()
		elif ke.keycode == int(kb.get("interact", KEY_E)): game.action_interact()
		elif ke.keycode == int(kb.get("craft", KEY_TAB)): game.open_crafting("craft")
		elif ke.keycode == int(kb.get("map", KEY_M)): game.open_world_map()
		elif ke.keycode == int(kb.get("flashlight", KEY_F)): game.player.toggle_flashlight()
		elif ke.keycode == int(kb.get("build", KEY_B)): game.action_toggle_build()
		elif ke.keycode == int(kb.get("emote", KEY_H)): toggle_emote_bar()
		elif ke.keycode == KEY_F: game.action_interact()
		elif ke.keycode == KEY_H: toggle_emote_bar()
		elif ke.keycode == KEY_ESCAPE: game.toggle_pause()
		elif ke.keycode >= KEY_1 and ke.keycode <= KEY_9:
			game.player.select_weapon(ke.keycode - KEY_1)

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
		if _hit_t <= 0.0: _hitmarker.visible = false
	if _ach_t > 0.0:
		_ach_t -= delta
		if _ach_t <= 0.0: _ach_banner.visible = false

	if not visible or game == null or not game.is_playing:
		return

	# Desktop WASD fallback when touch joystick inactive
	if _joy_finger == -1 and game.player != null and not (_trader_overlay != null and _trader_overlay.visible):
		var kb: Dictionary = game.settings.keybinds if game.settings != null else GameSettings.default_keybinds()
		if not game.in_vehicle:
			var kx: float = (1.0 if Input.is_key_pressed(int(kb.get("move_right", KEY_D))) else 0.0) - (1.0 if Input.is_key_pressed(int(kb.get("move_left", KEY_A))) else 0.0)
			var ky: float = (1.0 if Input.is_key_pressed(int(kb.get("move_back", KEY_S))) else 0.0) - (1.0 if Input.is_key_pressed(int(kb.get("move_fwd", KEY_W))) else 0.0)
			if absf(kx) + absf(ky) > 0.01 or Input.get_connected_joypads().is_empty():
				game.player.move_input = Vector2(kx, ky)
				game.player.sprint_pressed = Input.is_key_pressed(int(kb.get("sprint", KEY_SHIFT)))
		elif game.vehicle != null and not _finger_to_btn.values().any(func(b): return b["id"] in ["steer_l", "steer_r", "gas", "reverse", "brake"]):
			var ks: float = (1.0 if Input.is_key_pressed(KEY_A) else 0.0) - (1.0 if Input.is_key_pressed(KEY_D) else 0.0)
			var kt: float = (1.0 if Input.is_key_pressed(KEY_W) else 0.0) - (1.0 if Input.is_key_pressed(KEY_S) else 0.0)
			game.vehicle.input_steer = ks
			game.vehicle.input_throttle = kt
			game.vehicle.input_brake = 1.0 if Input.is_key_pressed(KEY_SPACE) else 0.0
	elif _trader_overlay != null and _trader_overlay.visible and game.player != null:
		game.player.move_input = Vector2.ZERO
		game.player.fire_held = false

	# 1. Update 4 Survival Vitals + Squad Strip
	_hp_fill.size.x = 146.0 * clampf(game.player.hp / game.player.max_hp, 0.0, 1.0)
	_hunger_fill.size.x = 146.0 * clampf(game.player.hunger / 100.0, 0.0, 1.0)
	_thirst_fill.size.x = 146.0 * clampf(game.player.thirst / 100.0, 0.0, 1.0)
	_stamina_fill.size.x = 146.0 * clampf(game.player.stamina / 100.0, 0.0, 1.0)
	if game.profile != null:
		_lbl_squad.text = "زومبي: %d   موتي: %d" % [game.kills, game.deaths]

	# 2. Update Day/Clock/Biome/FPS + Circular Minimap redraw (15 Hz smooth)
	_update_breath_label()
	var hr_f: float = game.clock_hour()
	var hr: int = int(floor(hr_f))
	var mn: int = int(floor((hr_f - float(hr)) * 60.0))
	var ppos: Vector3 = game.map_position()
	var bio_id: String = game.world.get_biome_at(ppos.x, ppos.z) if game.world != null else "forest"
	var bio_ar: String = game.world.get_biome_name_ar(ppos.x, ppos.z) if game.world != null else "الغابة"
	if game.in_cave:
		bio_ar = "الكهف"
	_lbl_day_time.text = "اليوم %d • %02d:%02d" % [game.day_num, hr, mn]
	_lbl_biome_fps.text = "FPS %d • %s" % [int(Engine.get_frames_per_second()), bio_ar]
	_tex_time_ic.texture = IconGen.get_icon("moon" if game.is_night() else "sun")
	_tex_biome_ic.texture = IconGen.get_icon("snow" if bio_id == "snow" else ("cactus" if bio_id == "desert" else "tree"))

	_minimap_redraw_t += delta
	if _minimap_redraw_t >= 0.08 and _minimap_ctrl != null:
		_minimap_redraw_t = 0.0
		_minimap_ctrl.queue_redraw()

	_foot_group.visible = not game.in_vehicle
	var friends: bool = game.cloud != null and game.cloud.has_friends()
	for vb in _voice_btns:
		(vb["node"] as Control).visible = friends
	_update_chat(delta, friends)
	if not friends and _mic_on:
		_set_mic(false)
	_drive_group.visible = game.in_vehicle

	if game.in_vehicle and game.vehicle != null:
		_scope_overlay.visible = false
		_crosshair.visible = false
		for si in range(_seat_btns.size()):
			var sb_e: Dictionary = _seat_btns[si]
			var pnl: Panel = sb_e["node"]
			pnl.visible = si < game.vehicle.seat_count
			var active: bool = (si + 1 == game.vehicle.seat_idx)
			var taken: bool = game.vehicle.seat_taken(si + 1)
			pnl.add_theme_stylebox_override("panel", _sb_seat_taken if taken else (_sb_hotbar_active if active else sb_e["sb_idle"]))
			(sb_e["label"] as Label).modulate = Color(0.40, 0.40, 0.42) if taken else Color.WHITE
		# A passenger has no wheel, pedals or brake.
		var steering: bool = game.vehicle.seat_idx == 1 and (game.settings == null or game.settings.touch_controls)
		for e in _drive_only:
			(e["node"] as Panel).visible = steering
	else:
		# Durability / Ammo Pill above Hotbar (Exact Screenshots 14 & 15!)
		var w: Dictionary = game.player.current_weapon()
		var wid: String = str(w["id"])
		_tex_dur_ic.texture = IconGen.get_icon(IconGen.weapon_icon_name(wid))
		if game.player.build_mode:
			var s: Structures = game.world.structures if game.world != null else null
			_lbl_dur.text = s.ghost_info if s != null else "وضع البناء"
			_btn_piece_ref["node"].visible = true
			_btn_rotate_ref["node"].visible = true
			_btn_mat_ref["node"].visible = s != null and s.sel_place == ""
			_btn_dismantle_ref["node"].visible = true
		else:
			_btn_piece_ref["node"].visible = false
			_btn_rotate_ref["node"].visible = false
			_btn_mat_ref["node"].visible = false
			_btn_dismantle_ref["node"].visible = false
			if game.player._reload_t > 0.0:
				_lbl_dur.text = "تلقيم..."
			elif GameData.is_melee_weapon(wid):
				var cur_d: int = game.inventory.get_durability(wid) if game.inventory != null else -1
				var max_d: int = game.inventory.get_max_durability(wid) if game.inventory != null else -1
				_lbl_dur.text = ("%d / %d" % [cur_d, max_d]) if max_d > 0 else str(w["short"])
			else:
				_lbl_dur.text = "%d / %d" % [int(w["cur"]), int(w["res"])]

		var downed: bool = game.player.downed
		_lbl_down.visible = downed
		(_btn_give_up["node"] as Control).visible = downed
		if downed:
			_lbl_down.text = "صديقك يسعفك..." if game.squad.being_revived() else "أنت مصاب! ازحف وانتظر صديقك — %d" % ceili(game.player.down_t)

		var show_scope: bool = game.player.scoped and wid == "sniper"
		_scope_overlay.visible = show_scope
		_crosshair.visible = not show_scope

		# Context Interact button (Vehicle OR nearest Loot Crate / Door / Gas Pump / Ore / Trader!)
		var car: TacticalVehicle = game.nearest_vehicle()
		var near_it: Dictionary = game.world.find_nearest_interactable(game.player.global_position, 4.2) if game.world != null else {}
		var hose_text: String = game.hose.prompt() if game.hose != null else ""
		var help_text: String = game.squad.prompt() if game.squad != null else ""
		if help_text != "":
			(_btn_interact["node"] as Control).visible = true
			if _btn_interact["label"] != null: (_btn_interact["label"] as Label).text = help_text
		elif hose_text != "":
			(_btn_interact["node"] as Control).visible = true
			if _btn_interact["label"] != null: (_btn_interact["label"] as Label).text = hose_text
		elif car != null:
			(_btn_interact["node"] as Control).visible = true
			if _btn_interact["label"] != null: (_btn_interact["label"] as Label).text = "ركوب %s (%d)" % [str(car.spec["name"]), car.seat_count]
		elif not near_it.is_empty():
			(_btn_interact["node"] as Control).visible = true
			if _btn_interact["label"] != null: (_btn_interact["label"] as Label).text = str(near_it.get("label", "تفاعل"))
		else:
			(_btn_interact["node"] as Control).visible = false

		for i in range(_hotbar_btns.size()):
			var hb: Dictionary = _hotbar_btns[i]
			var active: bool = (i == game.player.cur_wep_idx)
			var pnl: Panel = hb["node"]
			if active:
				pnl.add_theme_stylebox_override("panel", _sb_hotbar_active)
			elif not bool(hb["pressed"]):
				pnl.add_theme_stylebox_override("panel", hb["sb_idle"])

var _lbl_breath: Label

func _update_breath_label() -> void:
	var p: PlayerController = game.player
	var show: bool = p.swimming and (p.head_under or p.breath < 99.0)
	if _lbl_breath == null:
		if not show:
			return
		_lbl_breath = Label.new()
		_lbl_breath.set_anchors_preset(Control.PRESET_CENTER_TOP)
		_lbl_breath.offset_left = -160.0
		_lbl_breath.offset_right = 160.0
		_lbl_breath.offset_top = 128.0
		_lbl_breath.offset_bottom = 160.0
		_lbl_breath.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		_lbl_breath.add_theme_font_size_override("font_size", 22)
		_lbl_breath.add_theme_constant_override("outline_size", 6)
		_lbl_breath.add_theme_color_override("font_outline_color", Color.BLACK)
		_lbl_breath.mouse_filter = Control.MOUSE_FILTER_IGNORE
		_root.add_child(_lbl_breath)
	_lbl_breath.visible = show
	if show:
		var n: int = int(ceil(p.breath / 10.0))
		_lbl_breath.text = "النَّفَس  %d%%" % int(ceil(p.breath))
		_lbl_breath.add_theme_color_override("font_color", Color(1.0, 0.35, 0.3) if n <= 3 else Color(0.55, 0.85, 1.0))
