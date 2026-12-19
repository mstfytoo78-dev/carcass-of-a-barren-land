extends CanvasLayer
class_name LobbyModals

# Full-Screen Native Modals for Lobby (Matching v1.8.1 Screenshots 3, 4 & 5!)
# - Saved Worlds (عوالمي المحفوظة) & Create New World (إنشاء عالم جديد with Seed + Keep Inventory)
# - Full 5-Tab Settings + Interactive Drag-to-Customize HUD / Mic / Speaker / Chat Editor
# - Profile Editor + Cloud Account Restore (Google / Discord / GitHub Vault)
# - Live Real-Players Rankings, Achievements, Online Squad Room & Update Info

var game = null
var active_modal: String = "" # "" | "worlds" | "create_world" | "settings" | "controls_edit" | "profile" | "rankings" | "achievements" | "online" | "update_info"
var settings_tab: String = "basic"

var _theme: Theme
var _root: Control
var _modal_box: Control
var _btns: Array[Dictionary] = []
var _line_edits: Array[LineEdit] = []
var _scroll_clip: Control = null
var _scroll_content: Control = null
var _scroll_y: float = 0.0
var _scroll_max: float = 0.0

# Create-world temporary form state
var _cw_name_edit: LineEdit = null
var _cw_seed_edit: LineEdit = null
var _cw_keep_inv: bool = true
var _cw_prev_name: Label = null
var _cw_prev_seed: Label = null
var _cw_prev_keep: Label = null

# Profile / Cloud form state
var _pf_name_edit: LineEdit = null
var _pf_cloud_edit: LineEdit = null
var _pf_status_lbl: Label = null
var _pf_provider: String = "google"

# Control Layout Editor state
var _ctrl_nodes: Dictionary = {}
var _ctrl_selected: String = ""
var _ctrl_drag_key: String = ""
var _ctrl_drag_finger: int = -1
var _ctrl_lbl_sel: Label = null

# Touch/Mouse interaction tracking
var _ptr_finger: int = -1
var _ptr_mode: String = "" # "btn" | "scroll"
var _ptr_last: Vector2 = Vector2.ZERO
var _ptr_dist: float = 0.0
var _pressed_btn: Dictionary = {}

func setup(g) -> void:
	game = g
	layer = 14
	visible = false

	_theme = Theme.new()
	var sf := SystemFont.new()
	sf.font_names = PackedStringArray(["Noto Sans Arabic", "Noto Naskh Arabic", "Droid Sans Arabic", "Roboto", "sans-serif"])
	sf.multichannel_signed_distance_field = false
	_theme.default_font = sf
	_theme.default_font_size = 19

	_root = Control.new()
	_root.set_anchors_preset(Control.PRESET_FULL_RECT)
	_root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_root.focus_mode = Control.FOCUS_NONE
	_root.theme = _theme
	add_child(_root)

	if game != null and game.cloud != null:
		game.cloud.rankings_updated.connect(_on_rankings_updated)
		game.cloud.cloud_restore_finished.connect(_on_cloud_restore_done)

func is_open() -> bool:
	return not active_modal.is_empty()

func close_modal() -> void:
	active_modal = ""
	visible = false
	_clear_modal()
	if DisplayServer.has_feature(DisplayServer.FEATURE_VIRTUAL_KEYBOARD):
		DisplayServer.virtual_keyboard_hide()
	if game != null and game.lobby != null:
		game.lobby.refresh_all_ui()

func open_modal(modal_id: String) -> void:
	active_modal = modal_id
	visible = true
	_clear_modal()
	match modal_id:
		"worlds": _build_worlds_modal()
		"create_world": _build_create_world_modal()
		"settings": _build_settings_modal()
		"controls_edit": _build_controls_editor()
		"profile": _build_profile_modal()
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
	_line_edits.clear()
	_ctrl_nodes.clear()
	_scroll_clip = null
	_scroll_content = null
	_scroll_y = 0.0
	_scroll_max = 0.0
	_ptr_finger = -1
	_ptr_mode = ""
	_pressed_btn = {}
	_ctrl_drag_finger = -1
	_ctrl_drag_key = ""
	_cw_name_edit = null
	_cw_seed_edit = null
	_pf_name_edit = null
	_pf_cloud_edit = null
	_pf_status_lbl = null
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

func _mk_backdrop(alpha: float = 0.94) -> Control:
	_modal_box = Control.new()
	_modal_box.set_anchors_preset(Control.PRESET_FULL_RECT)
	_modal_box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_root.add_child(_modal_box)

	var bg := ColorRect.new()
	bg.set_anchors_preset(Control.PRESET_FULL_RECT)
	bg.color = Color(0.05, 0.08, 0.13, alpha)
	bg.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_modal_box.add_child(bg)
	return _modal_box

func _add_icon_tex(parent: Control, icon_name: String, pos: Vector2, sz: Vector2) -> TextureRect:
	var tr := TextureRect.new()
	tr.texture = IconGen.get_icon(icon_name)
	tr.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	tr.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	tr.position = pos
	tr.size = sz
	tr.mouse_filter = Control.MOUSE_FILTER_IGNORE
	parent.add_child(tr)
	return tr

func _add_btn(parent: Control, id: String, text: String, icon_name: String, anchors: Array, offsets: Array, bg: Color, border: Color, font_sz: int, on_tap: Callable, radius: int = 14) -> Dictionary:
	var pnl := Panel.new()
	pnl.name = "MBtn_" + id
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
	var sb_press := _mk_style(bg.lightened(0.20), Color(1.0, 0.88, 0.35), radius, 3)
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
			lbl.offset_right = -40
			lbl.offset_left = 8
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

func _add_line_edit(parent: Control, initial_text: String, placeholder: String, anchors: Array, offsets: Array) -> LineEdit:
	var le := LineEdit.new()
	le.text = initial_text
	le.placeholder_text = placeholder
	le.alignment = HORIZONTAL_ALIGNMENT_RIGHT
	le.anchor_left = float(anchors[0]); le.anchor_top = float(anchors[1])
	le.anchor_right = float(anchors[2]); le.anchor_bottom = float(anchors[3])
	le.offset_left = float(offsets[0]); le.offset_top = float(offsets[1])
	le.offset_right = float(offsets[2]); le.offset_bottom = float(offsets[3])
	le.add_theme_font_size_override("font_size", 20)
	le.add_theme_color_override("font_color", Color.WHITE)
	le.add_theme_color_override("font_placeholder_color", Color(0.55, 0.62, 0.72))
	le.add_theme_stylebox_override("normal", _mk_style(Color(0.05, 0.07, 0.11, 0.98), Color(0.32, 0.42, 0.56, 0.65), 12, 2))
	le.add_theme_stylebox_override("focus", _mk_style(Color(0.07, 0.10, 0.16, 0.98), Color(0.98, 0.62, 0.16, 1.0), 12, 2))
	parent.add_child(le)
	_line_edits.append(le)
	return le

func _make_scroll_area(parent: Control, top_off: float, left_off: float = 28.0, right_off: float = -28.0, bot_off: float = -20.0) -> Control:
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
	_scroll_content.offset_left = 0.0; _scroll_content.offset_right = 0.0
	_scroll_content.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_scroll_clip.add_child(_scroll_content)
	return _scroll_content

func _finish_scroll_height(total_h: float) -> void:
	if _scroll_content == null:
		return
	_scroll_content.custom_minimum_size = Vector2(0.0, total_h)
	_scroll_content.offset_top = 0.0
	_scroll_content.offset_bottom = total_h
	_update_scroll()

func _update_scroll() -> void:
	if _scroll_clip == null or _scroll_content == null:
		return
	var vh: float = maxf(200.0, _scroll_clip.size.y)
	var ch: float = maxf(_scroll_content.custom_minimum_size.y, _scroll_content.size.y)
	_scroll_max = maxf(0.0, ch - vh)
	_scroll_y = clampf(_scroll_y, 0.0, _scroll_max)
	_scroll_content.offset_top = -_scroll_y
	_scroll_content.offset_bottom = ch - _scroll_y

