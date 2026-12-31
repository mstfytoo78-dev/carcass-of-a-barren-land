extends CanvasLayer
class_name WorldMapUI

# Full Interactive World Map Modal (Exact Screenshot 12!) + Circular Minimap Drawer Helper
# Features:
# - Pan & Zoom (+ / -), tap anywhere to set Waypoint + dashed route line + distance in meters
# - Center on player (موقعي) & Clear Route (مسح المسار)
# - Save Custom Places (حفظ مكان جديد) with name input, 6 IconGen icons, حفظ المحدد & حفظ موقعي
# - Persistent Saved Places list saved inside each world's JSON!

var game = null
var is_map_open: bool = false

var has_waypoint: bool = false
var waypoint_world: Vector2 = Vector2.ZERO
var saved_places: Array[Dictionary] = []

var _theme: Theme
var _root: Control
var _map_canvas: Control
var _name_edit: LineEdit = null
var _selected_icon: String = "home"
var _zoom: float = 1.0
var _pan_world: Vector2 = Vector2.ZERO

var _btns: Array[Dictionary] = []
var _list_box: Control = null
var _lbl_hint: Label = null

var _drag_finger: int = -1
var _drag_start: Vector2 = Vector2.ZERO
var _drag_last: Vector2 = Vector2.ZERO
var _drag_moved: float = 0.0
var _pressed_btn: Dictionary = {}

# Inner Canvas class so Godot calls _draw() natively on the map area!
class MapCanvas extends Control:
	var owner_ui: WorldMapUI = null
	func _draw() -> void:
		if owner_ui != null:
			owner_ui._draw_full_map(self)

