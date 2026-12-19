extends CanvasLayer
class_name GameHUD

# Native Arabic Multi-Touch HUD + Start/Pause/Death Overlays + Sniper Scope
# Uses Godot 4 SystemFont (Noto Sans Arabic + HarfBuzz BiDi) & true per-finger multi-touch (ZERO blue focus marks!).

var game = null

var _theme: Theme
var _sb_hotbar_active: StyleBoxFlat
var _root: Control
var _hud_group: Control
var _foot_group: Control
var _drive_group: Control
var _menu_overlay: Control
var _death_overlay: Control
var _scope_overlay: Control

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

# Multi-touch button registry
var _touch_btns: Array[Dictionary] = []
var _finger_to_btn: Dictionary = {}
var _btn_car_enter: Dictionary = {}
var _btn_build_ref: Dictionary = {}
var _hotbar_btns: Array[Dictionary] = []

func setup(g) -> void:
	game = g
	layer = 10
	_build_theme()
	_sb_hotbar_active = _mk_style(Color(0.88, 0.44, 0.10, 0.94), Color(1.0, 0.88, 0.35, 1.0), 12, 3)
	_root = Control.new()
	_root.set_anchors_preset(Control.PRESET_FULL_RECT)
	_root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_root.theme = _theme
	add_child(_root)

	_build_scope_overlay()
	_build_gameplay_hud()
	_build_start_menu()
	_build_death_menu()
	show_menu(true)

func _build_theme() -> void:
	_theme = Theme.new()
	var sf := SystemFont.new()
	sf.font_names = PackedStringArray(["Noto Sans Arabic", "Noto Naskh Arabic", "Droid Sans Arabic", "Noto Color Emoji", "Roboto", "sans-serif"])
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

func _add_touch_btn(parent: Control, id: String, text: String, anchors: Array, offsets: Array, bg: Color, border: Color, font_sz: int, on_down: Callable, on_up: Callable = Callable(), radius: int = 22) -> Dictionary:
	var pnl := Panel.new()
	pnl.name = "Btn_" + id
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
	var sb_press := _mk_style(bg.lightened(0.25), Color(1.0, 0.85, 0.35), radius, 3)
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
		"on_down": on_down,
		"on_up": on_up,
		"pressed": false,
	}
	_touch_btns.append(entry)
	return entry

func _build_scope_overlay() -> void:
	_scope_overlay = Control.new()
	_scope_overlay.set_anchors_preset(Control.PRESET_FULL_RECT)
	_scope_overlay.visible = false
	_scope_overlay.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_root.add_child(_scope_overlay)

	# Dark peripheral vignette borders + crisp sniper crosslines
	var h_line := ColorRect.new()
	h_line.color = Color(0.05, 0.05, 0.05, 0.9)
	h_line.anchor_left = 0.0; h_line.anchor_right = 1.0
	h_line.anchor_top = 0.5; h_line.anchor_bottom = 0.5
	h_line.offset_top = -1.5; h_line.offset_bottom = 1.5
	_scope_overlay.add_child(h_line)

	var v_line := ColorRect.new()
	v_line.color = Color(0.05, 0.05, 0.05, 0.9)
	v_line.anchor_left = 0.5; v_line.anchor_right = 0.5
	v_line.anchor_top = 0.0; v_line.anchor_bottom = 1.0
	v_line.offset_left = -1.5; v_line.offset_right = 1.5
	_scope_overlay.add_child(v_line)

	var dot := ColorRect.new()
	dot.color = Color(1.0, 0.15, 0.12, 0.95)
	dot.anchor_left = 0.5; dot.anchor_right = 0.5
	dot.anchor_top = 0.5; dot.anchor_bottom = 0.5
	dot.offset_left = -4; dot.offset_right = 4; dot.offset_top = -4; dot.offset_bottom = 4
	_scope_overlay.add_child(dot)