# ==============================================================================
# 1. SAVED WORLDS SCREEN (عوالمي المحفوظة — EXACT MATCH TO SCREENSHOT 4!)
# ==============================================================================
func _build_worlds_modal() -> void:
	var box: Control = _mk_backdrop(0.96)

	# Top Header Bar
	_add_btn(box, "w_back", "رجوع", "close", [0.0, 0.0, 0.0, 0.0], [28, 22, 146, 74],
		Color(0.14, 0.18, 0.24, 0.95), Color(0.45, 0.55, 0.68, 0.55), 18, func(): _play_click(); close_modal(), 12)
	_add_btn(box, "w_add", "إضافة عالم جديد", "plus", [0.0, 0.0, 0.0, 0.0], [160, 22, 376, 74],
		Color(0.16, 0.68, 0.34, 0.96), Color(0.48, 1.0, 0.64, 0.95), 19, func(): _play_click(); open_modal("create_world"), 12)

	var title_w := Label.new()
	title_w.text = "عوالمي المحفوظة"
	title_w.anchor_left = 1.0; title_w.anchor_right = 1.0; title_w.offset_left = -350; title_w.offset_right = -72; title_w.offset_top = 24; title_w.offset_bottom = 72
	title_w.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	title_w.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	title_w.add_theme_font_size_override("font_size", 28)
	title_w.add_theme_color_override("font_color", Color.WHITE)
	box.add_child(title_w)

	var w_ic := TextureRect.new()
	w_ic.texture = IconGen.get_icon("world")
	w_ic.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	w_ic.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	w_ic.anchor_left = 1.0; w_ic.anchor_right = 1.0; w_ic.offset_left = -62; w_ic.offset_right = -24; w_ic.offset_top = 28; w_ic.offset_bottom = 66
	box.add_child(w_ic)

	var div := ColorRect.new()
	div.anchor_left = 0.0; div.anchor_right = 1.0; div.offset_left = 28; div.offset_right = -28; div.offset_top = 88; div.offset_bottom = 90
	div.color = Color(0.25, 0.34, 0.46, 0.55)
	box.add_child(div)

	var sc: Control = _make_scroll_area(box, 106.0)
	var list: Array[Dictionary] = game.world_saves.worlds if (game != null and game.world_saves != null) else []

	if list.is_empty():
		var empty_card := Panel.new()
		empty_card.anchor_left = 0.5; empty_card.anchor_right = 0.5
		empty_card.offset_left = -260; empty_card.offset_right = 260; empty_card.offset_top = 60; empty_card.offset_bottom = 260
		empty_card.add_theme_stylebox_override("panel", _mk_style(Color(0.09, 0.13, 0.20, 0.92), Color(0.32, 0.46, 0.64, 0.55), 18, 2))
		sc.add_child(empty_card)

		var elbl := Label.new()
		elbl.text = "لا توجد عوالم محفوظة بعد!\nأنشئ عالم البقاء الأول وابدأ مغامرتك بمحرك Jolt Physics"
		elbl.anchor_left = 0.0; elbl.anchor_right = 1.0; elbl.offset_top = 24; elbl.offset_bottom = 104
		elbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		elbl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		elbl.add_theme_font_size_override("font_size", 20)
		empty_card.add_child(elbl)

		_add_btn(empty_card, "w_first", "إنشاء أول عالم الآن", "plus", [0.5, 1.0, 0.5, 1.0], [-145, -76, 145, -20],
			Color(0.16, 0.68, 0.34, 0.96), Color(0.48, 1.0, 0.64, 0.95), 21, func(): _play_click(); open_modal("create_world"), 14)
		_finish_scroll_height(320.0)
		return

	var y_c: float = 8.0
	for w in list:
		var wid: String = str(w["id"])
		var card := Panel.new()
		card.anchor_left = 0.0; card.anchor_right = 1.0
		card.offset_left = 10; card.offset_right = -10; card.offset_top = y_c; card.offset_bottom = y_c + 102
		card.mouse_filter = Control.MOUSE_FILTER_IGNORE
		card.add_theme_stylebox_override("panel", _mk_style(Color(0.09, 0.13, 0.19, 0.95), Color(0.28, 0.38, 0.52, 0.55), 16, 2))
		sc.add_child(card)

		# Left Buttons: Delete (Red Trash) + Enter (Green Play) — EXACT Screenshot 4!
		_add_btn(card, "w_del_" + wid, "", "trash", [0.0, 0.5, 0.0, 0.5], [16, -26, 68, 26],
			Color(0.46, 0.14, 0.16, 0.94), Color(0.92, 0.35, 0.32, 0.85), 18,
			func():
				_play_click()
				game.world_saves.delete_world(wid)
				open_modal("worlds"), 12)

		_add_btn(card, "w_play_" + wid, "دخول", "play", [0.0, 0.5, 0.0, 0.5], [82, -26, 206, 26],
			Color(0.16, 0.68, 0.34, 0.96), Color(0.48, 1.0, 0.64, 0.95), 20,
			func():
				_play_click()
				close_modal()
				game.enter_world(wid), 12)

		# Right Text Info (World Name + Day + Kills + Keep Inv + Date)
		var w_icon := TextureRect.new()
		w_icon.texture = IconGen.get_icon("world")
		w_icon.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
		w_icon.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
		w_icon.anchor_left = 1.0; w_icon.anchor_right = 1.0; w_icon.offset_left = -48; w_icon.offset_right = -18; w_icon.offset_top = 18; w_icon.offset_bottom = 48
		card.add_child(w_icon)

		var nm := Label.new()
		nm.text = str(w["name"])
		nm.anchor_left = 0.0; nm.anchor_right = 1.0; nm.offset_left = 224; nm.offset_right = -56; nm.offset_top = 14; nm.offset_bottom = 48
		nm.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
		nm.add_theme_font_size_override("font_size", 22)
		nm.add_theme_color_override("font_color", Color.WHITE)
		card.add_child(nm)

		var keep_txt: String = "حفظ المعدات" if bool(w.get("keep_inventory", true)) else "سقوط الجثة"
		var meta := Label.new()
		meta.text = "اليوم %d  •  %d قتيل  •  %s  •  %s" % [int(w.get("day", 1)), int(w.get("kills", 0)), keep_txt, str(w.get("date", ""))]
		meta.anchor_left = 0.0; meta.anchor_right = 1.0; meta.offset_left = 224; meta.offset_right = -24; meta.offset_top = 54; meta.offset_bottom = 86
		meta.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
		meta.add_theme_font_size_override("font_size", 16)
		meta.add_theme_color_override("font_color", Color(0.68, 0.78, 0.88))
		card.add_child(meta)

		y_c += 118.0
	_finish_scroll_height(y_c + 24.0)