# Circular Top-Right HUD Minimap / Radar (Exact Screenshots 14 & 15!)
class MinimapRadar extends Control:
	var game_ref = null
	var map_ui: WorldMapUI = null
	func _draw() -> void:
		if game_ref == null or game_ref.world == null or game_ref.player == null:
			return
		var sz: Vector2 = size
		var r: float = minf(sz.x, sz.y) * 0.5
		var c := Vector2(sz.x * 0.5, sz.y * 0.5)

		# Dark circular radar background
		draw_circle(c, r, Color(0.05, 0.09, 0.14, 0.90))

		var ppos: Vector3 = game_ref.map_position()
		var pyaw: float = game_ref.player._yaw if not game_ref.in_vehicle else (game_ref.vehicle.rotation.y + PI)
		var range_m: float = 135.0
		var tex: ImageTexture = game_ref.world.get_world_map_texture()
		if tex != null:
			# Draw local cropped biome/road terrain patch inside radar!
			var lo: Vector2 = WorldBuilder.MAP_CENTER - Vector2.ONE * WorldBuilder.MAP_HALF
			var span: float = WorldBuilder.MAP_HALF * 2.0
			var u0: float = clampf((ppos.x - range_m - lo.x) / span, 0.0, 1.0)
			var u1: float = clampf((ppos.x + range_m - lo.x) / span, 0.0, 1.0)
			var v0: float = clampf((ppos.z - range_m - lo.y) / span, 0.0, 1.0)
			var v1: float = clampf((ppos.z + range_m - lo.y) / span, 0.0, 1.0)
			var tw: float = float(tex.get_width())
			var th: float = float(tex.get_height())
			var src := Rect2(u0 * tw, v0 * th, maxf(1.0, (u1 - u0) * tw), maxf(1.0, (v1 - v0) * th))
			var inner_r: float = r - 4.0
			draw_texture_rect_region(tex, Rect2(c.x - inner_r, c.y - inner_r, inner_r * 2.0, inner_r * 2.0), src, Color(0.92, 0.95, 1.0, 0.82))

		# Circular radar rings & crosshair lines
		draw_arc(c, r - 2.0, 0.0, TAU, 48, Color(0.70, 0.82, 0.96, 0.65), 2.5, true)
		draw_arc(c, r * 0.55, 0.0, TAU, 36, Color(1.0, 1.0, 1.0, 0.18), 1.0, true)

		var world_to_radar := func(wx: float, wz: float) -> Vector2:
			var dx: float = (wx - ppos.x) / range_m * (r - 6.0)
			var dz: float = (wz - ppos.z) / range_m * (r - 6.0)
			var v := Vector2(dx, dz)
			if v.length() > r - 7.0:
				v = v.normalized() * (r - 7.0)
			return c + v

		# Draw Landmarks: Trader (Gold), Caves (Cyan Diamond), Gas Station/Mega (Red/Green)
		for s in game_ref.world.sites:
			var pt: Vector2 = world_to_radar.call(float(s["x"]), float(s["z"]))
			var st: String = str(s["type"])
			if st == "trader":
				draw_circle(pt, 4.5, Color(1.0, 0.80, 0.16))
			elif st == "station" or st == "camp":
				draw_rect(Rect2(pt - Vector2(3.5, 3.5), Vector2(7, 7)), Color(0.95, 0.28, 0.22))
			elif st == "mega":
				draw_rect(Rect2(pt - Vector2(3, 3), Vector2(6, 6)), Color(0.25, 0.90, 0.45))

		for cs in game_ref.world.cave_sites:
			var pt: Vector2 = world_to_radar.call(float(cs["x"]), float(cs["z"]))
			draw_circle(pt, 3.5, Color(0.32, 0.78, 1.0))

		var keep: Vector2 = world_to_radar.call(WorldTerrain.CASTLE_X, WorldTerrain.CASTLE_Z)
		draw_rect(Rect2(keep - Vector2(5.0, 3.0), Vector2(10, 7)), Color(0.86, 0.10, 0.12))
		for t in [-5.0, -1.0, 3.0]:
			draw_rect(Rect2(keep + Vector2(t, -6.0), Vector2(2, 3)), Color(0.86, 0.10, 0.12))

		if game_ref.vehicle != null:
			var vp: Vector2 = world_to_radar.call(game_ref.vehicle.global_position.x, game_ref.vehicle.global_position.z)
			draw_rect(Rect2(vp - Vector2(3.0, 3.0), Vector2(6, 6)), Color(0.22, 0.90, 1.0))

		# Nearby Zombies as red threat blips
		for z in ([] if game_ref.in_cave else game_ref._zombies):
			if is_instance_valid(z):
				var zp: Vector3 = z.global_position
				if Vector2(zp.x - ppos.x, zp.z - ppos.z).length() < range_m:
					draw_circle(world_to_radar.call(zp.x, zp.z), 2.5, Color(1.0, 0.20, 0.18))

		# Waypoint route line & red pin
		if map_ui != null and map_ui.has_waypoint:
			var wp_pt: Vector2 = world_to_radar.call(map_ui.waypoint_world.x, map_ui.waypoint_world.y)
			draw_line(c, wp_pt, Color(1.0, 0.84, 0.22, 0.92), 2.0, true)
			draw_circle(wp_pt, 4.5, Color(1.0, 0.25, 0.20))

		# Player directional triangle in center
		var fwd := Vector2(-sin(pyaw), -cos(pyaw))
		var right := Vector2(-fwd.y, fwd.x)
		var pts := PackedVector2Array([c + fwd * 8.5, c - fwd * 5.5 + right * 5.0, c - fwd * 5.5 - right * 5.0])
		draw_colored_polygon(pts, Color(1.0, 0.94, 0.25))

		# Red North 'N' badge at top of radar rim
		var n_pos := c + Vector2(0.0, -(r - 7.0))
		draw_circle(n_pos, 7.5, Color(0.86, 0.18, 0.16, 0.96))
		if get_theme_default_font() != null:
			draw_string(get_theme_default_font(), n_pos + Vector2(-4.0, 4.0), "N", HORIZONTAL_ALIGNMENT_CENTER, -1, 11, Color.WHITE)

func setup(g) -> void:
	game = g
	layer = 15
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
	_root.theme = _theme
	add_child(_root)

func create_minimap_widget() -> Control:
	var m := MinimapRadar.new()
	m.game_ref = game
	m.map_ui = self
	m.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return m

func load_saved_places(arr: Variant) -> void:
	saved_places.clear()
	if arr is Array:
		for item in arr:
			if item is Dictionary:
				saved_places.append(item.duplicate(true))

func get_saved_places_data() -> Array[Dictionary]:
	return saved_places.duplicate(true)

func open_map() -> void:
	is_map_open = true
	visible = true
	if game != null and game.player != null:
		var p: Vector3 = game.map_position()
		_pan_world = Vector2(p.x, p.z)
	_zoom = 1.0
	_rebuild_ui()

func close_map() -> void:
	is_map_open = false
	visible = false
	if DisplayServer.has_feature(DisplayServer.FEATURE_VIRTUAL_KEYBOARD):
		DisplayServer.virtual_keyboard_hide()
	for ch in _root.get_children():
		ch.queue_free()
	_btns.clear()
	_map_canvas = null
	_name_edit = null

func _mk_style(bg: Color, border_col: Color, radius: int = 12, bw: int = 2) -> StyleBoxFlat:
	var sb := StyleBoxFlat.new()
	sb.bg_color = bg
	sb.border_color = border_col
	sb.set_border_width_all(bw)
	sb.set_corner_radius_all(radius)
	return sb

