extends CanvasLayer
class_name LobbyModals

# Full-Screen Native Modals for Zombie Dayjur v1.8.2.C (100% Parity with Screenshots 1–13!)
# - Saved Worlds & Create New World (Name, Seed, Keep Inventory / Drop Corpse)
# - Full 6-Tab Settings (Basic, Keyboard & Gamepad, Graphics + RAM Cleaner, Audio + 3D + Vehicle, Languages, About + Updater)
# - Interactive Grid Foot & Vehicle Control Layout Editors w/ Draggable Toolbar + Size & Opacity Sliders!
# - 3-Tab Real-Players Global Rankings (Daily / Kills / Online + Your Rank + Streak + Live Status!)
# - Branded Account Sign-In Modal (Google / Discord / GitHub + Manual / JSON Backup)
# - Profile, Achievements, Online Squad & Update Info

var game = null
var active_modal: String = ""
var settings_tab: String = "basic"
var rankings_tab: String = "daily"

var _theme: Theme
var _root: Control
var _modal_box: Control
var _btns: Array[Dictionary] = []
var _sliders: Array[Dictionary] = []
var _line_edits: Array[LineEdit] = []
var _scroll_clip: Control = null
var _scroll_content: Control = null
var _scroll_y: float = 0.0
var _scroll_max: float = 0.0

# Create-world form
var _cw_name_edit: LineEdit = null
var _cw_seed_edit: LineEdit = null
var _cw_keep_inv: bool = true

# Profile / Account Login form
var _pf_name_edit: LineEdit = null
var _pf_cloud_edit: LineEdit = null
var _pf_status_lbl: Label = null
var _pf_provider: String = "google"
var _show_manual_auth: bool = false
var _about_update_lbl: Label = null
var _rebinding_action: String = ""

# Control Layout Editor (Foot & Vehicle)
var _ctrl_is_vehicle: bool = false
var _ctrl_nodes: Dictionary = {}
var _ctrl_selected: String = ""
var _ctrl_drag_key: String = ""
var _ctrl_drag_finger: int = -1
var _ctrl_toolbar: Panel = null
var _ctrl_bar_drag_finger: int = -1
var _ctrl_bar_drag_off: Vector2 = Vector2.ZERO
var _ctrl_lbl_sel: Label = null
var _ctrl_backup: Dictionary = {}

# Pointer tracking
var _ptr_finger: int = -1
var _ptr_mode: String = "" # "btn" | "scroll" | "slider"
var _ptr_last: Vector2 = Vector2.ZERO
var _pressed_btn: Dictionary = {}
var _active_slider: Dictionary = {}

class GridOverlay extends Control:
	func _draw() -> void:
		draw_rect(Rect2(Vector2.ZERO, size), Color(0.03, 0.06, 0.11, 0.62))
		var step: float = 36.0
		var x: float = 0.0
		while x <= size.x:
			draw_line(Vector2(x, 0.0), Vector2(x, size.y), Color(0.45, 0.65, 0.85, 0.16), 1.0)
			x += step
		var y: float = 0.0
		while y <= size.y:
			draw_line(Vector2(0.0, y), Vector2(size.x, y), Color(0.45, 0.65, 0.85, 0.16), 1.0)
			y += step

func setup(g) -> void:
	game = g
	layer = 14
	visible = false

	_theme = Theme.new()
	var sf := SystemFont.new()
	sf.font_names = PackedStringArray(["Noto Sans Arabic", "Noto Naskh Arabic", "Droid Sans Arabic", "Roboto", "sans-serif"])
	sf.multichannel_signed_distance_field = false
	_theme.default_font = sf
	_theme.default_font_size = 18

	_root = Control.new()
	_root.set_anchors_preset(Control.PRESET_FULL_RECT)
	_root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_root.focus_mode = Control.FOCUS_NONE
	_root.theme = _theme
	add_child(_root)

	if game != null and game.cloud != null:
		game.cloud.rankings_updated.connect(_on_rankings_updated)
		game.cloud.cloud_restore_finished.connect(_on_cloud_restore_done)
		game.cloud.update_check_finished.connect(_on_update_check_done)

func is_open() -> bool:
	return not active_modal.is_empty()

func close_modal() -> void:
	active_modal = ""
	_rebinding_action = ""
	visible = false
	_clear_modal()
	if DisplayServer.has_feature(DisplayServer.FEATURE_VIRTUAL_KEYBOARD):
		DisplayServer.virtual_keyboard_hide()
	if game != null and game.lobby != null:
		if game.in_lobby:
			game.lobby.set_ui_visible(true)
		game.lobby.refresh_all_ui()

func open_modal(modal_id: String) -> void:
	active_modal = modal_id
	_rebinding_action = ""
	visible = true
	_clear_modal()
	if game != null and game.lobby != null and game.in_lobby:
		game.lobby.set_ui_visible(modal_id != "controls_edit" and modal_id != "vehicle_controls_edit")
	match modal_id:
		"worlds": _build_worlds_modal()
		"create_world": _build_create_world_modal()
		"settings": _build_settings_modal()
		"controls_edit": _build_controls_editor(false)
		"vehicle_controls_edit": _build_controls_editor(true)
		"profile": _build_profile_modal()
		"account_login": _build_account_login_modal()
		"rankings":
			_build_rankings_modal()
			if game != null and game.cloud != null:
				game.cloud.fetch_rankings()
		"achievements": _build_achievements_modal()
		"online": _build_online_modal()
		"update_info": _build_update_info_modal()
		_:
			close_modal()

func _clear_modal() -> void:
	_btns.clear()
	_sliders.clear()
	_line_edits.clear()
	_ctrl_nodes.clear()
	_scroll_clip = null
	_scroll_content = null
	_scroll_y = 0.0
	_scroll_max = 0.0
	_ptr_finger = -1
	_ptr_mode = ""
	_pressed_btn = {}
	_active_slider = {}
	_ctrl_drag_finger = -1
	_ctrl_drag_key = ""
	_ctrl_bar_drag_finger = -1
	_ctrl_toolbar = null
	_cw_name_edit = null
	_cw_seed_edit = null
	_pf_name_edit = null
	_pf_cloud_edit = null
	_pf_status_lbl = null
	_about_update_lbl = null
	if _modal_box != null and is_instance_valid(_modal_box):
		_modal_box.queue_free()
		_modal_box = null

func _mk_style(bg: Color, border_col: Color, radius: int = 14, border_w: int = 2) -> StyleBoxFlat:
	var sb := StyleBoxFlat.new()
	sb.bg_color = bg
	sb.border_color = border_col
	sb.set_border_width_all(border_w)
	sb.set_corner_radius_all(radius)
	return sb

func _play_click() -> void:
	if game != null and game.sfx != null:
		game.sfx.play("ui_click", -6.0, 0.04)

func _mk_backdrop(alpha: float = 0.95) -> Control:
	_modal_box = Control.new()
	_modal_box.set_anchors_preset(Control.PRESET_FULL_RECT)
	_modal_box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_root.add_child(_modal_box)
	if alpha > 0.01:
		var bg := ColorRect.new()
		bg.set_anchors_preset(Control.PRESET_FULL_RECT)
		bg.color = Color(0.05, 0.08, 0.13, alpha)
		bg.mouse_filter = Control.MOUSE_FILTER_IGNORE
		_modal_box.add_child(bg)
	return _modal_box

func _add_btn(parent: Control, id: String, text: String, icon_name: String, anchors: Array, offsets: Array, bg: Color, border: Color, font_sz: int, on_tap: Callable, radius: int = 12, text_col: Color = Color.WHITE) -> Dictionary:
	var pnl := Panel.new()
	pnl.name = "MBtn_" + id
	pnl.anchor_left = float(anchors[0]); pnl.anchor_top = float(anchors[1])
	pnl.anchor_right = float(anchors[2]); pnl.anchor_bottom = float(anchors[3])
	pnl.offset_left = float(offsets[0]); pnl.offset_top = float(offsets[1])
	pnl.offset_right = float(offsets[2]); pnl.offset_bottom = float(offsets[3])
	pnl.mouse_filter = Control.MOUSE_FILTER_IGNORE
	pnl.focus_mode = Control.FOCUS_NONE
	var sb_idle := _mk_style(bg, border, radius, 2)
	var sb_press := _mk_style(bg.lightened(0.18), Color(1.0, 0.86, 0.32), radius, 3)
	pnl.add_theme_stylebox_override("panel", sb_idle)
	parent.add_child(pnl)

	if not icon_name.is_empty():
		var ic := TextureRect.new()
		ic.texture = IconGen.get_icon(icon_name)
		ic.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
		ic.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
		if text.is_empty():
			ic.anchor_left = 0.18; ic.anchor_right = 0.82; ic.anchor_top = 0.18; ic.anchor_bottom = 0.82
		else:
			ic.anchor_left = 1.0; ic.anchor_right = 1.0; ic.anchor_top = 0.5; ic.anchor_bottom = 0.5
			ic.offset_left = -36; ic.offset_right = -10; ic.offset_top = -13; ic.offset_bottom = 13
		ic.mouse_filter = Control.MOUSE_FILTER_IGNORE
		pnl.add_child(ic)

	if not text.is_empty():
		var lbl := Label.new()
		lbl.text = text
		lbl.set_anchors_preset(Control.PRESET_FULL_RECT)
		if not icon_name.is_empty():
			lbl.offset_right = -40; lbl.offset_left = 8
		lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		lbl.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
		lbl.add_theme_font_size_override("font_size", font_sz)
		lbl.add_theme_color_override("font_color", text_col)
		lbl.mouse_filter = Control.MOUSE_FILTER_IGNORE
		pnl.add_child(lbl)

	var entry: Dictionary = {"id": id, "node": pnl, "sb_idle": sb_idle, "sb_press": sb_press, "on_tap": on_tap}
	_btns.append(entry)
	return entry

func _add_line_edit(parent: Control, initial_text: String, placeholder: String, anchors: Array, offsets: Array) -> LineEdit:
	var le := LineEdit.new()
	le.text = initial_text
	le.placeholder_text = placeholder
	le.alignment = HORIZONTAL_ALIGNMENT_RIGHT
	le.anchor_left = float(anchors[0]); le.anchor_top = float(anchors[1])
	le.anchor_right = float(anchors[2]); le.anchor_bottom = float(anchors[3])
	le.offset_left = float(offsets[0]); le.offset_top = float(offsets[1])
	le.offset_right = float(offsets[2]); le.offset_bottom = float(offsets[3])
	le.add_theme_font_size_override("font_size", 18)
	le.add_theme_color_override("font_color", Color.WHITE)
	le.add_theme_color_override("font_placeholder_color", Color(0.55, 0.62, 0.72))
	le.add_theme_stylebox_override("normal", _mk_style(Color(0.05, 0.07, 0.11, 0.98), Color(0.32, 0.42, 0.56, 0.65), 12, 2))
	le.add_theme_stylebox_override("focus", _mk_style(Color(0.07, 0.10, 0.16, 0.98), Color(0.98, 0.62, 0.16, 1.0), 12, 2))
	parent.add_child(le)
	_line_edits.append(le)
	return le

func _make_scroll_area(parent: Control, top_off: float, left_off: float = 24.0, right_off: float = -24.0, bot_off: float = -18.0) -> Control:
	_scroll_clip = Control.new()
	_scroll_clip.anchor_left = 0.0; _scroll_clip.anchor_right = 1.0
	_scroll_clip.anchor_top = 0.0; _scroll_clip.anchor_bottom = 1.0
	_scroll_clip.offset_left = left_off; _scroll_clip.offset_right = right_off
	_scroll_clip.offset_top = top_off; _scroll_clip.offset_bottom = bot_off
	_scroll_clip.clip_contents = true
	_scroll_clip.mouse_filter = Control.MOUSE_FILTER_IGNORE
	parent.add_child(_scroll_clip)

	_scroll_content = Control.new()
	_scroll_content.anchor_left = 0.0; _scroll_content.anchor_right = 1.0
	_scroll_content.anchor_top = 0.0; _scroll_content.anchor_bottom = 0.0
	_scroll_content.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_scroll_clip.add_child(_scroll_content)
	return _scroll_content

func _finish_scroll_height(total_h: float) -> void:
	if _scroll_content == null:
		return
	_scroll_content.custom_minimum_size = Vector2(0.0, total_h)
	_scroll_content.offset_top = 0.0
	_scroll_content.offset_bottom = total_h
	var clip_h: float = _scroll_clip.size.y if (_scroll_clip != null and _scroll_clip.size.y > 40.0) else 480.0
	_scroll_max = maxf(0.0, total_h - clip_h)
	_scroll_y = clampf(_scroll_y, 0.0, _scroll_max)
	_scroll_content.position.y = -_scroll_y

func _update_scroll() -> void:
	if _scroll_clip == null or _scroll_content == null:
		return
	var clip_h: float = maxf(120.0, _scroll_clip.size.y)
	_scroll_max = maxf(0.0, _scroll_content.custom_minimum_size.y - clip_h)
	_scroll_y = clampf(_scroll_y, 0.0, _scroll_max)
	_scroll_content.position.y = -_scroll_y