# ==============================================================================
# 2. CREATE NEW WORLD SCREEN (إنشاء عالم جديد — EXACT MATCH TO SCREENSHOT 5!)
# ==============================================================================
func _build_create_world_modal() -> void:
	var box: Control = _mk_backdrop(0.97)
	_cw_keep_inv = true
	var def_name: String = game.world_saves.next_default_name() if (game != null and game.world_saves != null) else "عالم البقاء 1"

	# Top Bar: Left Green Create Button, Center Title, Right Red Close Button
	_add_btn(box, "cw_go", "إنشاء وحفظ تلقائي", "check", [0.0, 0.0, 0.0, 0.0], [28, 18, 280, 74],
		Color(0.16, 0.68, 0.34, 0.96), Color(0.48, 1.0, 0.64, 0.95), 20,
		func():
			_play_click()
			var nm: String = _cw_name_edit.text if _cw_name_edit != null else def_name
			var sd: String = _cw_seed_edit.text if _cw_seed_edit != null else ""
			var created: Dictionary = game.world_saves.create_world(nm, sd, _cw_keep_inv)
			close_modal()
			game.enter_world(str(created["id"])), 14)

	var ttl := Label.new()
	ttl.text = "إنشاء عالم جديد"
	ttl.anchor_left = 0.5; ttl.anchor_right = 0.5; ttl.offset_left = -160; ttl.offset_right = 160; ttl.offset_top = 22; ttl.offset_bottom = 70
	ttl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	ttl.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	ttl.add_theme_font_size_override("font_size", 26)
	box.add_child(ttl)

	_add_btn(box, "cw_close", "إغلاق", "close", [1.0, 0.0, 1.0, 0.0], [-146, 18, -28, 74],
		Color(0.46, 0.14, 0.16, 0.95), Color(0.92, 0.38, 0.34, 0.85), 18, func(): _play_click(); open_modal("worlds"), 12)

	# Left World Preview Card
	var prev := Panel.new()
	prev.anchor_left = 0.0; prev.anchor_right = 0.44; prev.anchor_top = 0.0; prev.anchor_bottom = 1.0
	prev.offset_left = 28; prev.offset_right = -12; prev.offset_top = 98; prev.offset_bottom = -24
	prev.add_theme_stylebox_override("panel", _mk_style(Color(0.08, 0.13, 0.21, 0.94), Color(0.24, 0.46, 0.72, 0.65), 18, 2))
	box.add_child(prev)

	var badge := Panel.new()
	badge.anchor_left = 0.5; badge.anchor_right = 0.5; badge.offset_left = -82; badge.offset_right = 82; badge.offset_top = 20; badge.offset_bottom = 58
	badge.add_theme_stylebox_override("panel", _mk_style(Color(0.11, 0.24, 0.36, 0.95), Color(0.32, 0.72, 0.98, 0.75), 18, 2))
	prev.add_child(badge)
	var blbl := Label.new()
	blbl.text = "معاينة العالم"
	blbl.set_anchors_preset(Control.PRESET_FULL_RECT)
	blbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	blbl.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	blbl.add_theme_font_size_override("font_size", 16)
	badge.add_child(blbl)

	var p_ic := TextureRect.new()
	p_ic.texture = IconGen.get_icon("world")
	p_ic.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	p_ic.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	p_ic.anchor_left = 0.5; p_ic.anchor_right = 0.5; p_ic.offset_left = -42; p_ic.offset_right = 42; p_ic.offset_top = 74; p_ic.offset_bottom = 158
	prev.add_child(p_ic)

	_cw_prev_name = Label.new()
	_cw_prev_name.text = def_name
	_cw_prev_name.anchor_left = 0.0; _cw_prev_name.anchor_right = 1.0; _cw_prev_name.offset_top = 166; _cw_prev_name.offset_bottom = 204
	_cw_prev_name.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_cw_prev_name.add_theme_font_size_override("font_size", 24)
	prev.add_child(_cw_prev_name)

	_cw_prev_seed = _add_preview_row(prev, "البذرة (Seed): عشوائي تلقائياً", 224, Color(1.0, 0.82, 0.32))
	_cw_prev_keep = _add_preview_row(prev, "حفظ المعدات: مفعل (حفظ المعدات)", 286, Color(0.42, 0.98, 0.58))
	_add_preview_row(prev, "البيئات: غابة • ثلج • صحراء • كهوف", 348, Color(0.95, 0.78, 0.35))

	# Right Form Card
	var form := Panel.new()
	form.anchor_left = 0.46; form.anchor_right = 1.0; form.anchor_top = 0.0; form.anchor_bottom = 1.0
	form.offset_left = 10; form.offset_right = -28; form.offset_top = 98; form.offset_bottom = -24
	form.add_theme_stylebox_override("panel", _mk_style(Color(0.08, 0.11, 0.16, 0.96), Color(0.28, 0.36, 0.48, 0.55), 18, 2))
	box.add_child(form)

	_add_form_label(form, "اسم العالم:", 18)
	_cw_name_edit = _add_line_edit(form, def_name, "أدخل اسم العالم", [0.0, 0.0, 1.0, 0.0], [22, 54, -22, 108])
	_cw_name_edit.text_changed.connect(func(t: String):
		if _cw_prev_name != null:
			_cw_prev_name.text = t if not t.strip_edges().is_empty() else def_name)

	_add_form_label(form, "بذرة العالم (Seed - اختياري):", 126)
	_cw_seed_edit = _add_line_edit(form, "", "عشوائي تلقائياً", [0.0, 0.0, 1.0, 0.0], [22, 162, -22, 216])
	_cw_seed_edit.text_changed.connect(func(t: String):
		if _cw_prev_seed != null:
			_cw_prev_seed.text = "البذرة (Seed): " + (t if not t.strip_edges().is_empty() else "عشوائي تلقائياً"))

	_add_form_label(form, "حفظ المعدات عند الموت:", 236)

	var btn_on: Dictionary = {}
	var btn_off: Dictionary = {}
	var sb_active := _mk_style(Color(0.94, 0.42, 0.08, 0.98), Color(1.0, 0.85, 0.35, 1.0), 12, 3)
	var sb_idle := _mk_style(Color(0.14, 0.18, 0.25, 0.94), Color(0.36, 0.45, 0.58, 0.55), 12, 2)

	btn_on = _add_btn(form, "cw_keep_on", "تفعيل", "check", [0.52, 0.0, 1.0, 0.0], [6, 274, -22, 332],
		Color(0.94, 0.42, 0.08, 0.98), Color(1.0, 0.85, 0.35, 1.0), 20,
		func():
			_play_click()
			_cw_keep_inv = true
			(btn_on["node"] as Panel).add_theme_stylebox_override("panel", sb_active)
			(btn_off["node"] as Panel).add_theme_stylebox_override("panel", sb_idle)
			if _cw_prev_keep != null:
				_cw_prev_keep.text = "حفظ المعدات: مفعل (حفظ المعدات)", 12)

	btn_off = _add_btn(form, "cw_keep_off", "إلغاء (سقوط الجثة)", "skull", [0.0, 0.0, 0.50, 0.0], [22, 274, -6, 332],
		Color(0.14, 0.18, 0.25, 0.94), Color(0.36, 0.45, 0.58, 0.55), 18,
		func():
			_play_click()
			_cw_keep_inv = false
			(btn_on["node"] as Panel).add_theme_stylebox_override("panel", sb_idle)
			(btn_off["node"] as Panel).add_theme_stylebox_override("panel", sb_active)
			if _cw_prev_keep != null:
				_cw_prev_keep.text = "حفظ المعدات: ملغى (سقوط الجثة)", 12)

	var hint_p := Panel.new()
	hint_p.anchor_left = 0.0; hint_p.anchor_right = 1.0; hint_p.offset_left = 22; hint_p.offset_right = -22; hint_p.offset_top = 352; hint_p.offset_bottom = 440
	hint_p.add_theme_stylebox_override("panel", _mk_style(Color(0.06, 0.09, 0.14, 0.90), Color(0.28, 0.38, 0.52, 0.45), 12, 1))
	form.add_child(hint_p)
	var hlbl := Label.new()
	hlbl.text = "تفعيل: تحتفظ بأسلحتك ومعداتك عند الموت.\nإلغاء: تسقط أغراضك في جثتك مكان موتك وتستعيدها عند الوصول إليها."
	hlbl.anchor_left = 0.0; hlbl.anchor_right = 1.0; hlbl.anchor_top = 0.0; hlbl.anchor_bottom = 1.0
	hlbl.offset_left = 14; hlbl.offset_right = -14; hlbl.offset_top = 8; hlbl.offset_bottom = -8
	hlbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	hlbl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	hlbl.add_theme_font_size_override("font_size", 15)
	hlbl.add_theme_color_override("font_color", Color(0.75, 0.84, 0.94))
	hint_p.add_child(hlbl)

func _add_preview_row(parent: Control, txt: String, top_y: float, col: Color) -> Label:
	var p := Panel.new()
	p.anchor_left = 0.0; p.anchor_right = 1.0; p.offset_left = 18; p.offset_right = -18; p.offset_top = top_y; p.offset_bottom = top_y + 48
	p.add_theme_stylebox_override("panel", _mk_style(Color(0.05, 0.09, 0.15, 0.92), Color(0.22, 0.34, 0.50, 0.50), 12, 1))
	parent.add_child(p)
	var l := Label.new()
	l.text = txt
	l.anchor_left = 0.0; l.anchor_right = 1.0; l.anchor_top = 0.0; l.anchor_bottom = 1.0; l.offset_left = 12; l.offset_right = -12
	l.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	l.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	l.add_theme_font_size_override("font_size", 15)
	l.add_theme_color_override("font_color", col)
	p.add_child(l)
	return l

func _add_form_label(parent: Control, txt: String, top_y: float) -> void:
	var l := Label.new()
	l.text = txt
	l.anchor_left = 0.0; l.anchor_right = 1.0; l.offset_left = 22; l.offset_right = -22; l.offset_top = top_y; l.offset_bottom = top_y + 30
	l.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	l.add_theme_font_size_override("font_size", 18)
	l.add_theme_color_override("font_color", Color(0.86, 0.92, 0.98))
	parent.add_child(l)