func _build_gameplay_hud() -> void:
	_hud_group = Control.new()
	_hud_group.set_anchors_preset(Control.PRESET_FULL_RECT)
	_hud_group.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_root.add_child(_hud_group)

	# Top-Left Status Panel (HP + Wave/Kills + Jolt Physics FPS badge)
	var top_l := Panel.new()
	top_l.anchor_left = 0.0; top_l.anchor_top = 0.0
	top_l.offset_left = 28; top_l.offset_top = 16; top_l.offset_right = 320; top_l.offset_bottom = 114
	top_l.add_theme_stylebox_override("panel", _mk_style(Color(0.06, 0.09, 0.14, 0.78), Color(0.95, 0.52, 0.12, 0.55), 14, 2))
	top_l.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_hud_group.add_child(top_l)

	_lbl_engine = Label.new()
	_lbl_engine.text = "⚡ Godot 4 + Jolt Physics • 60 FPS"
	_lbl_engine.position = Vector2(12, 8)
	_lbl_engine.add_theme_font_size_override("font_size", 15)
	_lbl_engine.add_theme_color_override("font_color", Color(0.98, 0.78, 0.25))
	top_l.add_child(_lbl_engine)

	_lbl_stats = Label.new()
	_lbl_stats.text = "☠️ القتل: 0   •   🌊 الموجة: 1"
	_lbl_stats.position = Vector2(12, 34)
	_lbl_stats.add_theme_font_size_override("font_size", 17)
	top_l.add_child(_lbl_stats)

	var hp_bg := ColorRect.new()
	hp_bg.color = Color(0.15, 0.16, 0.18, 0.9)
	hp_bg.position = Vector2(12, 68)
	hp_bg.size = Vector2(266, 18)
	top_l.add_child(hp_bg)

	_hp_fill = ColorRect.new()
	_hp_fill.color = Color(0.88, 0.18, 0.18, 1.0)
	_hp_fill.position = Vector2(12, 68)
	_hp_fill.size = Vector2(266, 18)
	top_l.add_child(_hp_fill)

	# Top-Center Ammo / Speed & Toast Banner
	_lbl_ammo = Label.new()
	_lbl_ammo.anchor_left = 0.5; _lbl_ammo.anchor_right = 0.5; _lbl_ammo.anchor_top = 0.0
	_lbl_ammo.offset_left = -180; _lbl_ammo.offset_right = 180; _lbl_ammo.offset_top = 18; _lbl_ammo.offset_bottom = 52
	_lbl_ammo.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_lbl_ammo.add_theme_font_size_override("font_size", 21)
	_lbl_ammo.add_theme_color_override("font_color", Color(1.0, 0.96, 0.85))
	_hud_group.add_child(_lbl_ammo)

	_lbl_toast = Label.new()
	_lbl_toast.anchor_left = 0.5; _lbl_toast.anchor_right = 0.5; _lbl_toast.anchor_top = 0.0
	_lbl_toast.offset_left = -260; _lbl_toast.offset_right = 260; _lbl_toast.offset_top = 60; _lbl_toast.offset_bottom = 96
	_lbl_toast.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_lbl_toast.add_theme_font_size_override("font_size", 18)
	_lbl_toast.add_theme_color_override("font_color", Color(0.45, 0.98, 0.62))
	_lbl_toast.visible = false
	_hud_group.add_child(_lbl_toast)

	# Top-Right Sandbox Physics + Pause Buttons
	_add_touch_btn(_hud_group, "pause", "⏸️", [1.0, 0.0, 1.0, 0.0], [-74, 16, -16, 70], Color(0.12, 0.15, 0.20, 0.82), Color(0.8, 0.85, 0.9, 0.4), 24, func(): game.toggle_pause(), Callable(), 16)
	_add_touch_btn(_hud_group, "barrels", "🛢️ براميل", [1.0, 0.0, 1.0, 0.0], [-192, 16, -84, 70], Color(0.62, 0.14, 0.12, 0.82), Color(1.0, 0.55, 0.2, 0.7), 16, func(): game.action_spawn_barrels(), Callable(), 16)
	_add_touch_btn(_hud_group, "wave", "🧟 موجة", [1.0, 0.0, 1.0, 0.0], [-302, 16, -202, 70], Color(0.18, 0.42, 0.20, 0.82), Color(0.4, 0.95, 0.45, 0.65), 16, func(): game.action_spawn_wave(), Callable(), 16)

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

	# Bottom-Left Virtual Joystick Visual
	_joy_ring = Panel.new()
	_joy_ring.anchor_left = 0.0; _joy_ring.anchor_top = 1.0; _joy_ring.anchor_right = 0.0; _joy_ring.anchor_bottom = 1.0
	_joy_ring.offset_left = 46; _joy_ring.offset_top = -208; _joy_ring.offset_right = 202; _joy_ring.offset_bottom = -52
	_joy_ring.add_theme_stylebox_override("panel", _mk_style(Color(0.08, 0.12, 0.18, 0.42), Color(1.0, 1.0, 1.0, 0.35), 78, 2))
	_joy_ring.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_foot_group.add_child(_joy_ring)

	_joy_knob = Panel.new()
	_joy_knob.size = Vector2(62, 62)
	_joy_knob.position = Vector2(47, 47)
	_joy_knob.add_theme_stylebox_override("panel", _mk_style(Color(0.96, 0.55, 0.14, 0.85), Color(1.0, 0.9, 0.6, 0.9), 31, 2))
	_joy_knob.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_joy_ring.add_child(_joy_knob)

	# Right-Side Combat & Physics Action Buttons (PUBG Ergonomic Arc!)
	_add_touch_btn(_foot_group, "fire", "🔥", [1.0, 1.0, 1.0, 1.0], [-148, -172, -36, -60], Color(0.86, 0.24, 0.10, 0.86), Color(1.0, 0.72, 0.25, 0.95), 36,
		func():
			if game.player != null:
				game.player.fire_held = true
				game.player.fire_once(),
		func():
			if game.player != null:
				game.player.fire_held = false, 56)

	_add_touch_btn(_foot_group, "scope", "🎯", [1.0, 1.0, 1.0, 1.0], [-234, -242, -162, -170], Color(0.12, 0.18, 0.26, 0.80), Color(0.45, 0.85, 1.0, 0.7), 26, func(): game.player.toggle_scope(), Callable(), 36)
	_add_touch_btn(_foot_group, "jump", "⬆️", [1.0, 1.0, 1.0, 1.0], [-236, -138, -164, -66], Color(0.12, 0.18, 0.26, 0.80), Color(0.9, 0.95, 1.0, 0.45), 26, func(): game.player.jump(), Callable(), 36)
	_add_touch_btn(_foot_group, "crouch", "🦵", [1.0, 1.0, 1.0, 1.0], [-318, -124, -250, -56], Color(0.12, 0.18, 0.26, 0.80), Color(0.9, 0.95, 1.0, 0.45), 24, func(): game.player.toggle_crouch(), Callable(), 34)
	_add_touch_btn(_foot_group, "reload", "🔄", [1.0, 1.0, 1.0, 1.0], [-116, -264, -44, -192], Color(0.12, 0.18, 0.26, 0.80), Color(0.95, 0.75, 0.25, 0.6), 26, func(): game.player.start_reload(), Callable(), 36)
	_add_touch_btn(_foot_group, "grenade", "💣", [1.0, 1.0, 1.0, 1.0], [-194, -326, -122, -254], Color(0.55, 0.22, 0.08, 0.85), Color(1.0, 0.65, 0.2, 0.8), 26, func(): game.player.throw_grenade(), Callable(), 36)
	_add_touch_btn(_foot_group, "view", "👁️", [1.0, 0.0, 1.0, 0.0], [-74, 82, -16, 136], Color(0.12, 0.18, 0.26, 0.80), Color(0.6, 0.85, 1.0, 0.6), 24, func(): game.player.toggle_view(), Callable(), 16)
	_btn_build_ref = _add_touch_btn(_foot_group, "build", "🧱 بناء", [1.0, 0.0, 1.0, 0.0], [-174, 82, -84, 136], Color(0.28, 0.20, 0.10, 0.82), Color(0.95, 0.65, 0.25, 0.7), 16, func(): game.action_toggle_build(), Callable(), 16)

	# Contextual Enter Car button (appears automatically when standing near the Tactical SUV!)
	_btn_car_enter = _add_touch_btn(_foot_group, "enter_car", "🚗 ركوب السيارة", [0.5, 1.0, 0.5, 1.0], [-105, -172, 105, -118], Color(0.10, 0.56, 0.26, 0.92), Color(0.45, 1.0, 0.62, 0.9), 20, func(): game.toggle_vehicle(), Callable(), 20)
	_btn_car_enter["node"].visible = false

	# Bottom-Center 5-Slot Weapon Hotbar
	var labels: Array[String] = ["M4A1", "AKM", "قناص", "مسدس", "فأس"]
	for i in range(5):
		var idx: int = i
		var x0: float = -210.0 + float(i) * 86.0
		var hb := _add_touch_btn(_foot_group, "wep_" + str(i), labels[i], [0.5, 1.0, 0.5, 1.0], [x0, -68, x0 + 78, -16], Color(0.08, 0.12, 0.18, 0.82), Color(0.6, 0.7, 0.8, 0.45), 16, func(): game.player.select_weapon(idx), Callable(), 12)
		_hotbar_btns.append(hb)

	# === DRIVING CONTROLS (4-Wheel Jolt SUV!) ===
	_drive_group = Control.new()
	_drive_group.set_anchors_preset(Control.PRESET_FULL_RECT)
	_drive_group.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_drive_group.visible = false
	_hud_group.add_child(_drive_group)

	_add_touch_btn(_drive_group, "steer_l", "◀", [0.0, 1.0, 0.0, 1.0], [36, -158, 136, -54], Color(0.10, 0.16, 0.24, 0.82), Color(0.7, 0.85, 1.0, 0.55), 34,
		func(): game.vehicle.input_steer = 1.0,
		func(): if game.vehicle.input_steer > 0.0: game.vehicle.input_steer = 0.0, 24)
	_add_touch_btn(_drive_group, "steer_r", "▶", [0.0, 1.0, 0.0, 1.0], [156, -158, 256, -54], Color(0.10, 0.16, 0.24, 0.82), Color(0.7, 0.85, 1.0, 0.55), 34,
		func(): game.vehicle.input_steer = -1.0,
		func(): if game.vehicle.input_steer < 0.0: game.vehicle.input_steer = 0.0, 24)

	_add_touch_btn(_drive_group, "gas", "⛽ انطلق", [1.0, 1.0, 1.0, 1.0], [-144, -186, -32, -54], Color(0.12, 0.58, 0.26, 0.88), Color(0.45, 1.0, 0.6, 0.9), 22,
		func(): game.vehicle.input_throttle = 1.0,
		func(): if game.vehicle.input_throttle > 0.0: game.vehicle.input_throttle = 0.0, 26)
	_add_touch_btn(_drive_group, "reverse", "⏪ رجوع", [1.0, 1.0, 1.0, 1.0], [-264, -148, -162, -54], Color(0.64, 0.18, 0.14, 0.86), Color(1.0, 0.55, 0.4, 0.85), 18,
		func(): game.vehicle.input_throttle = -0.85,
		func(): if game.vehicle.input_throttle < 0.0: game.vehicle.input_throttle = 0.0, 22)
	_add_touch_btn(_drive_group, "drift", "🛑 فرامل", [1.0, 1.0, 1.0, 1.0], [-264, -228, -162, -162], Color(0.50, 0.32, 0.08, 0.86), Color(1.0, 0.78, 0.3, 0.8), 16,
		func(): game.vehicle.input_brake = 1.0,
		func(): game.vehicle.input_brake = 0.0, 18)
	_add_touch_btn(_drive_group, "exit_car", "🚪 نزول", [1.0, 0.0, 1.0, 0.0], [-174, 82, -16, 138], Color(0.72, 0.20, 0.14, 0.9), Color(1.0, 0.65, 0.45, 0.9), 20, func(): game.toggle_vehicle(), Callable(), 18)