func _add_btn(parent: Control, id: String, text: String, icon_name: String, anchors: Array, offsets: Array, bg: Color, border: Color, font_sz: int, on_tap: Callable, radius: int = 12) -> Dictionary:
	var pnl := Panel.new()
	pnl.anchor_left = float(anchors[0]); pnl.anchor_top = float(anchors[1])
	pnl.anchor_right = float(anchors[2]); pnl.anchor_bottom = float(anchors[3])
	pnl.offset_left = float(offsets[0]); pnl.offset_top = float(offsets[1])
	pnl.offset_right = float(offsets[2]); pnl.offset_bottom = float(offsets[3])
	pnl.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var sb_i := _mk_style(bg, border, radius, 2)
	var sb_p := _mk_style(bg.lightened(0.22), Color(1.0, 0.88, 0.35), radius, 3)
	pnl.add_theme_stylebox_override("panel", sb_i)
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
			ic.offset_left = -32; ic.offset_right = -8; ic.offset_top = -12; ic.offset_bottom = 12
		ic.mouse_filter = Control.MOUSE_FILTER_IGNORE
		pnl.add_child(ic)

	if not text.is_empty():
		var lbl := Label.new()
		lbl.text = text
		lbl.set_anchors_preset(Control.PRESET_FULL_RECT)
		if not icon_name.is_empty():
			lbl.offset_right = -36; lbl.offset_left = 6
		lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		lbl.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
		lbl.add_theme_font_size_override("font_size", font_sz)
		lbl.add_theme_color_override("font_color", Color.WHITE)
		lbl.mouse_filter = Control.MOUSE_FILTER_IGNORE
		pnl.add_child(lbl)

	var e: Dictionary = {"id": id, "node": pnl, "sb_idle": sb_i, "sb_press": sb_p, "on_tap": on_tap}
	_btns.append(e)
	return e