# ==============================================================================
# 3. FULL 5-TAB SETTINGS MODAL (الإعدادات: الأساسي / الجرافيك / الصوت / اللغات / حول)
# ==============================================================================
func _build_settings_modal() -> void:
	var box: Control = _mk_backdrop(0.96)
	var s: GameSettings = game.settings

	_add_btn(box, "st_close", "حفظ وإغلاق", "check", [0.0, 0.0, 0.0, 0.0], [24, 18, 200, 70],
		Color(0.16, 0.64, 0.32, 0.96), Color(0.50, 1.0, 0.66, 0.95), 18,
		func():
			_play_click()
			s.save_settings()
			game.apply_settings()
			close_modal(), 12)

	var ttl := Label.new()
	ttl.text = "الإعدادات الشاملة"
	ttl.anchor_left = 1.0; ttl.anchor_right = 1.0; ttl.offset_left = -320; ttl.offset_right = -26; ttl.offset_top = 20; ttl.offset_bottom = 68
	ttl.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	ttl.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	ttl.add_theme_font_size_override("font_size", 26)
	box.add_child(ttl)

	# Right Sidebar Tabs
	var tabs: Array[Dictionary] = [
		{"id": "basic",    "label": "الأساسي والتحكم", "icon": "edit"},
		{"id": "graphics", "label": "الجرافيك و FPS",  "icon": "sun"},
		{"id": "audio",    "label": "الصوت",           "icon": "speaker"},
		{"id": "lang",     "label": "اللغات (8)",      "icon": "online"},
		{"id": "about",    "label": "حول اللعبة",      "icon": "info"},
	]
	var ty: float = 92.0
	for t in tabs:
		var tid: String = str(t["id"])
		var act: bool = (tid == settings_tab)
		_add_btn(box, "stab_" + tid, str(t["label"]), str(t["icon"]), [1.0, 0.0, 1.0, 0.0], [-238, ty, -22, ty + 62],
			Color(0.90, 0.44, 0.10, 0.96) if act else Color(0.10, 0.14, 0.21, 0.92),
			Color(1.0, 0.86, 0.36, 1.0) if act else Color(0.32, 0.42, 0.56, 0.50),
			17, func(): _play_click(); settings_tab = tid; open_modal("settings"), 14)
		ty += 74.0

	var sc: Control = _make_scroll_area(box, 92.0, 24.0, -256.0, -18.0)
	var y: float = 6.0

	if settings_tab == "basic":
		y = _add_stepper_row(sc, y, "حساسية التصويب والكاميرا", "%.2fx" % s.look_sens,
			func(): s.look_sens = clampf(s.look_sens - 0.1, 0.3, 2.2); s.save_settings(); open_modal("settings"),
			func(): s.look_sens = clampf(s.look_sens + 0.1, 0.3, 2.2); s.save_settings(); open_modal("settings"))
		y = _add_stepper_row(sc, y, "مجال الرؤية (FOV)", "%d°" % int(s.fov),
			func(): s.fov = clampf(s.fov - 4.0, 60.0, 95.0); s.save_settings(); game.apply_settings(); open_modal("settings"),
			func(): s.fov = clampf(s.fov + 4.0, 60.0, 95.0); s.save_settings(); game.apply_settings(); open_modal("settings"))
		y = _add_toggle_row(sc, y, "الجري التلقائي عند دفع العصا للأمام", s.auto_sprint,
			func(): s.auto_sprint = not s.auto_sprint; s.save_settings(); open_modal("settings"))

		# Interactive Drag-to-Customize Controls Button (Includes Mic, Speaker & Chat!)
		_add_btn(sc, "st_edit_ctrl", "تخصيص أماكن وحجم الأزرار (بما فيها المايك والدردشة)", "edit", [0.0, 0.0, 1.0, 0.0], [8, y + 8, -8, y + 76],
			Color(0.88, 0.42, 0.08, 0.96), Color(1.0, 0.86, 0.36, 1.0), 20,
			func(): _play_click(); open_modal("controls_edit"), 16)
		y += 96.0

	elif settings_tab == "graphics":
		y = _add_section_hdr(sc, y, "جودة الرسوميات (اختر «فائق السلاسة» لأعلى FPS)")
		for q in GameSettings.get_qualities():
			var qid: String = str(q["id"])
			var sel: bool = (s.quality == qid)
			_add_btn(sc, "gq_" + qid, str(q["label"]), "check" if sel else "", [0.0, 0.0, 1.0, 0.0], [8, y, -8, y + 54],
				Color(0.16, 0.56, 0.30, 0.95) if sel else Color(0.10, 0.14, 0.21, 0.92),
				Color(0.50, 1.0, 0.65, 1.0) if sel else Color(0.32, 0.42, 0.56, 0.50),
				18, func(): _play_click(); s.quality = qid; s.save_settings(); game.apply_settings(); open_modal("settings"), 12)
			y += 62.0

		y = _add_section_hdr(sc, y + 8.0, "دقة العرض (480p حتى 4K)")
		for r in GameSettings.get_resolutions():
			var rid: String = str(r["id"])
			var sel: bool = (s.resolution == rid)
			_add_btn(sc, "gr_" + rid, str(r["label"]), "check" if sel else "", [0.0, 0.0, 1.0, 0.0], [8, y, -8, y + 52],
				Color(0.88, 0.44, 0.10, 0.95) if sel else Color(0.10, 0.14, 0.21, 0.92),
				Color(1.0, 0.85, 0.35, 1.0) if sel else Color(0.32, 0.42, 0.56, 0.50),
				18, func(): _play_click(); s.resolution = rid; s.save_settings(); game.apply_settings(); open_modal("settings"), 12)
			y += 60.0

		y = _add_toggle_row(sc, y + 8.0, "الظلال الديناميكية (إيقافها يضاعف الفريمات)", s.shadows,
			func(): s.shadows = not s.shadows; s.save_settings(); game.apply_settings(); open_modal("settings"))
		y = _add_toggle_row(sc, y, "إضاءة HDR السينمائية", s.hdr,
			func(): s.hdr = not s.hdr; s.save_settings(); game.apply_settings(); open_modal("settings"))

	elif settings_tab == "audio":
		y = _add_stepper_row(sc, y, "مستوى الصوت الرئيسي", "%d%%" % int(round(s.master_vol * 100.0)),
			func(): s.master_vol = clampf(s.master_vol - 0.1, 0.0, 1.0); s.save_settings(); game.apply_settings(); open_modal("settings"),
			func(): s.master_vol = clampf(s.master_vol + 0.1, 0.0, 1.0); s.save_settings(); game.apply_settings(); open_modal("settings"))
		y = _add_stepper_row(sc, y, "المؤثرات الصوتية والأسلحة والزومبي", "%d%%" % int(round(s.sfx_vol * 100.0)),
			func(): s.sfx_vol = clampf(s.sfx_vol - 0.1, 0.0, 1.0); s.save_settings(); game.apply_settings(); _play_click(); open_modal("settings"),
			func(): s.sfx_vol = clampf(s.sfx_vol + 0.1, 0.0, 1.0); s.save_settings(); game.apply_settings(); _play_click(); open_modal("settings"))
		y = _add_stepper_row(sc, y, "موسيقى اللوبي", "%d%%" % int(round(s.music_vol * 100.0)),
			func(): s.music_vol = clampf(s.music_vol - 0.1, 0.0, 1.0); s.save_settings(); game.apply_settings(); open_modal("settings"),
			func(): s.music_vol = clampf(s.music_vol + 0.1, 0.0, 1.0); s.save_settings(); game.apply_settings(); open_modal("settings"))

	elif settings_tab == "lang":
		for lg in GameSettings.get_languages():
			var code: String = str(lg["code"])
			var sel: bool = (s.lang == code)
			_add_btn(sc, "lg_" + code, "%s  (%s)" % [str(lg["name"]), code.to_upper()], "check" if sel else "", [0.0, 0.0, 1.0, 0.0], [8, y, -8, y + 54],
				Color(0.16, 0.56, 0.30, 0.95) if sel else Color(0.10, 0.14, 0.21, 0.92),
				Color(0.50, 1.0, 0.65, 1.0) if sel else Color(0.32, 0.42, 0.56, 0.50),
				19, func(): _play_click(); s.lang = code; s.save_settings(); open_modal("settings"), 12)
			y += 62.0

	else:
		var info_card := Panel.new()
		info_card.anchor_left = 0.0; info_card.anchor_right = 1.0; info_card.offset_left = 8; info_card.offset_right = -8; info_card.offset_top = y; info_card.offset_bottom = y + 290
		info_card.add_theme_stylebox_override("panel", _mk_style(Color(0.09, 0.13, 0.20, 0.94), Color(0.96, 0.56, 0.14, 0.65), 16, 2))
		sc.add_child(info_card)
		var il := Label.new()
		il.text = "Zombie Dayjur 3D • v1.8.2 (المرحلة A)\n\n• المحرك: Godot 4.4 + فيزياء Jolt Physics الأصلية\n• الأصوات: تسجيلات الزومبي والدماء الحقيقية (OGG) + صوت المحرك والخطوات\n• السيرفرات: متصلة بسيرفر التصنيف العالمي والخزنة السحابية الحقيقية\n• المراحل القادمة: العالم المفتوح بـ 4 بيئات والكهوف، البناء الكامل والدفاعات والهامفي، ثم الأونلاين الكامل!"
		il.anchor_left = 0.0; il.anchor_right = 1.0; il.anchor_top = 0.0; il.anchor_bottom = 1.0
		il.offset_left = 18; il.offset_right = -18; il.offset_top = 18; il.offset_bottom = -18
		il.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
		il.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		il.add_theme_font_size_override("font_size", 18)
		info_card.add_child(il)
		y += 310.0

	_finish_scroll_height(y + 24.0)

func _add_section_hdr(parent: Control, y: float, txt: String) -> float:
	var l := Label.new()
	l.text = txt
	l.anchor_left = 0.0; l.anchor_right = 1.0; l.offset_left = 10; l.offset_right = -10; l.offset_top = y; l.offset_bottom = y + 32
	l.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	l.add_theme_font_size_override("font_size", 18)
	l.add_theme_color_override("font_color", Color(1.0, 0.80, 0.30))
	parent.add_child(l)
	return y + 38.0