# Smooth Interactive Horizontal Orange Slider (exact Screenshots 1, 2, 5, 9!)
func _add_slider_row(parent: Control, y: float, title: String, cur_val: float, min_v: float, max_v: float, fmt_fn: Callable, on_change: Callable) -> float:
	var card := Panel.new()
	card.anchor_left = 0.0; card.anchor_right = 1.0; card.offset_left = 6; card.offset_right = -6; card.offset_top = y; card.offset_bottom = y + 86
	card.add_theme_stylebox_override("panel", _mk_style(Color(0.09, 0.13, 0.19, 0.94), Color(0.28, 0.38, 0.50, 0.50), 14, 1))
	card.mouse_filter = Control.MOUSE_FILTER_IGNORE
	parent.add_child(card)

	var l_val := Label.new()
	l_val.text = str(fmt_fn.call(cur_val))
	l_val.position = Vector2(18, 10); l_val.size = Vector2(140, 28)
	l_val.add_theme_font_size_override("font_size", 17)
	l_val.add_theme_color_override("font_color", Color.WHITE)
	card.add_child(l_val)

	var l_ttl := Label.new()
	l_ttl.text = title
	l_ttl.anchor_left = 0.0; l_ttl.anchor_right = 1.0; l_ttl.offset_left = 150; l_ttl.offset_right = -18; l_ttl.offset_top = 10; l_ttl.offset_bottom = 38
	l_ttl.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	l_ttl.add_theme_font_size_override("font_size", 17)
	card.add_child(l_ttl)

	var track := Panel.new()
	track.anchor_left = 0.0; track.anchor_right = 1.0; track.offset_left = 20; track.offset_right = -20; track.offset_top = 52; track.offset_bottom = 64
	track.add_theme_stylebox_override("panel", _mk_style(Color(0.24, 0.27, 0.32, 0.95), Color(0.32, 0.36, 0.42, 0.4), 6, 0))
	track.mouse_filter = Control.MOUSE_FILTER_IGNORE
	card.add_child(track)

	var frac: float = clampf((cur_val - min_v) / maxf(0.0001, max_v - min_v), 0.0, 1.0)
	var fill := Panel.new()
	fill.anchor_left = 1.0 - frac; fill.anchor_right = 1.0; fill.anchor_top = 0.0; fill.anchor_bottom = 1.0
	fill.add_theme_stylebox_override("panel", _mk_style(Color(0.95, 0.48, 0.08, 1.0), Color(1.0, 0.70, 0.25, 0.8), 6, 0))
	fill.mouse_filter = Control.MOUSE_FILTER_IGNORE
	track.add_child(fill)

	var knob := Panel.new()
	knob.anchor_left = 1.0 - frac; knob.anchor_right = 1.0 - frac; knob.anchor_top = 0.5; knob.anchor_bottom = 0.5
	knob.offset_left = -11; knob.offset_right = 11; knob.offset_top = -11; knob.offset_bottom = 11
	knob.add_theme_stylebox_override("panel", _mk_style(Color(0.98, 0.54, 0.12, 1.0), Color(1.0, 0.88, 0.50, 0.95), 11, 2))
	knob.mouse_filter = Control.MOUSE_FILTER_IGNORE
	track.add_child(knob)

	_sliders.append({
		"track": track, "fill": fill, "knob": knob, "label": l_val,
		"min": min_v, "max": max_v, "rtl": true, "fmt": fmt_fn, "cb": on_change,
	})
	return y + 96.0

func _apply_slider_pos(sl: Dictionary, global_x: float) -> void:
	var track: Control = sl["track"]
	if not is_instance_valid(track):
		return
	var r: Rect2 = track.get_global_rect()
	var u: float = clampf((global_x - r.position.x) / maxf(1.0, r.size.x), 0.0, 1.0)
	var frac: float = (1.0 - u) if bool(sl.get("rtl", true)) else u
	var val: float = lerpf(float(sl["min"]), float(sl["max"]), frac)
	var fill: Control = sl["fill"]
	var knob: Control = sl["knob"]
	if bool(sl.get("rtl", true)):
		fill.anchor_left = 1.0 - frac; fill.anchor_right = 1.0
		knob.anchor_left = 1.0 - frac; knob.anchor_right = 1.0 - frac
	else:
		fill.anchor_left = 0.0; fill.anchor_right = frac
		knob.anchor_left = frac; knob.anchor_right = frac
	var lbl: Label = sl.get("label", null)
	if lbl != null and is_instance_valid(lbl):
		lbl.text = str((sl["fmt"] as Callable).call(val))
	(sl["cb"] as Callable).call(val)

func _add_dual_toggle_row(parent: Control, y: float, title: String, is_on: bool, on_txt: String, off_txt: String, on_set: Callable) -> float:
	var row := Panel.new()
	row.anchor_left = 0.0; row.anchor_right = 1.0; row.offset_left = 6; row.offset_right = -6; row.offset_top = y; row.offset_bottom = y + 68
	row.add_theme_stylebox_override("panel", _mk_style(Color(0.09, 0.13, 0.19, 0.94), Color(0.28, 0.38, 0.50, 0.50), 14, 1))
	row.mouse_filter = Control.MOUSE_FILTER_IGNORE
	parent.add_child(row)

	_add_btn(row, "tg_on_" + title, on_txt, "", [0.0, 0.5, 0.0, 0.5], [14, -22, 108, 22],
		Color(0.92, 0.44, 0.08, 0.98) if is_on else Color(0.16, 0.20, 0.27, 0.94),
		Color(1.0, 0.78, 0.30, 0.95) if is_on else Color(0.35, 0.43, 0.54, 0.5), 16,
		func(): _play_click(); on_set.call(true), 10)
	_add_btn(row, "tg_off_" + title, off_txt, "", [0.0, 0.5, 0.0, 0.5], [118, -22, 212, 22],
		Color(0.92, 0.44, 0.08, 0.98) if not is_on else Color(0.16, 0.20, 0.27, 0.94),
		Color(1.0, 0.78, 0.30, 0.95) if not is_on else Color(0.35, 0.43, 0.54, 0.5), 16,
		func(): _play_click(); on_set.call(false), 10)

	var tl := Label.new()
	tl.text = title
	tl.anchor_left = 0.0; tl.anchor_right = 1.0; tl.offset_left = 224; tl.offset_right = -18; tl.offset_top = 14; tl.offset_bottom = 54
	tl.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT; tl.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	tl.add_theme_font_size_override("font_size", 17)
	row.add_child(tl)
	return y + 78.0

func _add_choice_row(parent: Control, y: float, title: String, options: Array, current_id: Variant, on_pick: Callable, extra_info: String = "", badge_txt: String = "") -> float:
	var h: float = 112.0 if extra_info.is_empty() else 160.0
	var card := Panel.new()
	card.anchor_left = 0.0; card.anchor_right = 1.0; card.offset_left = 6; card.offset_right = -6; card.offset_top = y; card.offset_bottom = y + h
	card.add_theme_stylebox_override("panel", _mk_style(Color(0.09, 0.13, 0.19, 0.94), Color(0.28, 0.38, 0.50, 0.50), 14, 1))
	card.mouse_filter = Control.MOUSE_FILTER_IGNORE
	parent.add_child(card)

	var tl := Label.new()
	tl.text = title
	tl.anchor_left = 0.0; tl.anchor_right = 1.0; tl.offset_left = 180; tl.offset_right = -18; tl.offset_top = 10; tl.offset_bottom = 38
	tl.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	tl.add_theme_font_size_override("font_size", 17)
	card.add_child(tl)

	if not badge_txt.is_empty():
		var bl := Label.new()
		bl.text = badge_txt
		bl.position = Vector2(18, 12); bl.size = Vector2(220, 26)
		bl.add_theme_font_size_override("font_size", 15)
		bl.add_theme_color_override("font_color", Color(0.32, 0.94, 0.56))
		card.add_child(bl)

	var n: int = maxi(1, options.size())
	for i in range(n):
		var opt: Array = options[i]
		var oid: Variant = opt[0]
		var olabel: String = str(opt[1])
		var sel: bool = (oid == current_id)
		var f0: float = float(n - 1 - i) / float(n)
		var f1: float = float(n - i) / float(n)
		_add_btn(card, "opt_" + title + "_" + str(i), olabel, "", [f0, 0.0, f1, 0.0], [10, 46, -10, 96],
			Color(0.92, 0.44, 0.08, 0.98) if sel else Color(0.14, 0.19, 0.26, 0.94),
			Color(1.0, 0.80, 0.30, 1.0) if sel else Color(0.35, 0.44, 0.56, 0.50),
			14 if n >= 6 else 16,
			func(): _play_click(); on_pick.call(oid), 10)

	if not extra_info.is_empty():
		var inf := Label.new()
		inf.text = extra_info
		inf.anchor_left = 0.0; inf.anchor_right = 1.0; inf.offset_left = 16; inf.offset_right = -16; inf.offset_top = 104; inf.offset_bottom = h - 8
		inf.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
		inf.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		inf.add_theme_font_size_override("font_size", 13)
		inf.add_theme_color_override("font_color", Color(0.72, 0.80, 0.90))
		card.add_child(inf)
	return y + h + 10.0

# ==============================================================================
# 1. SAVED WORLDS & 2. CREATE NEW WORLD (MATCHING SCREENSHOTS 4 & 5 FROM STAGE A)
# ==============================================================================
func _build_worlds_modal() -> void:
	var box: Control = _mk_backdrop(0.96)
	_add_btn(box, "w_back", "رجوع", "back", [0.0, 0.0, 0.0, 0.0], [26, 18, 152, 70],
		Color(0.14, 0.18, 0.24, 0.96), Color(0.45, 0.55, 0.68, 0.55), 18, func(): _play_click(); close_modal(), 12)
	_add_btn(box, "w_new", "عالم جديد", "plus", [0.0, 0.0, 0.0, 0.0], [166, 18, 336, 70],
		Color(0.90, 0.46, 0.10, 0.98), Color(1.0, 0.84, 0.32, 1.0), 18, func(): _play_click(); open_modal("create_world"), 12)

	var ttl := Label.new()
	ttl.text = "عوالمي المحفوظة"
	ttl.anchor_left = 1.0; ttl.anchor_right = 1.0; ttl.offset_left = -380; ttl.offset_right = -26; ttl.offset_top = 20; ttl.offset_bottom = 66
	ttl.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	ttl.add_theme_font_size_override("font_size", 26)
	box.add_child(ttl)

	var sc: Control = _make_scroll_area(box, 92.0)
	var list: Array[Dictionary] = game.world_saves.worlds if (game != null and game.world_saves != null) else []
	if list.is_empty():
		var card := Panel.new()
		card.anchor_left = 0.5; card.anchor_right = 0.5; card.offset_left = -300; card.offset_right = 300; card.offset_top = 40; card.offset_bottom = 260
		card.add_theme_stylebox_override("panel", _mk_style(Color(0.08, 0.12, 0.19, 0.94), Color(0.32, 0.45, 0.62, 0.55), 18, 2))
		sc.add_child(card)
		var l1 := Label.new()
		l1.text = "لا توجد عوالم محفوظة بعد!\nاضغط «عالم جديد» لبدء عالم مفتوح ضخم (جبال، غابة، صحراء، ثلوج)!"
		l1.anchor_left = 0.0; l1.anchor_right = 1.0; l1.offset_left = 20; l1.offset_right = -20; l1.offset_top = 28; l1.offset_bottom = 120
		l1.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER; l1.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		l1.add_theme_font_size_override("font_size", 19)
		card.add_child(l1)
		_add_btn(card, "w_empty_new", "إنشاء عالم جديد الآن", "plus", [0.5, 0.0, 0.5, 0.0], [-160, 140, 160, 196],
			Color(0.90, 0.46, 0.10, 0.98), Color(1.0, 0.84, 0.32, 1.0), 18, func(): _play_click(); open_modal("create_world"), 14)
		_finish_scroll_height(300.0)
		return

	var y: float = 6.0
	for w in list:
		var wid: String = str(w["id"])
		var row := Panel.new()
		row.anchor_left = 0.0; row.anchor_right = 1.0; row.offset_left = 8; row.offset_right = -8; row.offset_top = y; row.offset_bottom = y + 92
		row.add_theme_stylebox_override("panel", _mk_style(Color(0.09, 0.13, 0.20, 0.95), Color(0.95, 0.54, 0.14, 0.58), 16, 2))
		sc.add_child(row)

		_add_btn(row, "del_" + wid, "", "trash", [0.0, 0.5, 0.0, 0.5], [14, -26, 66, 26],
			Color(0.46, 0.14, 0.14, 0.95), Color(0.95, 0.40, 0.36, 0.78), 16,
			func(): _play_click(); game.world_saves.delete_world(wid); open_modal("worlds"), 12)
		_add_btn(row, "play_" + wid, "دخول العالم", "play", [0.0, 0.5, 0.0, 0.5], [78, -26, 236, 26],
			Color(0.16, 0.62, 0.32, 0.96), Color(0.50, 1.0, 0.66, 0.96), 17,
			func(): _play_click(); close_modal(); game.enter_world(wid), 12)

		var l_nm := Label.new()
		l_nm.text = str(w.get("name", "عالم البقاء"))
		l_nm.anchor_left = 0.0; l_nm.anchor_right = 1.0; l_nm.offset_left = 250; l_nm.offset_right = -18; l_nm.offset_top = 12; l_nm.offset_bottom = 44
		l_nm.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
		l_nm.add_theme_font_size_override("font_size", 21)
		row.add_child(l_nm)

		var l_sub := Label.new()
		l_sub.text = "اليوم %d  •  القتلى: %d  •  Seed: %s  •  %s" % [int(w.get("day", 1)), int(w.get("kills", 0)), str(w.get("seed_label", "")), "حفظ المعدات" if bool(w.get("keep_inventory", true)) else "سقوط الجثة"]
		l_sub.anchor_left = 0.0; l_sub.anchor_right = 1.0; l_sub.offset_left = 250; l_sub.offset_right = -18; l_sub.offset_top = 48; l_sub.offset_bottom = 80
		l_sub.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
		l_sub.add_theme_font_size_override("font_size", 14)
		l_sub.add_theme_color_override("font_color", Color(0.68, 0.80, 0.92))
		row.add_child(l_sub)
		y += 102.0
	_finish_scroll_height(y + 20.0)