func _rebuild_ui() -> void:
	for ch in _root.get_children():
		ch.queue_free()
	_btns.clear()

	var dim := ColorRect.new()
	dim.set_anchors_preset(Control.PRESET_FULL_RECT)
	dim.color = Color(0.03, 0.05, 0.09, 0.86)
	dim.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_root.add_child(dim)

	var frame := Panel.new()
	frame.anchor_left = 0.0; frame.anchor_right = 1.0; frame.anchor_top = 0.0; frame.anchor_bottom = 1.0
	frame.offset_left = 18; frame.offset_right = -18; frame.offset_top = 14; frame.offset_bottom = -14
	frame.add_theme_stylebox_override("panel", _mk_style(Color(0.07, 0.10, 0.16, 0.97), Color(0.32, 0.44, 0.58, 0.65), 18, 2))
	frame.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_root.add_child(frame)

	# Header buttons (exact Screenshot 12 top-left order!)
	_add_btn(frame, "wm_close", "إغلاق", "close", [0.0, 0.0, 0.0, 0.0], [16, 12, 124, 58],
		Color(0.14, 0.18, 0.24, 0.96), Color(0.46, 0.56, 0.68, 0.55), 17, func(): close_map(), 12)
	_add_btn(frame, "wm_clear", "مسح المسار", "trash", [0.0, 0.0, 0.0, 0.0], [134, 12, 286, 58],
		Color(0.56, 0.14, 0.14, 0.96), Color(0.95, 0.40, 0.36, 0.85), 16,
		func():
			has_waypoint = false
			_refresh_hint()
			if _map_canvas != null:
				_map_canvas.queue_redraw(), 12)
	_add_btn(frame, "wm_me", "موقعي", "compass", [0.0, 0.0, 0.0, 0.0], [296, 12, 418, 58],
		Color(0.88, 0.44, 0.10, 0.96), Color(1.0, 0.84, 0.34, 0.92), 16,
		func():
			if game != null and game.player != null:
				var p: Vector3 = game.map_position()
				_pan_world = Vector2(p.x, p.z)
				if _map_canvas != null:
					_map_canvas.queue_redraw(), 12)
	_add_btn(frame, "wm_zm", "-", "", [0.0, 0.0, 0.0, 0.0], [428, 12, 480, 58],
		Color(0.16, 0.21, 0.28, 0.96), Color(0.45, 0.56, 0.68, 0.6), 24,
		func():
			_zoom = clampf(_zoom * 0.78, 1.0, 4.0)
			if _map_canvas != null:
				_map_canvas.queue_redraw(), 12)
	_add_btn(frame, "wm_zp", "+", "", [0.0, 0.0, 0.0, 0.0], [488, 12, 540, 58],
		Color(0.16, 0.21, 0.28, 0.96), Color(0.45, 0.56, 0.68, 0.6), 24,
		func():
			_zoom = clampf(_zoom * 1.28, 1.0, 4.0)
			if _map_canvas != null:
				_map_canvas.queue_redraw(), 12)

	# Title top-right
	var ic_m := TextureRect.new()
	ic_m.texture = IconGen.get_icon("map")
	ic_m.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	ic_m.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	ic_m.anchor_left = 1.0; ic_m.anchor_right = 1.0; ic_m.offset_left = -52; ic_m.offset_right = -18; ic_m.offset_top = 18; ic_m.offset_bottom = 52
	ic_m.mouse_filter = Control.MOUSE_FILTER_IGNORE
	frame.add_child(ic_m)

	var ttl := Label.new()
	ttl.text = "خريطة العالم"
	ttl.anchor_left = 1.0; ttl.anchor_right = 1.0; ttl.offset_left = -280; ttl.offset_right = -60; ttl.offset_top = 16; ttl.offset_bottom = 56
	ttl.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	ttl.add_theme_font_size_override("font_size", 24)
	ttl.add_theme_color_override("font_color", Color.WHITE)
	frame.add_child(ttl)

	# LEFT SIDEBAR: Save New Place + Saved Places List + Legend (exact Screenshot 12!)
	var side := Panel.new()
	side.anchor_left = 0.0; side.anchor_top = 0.0; side.anchor_bottom = 1.0
	side.offset_left = 16; side.offset_right = 330; side.offset_top = 70; side.offset_bottom = -16
	side.add_theme_stylebox_override("panel", _mk_style(Color(0.06, 0.09, 0.14, 0.96), Color(0.28, 0.38, 0.52, 0.50), 14, 2))
	side.mouse_filter = Control.MOUSE_FILTER_IGNORE
	frame.add_child(side)

	var l_save := Label.new()
	l_save.text = "حفظ مكان جديد"
	l_save.anchor_left = 0.0; l_save.anchor_right = 1.0; l_save.offset_left = 12; l_save.offset_right = -14; l_save.offset_top = 10; l_save.offset_bottom = 38
	l_save.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	l_save.add_theme_font_size_override("font_size", 18)
	l_save.add_theme_color_override("font_color", Color(1.0, 0.80, 0.25))
	side.add_child(l_save)

	_name_edit = LineEdit.new()
	_name_edit.placeholder_text = "اسم المكان (مثلاً: بيت، مخيم...)"
	_name_edit.alignment = HORIZONTAL_ALIGNMENT_RIGHT
	_name_edit.anchor_left = 0.0; _name_edit.anchor_right = 1.0; _name_edit.offset_left = 12; _name_edit.offset_right = -12; _name_edit.offset_top = 42; _name_edit.offset_bottom = 86
	_name_edit.add_theme_font_size_override("font_size", 16)
	_name_edit.add_theme_stylebox_override("normal", _mk_style(Color(0.04, 0.06, 0.10, 0.98), Color(0.32, 0.42, 0.56, 0.65), 10, 2))
	_name_edit.add_theme_stylebox_override("focus", _mk_style(Color(0.07, 0.10, 0.16, 0.98), Color(0.98, 0.62, 0.16, 1.0), 10, 2))
	side.add_child(_name_edit)

	# 6 IconGen place icons (home, camp, swords, car, pickaxe, star!)
	var place_icons: Array[String] = ["star", "pickaxe", "car", "swords", "camp", "home"]
	var ix_start: float = 14.0
	for icn in place_icons:
		var ic_id: String = icn
		var sel: bool = (_selected_icon == ic_id)
		_add_btn(side, "ic_" + ic_id, "", ic_id, [0.0, 0.0, 0.0, 0.0], [ix_start, 94, ix_start + 44, 138],
			Color(0.32, 0.20, 0.08, 0.96) if sel else Color(0.11, 0.15, 0.22, 0.95),
			Color(1.0, 0.80, 0.22, 1.0) if sel else Color(0.36, 0.46, 0.58, 0.55), 14,
			func(): _selected_icon = ic_id; _rebuild_ui(), 10)
		ix_start += 48.0

	_add_btn(side, "wm_save_me", "حفظ موقعي", "compass", [0.0, 0.0, 0.48, 0.0], [12, 148, -4, 194],
		Color(0.86, 0.44, 0.10, 0.96), Color(1.0, 0.82, 0.32, 0.92), 15,
		func():
			if game != null and game.player != null:
				var p: Vector3 = game.map_position()
				_save_place_at(Vector2(p.x, p.z)), 10)
	_add_btn(side, "wm_save_pin", "حفظ المحدد", "pin", [0.52, 0.0, 1.0, 0.0], [4, 148, -12, 194],
		Color(0.14, 0.62, 0.30, 0.96), Color(0.50, 1.0, 0.65, 0.92), 15,
		func():
			if has_waypoint:
				_save_place_at(waypoint_world)
			elif game != null and game.player != null:
				var p: Vector3 = game.map_position()
				_save_place_at(Vector2(p.x, p.z)), 10)

	var l_saved := Label.new()
	l_saved.text = "الأماكن المحفوظة"
	l_saved.anchor_left = 0.0; l_saved.anchor_right = 1.0; l_saved.offset_left = 12; l_saved.offset_right = -14; l_saved.offset_top = 206; l_saved.offset_bottom = 234
	l_saved.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	l_saved.add_theme_font_size_override("font_size", 17)
	l_saved.add_theme_color_override("font_color", Color(1.0, 0.80, 0.25))
	side.add_child(l_saved)

	_list_box = Control.new()
	_list_box.anchor_left = 0.0; _list_box.anchor_right = 1.0; _list_box.anchor_top = 0.0; _list_box.anchor_bottom = 1.0
	_list_box.offset_left = 10; _list_box.offset_right = -10; _list_box.offset_top = 238; _list_box.offset_bottom = -38
	_list_box.clip_contents = true
	_list_box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	side.add_child(_list_box)
	_populate_saved_places_list()

	var legend := Label.new()
	legend.text = "أنت ▲  •  الوجهة ●  •  التاجر ★  •  كهوف ◆  •  مركبات ■"
	legend.anchor_left = 0.0; legend.anchor_right = 1.0; legend.anchor_top = 1.0; legend.anchor_bottom = 1.0
	legend.offset_left = 8; legend.offset_right = -8; legend.offset_top = -34; legend.offset_bottom = -6
	legend.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	legend.add_theme_font_size_override("font_size", 12)
	legend.add_theme_color_override("font_color", Color(0.75, 0.84, 0.94))
	side.add_child(legend)

	# RIGHT INTERACTIVE MAP CANVAS
	var map_wrap := Panel.new()
	map_wrap.anchor_left = 0.0; map_wrap.anchor_right = 1.0; map_wrap.anchor_top = 0.0; map_wrap.anchor_bottom = 1.0
	map_wrap.offset_left = 344; map_wrap.offset_right = -16; map_wrap.offset_top = 70; map_wrap.offset_bottom = -16
	map_wrap.clip_contents = true
	map_wrap.add_theme_stylebox_override("panel", _mk_style(Color(0.08, 0.14, 0.22, 1.0), Color(0.40, 0.56, 0.72, 0.65), 14, 2))
	map_wrap.mouse_filter = Control.MOUSE_FILTER_IGNORE
	frame.add_child(map_wrap)

	var mc := MapCanvas.new()
	mc.owner_ui = self
	mc.set_anchors_preset(Control.PRESET_FULL_RECT)
	mc.mouse_filter = Control.MOUSE_FILTER_IGNORE
	map_wrap.add_child(mc)
	_map_canvas = mc

	var hint_pnl := Panel.new()
	hint_pnl.anchor_left = 0.5; hint_pnl.anchor_right = 0.5; hint_pnl.anchor_top = 1.0; hint_pnl.anchor_bottom = 1.0
	hint_pnl.offset_left = -235; hint_pnl.offset_right = 235; hint_pnl.offset_top = -48; hint_pnl.offset_bottom = -12
	hint_pnl.add_theme_stylebox_override("panel", _mk_style(Color(0.05, 0.08, 0.13, 0.88), Color(0.95, 0.68, 0.22, 0.55), 18, 1))
	hint_pnl.mouse_filter = Control.MOUSE_FILTER_IGNORE
	map_wrap.add_child(hint_pnl)

	_lbl_hint = Label.new()
	_lbl_hint.set_anchors_preset(Control.PRESET_FULL_RECT)
	_lbl_hint.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_lbl_hint.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	_lbl_hint.add_theme_font_size_override("font_size", 14)
	_lbl_hint.add_theme_color_override("font_color", Color(0.95, 0.94, 0.86))
	hint_pnl.add_child(_lbl_hint)
	_refresh_hint()