func _add_stepper_row(parent: Control, y: float, title: String, val_txt: String, on_minus: Callable, on_plus: Callable) -> float:
	var row := Panel.new()
	row.anchor_left = 0.0; row.anchor_right = 1.0; row.offset_left = 8; row.offset_right = -8; row.offset_top = y; row.offset_bottom = y + 66
	row.add_theme_stylebox_override("panel", _mk_style(Color(0.09, 0.13, 0.20, 0.94), Color(0.30, 0.40, 0.54, 0.55), 14, 2))
	parent.add_child(row)

	_add_btn(row, "m_" + title, "-", "", [0.0, 0.5, 0.0, 0.5], [14, -22, 66, 22], Color(0.32, 0.16, 0.18, 0.95), Color(0.95, 0.45, 0.40, 0.7), 24, on_minus, 10)
	_add_btn(row, "p_" + title, "+", "", [0.0, 0.5, 0.0, 0.5], [164, -22, 216, 22], Color(0.14, 0.46, 0.26, 0.95), Color(0.45, 0.95, 0.60, 0.7), 24, on_plus, 10)

	var vl := Label.new()
	vl.text = val_txt
	vl.position = Vector2(70, 14); vl.size = Vector2(90, 38)
	vl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	vl.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	vl.add_theme_font_size_override("font_size", 19)
	vl.add_theme_color_override("font_color", Color(1.0, 0.85, 0.35))
	row.add_child(vl)

	var tl := Label.new()
	tl.text = title
	tl.anchor_left = 0.0; tl.anchor_right = 1.0; tl.offset_left = 228; tl.offset_right = -18; tl.offset_top = 12; tl.offset_bottom = 54
	tl.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	tl.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	tl.add_theme_font_size_override("font_size", 18)
	row.add_child(tl)
	return y + 76.0

func _add_toggle_row(parent: Control, y: float, title: String, val: bool, on_toggle: Callable) -> float:
	var row := Panel.new()
	row.anchor_left = 0.0; row.anchor_right = 1.0; row.offset_left = 8; row.offset_right = -8; row.offset_top = y; row.offset_bottom = y + 66
	row.add_theme_stylebox_override("panel", _mk_style(Color(0.09, 0.13, 0.20, 0.94), Color(0.30, 0.40, 0.54, 0.55), 14, 2))
	parent.add_child(row)

	_add_btn(row, "tg_" + title, "مفعّل" if val else "مغلق", "check" if val else "", [0.0, 0.5, 0.0, 0.5], [14, -22, 140, 22],
		Color(0.16, 0.60, 0.32, 0.95) if val else Color(0.24, 0.26, 0.32, 0.95),
		Color(0.50, 1.0, 0.66, 0.95) if val else Color(0.55, 0.62, 0.72, 0.65),
		17, on_toggle, 12)

	var tl := Label.new()
	tl.text = title
	tl.anchor_left = 0.0; tl.anchor_right = 1.0; tl.offset_left = 154; tl.offset_right = -18; tl.offset_top = 12; tl.offset_bottom = 54
	tl.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	tl.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	tl.add_theme_font_size_override("font_size", 18)
	row.add_child(tl)
	return y + 76.0

# ==============================================================================
# 4. INTERACTIVE DRAG-AND-DROP CONTROL LAYOUT CUSTOMIZER (INCLUDES MIC/SPEAKER/CHAT!)
# ==============================================================================
func _build_controls_editor() -> void:
	var box: Control = _mk_backdrop(0.88)
	var s: GameSettings = game.settings

	var top := Panel.new()
	top.anchor_left = 0.0; top.anchor_right = 1.0; top.offset_left = 18; top.offset_right = -18; top.offset_top = 12; top.offset_bottom = 72
	top.add_theme_stylebox_override("panel", _mk_style(Color(0.07, 0.11, 0.17, 0.95), Color(0.96, 0.56, 0.14, 0.80), 14, 2))
	box.add_child(top)

	_add_btn(top, "ce_save", "حفظ", "check", [0.0, 0.5, 0.0, 0.5], [10, -22, 114, 22], Color(0.16, 0.64, 0.32, 0.96), Color(0.5, 1.0, 0.65, 1.0), 18,
		func(): _play_click(); s.save_settings(); game.apply_settings(); open_modal("settings"), 10)
	_add_btn(top, "ce_rst", "افتراضي", "reload", [0.0, 0.5, 0.0, 0.5], [124, -22, 246, 22], Color(0.46, 0.18, 0.16, 0.95), Color(0.95, 0.45, 0.40, 0.8), 16,
		func(): _play_click(); s.reset_layout(); game.apply_settings(); open_modal("controls_edit"), 10)
	_add_btn(top, "ce_szm", "تصغير -", "", [0.0, 0.5, 0.0, 0.5], [258, -22, 344, 22], Color(0.14, 0.20, 0.30, 0.95), Color(0.55, 0.72, 0.92, 0.6), 15,
		func():
			if not _ctrl_selected.is_empty() and s.btn_layout.has(_ctrl_selected):
				s.btn_layout[_ctrl_selected]["s"] = clampf(float(s.btn_layout[_ctrl_selected]["s"]) - 0.1, 0.65, 1.55)
				_refresh_ctrl_preview(), 10)
	_add_btn(top, "ce_szp", "تكبير +", "", [0.0, 0.5, 0.0, 0.5], [352, -22, 438, 22], Color(0.14, 0.20, 0.30, 0.95), Color(0.55, 0.72, 0.92, 0.6), 15,
		func():
			if not _ctrl_selected.is_empty() and s.btn_layout.has(_ctrl_selected):
				s.btn_layout[_ctrl_selected]["s"] = clampf(float(s.btn_layout[_ctrl_selected]["s"]) + 0.1, 0.65, 1.55)
				_refresh_ctrl_preview(), 10)

	_ctrl_lbl_sel = Label.new()
	_ctrl_lbl_sel.text = "اسحب أي زر لتغيير مكانه (بما فيها المايك والسماعة والدردشة)"
	_ctrl_lbl_sel.anchor_left = 0.0; _ctrl_lbl_sel.anchor_right = 1.0; _ctrl_lbl_sel.offset_left = 450; _ctrl_lbl_sel.offset_right = -16; _ctrl_lbl_sel.offset_top = 10; _ctrl_lbl_sel.offset_bottom = 50
	_ctrl_lbl_sel.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	_ctrl_lbl_sel.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	_ctrl_lbl_sel.add_theme_font_size_override("font_size", 16)
	_ctrl_lbl_sel.add_theme_color_override("font_color", Color(1.0, 0.88, 0.45))
	top.add_child(_ctrl_lbl_sel)

	var specs: Array[Dictionary] = [
		{"k": "fire",         "icon": "fire",    "sz": 96.0, "col": Color(0.86, 0.24, 0.10, 0.88), "name": "إطلاق"},
		{"k": "scope",        "icon": "scope",   "sz": 68.0, "col": Color(0.12, 0.18, 0.28, 0.86), "name": "منظار"},
		{"k": "jump",         "icon": "jump",    "sz": 68.0, "col": Color(0.12, 0.18, 0.28, 0.86), "name": "قفز"},
		{"k": "crouch",       "icon": "crouch",  "sz": 64.0, "col": Color(0.12, 0.18, 0.28, 0.86), "name": "انحناء"},
		{"k": "reload",       "icon": "reload",  "sz": 66.0, "col": Color(0.12, 0.18, 0.28, 0.86), "name": "تلقيم"},
		{"k": "grenade",      "icon": "grenade", "sz": 64.0, "col": Color(0.55, 0.22, 0.08, 0.86), "name": "قنبلة"},
		{"k": "view",         "icon": "eye",     "sz": 56.0, "col": Color(0.12, 0.18, 0.28, 0.86), "name": "منظور"},
		{"k": "emote_toggle", "icon": "dance",   "sz": 56.0, "col": Color(0.28, 0.12, 0.40, 0.86), "name": "رقصة"},
		{"k": "build",        "icon": "build",   "sz": 64.0, "col": Color(0.32, 0.22, 0.10, 0.86), "name": "بناء"},
		{"k": "mic",          "icon": "mic",     "sz": 54.0, "col": Color(0.10, 0.34, 0.46, 0.88), "name": "مايك"},
		{"k": "speaker",      "icon": "speaker", "sz": 54.0, "col": Color(0.10, 0.34, 0.46, 0.88), "name": "سماعة"},
		{"k": "chat",         "icon": "chat",    "sz": 54.0, "col": Color(0.10, 0.34, 0.46, 0.88), "name": "دردشة"},
	]
	for sp in specs:
		var k: String = str(sp["k"])
		var pnl := Panel.new()
		pnl.mouse_filter = Control.MOUSE_FILTER_IGNORE
		box.add_child(pnl)
		var ic := TextureRect.new()
		ic.texture = IconGen.get_icon(str(sp["icon"]))
		ic.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
		ic.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
		ic.anchor_left = 0.16; ic.anchor_right = 0.84; ic.anchor_top = 0.16; ic.anchor_bottom = 0.84
		ic.mouse_filter = Control.MOUSE_FILTER_IGNORE
		pnl.add_child(ic)
		_ctrl_nodes[k] = {"node": pnl, "base_sz": float(sp["sz"]), "col": sp["col"] as Color, "name": str(sp["name"])}
	_refresh_ctrl_preview()