func _build_create_world_modal() -> void:
	var box: Control = _mk_backdrop(0.96)
	_cw_keep_inv = true
	_add_btn(box, "cw_back", "رجوع", "back", [0.0, 0.0, 0.0, 0.0], [26, 18, 152, 70],
		Color(0.14, 0.18, 0.24, 0.96), Color(0.45, 0.55, 0.68, 0.55), 18, func(): _play_click(); open_modal("worlds"), 12)

	var ttl := Label.new()
	ttl.text = "إنشاء عالم مفتوح جديد"
	ttl.anchor_left = 1.0; ttl.anchor_right = 1.0; ttl.offset_left = -420; ttl.offset_right = -26; ttl.offset_top = 20; ttl.offset_bottom = 66
	ttl.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	ttl.add_theme_font_size_override("font_size", 25)
	box.add_child(ttl)

	var sc: Control = _make_scroll_area(box, 92.0)
	var def_name: String = game.world_saves.next_default_name() if game != null else "عالم البقاء 1"
	var y: float = 8.0

	var l1 := Label.new()
	l1.text = "اسم العالم:"
	l1.anchor_left = 0.0; l1.anchor_right = 1.0; l1.offset_right = -18; l1.offset_top = y; l1.offset_bottom = y + 30
	l1.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	sc.add_child(l1)
	_cw_name_edit = _add_line_edit(sc, def_name, "اسم عالمك", [0.0, 0.0, 1.0, 0.0], [18, y + 34, -18, y + 84])
	y += 100.0

	var l2 := Label.new()
	l2.text = "بذرة العالم (Seed — اختياري لتوليد جبال وصحراء وثلوج فريدة):"
	l2.anchor_left = 0.0; l2.anchor_right = 1.0; l2.offset_right = -18; l2.offset_top = y; l2.offset_bottom = y + 30
	l2.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	sc.add_child(l2)
	_cw_seed_edit = _add_line_edit(sc, "", "اتركه فارغاً لبذرة عشوائية", [0.0, 0.0, 1.0, 0.0], [18, y + 34, -18, y + 84])
	y += 102.0

	y = _add_dual_toggle_row(sc, y, "نظام المعدات عند الموت (حفظ المعدات / سقوط الجثة)", _cw_keep_inv, "حفظ المعدات", "سقوط الجثة",
		func(v: bool): _cw_keep_inv = v)

	_add_btn(sc, "cw_go", "إنشاء وبدء الاستكشاف الآن!", "play", [0.5, 0.0, 0.5, 0.0], [-210, y + 14, 210, y + 76],
		Color(0.90, 0.46, 0.10, 0.98), Color(1.0, 0.86, 0.34, 1.0), 21,
		func():
			_play_click()
			var wn: String = _cw_name_edit.text if _cw_name_edit != null else def_name
			var sd: String = _cw_seed_edit.text if _cw_seed_edit != null else ""
			var created: Dictionary = game.world_saves.create_world(wn, sd, _cw_keep_inv)
			close_modal()
			game.enter_world(str(created["id"])), 14)
	_finish_scroll_height(y + 110.0)