func _refresh_hint() -> void:
	if _lbl_hint == null:
		return
	if has_waypoint and game != null and game.player != null:
		var p: Vector3 = game.map_position()
		var dist_m: int = int(round(Vector2(p.x, p.z).distance_to(waypoint_world)))
		_lbl_hint.text = "الوجهة محددة • المسافة: %d متر (%d، %d)" % [dist_m, int(waypoint_world.x), int(waypoint_world.y)]
	else:
		_lbl_hint.text = "اضغط على أي مكان لتحديد وجهة ورسم المسار والمسافة بالأمتار"

func _save_place_at(wp: Vector2) -> void:
	var nm: String = _name_edit.text.strip_edges() if _name_edit != null else ""
	if nm.is_empty():
		nm = "مكان #%d" % (saved_places.size() + 1)
	saved_places.insert(0, {"name": nm.substr(0, 18), "icon": _selected_icon, "x": wp.x, "z": wp.y})
	has_waypoint = true
	waypoint_world = wp
	if game != null:
		game.save_current_world()
	_rebuild_ui()

func _populate_saved_places_list() -> void:
	if _list_box == null:
		return
	if saved_places.is_empty():
		var empty_l := Label.new()
		empty_l.text = "لا توجد أماكن محفوظة بعد — اكتب اسماً مثل «بيت» واحفظ موقعك!"
		empty_l.set_anchors_preset(Control.PRESET_FULL_RECT)
		empty_l.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		empty_l.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
		empty_l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		empty_l.add_theme_font_size_override("font_size", 14)
		empty_l.add_theme_color_override("font_color", Color(0.60, 0.68, 0.78))
		_list_box.add_child(empty_l)
		return
	var y: float = 2.0
	for i in range(mini(saved_places.size(), 5)):
		var pl: Dictionary = saved_places[i]
		var idx: int = i
		var px: float = float(pl["x"])
		var pz: float = float(pl["z"])
		_add_btn(_list_box, "sp_go_" + str(i), str(pl["name"]), str(pl.get("icon", "pin")), [0.0, 0.0, 1.0, 0.0], [44, y, -4, y + 40],
			Color(0.11, 0.16, 0.24, 0.95), Color(0.38, 0.56, 0.76, 0.65), 15,
			func():
				has_waypoint = true
				waypoint_world = Vector2(px, pz)
				_pan_world = waypoint_world
				_refresh_hint()
				if _map_canvas != null:
					_map_canvas.queue_redraw(), 10)
		_add_btn(_list_box, "sp_del_" + str(i), "", "trash", [0.0, 0.0, 0.0, 0.0], [2, y, 40, y + 40],
			Color(0.45, 0.14, 0.14, 0.94), Color(0.90, 0.36, 0.32, 0.7), 14,
			func():
				if idx < saved_places.size():
					saved_places.remove_at(idx)
					if game != null:
						game.save_current_world()
					_rebuild_ui(), 10)
		y += 46.0