func _refresh_ctrl_preview() -> void:
	if game == null or game.settings == null:
		return
	var vr: Vector2 = get_viewport().get_visible_rect().size
	for k in _ctrl_nodes.keys():
		var info: Dictionary = _ctrl_nodes[k]
		var lay: Dictionary = game.settings.btn_layout.get(k, {"x": 0.5, "y": 0.5, "s": 1.0})
		var sz: float = float(info["base_sz"]) * float(lay["s"])
		var cx: float = float(lay["x"]) * vr.x
		var cy: float = float(lay["y"]) * vr.y
		var pnl: Panel = info["node"]
		pnl.position = Vector2(cx - sz * 0.5, cy - sz * 0.5)
		pnl.size = Vector2(sz, sz)
		var sel: bool = (k == _ctrl_selected)
		pnl.add_theme_stylebox_override("panel", _mk_style(info["col"] as Color, Color(1.0, 0.88, 0.25) if sel else Color(0.85, 0.92, 1.0, 0.65), int(sz * 0.5), 4 if sel else 2))

# ==============================================================================
# 5. PROFILE EDIT & CLOUD ACCOUNT RESTORE MODAL
# ==============================================================================
func _build_profile_modal() -> void:
	var box: Control = _mk_backdrop(0.96)
	var prof: PlayerProfile = game.profile

	_add_btn(box, "pf_close", "حفظ وإغلاق", "check", [0.0, 0.0, 0.0, 0.0], [26, 18, 210, 72],
		Color(0.16, 0.64, 0.32, 0.96), Color(0.50, 1.0, 0.66, 0.95), 18,
		func():
			_play_click()
			if _pf_name_edit != null and not _pf_name_edit.text.strip_edges().is_empty():
				prof.player_name = _pf_name_edit.text.strip_edges().substr(0, 18)
				prof.save_profile()
			close_modal(), 12)

	var ttl := Label.new()
	ttl.text = "الملف الشخصي وحساب السحابة"
	ttl.anchor_left = 1.0; ttl.anchor_right = 1.0; ttl.offset_left = -420; ttl.offset_right = -28; ttl.offset_top = 20; ttl.offset_bottom = 68
	ttl.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	ttl.add_theme_font_size_override("font_size", 25)
	box.add_child(ttl)

	var sc: Control = _make_scroll_area(box, 90.0)
	var y: float = 8.0

	_add_form_label(sc, "اسم اللاعب:", y)
	_pf_name_edit = _add_line_edit(sc, prof.player_name, "أدخل اسمك", [0.0, 0.0, 1.0, 0.0], [20, y + 36, -20, y + 90])
	y += 108.0

	_add_form_label(sc, "اختر شعارك الرمزي:", y)
	var avs: PackedStringArray = PlayerProfile.get_avatar_icons()
	var ax: float = 20.0
	for av in avs:
		var av_id: String = av
		var sel: bool = (prof.avatar_icon == av_id)
		_add_btn(sc, "av_" + av_id, "", av_id, [0.0, 0.0, 0.0, 0.0], [ax, y + 38, ax + 72, y + 110],
			Color(0.24, 0.16, 0.08, 0.96) if sel else Color(0.10, 0.15, 0.22, 0.94),
			Color(1.0, 0.78, 0.24, 1.0) if sel else Color(0.40, 0.50, 0.65, 0.55), 18,
			func(): _play_click(); prof.avatar_icon = av_id; prof.save_profile(); open_modal("profile"), 36)
		ax += 84.0
	y += 130.0

	# Cloud Account Link & Restore Card (Connects directly to your real Cloudflare Workers Vault!)
	var cld := Panel.new()
	cld.anchor_left = 0.0; cld.anchor_right = 1.0; cld.offset_left = 18; cld.offset_right = -18; cld.offset_top = y; cld.offset_bottom = y + 250
	cld.add_theme_stylebox_override("panel", _mk_style(Color(0.08, 0.13, 0.22, 0.95), Color(0.28, 0.72, 0.98, 0.68), 16, 2))
	sc.add_child(cld)

	_add_form_label(cld, "استعادة حسابك ومستواك من السحابة (Google / Discord / GitHub):", 12)
	var provs: Array[String] = ["google", "discord", "github"]
	var px: float = 22.0
	for pr in provs:
		var prid: String = pr
		var sel: bool = (_pf_provider == prid)
		_add_btn(cld, "pr_" + prid, prid.capitalize(), "", [0.0, 0.0, 0.0, 0.0], [px, 50, px + 116, 94],
			Color(0.16, 0.54, 0.34, 0.95) if sel else Color(0.12, 0.16, 0.24, 0.92),
			Color(0.50, 1.0, 0.65, 1.0) if sel else Color(0.40, 0.50, 0.65, 0.55), 16,
			func(): _play_click(); _pf_provider = prid; open_modal("profile"), 10)
		px += 126.0

	_pf_cloud_edit = _add_line_edit(cld, prof.cloud_identifier, "أدخل بريد Google أو اسم حسابك في v1.8.1", [0.0, 0.0, 1.0, 0.0], [22, 108, -22, 158])
	_add_btn(cld, "pf_sync", "ربط واستعادة التقدم السحابي", "online", [0.0, 0.0, 0.0, 0.0], [22, 174, 310, 226],
		Color(0.16, 0.52, 0.88, 0.96), Color(0.52, 0.88, 1.0, 0.95), 18,
		func():
			_play_click()
			if game != null and game.cloud != null and _pf_cloud_edit != null:
				if _pf_status_lbl != null:
					_pf_status_lbl.text = "جاري الاتصال بالخزنة السحابية..."
				game.cloud.restore_cloud_account(_pf_provider, _pf_cloud_edit.text), 12)

	_pf_status_lbl = Label.new()
	_pf_status_lbl.text = "ID: %s" % prof.player_id
	_pf_status_lbl.anchor_left = 0.0; _pf_status_lbl.anchor_right = 1.0; _pf_status_lbl.offset_left = 325; _pf_status_lbl.offset_right = -22; _pf_status_lbl.offset_top = 180; _pf_status_lbl.offset_bottom = 222
	_pf_status_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	_pf_status_lbl.add_theme_font_size_override("font_size", 16)
	_pf_status_lbl.add_theme_color_override("font_color", Color(0.65, 0.90, 1.0))
	cld.add_child(_pf_status_lbl)

	_finish_scroll_height(y + 280.0)

func _on_cloud_restore_done(_ok: bool, msg: String) -> void:
	if _pf_status_lbl != null and is_instance_valid(_pf_status_lbl):
		_pf_status_lbl.text = msg
	if game != null and game.lobby != null:
		game.lobby.refresh_all_ui()