# ==============================================================================
# 3. FULL 6-TAB SETTINGS MODAL (EXACT SCREENSHOTS 1, 2, 5, 6, 7, 8, 9, 10!)
# ==============================================================================
func _build_settings_modal() -> void:
	var box: Control = _mk_backdrop(0.97)
	var s: GameSettings = game.settings

	_add_btn(box, "st_close", "إغلاق", "close", [0.0, 0.0, 0.0, 0.0], [22, 14, 134, 62],
		Color(0.14, 0.18, 0.24, 0.96), Color(0.45, 0.55, 0.68, 0.55), 17,
		func(): _play_click(); s.save_settings(); game.apply_settings(); close_modal(), 12)

	var ttl := Label.new()
	ttl.text = "الإعدادات"
	ttl.anchor_left = 1.0; ttl.anchor_right = 1.0; ttl.offset_left = -300; ttl.offset_right = -64; ttl.offset_top = 16; ttl.offset_bottom = 60
	ttl.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	ttl.add_theme_font_size_override("font_size", 26)
	box.add_child(ttl)

	var ic_s := TextureRect.new()
	ic_s.texture = IconGen.get_icon("settings")
	ic_s.expand_mode = TextureRect.EXPAND_IGNORE_SIZE; ic_s.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	ic_s.anchor_left = 1.0; ic_s.anchor_right = 1.0; ic_s.offset_left = -54; ic_s.offset_right = -20; ic_s.offset_top = 20; ic_s.offset_bottom = 54
	ic_s.mouse_filter = Control.MOUSE_FILTER_IGNORE
	box.add_child(ic_s)

	# 6 Tabs Sidebar on the Right (exact Screenshots 1–10!)
	var tabs: Array[Array] = [
		["basic",   "الأساسي",              "gamepad"],
		["gamepad", "الكيبورد والكنترولر",   "gamepad"],
		["graphics","الجرافيك",              "sun"],
		["audio",   "الصوت",                "speaker"],
		["lang",    "اللغات",               "world"],
		["about",   "حول اللعبة",           "info"],
	]
	var ty: float = 84.0
	for t in tabs:
		var tid: String = str(t[0])
		var sel: bool = (settings_tab == tid)
		_add_btn(box, "tab_" + tid, str(t[1]), str(t[2]), [1.0, 0.0, 1.0, 0.0], [-252, ty, -20, ty + 54],
			Color(0.38, 0.20, 0.10, 0.96) if sel else Color(0.10, 0.14, 0.21, 0.94),
			Color(0.98, 0.56, 0.16, 1.0) if sel else Color(0.28, 0.36, 0.48, 0.50), 16,
			func(): _play_click(); settings_tab = tid; open_modal("settings"), 12)
		ty += 62.0

	var sc: Control = _make_scroll_area(box, 82.0, 20.0, -270.0, -16.0)
	var y: float = 4.0

	match settings_tab:
		"basic":
			# Exact Screenshots 1 & 2!
			y = _add_action_row(sc, y, "تخصيص أزرار وعناصر الشاشة", "تخصيص التحكم", "edit", Color(0.88, 0.46, 0.10, 0.96),
				func(): _play_click(); open_modal("controls_edit"))
			y = _add_action_row(sc, y, "تخصيص أزرار تحكم المركبة", "تخصيص المركبة", "car", Color(0.88, 0.46, 0.10, 0.96),
				func(): _play_click(); open_modal("vehicle_controls_edit"))
			y = _add_slider_row(sc, y, "الحساسية", s.look_sens, 0.3, 3.0,
				func(v: float) -> String: return "%d%%" % int(round(v * 100.0)),
				func(v: float): s.look_sens = v; s.save_settings())
			y = _add_slider_row(sc, y, "أبعاد الكاميرا (مجال الرؤية FOV)", s.fov, 55.0, 100.0,
				func(v: float) -> String: return "%d°" % int(round(v)),
				func(v: float): s.fov = v; s.save_settings(); game.apply_settings())
			y = _add_slider_row(sc, y, "بُعد كاميرا المركبة", s.vehicle_cam_dist, 4.5, 12.0,
				func(v: float) -> String: return "%.1fم" % v,
				func(v: float): s.vehicle_cam_dist = v; s.save_settings(); game.apply_settings())
			y = _add_dual_toggle_row(sc, y, "أزرار اللمس", s.touch_controls, "تشغيل", "إيقاف",
				func(v: bool): s.touch_controls = v; s.save_settings(); game.apply_settings(); open_modal("settings"))
			y = _add_dual_toggle_row(sc, y, "إشعارات التحديثات الجديدة", s.update_notifications, "تفعيل", "إيقاف",
				func(v: bool): s.update_notifications = v; s.save_settings(); open_modal("settings"))
			y = _add_action_row(sc, y, "ربط الحساب واستعادة التقدم", "إدارة الحساب", "lock", Color(0.16, 0.66, 0.32, 0.96),
				func(): _play_click(); open_modal("account_login"))

		"gamepad":
			# Exact Screenshot 5!
			var pads: Array[int] = Input.get_connected_joypads()
			var pad_msg: String = ("متصل: " + Input.get_joy_name(pads[0])) if pads.size() > 0 else "لا توجد يد تحكم متصلة حالياً — وصّل يد Xbox أو PlayStation عبر البلوتوث أو USB واضغط أي زر!"
			var banner := Panel.new()
			banner.anchor_left = 0.0; banner.anchor_right = 1.0; banner.offset_left = 6; banner.offset_right = -6; banner.offset_top = y; banner.offset_bottom = y + 58
			banner.add_theme_stylebox_override("panel", _mk_style(Color(0.08, 0.14, 0.20, 0.94), Color(0.32, 0.78, 0.50, 0.65) if pads.size() > 0 else Color(0.32, 0.42, 0.56, 0.50), 12, 1))
			sc.add_child(banner)
			var bl := Label.new()
			bl.text = pad_msg
			bl.set_anchors_preset(Control.PRESET_FULL_RECT); bl.offset_left = 14; bl.offset_right = -14
			bl.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT; bl.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
			bl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
			bl.add_theme_font_size_override("font_size", 15)
			banner.add_child(bl)
			y += 68.0

			y = _add_choice_row(sc, y, "رموز يد التحكم", [["auto", "تلقائي"], ["xbox", "Xbox"], ["ps", "PlayStation"]], s.gamepad_glyphs,
				func(v): s.gamepad_glyphs = str(v); s.save_settings(); open_modal("settings"))
			y = _add_slider_row(sc, y, "حساسية الكاميرا (يد التحكم)", s.gamepad_sens, 0.5, 3.0,
				func(v: float) -> String: return "%d%%" % int(round(v * 100.0)),
				func(v: float): s.gamepad_sens = v; s.save_settings())
			y = _add_slider_row(sc, y, "المنطقة الميتة للعصا (Deadzone)", s.gamepad_deadzone, 0.05, 0.35,
				func(v: float) -> String: return "%d%%" % int(round(v * 100.0)),
				func(v: float): s.gamepad_deadzone = v; s.save_settings())

			# Key Rebinding Header + Reset button
			y = _add_action_row(sc, y, "تخصيص الأزرار (اضغط على أي زر للتغيير)", "استعادة الافتراضي", "reload", Color(0.56, 0.16, 0.16, 0.96),
				func(): _play_click(); s.reset_keybinds(); open_modal("settings"))
			var labels: Dictionary = GameSettings.keybind_labels()
			for act in labels.keys():
				var act_id: String = str(act)
				var kc: int = int(s.keybinds.get(act_id, KEY_NONE))
				var waiting: bool = (_rebinding_action == act_id)
				var k_txt: String = "اضغط مفتاحاً..." if waiting else OS.get_keycode_string(kc)
				y = _add_action_row(sc, y, str(labels[act_id]), k_txt, "", Color(0.88, 0.44, 0.10, 0.96) if waiting else Color(0.16, 0.22, 0.30, 0.95),
					func(): _play_click(); _rebinding_action = act_id; open_modal("settings"))

		"graphics":
			# Exact Screenshots 6, 7 & 8!
			y = _add_choice_row(sc, y, "محرك الرسومات (تجريبي BETA)",
				[["standard", "قياسي"], ["ultra_smooth", "فائق السلاسة (تجريبي)"]], s.render_engine,
				func(v): s.render_engine = str(v); s.save_settings(); game.apply_settings(); open_modal("settings"),
				"محرك فائق السلاسة (تجريبي): تظليل سريع + دقة تكيفية تلقائية + منع تجمد الإطارات لمضاعفة السلاسة!",
				"BETA")

			# RAM Relief card with live MB readout + Clean RAM button!
			var ram_card := Panel.new()
			ram_card.anchor_left = 0.0; ram_card.anchor_right = 1.0; ram_card.offset_left = 6; ram_card.offset_right = -6; ram_card.offset_top = y; ram_card.offset_bottom = y + 114
			ram_card.add_theme_stylebox_override("panel", _mk_style(Color(0.06, 0.16, 0.13, 0.94), Color(0.22, 0.68, 0.42, 0.65), 14, 1))
			sc.add_child(ram_card)
			var used_mb: int = maxi(48, int(OS.get_static_memory_usage() / (1024 * 1024)))
			var peak_mb: int = maxi(used_mb + 64, int(OS.get_static_memory_peak_usage() / (1024 * 1024)))
			var rl := Label.new()
			rl.text = "تخفيف الضغط على الذاكرة العشوائية (RAM)"
			rl.anchor_left = 0.0; rl.anchor_right = 1.0; rl.offset_left = 200; rl.offset_right = -16; rl.offset_top = 12; rl.offset_bottom = 42
			rl.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT; rl.add_theme_font_size_override("font_size", 17)
			ram_card.add_child(rl)
			var rmb := Label.new()
			rmb.text = "المستخدم %d / %d MB" % [used_mb, peak_mb]
			rmb.position = Vector2(18, 14); rmb.size = Vector2(210, 26)
			rmb.add_theme_font_size_override("font_size", 14); rmb.add_theme_color_override("font_color", Color(0.38, 0.96, 0.60))
			ram_card.add_child(rmb)
			_add_btn(ram_card, "ram_clean", "تنظيف الذاكرة الآن", "broom", [0.0, 0.0, 0.0, 0.0], [16, 54, 210, 100],
				Color(0.16, 0.66, 0.34, 0.96), Color(0.50, 1.0, 0.66, 0.95), 15,
				func():
					_play_click()
					if game != null:
						game.clean_memory_now()
					open_modal("settings"), 10)
			_add_btn(ram_card, "ram_on", "تفعيل", "", [1.0, 0.0, 1.0, 0.0], [-210, 54, -118, 100],
				Color(0.92, 0.44, 0.08, 0.98) if s.ram_relief else Color(0.16, 0.20, 0.27, 0.94),
				Color(1.0, 0.78, 0.30, 0.95) if s.ram_relief else Color(0.35, 0.43, 0.54, 0.5), 15,
				func(): _play_click(); s.ram_relief = true; s.save_settings(); open_modal("settings"), 10)
			_add_btn(ram_card, "ram_off", "إيقاف", "", [1.0, 0.0, 1.0, 0.0], [-110, 54, -18, 100],
				Color(0.92, 0.44, 0.08, 0.98) if not s.ram_relief else Color(0.16, 0.20, 0.27, 0.94),
				Color(1.0, 0.78, 0.30, 0.95) if not s.ram_relief else Color(0.35, 0.43, 0.54, 0.5), 15,
				func(): _play_click(); s.ram_relief = false; s.save_settings(); open_modal("settings"), 10)
			y += 124.0

			# FPS Cap (30 / 45 / 60 / 120 / 144 / 165 / MAX)
			var fps_opts: Array = []
			for f in GameSettings.get_fps_options():
				fps_opts.append([f, "MAX" if f == 0 else str(f)])
			y = _add_choice_row(sc, y, "معدل الإطارات (FPS)", fps_opts, s.fps_cap,
				func(v): s.fps_cap = int(v); s.save_settings(); game.apply_settings(); open_modal("settings"))

			# Render Distance (50 / 75 / 100)
			y = _add_choice_row(sc, y, "مسافة الرؤية", [[50, "50"], [75, "75"], [100, "100"]], s.render_dist,
				func(v): s.render_dist = int(v); s.save_settings(); game.apply_settings(); open_modal("settings"))

			# Resolution (480p .. 4K + live pixels!)
			var res_opts: Array = []
			for r in GameSettings.get_resolutions():
				res_opts.append([str(r["id"]), str(r["label"])])
			var vp_sz: Vector2 = get_viewport().get_visible_rect().size
			y = _add_choice_row(sc, y, "دقة الصورة (Resolution)", res_opts, s.resolution,
				func(v): s.resolution = str(v); s.save_settings(); game.apply_settings(); open_modal("settings"),
				"كلما ارتفعت الدقة أصبحت الصورة أوضح وأكثر حدة بدون بكسلة (مع حماية تلقائية لمواءمة معالج جهازك).",
				s.get_resolution_pixel_label(vp_sz))

			# Quality Tier (Low / Medium / High / Ultra Ray Tracing)
			var q_opts: Array = []
			for q in GameSettings.get_qualities():
				q_opts.append([str(q["id"]), str(q["label"])])
			y = _add_choice_row(sc, y, "جودة الصورة", q_opts, s.quality,
				func(v): s.quality = str(v); s.save_settings(); game.apply_settings(); open_modal("settings"),
				"متوسط: انعكاس شمس وقمر | عالي: ماء أزرق متحرك بانعكاس شمس | فائق: تتبع أشعة كامل وأمواج ثلاثية ولمعان الماء!")

			# 5-Level Shadows (إيقاف / أخف ظل / متوسط / عالي / أقوى ظل)
			var sh_opts: Array = []
			var sh_names: Array[String] = GameSettings.get_shadow_levels()
			for si in range(sh_names.size()):
				sh_opts.append([si, sh_names[si]])
			y = _add_choice_row(sc, y, "الظلال", sh_opts, s.shadow_level,
				func(v): s.shadow_level = int(v); s.shadows = (s.shadow_level > 0); s.save_settings(); game.apply_settings(); open_modal("settings"))

			# HDR Toggle
			y = _add_dual_toggle_row(sc, y, "نطاق الألوان العالي (HDR)", s.hdr, "تفعيل", "إيقاف",
				func(v: bool): s.hdr = v; s.save_settings(); game.apply_settings(); open_modal("settings"))

		"audio":
			# Exact Screenshot 9!
			var pct := func(v: float) -> String: return "%d%%" % int(round(v * 100.0))
			y = _add_slider_row(sc, y, "الصوت الرئيسي", s.master_vol, 0.0, 1.0, pct,
				func(v: float): s.master_vol = v; s.save_settings(); game.apply_settings())
			y = _add_slider_row(sc, y, "المؤثرات والأسلحة", s.sfx_vol, 0.0, 1.0, pct,
				func(v: float): s.sfx_vol = v; s.save_settings())
			y = _add_slider_row(sc, y, "موسيقى اللوبي", s.music_vol, 0.0, 1.0, pct,
				func(v: float): s.music_vol = v; s.save_settings(); game.apply_settings())
			y = _add_slider_row(sc, y, "أصوات الزومبي والمحيط", s.ambient_vol, 0.0, 1.0, pct,
				func(v: float): s.ambient_vol = v; s.save_settings())
			y = _add_slider_row(sc, y, "المركبات والمحرك", s.vehicle_vol, 0.0, 1.0, pct,
				func(v: float): s.vehicle_vol = v; s.save_settings())
			y = _add_dual_toggle_row(sc, y, "الصوت المحيطي ثلاثي الأبعاد (3D)", s.audio_3d, "تفعيل", "إيقاف",
				func(v: bool): s.audio_3d = v; s.save_settings(); open_modal("settings"))

			var guide := Panel.new()
			guide.anchor_left = 0.0; guide.anchor_right = 1.0; guide.offset_left = 6; guide.offset_right = -6; guide.offset_top = y; guide.offset_bottom = y + 92
			guide.add_theme_stylebox_override("panel", _mk_style(Color(0.08, 0.12, 0.18, 0.94), Color(0.32, 0.44, 0.58, 0.50), 14, 1))
			sc.add_child(guide)
			var gl := Label.new()
			gl.text = "دليل إعدادات الصوت:\n• تفعيل «الصوت المحيطي 3D» يجعلك تسمع اتجاه الطلقات وتكسير الزجاج والانفجارات والزومبي من اليمين أو اليسار حسب موقعها الحقيقي."
			gl.set_anchors_preset(Control.PRESET_FULL_RECT); gl.offset_left = 14; gl.offset_right = -14; gl.offset_top = 10
			gl.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT; gl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
			gl.add_theme_font_size_override("font_size", 14); gl.add_theme_color_override("font_color", Color(0.84, 0.88, 0.94))
			guide.add_child(gl)
			y += 102.0

		"lang":
			for l in GameSettings.get_languages():
				var lc: String = str(l["code"])
				var sel: bool = (s.lang == lc)
				_add_btn(sc, "lg_" + lc, str(l["name"]), "check" if sel else "", [0.0, 0.0, 1.0, 0.0], [8, y, -8, y + 54],
					Color(0.16, 0.54, 0.34, 0.95) if sel else Color(0.09, 0.13, 0.20, 0.94),
					Color(0.50, 1.0, 0.65, 1.0) if sel else Color(0.28, 0.38, 0.50, 0.50), 18,
					func(): _play_click(); s.lang = lc; s.save_settings(); open_modal("settings"), 12)
				y += 62.0

		"about":
			# Exact Screenshot 10!
			var info_c := Panel.new()
			info_c.anchor_left = 0.0; info_c.anchor_right = 1.0; info_c.offset_left = 6; info_c.offset_right = -6; info_c.offset_top = y; info_c.offset_bottom = y + 190
			info_c.add_theme_stylebox_override("panel", _mk_style(Color(0.08, 0.12, 0.19, 0.96), Color(0.95, 0.54, 0.14, 0.55), 16, 1))
			sc.add_child(info_c)
			var pairs: Array[Array] = [
				["اسم اللعبة:", "Zombie Dayjur"],
				["المطور:", "مصطفى"],
				["الإصدار:", "1.8.2.C (Godot 4 + Jolt Physics)"],
			]
			var py: float = 12.0
			for pr in pairs:
				var lk := Label.new(); lk.text = str(pr[0])
				lk.anchor_left = 0.5; lk.anchor_right = 1.0; lk.offset_right = -18; lk.offset_top = py; lk.offset_bottom = py + 28
				lk.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT; lk.add_theme_font_size_override("font_size", 16)
				lk.add_theme_color_override("font_color", Color(0.70, 0.78, 0.88))
				info_c.add_child(lk)
				var lv := Label.new(); lv.text = str(pr[1])
				lv.position = Vector2(20, py); lv.size = Vector2(360, 28)
				lv.add_theme_font_size_override("font_size", 17)
				info_c.add_child(lv)
				py += 34.0

			_add_btn(info_c, "ab_upd", "التحقق من التحديثات", "reload", [0.0, 0.0, 0.0, 0.0], [18, 122, 240, 172],
				Color(0.16, 0.66, 0.34, 0.96), Color(0.50, 1.0, 0.66, 0.95), 16,
				func():
					_play_click()
					if game != null and game.cloud != null:
						game.cloud.check_for_updates(), 12)
			_about_update_lbl = Label.new()
			_about_update_lbl.text = game.cloud.update_status if (game != null and game.cloud != null and not game.cloud.update_status.is_empty()) else "التحديثات:"
			_about_update_lbl.anchor_left = 0.0; _about_update_lbl.anchor_right = 1.0; _about_update_lbl.offset_left = 252; _about_update_lbl.offset_right = -18; _about_update_lbl.offset_top = 132; _about_update_lbl.offset_bottom = 166
			_about_update_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT; _about_update_lbl.add_theme_font_size_override("font_size", 15)
			_about_update_lbl.add_theme_color_override("font_color", Color(0.50, 0.92, 1.0))
			info_c.add_child(_about_update_lbl)
			y += 204.0

			var log_l := Label.new()
			log_l.text = "أبرز التحديثات في إصدار v1.8.2.C:\n• عالم مفتوح ضخم (1000×1000م): جبال شاهقة، تلال، غابة، صحراء، ثلوج، بحيرات، طرق إسفلتية بخطوط صفراء، محطة وقود، منازل، كهوف، وتاجر!\n• خريطة العالم التفاعلية + الخريطة الدائرية المصغّرة + رسم المسار بالأمتار وحفظ الأماكن.\n• نظام البقاء الكامل (4 أشرطة + المتانة + الصناعة + الحقيبة + التاجر + الصيد + إشعارات الإنجازات).\n• إعدادات 6 تبويبات كاملة + محرر تحكم المشاة والمركبات بالشبكة والشفافية والحجم + التصنيف بـ 3 تبويبات!"
			log_l.anchor_left = 0.0; log_l.anchor_right = 1.0; log_l.offset_left = 10; log_l.offset_right = -10; log_l.offset_top = y; log_l.offset_bottom = y + 220
			log_l.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT; log_l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
			log_l.add_theme_font_size_override("font_size", 15)
			sc.add_child(log_l)
			y += 230.0

	_finish_scroll_height(y + 24.0)

func _add_action_row(parent: Control, y: float, title: String, btn_txt: String, icon_nm: String, bg: Color, cb: Callable) -> float:
	var row := Panel.new()
	row.anchor_left = 0.0; row.anchor_right = 1.0; row.offset_left = 6; row.offset_right = -6; row.offset_top = y; row.offset_bottom = y + 68
	row.add_theme_stylebox_override("panel", _mk_style(Color(0.09, 0.13, 0.19, 0.94), Color(0.28, 0.38, 0.50, 0.50), 14, 1))
	row.mouse_filter = Control.MOUSE_FILTER_IGNORE
	parent.add_child(row)
	_add_btn(row, "act_" + title, btn_txt, icon_nm, [0.0, 0.5, 0.0, 0.5], [14, -23, 210, 23], bg, bg.lightened(0.35), 16, cb, 12)
	var tl := Label.new()
	tl.text = title
	tl.anchor_left = 0.0; tl.anchor_right = 1.0; tl.offset_left = 222; tl.offset_right = -18; tl.offset_top = 14; tl.offset_bottom = 54
	tl.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT; tl.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	tl.add_theme_font_size_override("font_size", 17)
	row.add_child(tl)
	return y + 78.0