func _world_to_canvas(w: Vector2, csize: Vector2) -> Vector2:
	var half_span: float = (WorldBuilder.MAP_HALF / _zoom)
	var nx: float = (w.x - _pan_world.x) / (half_span * 2.0) + 0.5
	var ny: float = (w.y - _pan_world.y) / (half_span * 2.0) + 0.5
	return Vector2(nx * csize.x, ny * csize.y)

func _canvas_to_world(local_p: Vector2, csize: Vector2) -> Vector2:
	var half_span: float = (WorldBuilder.MAP_HALF / _zoom)
	var wx: float = _pan_world.x + (local_p.x / maxf(1.0, csize.x) - 0.5) * (half_span * 2.0)
	var wz: float = _pan_world.y + (local_p.y / maxf(1.0, csize.y) - 0.5) * (half_span * 2.0)
	var inside := WorldTerrain.clamp_playable(Vector3(wx, 0.0, wz))
	return Vector2(inside.x, inside.z)

func _draw_full_map(canvas: Control) -> void:
	if game == null or game.world == null:
		return
	var sz: Vector2 = canvas.size
	var tex: ImageTexture = game.world.get_world_map_texture()
	if tex != null:
		var tl: Vector2 = _world_to_canvas(WorldBuilder.MAP_CENTER - Vector2.ONE * WorldBuilder.MAP_HALF, sz)
		var br: Vector2 = _world_to_canvas(WorldBuilder.MAP_CENTER + Vector2.ONE * WorldBuilder.MAP_HALF, sz)
		canvas.draw_texture_rect(tex, Rect2(tl, br - tl), false)

	# Subtle tactical grid
	for g in range(1, 8):
		var gx: float = sz.x * float(g) / 8.0
		var gy: float = sz.y * float(g) / 8.0
		canvas.draw_line(Vector2(gx, 0), Vector2(gx, sz.y), Color(1, 1, 1, 0.09), 1.0)
		canvas.draw_line(Vector2(0, gy), Vector2(sz.x, gy), Color(1, 1, 1, 0.09), 1.0)

	# Draw Landmarks
	for s in game.world.sites:
		var pt: Vector2 = _world_to_canvas(Vector2(float(s["x"]), float(s["z"])), sz)
		var st: String = str(s["type"])
		if st == "trader":
			canvas.draw_circle(pt, 9.0, Color(1.0, 0.78, 0.14))
			canvas.draw_arc(pt, 9.0, 0.0, TAU, 20, Color.WHITE, 2.0, true)
		elif st == "station" or st == "camp":
			canvas.draw_rect(Rect2(pt - Vector2(7, 5), Vector2(14, 10)), Color(0.92, 0.22, 0.18))
			canvas.draw_rect(Rect2(pt - Vector2(7, 5), Vector2(14, 10)), Color.WHITE, false, 1.5)
		elif st == "mega":
			canvas.draw_rect(Rect2(pt - Vector2(6, 5), Vector2(12, 10)), Color(0.18, 0.85, 0.42))
		else:
			canvas.draw_rect(Rect2(pt - Vector2(3, 3), Vector2(6, 6)), Color(0.88, 0.90, 0.92, 0.8))

	# Draw Caves (Cyan diamonds!)
	for cs in game.world.cave_sites:
		var pt: Vector2 = _world_to_canvas(Vector2(float(cs["x"]), float(cs["z"])), sz)
		var dpts := PackedVector2Array([pt + Vector2(0, -7), pt + Vector2(8, 0), pt + Vector2(0, 7), pt + Vector2(-8, 0)])
		canvas.draw_colored_polygon(dpts, Color(0.32, 0.78, 1.0))

	# The castle beyond the northern mountains
	var keep: Vector2 = _world_to_canvas(Vector2(WorldTerrain.CASTLE_X, WorldTerrain.CASTLE_Z), sz)
	keep = keep.clamp(Vector2(64.0, 14.0), sz - Vector2(64.0, 32.0))
	var crimson := Color(0.82, 0.08, 0.10)
	canvas.draw_rect(Rect2(keep - Vector2(11, 5), Vector2(22, 14)), crimson)
	for t in [-11.0, -2.5, 6.0]:
		canvas.draw_rect(Rect2(keep + Vector2(t, -11.0), Vector2(5, 6)), crimson)
	canvas.draw_rect(Rect2(keep - Vector2(11, 5), Vector2(22, 14)), Color.WHITE, false, 1.5)
	if canvas.get_theme_default_font() != null:
		canvas.draw_string_outline(canvas.get_theme_default_font(), keep + Vector2(-60.0, 27.0), "قلعة سانتا", HORIZONTAL_ALIGNMENT_CENTER, 120.0, 15, 5, Color.BLACK)
		canvas.draw_string(canvas.get_theme_default_font(), keep + Vector2(-60.0, 27.0), "قلعة سانتا", HORIZONTAL_ALIGNMENT_CENTER, 120.0, 15, Color.WHITE)

	# Draw the cars: they are scattered along the roads
	for car in game.vehicles:
		var vp: Vector2 = _world_to_canvas(Vector2(car.global_position.x, car.global_position.z), sz)
		canvas.draw_rect(Rect2(vp - Vector2(6, 4), Vector2(12, 8)), Color(0.18, 0.88, 1.0))
		canvas.draw_rect(Rect2(vp - Vector2(6, 4), Vector2(12, 8)), Color(0.02, 0.12, 0.18), false, 1.0)

	# Draw Saved Places
	for pl in saved_places:
		var pt: Vector2 = _world_to_canvas(Vector2(float(pl["x"]), float(pl["z"])), sz)
		canvas.draw_circle(pt, 8.0, Color(1.0, 0.65, 0.12))
		var ic_t: ImageTexture = IconGen.get_icon(str(pl.get("icon", "pin")))
		if ic_t != null:
			canvas.draw_texture_rect(ic_t, Rect2(pt - Vector2(9, 9), Vector2(18, 18)), false)

	# Draw Player + Waypoint Route Line
	if game.player != null:
		var p3: Vector3 = game.map_position()
		var pp: Vector2 = _world_to_canvas(Vector2(p3.x, p3.z), sz)
		if has_waypoint:
			var wp: Vector2 = _world_to_canvas(waypoint_world, sz)
			canvas.draw_dashed_line(pp, wp, Color(1.0, 0.86, 0.22, 0.96), 3.0, 8.0)
			canvas.draw_circle(wp, 8.0, Color(0.98, 0.22, 0.18))
			canvas.draw_circle(wp, 3.5, Color.WHITE)
		var pyaw: float = game.player._yaw
		var fwd := Vector2(-sin(pyaw), -cos(pyaw))
		var right := Vector2(-fwd.y, fwd.x)
		var tri := PackedVector2Array([pp + fwd * 12.0, pp - fwd * 8.0 + right * 7.5, pp - fwd * 8.0 - right * 7.5])
		canvas.draw_colored_polygon(tri, Color(0.98, 0.22, 0.18))
		canvas.draw_polyline(PackedVector2Array([tri[0], tri[1], tri[2], tri[0]]), Color.WHITE, 2.0)