# ==============================================================================
# 6. LIVE GLOBAL RANKINGS MODAL (التصنيف العالمي الحقيقي)
# ==============================================================================
func _build_rankings_modal() -> void:
	var box: Control = _mk_backdrop(0.96)
	_add_btn(box, "rk_close", "رجوع", "close", [0.0, 0.0, 0.0, 0.0], [26, 18, 146, 70],
		Color(0.14, 0.18, 0.24, 0.95), Color(0.45, 0.55, 0.68, 0.55), 18, func(): _play_click(); close_modal(), 12)
	_add_btn(box, "rk_ref", "تحديث", "reload", [0.0, 0.0, 0.0, 0.0], [160, 18, 290, 70],
		Color(0.88, 0.44, 0.10, 0.95), Color(1.0, 0.85, 0.35, 0.95), 18,
		func():
			_play_click()
			if game != null and game.cloud != null:
				game.cloud.fetch_rankings(), 12)

	var ttl := Label.new()
	ttl.text = "التصنيف العالمي (لاعبون حقيقيون)"
	ttl.anchor_left = 1.0; ttl.anchor_right = 1.0; ttl.offset_left = -460; ttl.offset_right = -28; ttl.offset_top = 20; ttl.offset_bottom = 68
	ttl.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	ttl.add_theme_font_size_override("font_size", 24)
	ttl.add_theme_color_override("font_color", Color(1.0, 0.84, 0.32))
	box.add_child(ttl)

	var sc: Control = _make_scroll_area(box, 90.0)
	var rows: Array[Dictionary] = game.cloud.rankings if (game != null and game.cloud != null) else []
	var st_lbl := Label.new()
	st_lbl.text = game.cloud.rankings_status if (game != null and game.cloud != null) else ""
	st_lbl.anchor_left = 0.0; st_lbl.anchor_right = 1.0; st_lbl.offset_top = 4; st_lbl.offset_bottom = 34
	st_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	st_lbl.add_theme_font_size_override("font_size", 16)
	st_lbl.add_theme_color_override("font_color", Color(0.65, 0.85, 1.0))
	sc.add_child(st_lbl)

	var y: float = 42.0
	var max_rows: int = mini(rows.size(), 30)
	for i in range(max_rows):
		var r: Dictionary = rows[i]
		var rank_col: Color = Color(1.0, 0.82, 0.22) if i == 0 else (Color(0.82, 0.86, 0.92) if i == 1 else (Color(0.86, 0.56, 0.30) if i == 2 else Color(0.55, 0.68, 0.82)))
		var p := Panel.new()
		p.anchor_left = 0.0; p.anchor_right = 1.0; p.offset_left = 12; p.offset_right = -12; p.offset_top = y; p.offset_bottom = y + 58
		p.add_theme_stylebox_override("panel", _mk_style(Color(0.09, 0.13, 0.20, 0.94), rank_col, 12, 2 if i < 3 else 1))
		sc.add_child(p)

		var l_rk := Label.new()
		l_rk.text = "#%d" % (i + 1)
		l_rk.anchor_left = 1.0; l_rk.anchor_right = 1.0; l_rk.offset_left = -64; l_rk.offset_right = -12; l_rk.offset_top = 10; l_rk.offset_bottom = 48
		l_rk.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		l_rk.add_theme_font_size_override("font_size", 22)
		l_rk.add_theme_color_override("font_color", rank_col)
		p.add_child(l_rk)

		var l_nm := Label.new()
		l_nm.text = "%s  (Lv.%d)" % [str(r["name"]), int(r["level"])]
		l_nm.anchor_left = 0.0; l_nm.anchor_right = 1.0; l_nm.offset_left = 190; l_nm.offset_right = -72; l_nm.offset_top = 12; l_nm.offset_bottom = 46
		l_nm.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
		l_nm.add_theme_font_size_override("font_size", 19)
		p.add_child(l_nm)

		var l_kl := Label.new()
		l_kl.text = "%d قتيل" % int(r["kills"])
		l_kl.position = Vector2(18, 12); l_kl.size = Vector2(160, 34)
		l_kl.add_theme_font_size_override("font_size", 18)
		l_kl.add_theme_color_override("font_color", Color(0.98, 0.62, 0.28))
		p.add_child(l_kl)
		y += 66.0
	_finish_scroll_height(y + 24.0)

func _on_rankings_updated(_players: Array) -> void:
	if active_modal == "rankings":
		open_modal("rankings")

# ==============================================================================
# 7. ACHIEVEMENTS MODAL (الإنجازات والمستوى)
# ==============================================================================
func _build_achievements_modal() -> void:
	var box: Control = _mk_backdrop(0.96)
	var prof: PlayerProfile = game.profile
	var lv: Dictionary = prof.get_level_info()

	_add_btn(box, "ac_close", "رجوع", "close", [0.0, 0.0, 0.0, 0.0], [26, 18, 146, 70],
		Color(0.14, 0.18, 0.24, 0.95), Color(0.45, 0.55, 0.68, 0.55), 18, func(): _play_click(); close_modal(), 12)

	var ttl := Label.new()
	ttl.text = "الإنجازات  •  Lv.%d (XP %d / %d)" % [int(lv["level"]), int(lv["xp_in_level"]), int(lv["xp_needed"])]
	ttl.anchor_left = 1.0; ttl.anchor_right = 1.0; ttl.offset_left = -540; ttl.offset_right = -28; ttl.offset_top = 20; ttl.offset_bottom = 68
	ttl.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	ttl.add_theme_font_size_override("font_size", 23)
	ttl.add_theme_color_override("font_color", Color(1.0, 0.84, 0.30))
	box.add_child(ttl)

	var sc: Control = _make_scroll_area(box, 92.0)
	var y: float = 6.0
	for a in prof.get_achievements_summary():
		var cur: int = int(a["cur"])
		var goal: int = int(a["goal"])
		var done: bool = cur >= goal
		var card := Panel.new()
		card.anchor_left = 0.0; card.anchor_right = 1.0; card.offset_left = 12; card.offset_right = -12; card.offset_top = y; card.offset_bottom = y + 74
		card.add_theme_stylebox_override("panel", _mk_style(
			Color(0.10, 0.20, 0.14, 0.95) if done else Color(0.09, 0.13, 0.20, 0.94),
			Color(0.40, 0.95, 0.55, 0.90) if done else Color(0.32, 0.42, 0.56, 0.50), 14, 2))
		sc.add_child(card)

		var l1 := Label.new()
		l1.text = "%s  (+%d XP)" % [str(a["title"]), int(a["xp"])]
		l1.anchor_left = 0.0; l1.anchor_right = 1.0; l1.offset_left = 180; l1.offset_right = -18; l1.offset_top = 8; l1.offset_bottom = 38
		l1.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
		l1.add_theme_font_size_override("font_size", 19)
		card.add_child(l1)

		var l2 := Label.new()
		l2.text = "%s  (%d / %d)" % [str(a["desc"]), mini(cur, goal), goal]
		l2.anchor_left = 0.0; l2.anchor_right = 1.0; l2.offset_left = 180; l2.offset_right = -18; l2.offset_top = 38; l2.offset_bottom = 66
		l2.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
		l2.add_theme_font_size_override("font_size", 15)
		l2.add_theme_color_override("font_color", Color(0.70, 0.82, 0.94))
		card.add_child(l2)

		var st := Label.new()
		st.text = "مكتمل" if done else "%d%%" % int(clampf(float(cur) / float(maxi(1, goal)), 0.0, 1.0) * 100.0)
		st.position = Vector2(18, 20); st.size = Vector2(140, 34)
		st.add_theme_font_size_override("font_size", 18)
		st.add_theme_color_override("font_color", Color(0.45, 0.98, 0.58) if done else Color(1.0, 0.80, 0.30))
		card.add_child(st)
		y += 84.0
	_finish_scroll_height(y + 24.0)

# ==============================================================================
# 8. ONLINE & SQUAD ROOM MODAL (أونلاين تجريبي + LAN)
# ==============================================================================
func _build_online_modal() -> void:
	var box: Control = _mk_backdrop(0.96)
	var prof: PlayerProfile = game.profile

	_add_btn(box, "on_close", "رجوع", "close", [0.0, 0.0, 0.0, 0.0], [26, 18, 146, 70],
		Color(0.14, 0.18, 0.24, 0.95), Color(0.45, 0.55, 0.68, 0.55), 18, func(): _play_click(); close_modal(), 12)

	var ttl := Label.new()
	ttl.text = "الأصدقاء واللعب الجماعي (أونلاين + LAN)"
	ttl.anchor_left = 1.0; ttl.anchor_right = 1.0; ttl.offset_left = -520; ttl.offset_right = -28; ttl.offset_top = 20; ttl.offset_bottom = 68
	ttl.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	ttl.add_theme_font_size_override("font_size", 24)
	ttl.add_theme_color_override("font_color", Color(0.38, 0.88, 1.0))
	box.add_child(ttl)

	var card := Panel.new()
	card.anchor_left = 0.0; card.anchor_right = 1.0; card.anchor_top = 0.0; card.anchor_bottom = 1.0
	card.offset_left = 34; card.offset_right = -34; card.offset_top = 96; card.offset_bottom = -28
	card.add_theme_stylebox_override("panel", _mk_style(Color(0.08, 0.12, 0.19, 0.95), Color(0.28, 0.72, 0.98, 0.65), 18, 2))
	box.add_child(card)

	var code_txt: String = game.cloud.squad_room_code if (game != null and game.cloud != null and not game.cloud.squad_room_code.is_empty()) else "لم يتم إنشاء غرفة بعد"
	var body := Label.new()
	body.text = "معرّفك الخاص (Player ID):  %s\nرمز غرفة الفريق الحالية (حتى 6 لاعبين):  %s\nسيرفر الأونلاين:  carcass-of-a-barren-land.mstfytoo78.workers.dev\n\n• يمكنك تخصيص أماكن أزرار المايك والسماعة والدردشة من الإعدادات الآن.\n• التزامن الحي الكامل للأصدقاء داخل العالم والزحف والإنعاش والمايك الصوتي سيُفعّل في المرحلة D القادمة!" % [prof.player_id, code_txt]
	body.anchor_left = 0.0; body.anchor_right = 1.0; body.offset_left = 26; body.offset_right = -26; body.offset_top = 24; body.offset_bottom = 260
	body.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	body.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	body.add_theme_font_size_override("font_size", 19)
	card.add_child(body)

	_add_btn(card, "on_mkroom", "إنشاء رمز غرفة فريق (6 لاعبين)", "online", [0.5, 1.0, 0.5, 1.0], [-190, -88, 190, -26],
		Color(0.14, 0.56, 0.86, 0.96), Color(0.50, 0.90, 1.0, 0.95), 20,
		func():
			_play_click()
			if game != null and game.cloud != null:
				game.cloud.create_squad_room()
			open_modal("online"), 14)