func _on_update_check_done(_ok: bool, msg: String, _tag: String) -> void:
	if _about_update_lbl != null and is_instance_valid(_about_update_lbl):
		_about_update_lbl.text = msg

# ==============================================================================
# 4. GRID CONTROL LAYOUT EDITORS (FOOT + VEHICLE — EXACT SCREENSHOTS 3 & 4!)
# ==============================================================================
func _build_controls_editor(is_vehicle: bool) -> void:
	_ctrl_is_vehicle = is_vehicle
	var box: Control = _mk_backdrop(0.0)
	var s: GameSettings = game.settings
	var lay_dict: Dictionary = s.veh_layout if is_vehicle else s.btn_layout
	_ctrl_backup = lay_dict.duplicate(true)

	# Translucent Grid directly over the live 3D scene!
	var grid := GridOverlay.new()
	grid.set_anchors_preset(Control.PRESET_FULL_RECT)
	grid.mouse_filter = Control.MOUSE_FILTER_IGNORE
	box.add_child(grid)

	var specs: Array[Dictionary]
	if is_vehicle:
		specs = [
			{"k": "steer_l",    "icon": "arrow_left",   "bw": 80.0,  "bh": 80.0, "pill": false, "col": Color(0.12, 0.16, 0.24, 0.85), "name": "يسار"},
			{"k": "steer_r",    "icon": "arrow_right",  "bw": 80.0,  "bh": 80.0, "pill": false, "col": Color(0.12, 0.16, 0.24, 0.85), "name": "يمين"},
			{"k": "window_atk", "icon": "window_shoot", "bw": 170.0, "bh": 48.0, "pill": true,  "col": Color(0.42, 0.24, 0.10, 0.88), "name": "هجوم من النافذة"},
			{"k": "brake",      "icon": "brake",        "bw": 64.0,  "bh": 64.0, "pill": false, "col": Color(0.18, 0.14, 0.18, 0.85), "name": "فرامل"},
			{"k": "reverse",    "icon": "arrow_down",   "bw": 72.0,  "bh": 72.0, "pill": false, "col": Color(0.12, 0.16, 0.24, 0.85), "name": "رجوع"},
			{"k": "gas",        "icon": "fire",         "bw": 88.0,  "bh": 88.0, "pill": false, "col": Color(0.74, 0.20, 0.12, 0.86), "name": "بنزين / تسارع"},
			{"k": "veh_exit",   "icon": "exit",         "bw": 104.0, "bh": 48.0, "pill": true,  "col": Color(0.56, 0.14, 0.14, 0.90), "name": "نزول"},
			{"k": "veh_lights", "icon": "flashlight",   "bw": 56.0,  "bh": 56.0, "pill": false, "col": Color(0.12, 0.18, 0.28, 0.85), "name": "أضواء المركبة"},
		]
	else:
		specs = [
			{"k": "fire",         "icon": "fire",       "bw": 106.0, "bh": 106.0,"pill": false, "col": Color(0.86, 0.24, 0.12, 0.82), "name": "زر الإطلاق"},
			{"k": "scope",        "icon": "scope",      "bw": 68.0,  "bh": 68.0, "pill": false, "col": Color(0.12, 0.18, 0.28, 0.84), "name": "منظار"},
			{"k": "jump",         "icon": "jump",       "bw": 68.0,  "bh": 68.0, "pill": false, "col": Color(0.12, 0.18, 0.28, 0.84), "name": "قفز"},
			{"k": "crouch",       "icon": "crouch",     "bw": 60.0,  "bh": 60.0, "pill": false, "col": Color(0.12, 0.18, 0.28, 0.84), "name": "انحناء"},
			{"k": "sleep",        "icon": "bed",        "bw": 56.0,  "bh": 56.0, "pill": false, "col": Color(0.12, 0.18, 0.28, 0.84), "name": "نوم / سرير"},
			{"k": "reload",       "icon": "reload",     "bw": 64.0,  "bh": 64.0, "pill": false, "col": Color(0.12, 0.18, 0.28, 0.84), "name": "تلقيم"},
			{"k": "grenade",      "icon": "grenade",    "bw": 56.0,  "bh": 56.0, "pill": false, "col": Color(0.45, 0.18, 0.08, 0.84), "name": "قنبلة"},
			{"k": "build",        "icon": "build",      "bw": 86.0,  "bh": 46.0, "pill": true,  "col": Color(0.32, 0.22, 0.10, 0.84), "name": "بناء"},
			{"k": "craft",        "icon": "backpack",   "bw": 102.0, "bh": 44.0, "pill": true,  "col": Color(0.12, 0.16, 0.24, 0.86), "name": "صناعة"},
			{"k": "flashlight",   "icon": "flashlight", "bw": 48.0,  "bh": 48.0, "pill": true,  "col": Color(0.12, 0.18, 0.28, 0.84), "name": "مصباح"},
			{"k": "sprint",       "icon": "sprint",     "bw": 56.0,  "bh": 56.0, "pill": false, "col": Color(0.12, 0.18, 0.28, 0.84), "name": "جري تلقائي"},
			{"k": "interact",     "icon": "hand",       "bw": 134.0, "bh": 48.0, "pill": true,  "col": Color(0.12, 0.56, 0.28, 0.88), "name": "تفاعل"},
			{"k": "view",         "icon": "eye",        "bw": 50.0,  "bh": 50.0, "pill": true,  "col": Color(0.12, 0.18, 0.28, 0.86), "name": "تبديل المنظور (العين)"},
			{"k": "pause",        "icon": "pause",      "bw": 50.0,  "bh": 50.0, "pill": true,  "col": Color(0.12, 0.18, 0.28, 0.86), "name": "إيقاف مؤقت"},
			{"k": "emote_toggle", "icon": "dance",      "bw": 48.0,  "bh": 48.0, "pill": true,  "col": Color(0.28, 0.12, 0.42, 0.86), "name": "رقصات"},
			{"k": "mic",          "icon": "mic",        "bw": 46.0,  "bh": 46.0, "pill": true,  "col": Color(0.10, 0.30, 0.44, 0.88), "name": "المايك"},
			{"k": "speaker",      "icon": "speaker",    "bw": 46.0,  "bh": 46.0, "pill": true,  "col": Color(0.10, 0.30, 0.44, 0.88), "name": "السماعة"},
			{"k": "chat",         "icon": "chat",       "bw": 46.0,  "bh": 46.0, "pill": true,  "col": Color(0.10, 0.30, 0.44, 0.88), "name": "الدردشة"},
		]

	if _ctrl_selected.is_empty() or not lay_dict.has(_ctrl_selected):
		_ctrl_selected = str(specs[0]["k"])

	for sp in specs:
		var k: String = str(sp["k"])
		var pnl := Panel.new()
		pnl.mouse_filter = Control.MOUSE_FILTER_IGNORE
		box.add_child(pnl)
		var ic := TextureRect.new()
		ic.texture = IconGen.get_icon(str(sp["icon"]))
		ic.expand_mode = TextureRect.EXPAND_IGNORE_SIZE; ic.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
		ic.anchor_left = 0.18; ic.anchor_right = 0.82; ic.anchor_top = 0.18; ic.anchor_bottom = 0.82
		ic.mouse_filter = Control.MOUSE_FILTER_IGNORE
		pnl.add_child(ic)
		_ctrl_nodes[k] = {"node": pnl, "bw": float(sp["bw"]), "bh": float(sp["bh"]), "pill": bool(sp["pill"]), "col": sp["col"] as Color, "name": str(sp["name"])}

	# DRAGGABLE FLOATING TOOLBAR IN CENTER (Exact Screenshots 3 & 4!)
	_ctrl_toolbar = Panel.new()
	var vr: Vector2 = get_viewport().get_visible_rect().size
	var tb_w: float = minf(vr.x - 40.0, 960.0)
	_ctrl_toolbar.position = Vector2((vr.x - tb_w) * 0.5, vr.y * 0.44)
	_ctrl_toolbar.size = Vector2(tb_w, 72.0)
	_ctrl_toolbar.add_theme_stylebox_override("panel", _mk_style(Color(0.06, 0.09, 0.14, 0.95), Color(0.95, 0.54, 0.14, 0.92), 18, 2))
	_ctrl_toolbar.mouse_filter = Control.MOUSE_FILTER_IGNORE
	box.add_child(_ctrl_toolbar)

	_add_btn(_ctrl_toolbar, "ce_save", "حفظ", "check", [0.0, 0.5, 0.0, 0.5], [12, -22, 108, 22],
		Color(0.16, 0.68, 0.34, 0.98), Color(0.50, 1.0, 0.66, 1.0), 16,
		func(): _play_click(); s.save_settings(); game.apply_settings(); open_modal("settings"), 10)
	_add_btn(_ctrl_toolbar, "ce_cancel", "إلغاء", "", [0.0, 0.5, 0.0, 0.5], [116, -22, 184, 22],
		Color(0.18, 0.22, 0.28, 0.96), Color(0.50, 0.58, 0.68, 0.65), 15,
		func():
			_play_click()
			if _ctrl_is_vehicle: s.veh_layout = _ctrl_backup.duplicate(true)
			else: s.btn_layout = _ctrl_backup.duplicate(true)
			open_modal("settings"), 10)
	_add_btn(_ctrl_toolbar, "ce_rst", "افتراضي", "reload", [0.0, 0.5, 0.0, 0.5], [192, -22, 294, 22],
		Color(0.18, 0.22, 0.28, 0.96), Color(0.50, 0.58, 0.68, 0.65), 14,
		func():
			_play_click()
			if _ctrl_is_vehicle: s.reset_vehicle_layout()
			else: s.reset_layout()
			game.apply_settings()
			open_modal("vehicle_controls_edit" if _ctrl_is_vehicle else "controls_edit"), 10)

	# Opacity slider + Size slider directly on the floating toolbar!
	_add_mini_toolbar_slider(_ctrl_toolbar, 304.0, 130.0, "الشفافية", 0.25, 1.0,
		func(v: float):
			var d: Dictionary = s.veh_layout if _ctrl_is_vehicle else s.btn_layout
			if d.has(_ctrl_selected):
				d[_ctrl_selected]["a"] = v
				_refresh_ctrl_preview())
	_add_mini_toolbar_slider(_ctrl_toolbar, 444.0, 130.0, "الحجم", 0.55, 1.65,
		func(v: float):
			var d: Dictionary = s.veh_layout if _ctrl_is_vehicle else s.btn_layout
			if d.has(_ctrl_selected):
				d[_ctrl_selected]["s"] = v
				_refresh_ctrl_preview())

	_ctrl_lbl_sel = Label.new()
	_ctrl_lbl_sel.text = "الزر المحدد: " + str(_ctrl_nodes[_ctrl_selected]["name"])
	_ctrl_lbl_sel.anchor_left = 0.0; _ctrl_lbl_sel.anchor_right = 1.0; _ctrl_lbl_sel.offset_left = 582; _ctrl_lbl_sel.offset_right = -132; _ctrl_lbl_sel.offset_top = 14; _ctrl_lbl_sel.offset_bottom = 58
	_ctrl_lbl_sel.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT; _ctrl_lbl_sel.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	_ctrl_lbl_sel.add_theme_font_size_override("font_size", 14)
	_ctrl_lbl_sel.add_theme_color_override("font_color", Color(1.0, 0.84, 0.34))
	_ctrl_toolbar.add_child(_ctrl_lbl_sel)

	var grip := Panel.new()
	grip.anchor_left = 1.0; grip.anchor_right = 1.0; grip.offset_left = -124; grip.offset_right = -12; grip.offset_top = 14; grip.offset_bottom = 58
	grip.add_theme_stylebox_override("panel", _mk_style(Color(0.32, 0.20, 0.10, 0.96), Color(0.96, 0.58, 0.18, 0.88), 14, 1))
	grip.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_ctrl_toolbar.add_child(grip)
	var gl := Label.new()
	gl.text = "::: حرّك الشريط"
	gl.set_anchors_preset(Control.PRESET_FULL_RECT)
	gl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER; gl.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	gl.add_theme_font_size_override("font_size", 13)
	grip.add_child(gl)

	_refresh_ctrl_preview()

func _add_mini_toolbar_slider(parent: Control, x0: float, w: float, lbl_txt: String, min_v: float, max_v: float, cb: Callable) -> void:
	var l := Label.new()
	l.text = lbl_txt
	l.position = Vector2(x0, 6); l.size = Vector2(w, 22)
	l.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	l.add_theme_font_size_override("font_size", 13)
	parent.add_child(l)

	var track := Panel.new()
	track.position = Vector2(x0, 36); track.size = Vector2(w, 12)
	track.add_theme_stylebox_override("panel", _mk_style(Color(0.24, 0.28, 0.34, 0.95), Color(0.4, 0.45, 0.52, 0.4), 6, 0))
	track.mouse_filter = Control.MOUSE_FILTER_IGNORE
	parent.add_child(track)

	var fill := Panel.new()
	fill.anchor_left = 0.0; fill.anchor_right = 0.65; fill.anchor_top = 0.0; fill.anchor_bottom = 1.0
	fill.add_theme_stylebox_override("panel", _mk_style(Color(0.95, 0.48, 0.08, 1.0), Color.TRANSPARENT, 6, 0))
	fill.mouse_filter = Control.MOUSE_FILTER_IGNORE
	track.add_child(fill)

	var knob := Panel.new()
	knob.anchor_left = 0.65; knob.anchor_right = 0.65; knob.anchor_top = 0.5; knob.anchor_bottom = 0.5
	knob.offset_left = -9; knob.offset_right = 9; knob.offset_top = -9; knob.offset_bottom = 9
	knob.add_theme_stylebox_override("panel", _mk_style(Color(1.0, 0.58, 0.14, 1.0), Color.WHITE, 9, 2))
	knob.mouse_filter = Control.MOUSE_FILTER_IGNORE
	track.add_child(knob)

	_sliders.append({
		"track": track, "fill": fill, "knob": knob, "label": null,
		"min": min_v, "max": max_v, "rtl": false, "fmt": func(_v): return "", "cb": cb,
	})