func _hit_btn(pos: Vector2) -> Dictionary:
	for i in range(_btns.size() - 1, -1, -1):
		var b: Dictionary = _btns[i]
		var nd: Control = b["node"]
		if is_instance_valid(nd) and nd.is_visible_in_tree() and nd.get_global_rect().has_point(pos):
			return b
	return {}

func _begin(idx: int, pos: Vector2) -> void:
	if _name_edit != null and _name_edit.get_global_rect().has_point(pos):
		_name_edit.grab_focus()
		if DisplayServer.has_feature(DisplayServer.FEATURE_VIRTUAL_KEYBOARD):
			DisplayServer.virtual_keyboard_show(_name_edit.text)
		return
	var b: Dictionary = _hit_btn(pos)
	if not b.is_empty():
		_drag_finger = idx
		_pressed_btn = b
		(b["node"] as Panel).add_theme_stylebox_override("panel", b["sb_press"])
		return
	if _map_canvas != null and _map_canvas.get_global_rect().has_point(pos):
		_drag_finger = idx
		_drag_start = pos
		_drag_last = pos
		_drag_moved = 0.0

func _move(idx: int, pos: Vector2) -> void:
	if idx != _drag_finger or not _pressed_btn.is_empty():
		return
	if _map_canvas != null:
		var rel: Vector2 = pos - _drag_last
		_drag_last = pos
		_drag_moved += rel.length()
		var span: float = WorldBuilder.MAP_HALF * 2.0 / _zoom
		_pan_world.x = clampf(_pan_world.x - rel.x / maxf(1.0, _map_canvas.size.x) * span, -WorldBuilder.WORLD_HALF, WorldBuilder.WORLD_HALF)
		_pan_world.y = clampf(_pan_world.y - rel.y / maxf(1.0, _map_canvas.size.y) * span, -720.0, WorldBuilder.WORLD_HALF)
		_map_canvas.queue_redraw()