func _build_start_menu() -> void:
	_menu_overlay = Control.new()
	_menu_overlay.set_anchors_preset(Control.PRESET_FULL_RECT)
	_menu_overlay.mouse_filter = Control.MOUSE_FILTER_STOP
	_root.add_child(_menu_overlay)

	var dim := ColorRect.new()
	dim.set_anchors_preset(Control.PRESET_FULL_RECT)
	dim.color = Color(0.03, 0.05, 0.09, 0.68)
	_menu_overlay.add_child(dim)

	var card := Panel.new()
	card.anchor_left = 0.5; card.anchor_right = 0.5; card.anchor_top = 0.5; card.anchor_bottom = 0.5
	card.offset_left = -310; card.offset_right = 310; card.offset_top = -220; card.offset_bottom = 220
	card.add_theme_stylebox_override("panel", _mk_style(Color(0.07, 0.10, 0.16, 0.94), Color(0.96, 0.54, 0.14, 0.82), 24, 3))
	_menu_overlay.add_child(card)

	var title := Label.new()
	title.text = "🧟 Zombie Dayjur 2.0"
	title.set_anchors_preset(Control.PRESET_TOP_WIDE)
	title.offset_top = 26; title.offset_bottom = 74
	title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	title.add_theme_font_size_override("font_size", 36)
	title.add_theme_color_override("font_color", Color(1.0, 0.96, 0.88))
	card.add_child(title)

	var sub := Label.new()
	sub.text = "⚡ محرك Godot 4 + فيزياء Jolt Physics الأصلية (60 FPS)"
	sub.set_anchors_preset(Control.PRESET_TOP_WIDE)
	sub.offset_top = 80; sub.offset_bottom = 114
	sub.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	sub.add_theme_font_size_override("font_size", 19)
	sub.add_theme_color_override("font_color", Color(1.0, 0.78, 0.28))
	card.add_child(sub)

	var desc := Label.new()
	desc.text = "• 🧟 فيزياء Ragdoll حقيقية للزومبي (6 مفاصل تتفاعل مع الطلقات والانفجارات)\n• 🚙 سيارة دفع رباعي Jolt بنظام تعليق 4 عجلات + منصة قفز ودهس زومبي\n• 💣 قنابل ترتد وتتدحرج + براميل متفجرة وصناديق فيزيائية قابلة للتطاير\n• 🏗️ مبنى من طابقين وسطح + بناء فوري (أرضية / جدار / درج) و5 أسلحة 3D"
	desc.anchor_left = 0.0; desc.anchor_right = 1.0; desc.anchor_top = 0.0; desc.anchor_bottom = 0.0
	desc.offset_left = 26; desc.offset_right = -26; desc.offset_top = 132; desc.offset_bottom = 300
	desc.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	desc.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	desc.add_theme_font_size_override("font_size", 18)
	desc.add_theme_color_override("font_color", Color(0.88, 0.92, 0.96))
	card.add_child(desc)

	_add_touch_btn(card, "play_now", "▶ ابدأ اللعب الآن", [0.5, 1.0, 0.5, 1.0], [-170, -96, 170, -28], Color(0.92, 0.42, 0.08, 0.98), Color(1.0, 0.85, 0.35, 1.0), 26, func(): game.start_game(), Callable(), 20)