func _refresh_ctrl_preview() -> void:
	if game == null or game.settings == null:
		return
	var lay_dict: Dictionary = game.settings.veh_layout if _ctrl_is_vehicle else game.settings.btn_layout
	var vr: Vector2 = get_viewport().get_visible_rect().size
	for k in _ctrl_nodes.keys():
		var info: Dictionary = _ctrl_nodes[k]
		var lay: Dictionary = lay_dict.get(k, {"x": 0.5, "y": 0.5, "s": 1.0, "a": 0.90})
		var sc: float = float(lay["s"])
		var al: float = float(lay.get("a", 0.90))
		var w: float = float(info["bw"]) * sc
		var h: float = float(info["bh"]) * sc
		var pnl: Panel = info["node"]
		pnl.position = Vector2(float(lay["x"]) * vr.x - w * 0.5, float(lay["y"]) * vr.y - h * 0.5)
		pnl.size = Vector2(w, h)
		pnl.modulate = Color(1.0, 1.0, 1.0, al)
		var sel: bool = (k == _ctrl_selected)
		var rad: int = 16 if bool(info["pill"]) else int(minf(w, h) * 0.5)
		pnl.add_theme_stylebox_override("panel", _mk_style(info["col"] as Color, Color(1.0, 0.88, 0.25) if sel else Color(0.85, 0.92, 1.0, 0.55), rad, 4 if sel else 2))

# ==============================================================================
# 5. BRANDED ACCOUNT LOGIN MODAL (EXACT SCREENSHOT 13: GOOGLE / DISCORD / GITHUB + JSON!)
# ==============================================================================
func _build_account_login_modal() -> void:
	var box: Control = _mk_backdrop(0.90)
	var prof: PlayerProfile = game.profile

	var card := Panel.new()
	card.anchor_left = 0.5; card.anchor_right = 0.5; card.anchor_top = 0.5; card.anchor_bottom = 0.5
	card.offset_left = -380; card.offset_right = 380; card.offset_top = -235; card.offset_bottom = 235
	card.add_theme_stylebox_override("panel", _mk_style(Color(0.07, 0.10, 0.16, 0.98), Color(0.95, 0.58, 0.16, 0.72), 20, 2))
	card.mouse_filter = Control.MOUSE_FILTER_IGNORE
	box.add_child(card)

	_add_btn(card, "al_close", "إغلاق", "close", [0.0, 0.0, 0.0, 0.0], [18, 16, 122, 60],
		Color(0.14, 0.18, 0.24, 0.96), Color(0.45, 0.55, 0.68, 0.55), 16, func(): _play_click(); close_modal(), 12)

	var ttl := Label.new()
	ttl.text = "تسجيل الدخول وربط الحساب"
	ttl.anchor_left = 0.0; ttl.anchor_right = 1.0; ttl.offset_left = 136; ttl.offset_right = -24; ttl.offset_top = 18; ttl.offset_bottom = 58
	ttl.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT; ttl.add_theme_font_size_override("font_size", 24)
	card.add_child(ttl)

	var sub := Label.new()
	sub.text = "سجّل دخولك عبر Google أو Discord أو GitHub لحفظ تقدمك واستعادة حسابك بالكامل حتى بعد حذف اللعبة، وللدخول في التصنيف العالمي."
	sub.anchor_left = 0.0; sub.anchor_right = 1.0; sub.offset_left = 24; sub.offset_right = -24; sub.offset_top = 70; sub.offset_bottom = 114
	sub.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT; sub.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	sub.add_theme_font_size_override("font_size", 14); sub.add_theme_color_override("font_color", Color(0.76, 0.84, 0.94))
	card.add_child(sub)

	if not _show_manual_auth:
		_add_btn(card, "al_google", "تسجيل الدخول عبر Google — استعادة تلقائية لحسابك", "google", [0.0, 0.0, 1.0, 0.0], [26, 124, -26, 198],
			Color(0.97, 0.98, 1.0, 1.0), Color(0.80, 0.85, 0.92, 1.0), 17,
			func(): _play_click(); _pf_provider = "google"; _show_manual_auth = true; open_modal("account_login"), 16, Color(0.10, 0.13, 0.18))
		_add_btn(card, "al_discord", "تسجيل الدخول عبر Discord — ربط فوري واستعادة بياناتك", "discord", [0.0, 0.0, 1.0, 0.0], [26, 210, -26, 284],
			Color(0.35, 0.40, 0.95, 1.0), Color(0.56, 0.62, 1.0, 1.0), 17,
			func(): _play_click(); _pf_provider = "discord"; _show_manual_auth = true; open_modal("account_login"), 16, Color.WHITE)
		_add_btn(card, "al_github", "تسجيل الدخول عبر GitHub — مزامنة سحابية واستعادة كاملة", "github", [0.0, 0.0, 1.0, 0.0], [26, 296, -26, 370],
			Color(0.15, 0.18, 0.24, 0.98), Color(0.42, 0.50, 0.62, 0.72), 17,
			func(): _play_click(); _pf_provider = "github"; _show_manual_auth = true; open_modal("account_login"), 16, Color.WHITE)
		_add_btn(card, "al_more", "خيارات إضافية (إدخال يدوي / نسخة احتياطية JSON)", "settings", [0.0, 0.0, 1.0, 0.0], [26, 386, -26, 444],
			Color(0.09, 0.13, 0.19, 0.96), Color(0.36, 0.46, 0.58, 0.55), 15,
			func(): _play_click(); _show_manual_auth = true; open_modal("account_login"), 14)
	else:
		_pf_cloud_edit = _add_line_edit(card, prof.cloud_identifier, "أدخل بريد %s أو اسم حسابك لاستعادة الخزنة السحابية" % _pf_provider.capitalize(), [0.0, 0.0, 1.0, 0.0], [26, 130, -26, 184])
		_add_btn(card, "al_sync", "ربط واستعادة من سحابة " + _pf_provider.capitalize(), _pf_provider, [0.0, 0.0, 1.0, 0.0], [26, 198, -26, 254],
			Color(0.14, 0.58, 0.88, 0.98), Color(0.52, 0.88, 1.0, 1.0), 17,
			func():
				_play_click()
				if game != null and game.cloud != null and _pf_cloud_edit != null:
					game.cloud.restore_cloud_account(_pf_provider, _pf_cloud_edit.text), 14)
		_add_btn(card, "al_exp", "حفظ نسخة احتياطية JSON", "check", [0.0, 0.0, 0.48, 0.0], [26, 270, -8, 326],
			Color(0.16, 0.62, 0.32, 0.96), Color(0.50, 1.0, 0.65, 0.95), 15,
			func():
				_play_click()
				prof.export_json_backup()
				if _pf_status_lbl != null: _pf_status_lbl.text = "تم حفظ النسخة الاحتياطية بنجاح (zombie_dayjur_backup.json)!", 12)
		_add_btn(card, "al_imp", "استعادة نسخة JSON", "reload", [0.52, 0.0, 1.0, 0.0], [8, 270, -26, 326],
			Color(0.86, 0.46, 0.10, 0.96), Color(1.0, 0.82, 0.34, 0.95), 15,
			func():
				_play_click()
				var ok: bool = prof.import_json_backup("")
				if _pf_status_lbl != null: _pf_status_lbl.text = "تمت استعادة النسخة الاحتياطية!" if ok else "لا توجد نسخة JSON محفوظة بعد", 12)
		_pf_status_lbl = Label.new()
		_pf_status_lbl.text = "ID: %s" % prof.player_id
		_pf_status_lbl.anchor_left = 0.0; _pf_status_lbl.anchor_right = 1.0; _pf_status_lbl.offset_left = 26; _pf_status_lbl.offset_right = -26; _pf_status_lbl.offset_top = 340; _pf_status_lbl.offset_bottom = 380
		_pf_status_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		_pf_status_lbl.add_theme_color_override("font_color", Color(0.50, 0.94, 0.68))
		card.add_child(_pf_status_lbl)
		_add_btn(card, "al_back_opts", "العودة لبطاقات Google / Discord / GitHub", "back", [0.0, 0.0, 1.0, 0.0], [26, 392, -26, 444],
			Color(0.14, 0.18, 0.25, 0.96), Color(0.45, 0.55, 0.68, 0.55), 15,
			func(): _play_click(); _show_manual_auth = false; open_modal("account_login"), 12)

func _build_profile_modal() -> void:
	var box: Control = _mk_backdrop(0.96)
	var prof: PlayerProfile = game.profile
	_add_btn(box, "pf_save", "حفظ وإغلاق", "check", [0.0, 0.0, 0.0, 0.0], [24, 16, 200, 66],
		Color(0.16, 0.64, 0.32, 0.96), Color(0.50, 1.0, 0.66, 0.95), 17,
		func():
			_play_click()
			if _pf_name_edit != null and not _pf_name_edit.text.strip_edges().is_empty():
				prof.player_name = _pf_name_edit.text.strip_edges().substr(0, 18)
				prof.save_profile()
			close_modal(), 12)
	var ttl := Label.new()
	ttl.text = "الملف الشخصي"
	ttl.anchor_left = 1.0; ttl.anchor_right = 1.0; ttl.offset_left = -360; ttl.offset_right = -24; ttl.offset_top = 18; ttl.offset_bottom = 62
	ttl.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT; ttl.add_theme_font_size_override("font_size", 25)
	box.add_child(ttl)

	var sc: Control = _make_scroll_area(box, 86.0)
	_pf_name_edit = _add_line_edit(sc, prof.player_name, "اسم اللاعب", [0.0, 0.0, 1.0, 0.0], [16, 10, -16, 62])
	var ax: float = 16.0
	for av in PlayerProfile.get_avatar_icons():
		var av_id: String = av
		var sel: bool = (prof.avatar_icon == av_id)
		_add_btn(sc, "av_" + av_id, "", av_id, [0.0, 0.0, 0.0, 0.0], [ax, 80, ax + 68, 148],
			Color(0.24, 0.16, 0.08, 0.96) if sel else Color(0.10, 0.15, 0.22, 0.94),
			Color(1.0, 0.78, 0.24, 1.0) if sel else Color(0.40, 0.50, 0.65, 0.55), 16,
			func(): _play_click(); prof.avatar_icon = av_id; prof.save_profile(); open_modal("profile"), 34)
		ax += 78.0
	_add_action_row(sc, 170.0, "ربط الحساب السحابي (Google / Discord / GitHub / JSON)", "تسجيل الدخول وربط الحساب", "lock", Color(0.16, 0.56, 0.88, 0.96),
		func(): _play_click(); _show_manual_auth = false; open_modal("account_login"))
	_finish_scroll_height(280.0)

func _on_cloud_restore_done(_ok: bool, msg: String) -> void:
	if _pf_status_lbl != null and is_instance_valid(_pf_status_lbl):
		_pf_status_lbl.text = msg
	if game != null and game.lobby != null:
		game.lobby.refresh_all_ui()