# ==============================================================================
# 9. UPDATE INFO MODAL (معلومات التحديث v1.8.2)
# ==============================================================================
func _build_update_info_modal() -> void:
	var box: Control = _mk_backdrop(0.96)
	_add_btn(box, "up_close", "إغلاق", "close", [0.0, 0.0, 0.0, 0.0], [26, 18, 146, 70],
		Color(0.14, 0.18, 0.24, 0.95), Color(0.45, 0.55, 0.68, 0.55), 18, func(): _play_click(); close_modal(), 12)

	var ttl := Label.new()
	ttl.text = "معلومات التحديث • Zombie Dayjur v1.8.2"
	ttl.anchor_left = 1.0; ttl.anchor_right = 1.0; ttl.offset_left = -520; ttl.offset_right = -28; ttl.offset_top = 20; ttl.offset_bottom = 68
	ttl.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	ttl.add_theme_font_size_override("font_size", 24)
	ttl.add_theme_color_override("font_color", Color(1.0, 0.84, 0.30))
	box.add_child(ttl)

	var sc: Control = _make_scroll_area(box, 92.0)
	var card := Panel.new()
	card.anchor_left = 0.0; card.anchor_right = 1.0; card.offset_left = 12; card.offset_right = -12; card.offset_top = 6; card.offset_bottom = 440
	card.add_theme_stylebox_override("panel", _mk_style(Color(0.08, 0.12, 0.19, 0.95), Color(0.96, 0.56, 0.14, 0.65), 18, 2))
	sc.add_child(card)

	var notes := Label.new()
	notes.text = "المرحلة A — الانتقال الكامل لمحرك Godot 4 + Jolt Physics:\n\n• إصلاح 100% لجميع أيقونات الأزرار الفارغة بأيقونات ملونة مرسومة أصلياً!\n• لوبي 1:1 مطابق للنسخة الأصلية: لوحة العد التنازلي 2027، شجرة الكريسماس 3D بالأضواء والهدايا، نافذة الزومبي المضاءة، جدار الأسلحة يساراً، منصة 6 لاعبين، وبطاقة البروفايل والمستوى.\n• نظام «عوالمي المحفوظة» و«إنشاء عالم جديد» (الاسم، البذرة Seed، حفظ المعدات أو سقوط الجثة) مع الحفظ التلقائي.\n• إعدادات شاملة (8 لغات، دقة 480p-4K، وضع فائق السلاسة 60 FPS، الصوت) + محرر سحب لتخصيص أزرار الشاشة والمايك والسماعة والدردشة.\n• دمج أصوات الزومبي والدماء الحقيقية المسجلة (OGG) + خطوات الأقدام وصوت المحرك.\n• ربط مباشر مع التصنيف العالمي الحقيقي والخزنة السحابية لاستعادة حسابك!"
	notes.anchor_left = 0.0; notes.anchor_right = 1.0; notes.anchor_top = 0.0; notes.anchor_bottom = 1.0
	notes.offset_left = 22; notes.offset_right = -22; notes.offset_top = 18; notes.offset_bottom = -18
	notes.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	notes.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	notes.add_theme_font_size_override("font_size", 18)
	card.add_child(notes)
	_finish_scroll_height(460.0)

# ==============================================================================
# TOUCH & MOUSE INPUT HANDLING FOR ALL MODALS + CONTROL EDITOR + ANDROID KEYBOARD
# ==============================================================================
func _hit_btn(pos: Vector2) -> Dictionary:
	for i in range(_btns.size() - 1, -1, -1):
		var b: Dictionary = _btns[i]
		var nd: Control = b["node"]
		if is_instance_valid(nd) and nd.is_visible_in_tree() and nd.get_global_rect().has_point(pos):
			return b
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

func _handle_ctrl_edit_down(idx: int, pos: Vector2) -> bool:
	if active_modal != "controls_edit":
		return false
	for k in _ctrl_nodes.keys():
		var pnl: Panel = _ctrl_nodes[k]["node"]
		if is_instance_valid(pnl) and pnl.get_global_rect().has_point(pos):
			_ctrl_selected = k
			_ctrl_drag_key = k
			_ctrl_drag_finger = idx
			if _ctrl_lbl_sel != null:
				_ctrl_lbl_sel.text = "المحدد: %s — اسحب لتحريكه أو استخدم تكبير/تصغير" % str(_ctrl_nodes[k]["name"])
			_refresh_ctrl_preview()
			return true
	return false

func _begin_ptr(idx: int, pos: Vector2) -> void:
	if _try_focus_line_edit(pos):
		return
	var btn: Dictionary = _hit_btn(pos)
	if not btn.is_empty():
		_ptr_finger = idx
		_ptr_mode = "btn"
		_pressed_btn = btn
		(btn["node"] as Panel).add_theme_stylebox_override("panel", btn["sb_press"])
		return
	if _handle_ctrl_edit_down(idx, pos):
		return
	if _scroll_clip != null and _scroll_clip.is_visible_in_tree() and _scroll_clip.get_global_rect().has_point(pos):
		_ptr_finger = idx
		_ptr_mode = "scroll"
		_ptr_last = pos
		_ptr_dist = 0.0

func _move_ptr(idx: int, pos: Vector2) -> void:
	if active_modal == "controls_edit" and idx == _ctrl_drag_finger and not _ctrl_drag_key.is_empty():
		var vr: Vector2 = get_viewport().get_visible_rect().size
		if vr.x > 10.0 and vr.y > 10.0:
			game.settings.btn_layout[_ctrl_drag_key]["x"] = clampf(pos.x / vr.x, 0.05, 0.96)
			game.settings.btn_layout[_ctrl_drag_key]["y"] = clampf(pos.y / vr.y, 0.14, 0.94)
			_refresh_ctrl_preview()
		return
	if idx != _ptr_finger:
		return
	if _ptr_mode == "scroll":
		var rel: Vector2 = pos - _ptr_last
		_ptr_last = pos
		_ptr_dist += rel.length()
		_scroll_y -= rel.y
		_update_scroll()

func _end_ptr(idx: int, pos: Vector2) -> void:
	if active_modal == "controls_edit" and idx == _ctrl_drag_finger:
		_ctrl_drag_finger = -1
		_ctrl_drag_key = ""
		return
	if idx != _ptr_finger:
		return
	if _ptr_mode == "btn" and not _pressed_btn.is_empty():
		var nd: Panel = _pressed_btn["node"]
		if is_instance_valid(nd):
			nd.add_theme_stylebox_override("panel", _pressed_btn["sb_idle"])
		if is_instance_valid(nd) and nd.is_visible_in_tree() and nd.get_global_rect().has_point(pos):
			var cb: Callable = _pressed_btn["on_tap"]
			if cb.is_valid():
				cb.call()
	_ptr_finger = -1
	_ptr_mode = ""
	_pressed_btn = {}

func _input(event: InputEvent) -> void:
	if not visible or active_modal.is_empty():
		return
	if event is InputEventScreenTouch:
		var ev := event as InputEventScreenTouch
		if ev.pressed:
			_begin_ptr(ev.index, ev.position)
		else:
			_end_ptr(ev.index, ev.position)
	elif event is InputEventScreenDrag:
		var dg := event as InputEventScreenDrag
		_move_ptr(dg.index, dg.position)
	elif event is InputEventMouseButton:
		var mb := event as InputEventMouseButton
		if mb.button_index == MOUSE_BUTTON_LEFT:
			if mb.pressed:
				_begin_ptr(-99, mb.position)
			else:
				_end_ptr(-99, mb.position)
		elif mb.button_index == MOUSE_BUTTON_WHEEL_DOWN and mb.pressed:
			_scroll_y += 48.0
			_update_scroll()
		elif mb.button_index == MOUSE_BUTTON_WHEEL_UP and mb.pressed:
			_scroll_y -= 48.0
			_update_scroll()
	elif event is InputEventMouseMotion:
		if _ptr_finger == -99 or _ctrl_drag_finger == -99:
			_move_ptr(-99, (event as InputEventMouseMotion).position)
	elif event is InputEventKey and event.pressed and (event as InputEventKey).keycode == KEY_ESCAPE:
		close_modal()