func _build_death_menu() -> void:
	_death_overlay = Control.new()
	_death_overlay.set_anchors_preset(Control.PRESET_FULL_RECT)
	_death_overlay.visible = false
	_death_overlay.mouse_filter = Control.MOUSE_FILTER_STOP
	_root.add_child(_death_overlay)

	var dim := ColorRect.new()
	dim.set_anchors_preset(Control.PRESET_FULL_RECT)
	dim.color = Color(0.28, 0.02, 0.02, 0.72)
	_death_overlay.add_child(dim)

	var card := Panel.new()
	card.anchor_left = 0.5; card.anchor_right = 0.5; card.anchor_top = 0.5; card.anchor_bottom = 0.5
	card.offset_left = -220; card.offset_right = 220; card.offset_top = -125; card.offset_bottom = 125
	card.add_theme_stylebox_override("panel", _mk_style(Color(0.10, 0.05, 0.07, 0.95), Color(0.95, 0.25, 0.20, 0.85), 22, 3))
	_death_overlay.add_child(card)

	var title := Label.new()
	title.text = "☠️ لقد سقطت في المعركة!"
	title.set_anchors_preset(Control.PRESET_TOP_WIDE)
	title.offset_top = 32; title.offset_bottom = 84
	title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	title.add_theme_font_size_override("font_size", 30)
	title.add_theme_color_override("font_color", Color(1.0, 0.35, 0.30))
	card.add_child(title)

	_add_touch_btn(card, "respawn", "🔄 عودة للقتال", [0.5, 1.0, 0.5, 1.0], [-140, -92, 140, -28], Color(0.14, 0.62, 0.28, 0.95), Color(0.55, 1.0, 0.65, 0.95), 24, func(): game.respawn_player(), Callable(), 18)