# ==============================================================================
# 6. FULL 3-TAB REAL-PLAYERS GLOBAL RANKINGS (EXACT SCREENSHOT 11!)
# ==============================================================================
func _build_rankings_modal() -> void:
	var box: Control = _mk_backdrop(0.97)
	var rows: Array[Dictionary] = game.cloud.get_sorted_rankings(rankings_tab) if (game != null and game.cloud != null) else []
	var online_cnt: int = game.cloud.count_online_players(rows) if (game != null and game.cloud != null) else 1

	_add_btn(box, "rk_close", "إغلاق", "close", [0.0, 0.0, 0.0, 0.0], [22, 14, 128, 62],
		Color(0.14, 0.18, 0.24, 0.96), Color(0.45, 0.55, 0.68, 0.55), 16, func(): _play_click(); close_modal(), 12)
	_add_btn(box, "rk_ref", "تحديث", "reload", [0.0, 0.0, 0.0, 0.0], [138, 14, 250, 62],
		Color(0.88, 0.44, 0.10, 0.96), Color(1.0, 0.84, 0.34, 0.95), 16,
		func():
			_play_click()
			if game != null and game.cloud != null:
				game.cloud.fetch_rankings(), 12)

	# Green live server status pill!
	var pill := Panel.new()
	pill.position = Vector2(262, 18); pill.size = Vector2(300, 40)
	pill.add_theme_stylebox_override("panel", _mk_style(Color(0.08, 0.26, 0.16, 0.95), Color(0.28, 0.88, 0.46, 0.80), 20, 1))
	box.add_child(pill)
	var pl := Label.new()
	pl.text = "● %s • %d لاعب حقيقي (%d متصل)" % [game.cloud.rankings_status if game != null else "متصل", rows.size(), online_cnt]
	pl.set_anchors_preset(Control.PRESET_FULL_RECT)
	pl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER; pl.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	pl.add_theme_font_size_override("font_size", 13); pl.add_theme_color_override("font_color", Color(0.55, 1.0, 0.68))
	pill.add_child(pl)

	var ttl := Label.new()
	ttl.text = "التصنيف العالمي للاعبين"
	ttl.anchor_left = 1.0; ttl.anchor_right = 1.0; ttl.offset_left = -380; ttl.offset_right = -24; ttl.offset_top = 14; ttl.offset_bottom = 54
	ttl.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT; ttl.add_theme_font_size_override("font_size", 24)
	box.add_child(ttl)

	# Right Sidebar: 3 Ranking Tabs + Your Rank Golden Summary Card!
	var rtabs: Array[Array] = [
		["daily",  "الأكثر لعباً يومياً", "fire"],
		["kills",  "أكثر قاتلي الزومبي",  "skull"],
		["online", "أطول مدة اتصال",      "compass"],
	]
	var ry: float = 84.0
	for rt in rtabs:
		var tid: String = str(rt[0])
		var sel: bool = (rankings_tab == tid)
		_add_btn(box, "rkt_" + tid, str(rt[1]), str(rt[2]), [1.0, 0.0, 1.0, 0.0], [-286, ry, -20, ry + 56],
			Color(0.30, 0.22, 0.10, 0.96) if sel else Color(0.10, 0.14, 0.20, 0.94),
			Color(1.0, 0.80, 0.24, 1.0) if sel else Color(0.28, 0.36, 0.48, 0.55), 16,
			func(): _play_click(); rankings_tab = tid; open_modal("rankings"), 14)
		ry += 64.0

	# Your Rank Summary Card (exact Screenshot 11!)
	var my_rank: int = 1
	var my_row: Dictionary = {}
	for idx in range(rows.size()):
		if bool(rows[idx].get("is_self", false)):
			my_rank = idx + 1
			my_row = rows[idx]
			break
	var me_card := Panel.new()
	me_card.anchor_left = 1.0; me_card.anchor_right = 1.0; me_card.offset_left = -286; me_card.offset_right = -20; me_card.offset_top = ry + 10; me_card.offset_bottom = ry + 186
	me_card.add_theme_stylebox_override("panel", _mk_style(Color(0.14, 0.16, 0.10, 0.95), Color(0.95, 0.78, 0.24, 0.80), 16, 2))
	box.add_child(me_card)
	var ml := Label.new()
	ml.text = "ترتيبك: #%d من %d\n%s\nاليوم: %s\nالزومبي: %d\nاتصالك: %s" % [
		my_rank, maxi(1, rows.size()),
		str(my_row.get("name", game.profile.player_name)),
		PlayerProfile.format_duration_ar(float(my_row.get("daily_sec", 0.0))),
		int(my_row.get("kills", 0)),
		PlayerProfile.format_duration_ar(float(my_row.get("total_online_sec", 0.0))),
	]
	ml.set_anchors_preset(Control.PRESET_FULL_RECT); ml.offset_left = 14; ml.offset_right = -14; ml.offset_top = 12
	ml.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT; ml.add_theme_font_size_override("font_size", 16)
	ml.add_theme_color_override("font_color", Color(1.0, 0.92, 0.65))
	me_card.add_child(ml)

	# Left Scrollable Real Players List
	var sc: Control = _make_scroll_area(box, 84.0, 22.0, -304.0, -18.0)
	var now_sec: int = int(Time.get_unix_time_from_system())
	var y: float = 4.0
	for i in range(mini(rows.size(), 30)):
		var r: Dictionary = rows[i]
		var is_me: bool = bool(r.get("is_self", false))
		var is_on: bool = is_me or (now_sec - int(r.get("last_seen", 0))) <= CloudServices.ONLINE_WINDOW_SEC
		var bg_c: Color = Color(0.08, 0.22, 0.16, 0.96) if is_me else Color(0.10, 0.14, 0.20, 0.95)
		var bd_c: Color = Color(0.28, 0.86, 0.50, 0.95) if is_me else (Color(1.0, 0.80, 0.22, 0.78) if i == 0 else Color(0.32, 0.42, 0.56, 0.55))

		var card := Panel.new()
		card.anchor_left = 0.0; card.anchor_right = 1.0; card.offset_left = 4; card.offset_right = -4; card.offset_top = y; card.offset_bottom = y + 92
		card.add_theme_stylebox_override("panel", _mk_style(bg_c, bd_c, 14, 2))
		sc.add_child(card)

		var l_rk := Label.new()
		l_rk.text = "#%d" % (i + 1)
		l_rk.anchor_left = 1.0; l_rk.anchor_right = 1.0; l_rk.offset_left = -58; l_rk.offset_right = -10; l_rk.offset_top = 24; l_rk.offset_bottom = 66
		l_rk.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER; l_rk.add_theme_font_size_override("font_size", 22)
		l_rk.add_theme_color_override("font_color", Color(1.0, 0.82, 0.22) if i < 3 else Color(0.76, 0.84, 0.94))
		card.add_child(l_rk)

		var av := TextureRect.new()
		av.texture = IconGen.get_icon(str(r.get("avatar", "avatar_helmet")))
		av.expand_mode = TextureRect.EXPAND_IGNORE_SIZE; av.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
		av.anchor_left = 1.0; av.anchor_right = 1.0; av.offset_left = -106; av.offset_right = -62; av.offset_top = 24; av.offset_bottom = 68
		card.add_child(av)

		var tag_me: String = "  [أنت]" if is_me else ""
		var l_nm := Label.new()
		l_nm.text = "%s   Lv.%d%s" % [str(r["name"]), int(r["level"]), tag_me]
		l_nm.anchor_left = 0.0; l_nm.anchor_right = 1.0; l_nm.offset_left = 160; l_nm.offset_right = -116; l_nm.offset_top = 8; l_nm.offset_bottom = 36
		l_nm.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT; l_nm.add_theme_font_size_override("font_size", 18)
		card.add_child(l_nm)

		var seen_txt: String = "● متصل الآن" if is_on else ("آخر ظهور: " + CloudServices.format_last_seen_ar(int(r.get("last_seen", 0)), now_sec))
		var l_st := Label.new()
		l_st.text = "%s   •   سلسلة %d يوم" % [seen_txt, int(r.get("streak_days", 1))]
		l_st.anchor_left = 0.0; l_st.anchor_right = 1.0; l_st.offset_left = 160; l_st.offset_right = -116; l_st.offset_top = 34; l_st.offset_bottom = 58
		l_st.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT; l_st.add_theme_font_size_override("font_size", 13)
		l_st.add_theme_color_override("font_color", Color(0.45, 0.98, 0.62) if is_on else Color(0.68, 0.76, 0.86))
		card.add_child(l_st)

		var l_pills := Label.new()
		l_pills.text = "اليوم: %s   •   الزومبي: %d   •   الاتصال: %s" % [
			PlayerProfile.format_duration_ar(float(r.get("daily_sec", 0.0))),
			int(r.get("kills", 0)),
			PlayerProfile.format_duration_ar(float(r.get("total_online_sec", 0.0))),
		]
		l_pills.anchor_left = 0.0; l_pills.anchor_right = 1.0; l_pills.offset_left = 160; l_pills.offset_right = -116; l_pills.offset_top = 60; l_pills.offset_bottom = 84
		l_pills.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT; l_pills.add_theme_font_size_override("font_size", 13)
		l_pills.add_theme_color_override("font_color", Color(1.0, 0.86, 0.42))
		card.add_child(l_pills)

		var metric_val: String = PlayerProfile.format_duration_ar(float(r.get("daily_sec", 0.0)))
		var metric_sub: String = "لعب اليوم"
		if rankings_tab == "kills":
			metric_val = "%d" % int(r.get("kills", 0)); metric_sub = "قتل الزومبي"
		elif rankings_tab == "online":
			metric_val = PlayerProfile.format_duration_ar(float(r.get("total_online_sec", 0.0))); metric_sub = "مدة الاتصال"
		var l_m := Label.new()
		l_m.text = "%s\n%s" % [metric_val, metric_sub]
		l_m.position = Vector2(14, 18); l_m.size = Vector2(138, 56)
		l_m.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER; l_m.add_theme_font_size_override("font_size", 16)
		l_m.add_theme_color_override("font_color", Color(1.0, 0.80, 0.28))
		card.add_child(l_m)
		y += 100.0
	_finish_scroll_height(y + 20.0)

func _on_rankings_updated(_players: Array) -> void:
	if active_modal == "rankings":
		open_modal("rankings")

# ==============================================================================
# 7. ACHIEVEMENTS, 8. ONLINE & 9. UPDATE INFO MODALS
# ==============================================================================
func _build_achievements_modal() -> void:
	var box: Control = _mk_backdrop(0.96)
	var prof: PlayerProfile = game.profile
	var lv: Dictionary = prof.get_level_info()
	_add_btn(box, "ac_close", "رجوع", "close", [0.0, 0.0, 0.0, 0.0], [24, 16, 140, 66],
		Color(0.14, 0.18, 0.24, 0.95), Color(0.45, 0.55, 0.68, 0.55), 17, func(): _play_click(); close_modal(), 12)
	var ttl := Label.new()
	ttl.text = "الإنجازات  •  Lv.%d (XP %d / %d)" % [int(lv["level"]), int(lv["xp_in_level"]), int(lv["xp_needed"])]
	ttl.anchor_left = 1.0; ttl.anchor_right = 1.0; ttl.offset_left = -540; ttl.offset_right = -24; ttl.offset_top = 18; ttl.offset_bottom = 64
	ttl.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT; ttl.add_theme_font_size_override("font_size", 22)
	ttl.add_theme_color_override("font_color", Color(1.0, 0.84, 0.30))
	box.add_child(ttl)

	var sc: Control = _make_scroll_area(box, 86.0)
	var y: float = 4.0
	for a in prof.get_achievements_summary():
		var cur: int = int(a["cur"]); var goal: int = int(a["goal"]); var done: bool = cur >= goal
		var card := Panel.new()
		card.anchor_left = 0.0; card.anchor_right = 1.0; card.offset_left = 8; card.offset_right = -8; card.offset_top = y; card.offset_bottom = y + 72
		card.add_theme_stylebox_override("panel", _mk_style(
			Color(0.10, 0.20, 0.14, 0.95) if done else Color(0.09, 0.13, 0.20, 0.94),
			Color(0.40, 0.95, 0.55, 0.90) if done else Color(0.32, 0.42, 0.56, 0.50), 14, 2))
		sc.add_child(card)
		var l1 := Label.new()
		l1.text = "%s  (+%d XP)" % [str(a["rank_label"]), int(a["xp"])]
		l1.anchor_left = 0.0; l1.anchor_right = 1.0; l1.offset_left = 160; l1.offset_right = -18; l1.offset_top = 8; l1.offset_bottom = 36
		l1.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT; l1.add_theme_font_size_override("font_size", 18)
		card.add_child(l1)
		var l2 := Label.new()
		l2.text = "%s  (%d / %d)" % [str(a["desc"]), mini(cur, goal), goal]
		l2.anchor_left = 0.0; l2.anchor_right = 1.0; l2.offset_left = 160; l2.offset_right = -18; l2.offset_top = 38; l2.offset_bottom = 64
		l2.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT; l2.add_theme_font_size_override("font_size", 14)
		l2.add_theme_color_override("font_color", Color(0.70, 0.82, 0.94))
		card.add_child(l2)
		var st := Label.new()
		st.text = "مكتمل" if done else "%d%%" % int(clampf(float(cur) / float(maxi(1, goal)), 0.0, 1.0) * 100.0)
		st.position = Vector2(18, 20); st.size = Vector2(128, 34)
		st.add_theme_font_size_override("font_size", 17); st.add_theme_color_override("font_color", Color(0.45, 0.98, 0.58) if done else Color(1.0, 0.80, 0.30))
		card.add_child(st)
		y += 80.0
	_finish_scroll_height(y + 20.0)