func _end(idx: int, pos: Vector2) -> void:
	if idx != _drag_finger:
		return
	if not _pressed_btn.is_empty():
		var nd: Panel = _pressed_btn["node"]
		if is_instance_valid(nd):
			nd.add_theme_stylebox_override("panel", _pressed_btn["sb_idle"])
			if nd.get_global_rect().has_point(pos):
				(_pressed_btn["on_tap"] as Callable).call()
		_pressed_btn = {}
	elif _map_canvas != null and _drag_moved < 14.0 and _map_canvas.get_global_rect().has_point(pos):
		var local_p: Vector2 = pos - _map_canvas.get_global_rect().position
		waypoint_world = _canvas_to_world(local_p, _map_canvas.size)
		has_waypoint = true
		_refresh_hint()
		_map_canvas.queue_redraw()
		if game != null and game.sfx != null:
			game.sfx.play("ui_click", -6.0)
	_drag_finger = -1

func _input(event: InputEvent) -> void:
	if not is_map_open:
		return
	if event is InputEventScreenTouch:
		var ev := event as InputEventScreenTouch
		if ev.pressed: _begin(ev.index, ev.position)
		else: _end(ev.index, ev.position)
	elif event is InputEventScreenDrag:
		var dg := event as InputEventScreenDrag
		_move(dg.index, dg.position)
	elif event is InputEventMouseButton:
		var mb := event as InputEventMouseButton
		if mb.button_index == MOUSE_BUTTON_LEFT:
			if mb.pressed: _begin(-99, mb.position)
			else: _end(-99, mb.position)
	elif event is InputEventMouseMotion and _drag_finger == -99:
		_move(-99, (event as InputEventMouseMotion).position)
	elif event is InputEventKey and event.pressed and ((event as InputEventKey).keycode == KEY_ESCAPE or (event as InputEventKey).keycode == KEY_M):
		close_map()