func show_menu(flag: bool) -> void:
	_menu_overlay.visible = flag
	_hud_group.visible = not flag
	if flag:
		_death_overlay.visible = false
		_scope_overlay.visible = false
		_release_all_touches()

func show_death(flag: bool) -> void:
	_death_overlay.visible = flag
	if flag:
		_scope_overlay.visible = false
		_release_all_touches()

func show_toast(msg: String, dur: float = 2.6) -> void:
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
			(b["node"] as Panel).add_theme_stylebox_override("panel", b["sb_idle"])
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
		if not is_instance_valid(nd) or not nd.is_visible_in_tree():
			continue
		if nd.get_global_rect().has_point(pos):
			return b
	return {}

func _input(event: InputEvent) -> void:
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
			if game == null or not game.is_playing:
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
				(btn["node"] as Panel).add_theme_stylebox_override("panel", btn["sb_idle"])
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
		elif dg.index == _look_finger and game != null and game.is_playing:
			if game.in_vehicle and game.vehicle != null:
				game.vehicle.look_delta(dg.relative.x * 0.005, dg.relative.y * 0.005)
			elif game.player != null:
				game.player.look_delta(dg.relative.x * 0.0055, dg.relative.y * 0.0055)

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
				if game != null and game.is_playing and not game.in_vehicle:
					game.player.fire_held = true
					game.player.fire_once()
			else:
				if _finger_to_btn.has(-99):
					var btn: Dictionary = _finger_to_btn[-99]
					_finger_to_btn.erase(-99)
					btn["pressed"] = false
					(btn["node"] as Panel).add_theme_stylebox_override("panel", btn["sb_idle"])
					var cb_up: Callable = btn["on_up"]
					if cb_up.is_valid():
						cb_up.call()
				elif game != null and game.player != null:
					game.player.fire_held = false
		elif mb.button_index == MOUSE_BUTTON_RIGHT and mb.pressed:
			if game != null and game.is_playing and not game.in_vehicle:
				game.player.toggle_scope()

	elif event is InputEventMouseMotion:
		if _mouse_captured and game != null and game.is_playing:
			var mm := event as InputEventMouseMotion
			if game.in_vehicle and game.vehicle != null:
				game.vehicle.look_delta(mm.relative.x * 0.003, mm.relative.y * 0.003)
			elif game.player != null:
				game.player.look_delta(mm.relative.x * 0.003, mm.relative.y * 0.003)

	elif event is InputEventKey and event.pressed and not event.echo:
		var ke := event as InputEventKey
		if game == null or not game.is_playing:
			return
		match ke.keycode:
			KEY_SPACE: game.player.jump()
			KEY_C: game.player.toggle_crouch()
			KEY_R: game.player.start_reload()
			KEY_G: game.player.throw_grenade()
			KEY_V: game.player.toggle_view()
			KEY_E: game.toggle_vehicle()
			KEY_B: game.action_toggle_build()
			KEY_1: game.player.select_weapon(0)
			KEY_2: game.player.select_weapon(1)
			KEY_3: game.player.select_weapon(2)
			KEY_4: game.player.select_weapon(3)
			KEY_5: game.player.select_weapon(4)
			KEY_ESCAPE: game.toggle_pause()