func _build_online_modal() -> void:
	var box: Control = _mk_backdrop(0.96)
	var prof: PlayerProfile = game.profile
	_add_btn(box, "on_close", "رجوع", "close", [0.0, 0.0, 0.0, 0.0], [24, 16, 140, 66],
		Color(0.14, 0.18, 0.24, 0.95), Color(0.45, 0.55, 0.68, 0.55), 17, func(): _play_click(); close_modal(), 12)
	var ttl := Label.new()
	ttl.text = "الأصدقاء واللعب الجماعي (أونلاين + LAN)"
	ttl.anchor_left = 1.0; ttl.anchor_right = 1.0; ttl.offset_left = -520; ttl.offset_right = -24; ttl.offset_top = 18; ttl.offset_bottom = 64
	ttl.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT; ttl.add_theme_font_size_override("font_size", 23)
	ttl.add_theme_color_override("font_color", Color(0.38, 0.88, 1.0))
	box.add_child(ttl)

	var card := Panel.new()
	card.anchor_left = 0.0; card.anchor_right = 1.0; card.anchor_top = 0.0; card.anchor_bottom = 1.0
	card.offset_left = 30; card.offset_right = -30; card.offset_top = 90; card.offset_bottom = -24
	card.add_theme_stylebox_override("panel", _mk_style(Color(0.08, 0.12, 0.19, 0.95), Color(0.28, 0.72, 0.98, 0.65), 18, 2))
	box.add_child(card)
	var code_txt: String = game.cloud.squad_room_code if (game != null and game.cloud != null and not game.cloud.squad_room_code.is_empty()) else "لم يتم إنشاء غرفة بعد"
	var st_txt: String = game.cloud.squad_status if (game != null and game.cloud != null) else "غير متصل"
	var mem_txt: String = "، ".join(game.cloud.squad_members) if (game != null and game.cloud != null and not game.cloud.squad_members.is_empty()) else "لا يوجد أعضاء بعد"
	var body := Label.new()
	body.text = "معرّفك الخاص (Player ID):  %s\nرمز غرفة الفريق الحالية (حتى 6 لاعبين):  %s\nحالة الاتصال:  %s\nالأعضاء بالغرفة:  %s\nسيرفر الأونلاين:  carcass-of-a-barren-land.mstfytoo78.workers.dev" % [prof.player_id, code_txt, st_txt, mem_txt]
	body.anchor_left = 0.0; body.anchor_right = 1.0; body.offset_left = 24; body.offset_right = -24; body.offset_top = 22; body.offset_bottom = 260
	body.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT; body.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	body.add_theme_font_size_override("font_size", 18)
	card.add_child(body)
	_add_btn(card, "on_mkroom", "إنشاء رمز غرفة فريق (6 لاعبين)", "online", [0.5, 1.0, 0.5, 1.0], [-190, -84, 190, -24],
		Color(0.14, 0.56, 0.86, 0.96), Color(0.50, 0.90, 1.0, 0.95), 18,
		func():
			_play_click()
			if game != null and game.cloud != null:
				game.cloud.create_squad_room()
			open_modal("online"), 14)

func _build_update_info_modal() -> void:
	var box: Control = _mk_backdrop(0.96)
	_add_btn(box, "up_close", "إغلاق", "close", [0.0, 0.0, 0.0, 0.0], [24, 16, 140, 66],
		Color(0.14, 0.18, 0.24, 0.95), Color(0.45, 0.55, 0.68, 0.55), 17, func(): _play_click(); close_modal(), 12)
	var ttl := Label.new()
	ttl.text = "معلومات التحديث • Zombie Dayjur v1.8.2.C"
	ttl.anchor_left = 1.0; ttl.anchor_right = 1.0; ttl.offset_left = -540; ttl.offset_right = -24; ttl.offset_top = 18; ttl.offset_bottom = 64
	ttl.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT; ttl.add_theme_font_size_override("font_size", 23)
	ttl.add_theme_color_override("font_color", Color(1.0, 0.84, 0.30))
	box.add_child(ttl)

	var sc: Control = _make_scroll_area(box, 88.0)
	var notes := Label.new()
	notes.text = "المرحلة C (v1.8.2.C) — إصلاح مشاكل المرحلة B وتكافؤ المحرك القديم v1.8.1 (Godot 4 + Jolt Physics):\n\n• إصلاح التضاريس والطرق والمباني: رفع دقة التضاريس (240×240)، تسوية أوسع تحت الطرق والبيوت والتاجر، إزالة حواف الطرق الطائرة، وإضافة أساسات ونوافذ زجاجية للمباني.\n• إصلاح كراش متجر التاجر والصناعة بتأمين فتح الواجهة ومنع أي تعارض لمس على الأندرويد.\n• إخفاء واجهة اللوبي تماماً داخل محرر تخصيص التحكم والمركبة + تحسين ترتيب شريط الأدوات.\n• تصحيح مسكة المسدس ومسدس الإشارة + السباون على أرض آمنة مع اختيار السلاح الناري افتراضياً.\n• منع الزومبي من اختراق الدرج والجدران وموازنة الضرر + فترة حماية قصيرة بين الضربات.\n• نظام البناء الكامل من v1.8.1 (أسقف وطابق ثاني وثالث وفوق أسطح المباني الموجودة + حفظ البناء).\n• المركبات (أنواع، أضرار وإصلاح، مصابيح أمامية) + أحداث العالم (قمر الدم، طائرة الإمدادات ومسدس الإشارة، المطر والضباب) + ربط غرفة الأونلاين الحي بسيرفر Cloudflare!\n\n--- ملخص المرحلة B ---\nالمرحلة B — العالم المفتوح الضخم والإعدادات الكاملة (Godot 4 + Jolt Physics):\n\n• إعادة تصميم كاملة لعالم مفتوح ضخم (1000×1000م): جبال شاهقة وتلال متموجة، غابة خضراء، صحراء بصبار، ثلوج بالشمال، بحيرات زرقاء، وطرق إسفلتية متعرجة بخطوط صفراء!\n• معالم كاملة: محطة وقود (مظلة، مضخات بنزين، متجر بباب وزجاج)، التاجر، منازل قابلة للدخول، أبراج متعددة الطوابق، معسكر عسكري، 5 كهوف بخامات حديد وذهب، وحيوانات برية للصيد.\n• خريطة العالم التفاعلية (تكبير/تصغير، رسم المسار بالأمتار، حفظ الأماكن بـ 6 أيقونات) + الخريطة الدائرية المصغّرة باللعب!\n• 4 أشرطة بقاء (صحة، جوع، عطش، طاقة) + المتانة (45/45) + نظام الصناعة والحقيبة والتاجر + المصباح 3D + إشعارات الإنجازات الذهبية!\n• جميع الإعدادات (6 تبويبات تشمل الكيبورد والكنترولر وتخفيف RAM وتنظيف الذاكرة و5 مستويات للظلال والصوت 3D) + محرّرا التحكم للمشاة والمركبات بالشبكة والشفافية والحجم + التصنيف بـ 3 تبويبات + نافذة Google/Discord/GitHub/JSON!"
	notes.anchor_left = 0.0; notes.anchor_right = 1.0; notes.offset_left = 16; notes.offset_right = -16; notes.offset_top = 10; notes.offset_bottom = 440
	notes.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT; notes.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	notes.add_theme_font_size_override("font_size", 17)
	sc.add_child(notes)
	_finish_scroll_height(460.0)

# ==============================================================================
# UNIFIED TOUCH / MOUSE / SLIDER / DRAGGABLE TOOLBAR / KEYBOARD REBIND INPUT
# ==============================================================================
func _hit_btn(pos: Vector2) -> Dictionary:
	for i in range(_btns.size() - 1, -1, -1):
		var b: Dictionary = _btns[i]
		var nd: Control = b["node"]
		if is_instance_valid(nd) and nd.is_visible_in_tree() and nd.get_global_rect().has_point(pos):
			return b
	return {}

func _hit_slider(pos: Vector2) -> Dictionary:
	for sl in _sliders:
		var tr: Control = sl["track"]
		if is_instance_valid(tr) and tr.is_visible_in_tree():
			var r: Rect2 = tr.get_global_rect().grow(14.0)
			if r.has_point(pos):
				return sl
	return {}

func _try_focus_line_edit(pos: Vector2) -> bool:
	for le in _line_edits:
		if is_instance_valid(le) and le.is_visible_in_tree() and le.get_global_rect().has_point(pos):
			le.grab_focus()
			le.caret_column = le.text.length()
			if DisplayServer.has_feature(DisplayServer.FEATURE_VIRTUAL_KEYBOARD):
				DisplayServer.virtual_keyboard_show(le.text)
			return true
	return false

func _begin_ptr(idx: int, pos: Vector2) -> void:
	if _try_focus_line_edit(pos):
		return
	var sl: Dictionary = _hit_slider(pos)
	if not sl.is_empty():
		_ptr_finger = idx; _ptr_mode = "slider"; _active_slider = sl
		_apply_slider_pos(sl, pos.x)
		return
	var btn: Dictionary = _hit_btn(pos)
	if not btn.is_empty():
		_ptr_finger = idx; _ptr_mode = "btn"; _pressed_btn = btn
		(btn["node"] as Panel).add_theme_stylebox_override("panel", btn["sb_press"])
		return
	if active_modal == "controls_edit" or active_modal == "vehicle_controls_edit":
		if _ctrl_toolbar != null and _ctrl_toolbar.get_global_rect().has_point(pos):
			_ctrl_bar_drag_finger = idx
			_ctrl_bar_drag_off = pos - _ctrl_toolbar.position
			return
		for k in _ctrl_nodes.keys():
			var pnl: Panel = _ctrl_nodes[k]["node"]
			if is_instance_valid(pnl) and pnl.get_global_rect().has_point(pos):
				_ctrl_selected = k; _ctrl_drag_key = k; _ctrl_drag_finger = idx
				if _ctrl_lbl_sel != null:
					_ctrl_lbl_sel.text = "الزر المحدد: " + str(_ctrl_nodes[k]["name"])
				_refresh_ctrl_preview()
				return
	if _scroll_clip != null and _scroll_clip.is_visible_in_tree() and _scroll_clip.get_global_rect().has_point(pos):
		_ptr_finger = idx; _ptr_mode = "scroll"; _ptr_last = pos

func _move_ptr(idx: int, pos: Vector2) -> void:
	if (active_modal == "controls_edit" or active_modal == "vehicle_controls_edit"):
		if idx == _ctrl_bar_drag_finger and _ctrl_toolbar != null:
			var vr: Vector2 = get_viewport().get_visible_rect().size
			var np: Vector2 = pos - _ctrl_bar_drag_off
			_ctrl_toolbar.position = Vector2(clampf(np.x, 8.0, maxf(8.0, vr.x - _ctrl_toolbar.size.x - 8.0)), clampf(np.y, 8.0, maxf(8.0, vr.y - _ctrl_toolbar.size.y - 8.0)))
			return
		if idx == _ctrl_drag_finger and not _ctrl_drag_key.is_empty():
			var vr: Vector2 = get_viewport().get_visible_rect().size
			var lay_dict: Dictionary = game.settings.veh_layout if _ctrl_is_vehicle else game.settings.btn_layout
			if vr.x > 10.0 and vr.y > 10.0 and lay_dict.has(_ctrl_drag_key):
				lay_dict[_ctrl_drag_key]["x"] = clampf(pos.x / vr.x, 0.04, 0.96)
				lay_dict[_ctrl_drag_key]["y"] = clampf(pos.y / vr.y, 0.05, 0.95)
				_refresh_ctrl_preview()
			return
	if idx != _ptr_finger:
		return
	if _ptr_mode == "slider" and not _active_slider.is_empty():
		_apply_slider_pos(_active_slider, pos.x)
	elif _ptr_mode == "scroll":
		var rel: Vector2 = pos - _ptr_last
		_ptr_last = pos
		_scroll_y -= rel.y
		_update_scroll()

func _end_ptr(idx: int, pos: Vector2) -> void:
	if idx == _ctrl_bar_drag_finger:
		_ctrl_bar_drag_finger = -1
		return
	if idx == _ctrl_drag_finger:
		_ctrl_drag_finger = -1; _ctrl_drag_key = ""
		return
	if idx != _ptr_finger:
		return
	if _ptr_mode == "btn" and not _pressed_btn.is_empty():
		var nd: Panel = _pressed_btn["node"]
		if is_instance_valid(nd):
			nd.add_theme_stylebox_override("panel", _pressed_btn["sb_idle"])
			if nd.is_visible_in_tree() and nd.get_global_rect().has_point(pos):
				(_pressed_btn["on_tap"] as Callable).call()
	_ptr_finger = -1; _ptr_mode = ""; _pressed_btn = {}; _active_slider = {}

func _input(event: InputEvent) -> void:
	if not visible or active_modal.is_empty():
		return
	if not _rebinding_action.is_empty() and event is InputEventKey and event.pressed:
		var ke := event as InputEventKey
		if ke.keycode != KEY_ESCAPE:
			game.settings.keybinds[_rebinding_action] = ke.keycode
			game.settings.save_settings()
		_rebinding_action = ""
		open_modal("settings")
		return
	if event is InputEventScreenTouch:
		var ev := event as InputEventScreenTouch
		if ev.pressed: _begin_ptr(ev.index, ev.position)
		else: _end_ptr(ev.index, ev.position)
	elif event is InputEventScreenDrag:
		var dg := event as InputEventScreenDrag
		_move_ptr(dg.index, dg.position)
	elif event is InputEventMouseButton:
		var mb := event as InputEventMouseButton
		if mb.button_index == MOUSE_BUTTON_LEFT:
			if mb.pressed: _begin_ptr(-99, mb.position)
			else: _end_ptr(-99, mb.position)
		elif mb.button_index == MOUSE_BUTTON_WHEEL_DOWN and mb.pressed:
			_scroll_y += 48.0; _update_scroll()
		elif mb.button_index == MOUSE_BUTTON_WHEEL_UP and mb.pressed:
			_scroll_y -= 48.0; _update_scroll()
	elif event is InputEventMouseMotion:
		if _ptr_finger == -99 or _ctrl_drag_finger == -99 or _ctrl_bar_drag_finger == -99:
			_move_ptr(-99, (event as InputEventMouseMotion).position)
	elif event is InputEventKey and event.pressed and (event as InputEventKey).keycode == KEY_ESCAPE:
		close_modal()