func _update_joystick(touch_pos: Vector2) -> void:
	var diff: Vector2 = touch_pos - _joy_center
	var len_d: float = diff.length()
	var clamped: Vector2 = diff if len_d <= _joy_radius else (diff / len_d) * _joy_radius
	var norm: Vector2 = clamped / _joy_radius
	_joy_knob.position = Vector2(47, 47) + clamped * 0.72
	if game != null and game.player != null:
		game.player.move_input = norm
		game.player.sprint_pressed = (norm.y < -0.78)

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

	if game == null or not game.is_playing:
		return

	# Desktop WASD polling fallback (when not using touch joystick)
	if _joy_finger == -1 and game.player != null:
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

	# Live HUD updates
	var fps: int = int(Engine.get_frames_per_second())
	_lbl_engine.text = "⚡ %s • %d FPS" % [game.physics_engine_name, fps]
	_lbl_stats.text = "☠️ القتل: %d   •   🌊 الموجة: %d   •   💣 %d" % [game.kills, game.wave, game.player._grenades]
	_hp_fill.size.x = 266.0 * clampf(game.player.hp / game.player.max_hp, 0.0, 1.0)

	_foot_group.visible = not game.in_vehicle
	_drive_group.visible = game.in_vehicle

	if game.in_vehicle and game.vehicle != null:
		_lbl_ammo.text = "🚙 السرعة: %d كم/س  •  Jolt 4x4" % game.vehicle.get_speed_kmh()
		_scope_overlay.visible = false
		_crosshair.visible = false
	else:
		var w: Dictionary = game.player.current_weapon()
		if game.player.build_mode:
			var pnames: Array[String] = ["أرضية/سقف", "جدار", "درج"]
			_lbl_ammo.text = "🧱 وضع البناء: %s (اضغط 🔥 للتثبيت)" % pnames[game.player.build_piece_idx]
			(_btn_build_ref["label"] as Label).text = "🧱 " + pnames[game.player.build_piece_idx]
		else:
			(_btn_build_ref["label"] as Label).text = "🧱 بناء"
			if game.player._reload_t > 0.0:
				_lbl_ammo.text = "🔄 جاري التلقيم..."
			elif w["id"] == "axe":
				_lbl_ammo.text = "🪓 %s (قتال قريب)" % w["name"]
			else:
				_lbl_ammo.text = "🔫 %s  •  %d / %d" % [w["name"], int(w["cur"]), int(w["res"])]

		var show_scope: bool = game.player.scoped and w["id"] == "sniper"
		_scope_overlay.visible = show_scope
		_crosshair.visible = not show_scope

		# Show "Enter Car" button automatically whenever player stands within 4.8m of the SUV!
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
