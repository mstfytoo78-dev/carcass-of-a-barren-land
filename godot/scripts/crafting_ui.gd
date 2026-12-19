extends CanvasLayer
class_name CraftingUI

# Native Survival Crafting, Backpack/Consumables & Trader Shop Modal (صناعة / الحقيبة / التاجر)
# Uses crisp IconGen icons, real SurvivalInventory recipes & instant food/water/heal consumption!

var game = null
var is_open_flag: bool = false
var active_tab: String = "craft" # "craft" | "bag" | "trader"

var _theme: Theme
var _root: Control
var _btns: Array[Dictionary] = []
var _scroll_clip: Control = null
var _scroll_content: Control = null
var _scroll_y: float = 0.0
var _scroll_max: float = 0.0

var _ptr_finger: int = -1
var _ptr_mode: String = ""
var _ptr_last: Vector2 = Vector2.ZERO
var _pressed_btn: Dictionary = {}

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

func open_tab(tab_id: String = "craft") -> void:
	if _root == null or not is_instance_valid(_root):
		return
	active_tab = tab_id
	is_open_flag = true
	visible = true
	_ptr_finger = -1
	_ptr_mode = ""
	_pressed_btn = {}
	_rebuild()

func close_ui() -> void:
	is_open_flag = false
	visible = false
	_ptr_finger = -1
	_ptr_mode = ""
	_pressed_btn = {}
	if _root != null and is_instance_valid(_root):
		for ch in _root.get_children():
			if is_instance_valid(ch):
				ch.queue_free()
	_btns.clear()
	_scroll_clip = null
	_scroll_content = null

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
		ic.anchor_left = 1.0; ic.anchor_right = 1.0; ic.anchor_top = 0.5; ic.anchor_bottom = 0.5
		ic.offset_left = -34; ic.offset_right = -8; ic.offset_top = -13; ic.offset_bottom = 13
		ic.mouse_filter = Control.MOUSE_FILTER_IGNORE
		pnl.add_child(ic)

	if not text.is_empty():
		var lbl := Label.new()
		lbl.text = text
		lbl.set_anchors_preset(Control.PRESET_FULL_RECT)
		if not icon_name.is_empty():
			lbl.offset_right = -38; lbl.offset_left = 6
		lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		lbl.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
		lbl.add_theme_font_size_override("font_size", font_sz)
		lbl.add_theme_color_override("font_color", Color.WHITE)
		lbl.mouse_filter = Control.MOUSE_FILTER_IGNORE
		pnl.add_child(lbl)

	var e: Dictionary = {"id": id, "node": pnl, "sb_idle": sb_i, "sb_press": sb_p, "on_tap": on_tap}
	_btns.append(e)
	return e

func _rebuild() -> void:
	for ch in _root.get_children():
		ch.queue_free()
	_btns.clear()
	_scroll_y = 0.0

	var dim := ColorRect.new()
	dim.set_anchors_preset(Control.PRESET_FULL_RECT)
	dim.color = Color(0.03, 0.05, 0.09, 0.86)
	dim.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_root.add_child(dim)

	var card := Panel.new()
	card.anchor_left = 0.0; card.anchor_right = 1.0; card.anchor_top = 0.0; card.anchor_bottom = 1.0
	card.offset_left = 26; card.offset_right = -26; card.offset_top = 18; card.offset_bottom = -18
	card.add_theme_stylebox_override("panel", _mk_style(Color(0.07, 0.10, 0.16, 0.97), Color(0.95, 0.54, 0.14, 0.72), 18, 2))
	card.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_root.add_child(card)

	_add_btn(card, "cr_close", "إغلاق", "close", [0.0, 0.0, 0.0, 0.0], [16, 14, 130, 62],
		Color(0.14, 0.18, 0.24, 0.96), Color(0.46, 0.56, 0.68, 0.55), 17, func(): close_ui(), 12)

	var tabs: Array[Array] = [
		["craft", "الصناعة", "hammer"],
		["bag", "الحقيبة والعلاج", "backpack"],
		["trader", "التاجر", "coin"],
	]
	var tx: float = -16.0
	for tb in tabs:
		var tid: String = str(tb[0])
		var sel: bool = (active_tab == tid)
		_add_btn(card, "tab_" + tid, str(tb[1]), str(tb[2]), [1.0, 0.0, 1.0, 0.0], [tx - 180, 14, tx, 62],
			Color(0.86, 0.42, 0.10, 0.96) if sel else Color(0.12, 0.16, 0.24, 0.94),
			Color(1.0, 0.84, 0.34, 1.0) if sel else Color(0.36, 0.46, 0.58, 0.55), 16,
			func(): active_tab = tid; _rebuild(), 12)
		tx -= 190.0

	var inv: SurvivalInventory = game.inventory if game != null else null
	var coins_lbl := Label.new()
	coins_lbl.text = "الذهب: %d  •  خشب: %d  •  حجر: %d  •  خردة: %d  •  حديد: %d" % [
		inv.coins if inv != null else 0,
		inv.count("wood") if inv != null else 0,
		inv.count("stone") if inv != null else 0,
		inv.count("scrap") if inv != null else 0,
		inv.count("iron") if inv != null else 0,
	]
	coins_lbl.anchor_left = 0.0; coins_lbl.anchor_right = 1.0; coins_lbl.offset_left = 18; coins_lbl.offset_right = -18; coins_lbl.offset_top = 72; coins_lbl.offset_bottom = 102
	coins_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	coins_lbl.add_theme_font_size_override("font_size", 15)
	coins_lbl.add_theme_color_override("font_color", Color(1.0, 0.86, 0.36))
	card.add_child(coins_lbl)

	_scroll_clip = Control.new()
	_scroll_clip.anchor_left = 0.0; _scroll_clip.anchor_right = 1.0; _scroll_clip.anchor_top = 0.0; _scroll_clip.anchor_bottom = 1.0
	_scroll_clip.offset_left = 16; _scroll_clip.offset_right = -16; _scroll_clip.offset_top = 108; _scroll_clip.offset_bottom = -16
	_scroll_clip.clip_contents = true
	_scroll_clip.mouse_filter = Control.MOUSE_FILTER_IGNORE
	card.add_child(_scroll_clip)

	_scroll_content = Control.new()
	_scroll_content.anchor_left = 0.0; _scroll_content.anchor_right = 1.0
	_scroll_content.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_scroll_clip.add_child(_scroll_content)

	if inv == null:
		return
	var defs: Dictionary = SurvivalInventory.get_item_defs()
	var y: float = 4.0

	if active_tab == "craft":
		for rec in SurvivalInventory.get_recipes():
			var rid: String = str(rec["id"])
			var def: Dictionary = defs.get(rid, {"name": rid, "icon": "crate"})
			var ok: bool = inv.can_craft(rec)
			var row := Panel.new()
			row.anchor_left = 0.0; row.anchor_right = 1.0; row.offset_left = 4; row.offset_right = -4; row.offset_top = y; row.offset_bottom = y + 66
			row.add_theme_stylebox_override("panel", _mk_style(
				Color(0.09, 0.16, 0.14, 0.95) if ok else Color(0.09, 0.12, 0.18, 0.92),
				Color(0.32, 0.88, 0.48, 0.80) if ok else Color(0.28, 0.36, 0.48, 0.48), 12, 2))
			row.mouse_filter = Control.MOUSE_FILTER_IGNORE
			_scroll_content.add_child(row)

			var ic := TextureRect.new()
			var ic_tex := IconGen.get_icon(str(def.get("icon", "crate")))
			if ic_tex != null: ic.texture = ic_tex
			ic.expand_mode = TextureRect.EXPAND_IGNORE_SIZE; ic.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
			ic.anchor_left = 1.0; ic.anchor_right = 1.0; ic.offset_left = -58; ic.offset_right = -14; ic.offset_top = 11; ic.offset_bottom = 55
			ic.mouse_filter = Control.MOUSE_FILTER_IGNORE
			row.add_child(ic)

			var need_parts: PackedStringArray = PackedStringArray()
			var need: Dictionary = rec["need"]
			for nk in need.keys():
				var ndef: Dictionary = defs.get(str(nk), {"name": str(nk)})
				need_parts.append("%s %d/%d" % [str(ndef["name"]), inv.count(str(nk)), int(need[nk])])

			var l1 := Label.new()
			l1.text = "%s ×%d  (%s)" % [str(def["name"]), int(rec["out"]), str(rec["cat"])]
			l1.anchor_left = 0.0; l1.anchor_right = 1.0; l1.offset_left = 152; l1.offset_right = -68; l1.offset_top = 6; l1.offset_bottom = 34
			l1.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
			l1.add_theme_font_size_override("font_size", 17)
			row.add_child(l1)

			var l2 := Label.new()
			l2.text = "المطلوب: " + "  •  ".join(need_parts)
			l2.anchor_left = 0.0; l2.anchor_right = 1.0; l2.offset_left = 152; l2.offset_right = -68; l2.offset_top = 34; l2.offset_bottom = 60
			l2.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
			l2.add_theme_font_size_override("font_size", 13)
			l2.add_theme_color_override("font_color", Color(0.68, 0.90, 0.74) if ok else Color(0.75, 0.65, 0.62))
			row.add_child(l2)

			var rec_copy: Dictionary = rec
			_add_btn(row, "cr_" + rid + "_" + str(int(y)), "صناعة" if ok else "ناقص", "", [0.0, 0.5, 0.0, 0.5], [12, -21, 138, 21],
				Color(0.16, 0.64, 0.32, 0.96) if ok else Color(0.22, 0.24, 0.30, 0.85),
				Color(0.50, 1.0, 0.65, 0.95) if ok else Color(0.45, 0.50, 0.58, 0.45), 16,
				func():
					if game != null and game.craft_item(rec_copy):
						_rebuild(), 10)
			y += 74.0

	elif active_tab == "bag":
		for iid in inv.items.keys():
			var cnt: int = inv.count(str(iid))
			if cnt <= 0:
				continue
			var def: Dictionary = defs.get(str(iid), {"name": str(iid), "icon": "crate", "type": "res"})
			var itype: String = str(def.get("type", "res"))
			var row := Panel.new()
			row.anchor_left = 0.0; row.anchor_right = 1.0; row.offset_left = 4; row.offset_right = -4; row.offset_top = y; row.offset_bottom = y + 60
			row.add_theme_stylebox_override("panel", _mk_style(Color(0.09, 0.13, 0.20, 0.94), Color(0.32, 0.44, 0.58, 0.55), 12, 2))
			row.mouse_filter = Control.MOUSE_FILTER_IGNORE
			_scroll_content.add_child(row)

			var ic := TextureRect.new()
			var ic_tex := IconGen.get_icon(str(def.get("icon", "crate")))
			if ic_tex != null: ic.texture = ic_tex
			ic.expand_mode = TextureRect.EXPAND_IGNORE_SIZE; ic.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
			ic.anchor_left = 1.0; ic.anchor_right = 1.0; ic.offset_left = -54; ic.offset_right = -14; ic.offset_top = 10; ic.offset_bottom = 50
			ic.mouse_filter = Control.MOUSE_FILTER_IGNORE
			row.add_child(ic)

			var dur_txt: String = ""
			var cur_d: int = inv.get_durability(str(iid))
			var max_d: int = inv.get_max_durability(str(iid))
			if max_d > 0:
				dur_txt = "  •  المتانة: %d/%d" % [cur_d, max_d]

			var lbl := Label.new()
			lbl.text = "%s  ×%d%s" % [str(def["name"]), cnt, dur_txt]
			lbl.anchor_left = 0.0; lbl.anchor_right = 1.0; lbl.offset_left = 160; lbl.offset_right = -64; lbl.offset_top = 12; lbl.offset_bottom = 48
			lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
			lbl.add_theme_font_size_override("font_size", 17)
			row.add_child(lbl)

			var item_key: String = str(iid)
			if itype == "food" or itype == "med":
				_add_btn(row, "use_" + item_key, "استعمال", "heart" if itype == "med" else "food", [0.0, 0.5, 0.0, 0.5], [12, -20, 146, 20],
					Color(0.16, 0.60, 0.34, 0.96), Color(0.50, 1.0, 0.66, 0.92), 15,
					func():
						if game != null and game.consume_item(item_key):
							_rebuild(), 10)
			elif itype == "gun" or itype == "tool":
				_add_btn(row, "eq_" + item_key, "تجهيز", "", [0.0, 0.5, 0.0, 0.5], [12, -20, 146, 20],
					Color(0.86, 0.44, 0.10, 0.96), Color(1.0, 0.84, 0.35, 0.92), 15,
					func():
						if game != null:
							game.equip_survival_weapon(item_key)
							close_ui(), 10)
			y += 66.0

	elif active_tab == "trader":
		for off in SurvivalInventory.get_trader_offers():
			var mode: String = str(off["mode"])
			var oid: String = str(off["id"])
			var qty: int = int(off["qty"])
			var price: int = int(off["price"])
			var def: Dictionary = defs.get(oid, {"name": oid, "icon": "crate"})
			var ok: bool = (inv.coins >= price) if mode == "buy" else inv.has(oid, qty)
			var row := Panel.new()
			row.anchor_left = 0.0; row.anchor_right = 1.0; row.offset_left = 4; row.offset_right = -4; row.offset_top = y; row.offset_bottom = y + 62
			row.add_theme_stylebox_override("panel", _mk_style(Color(0.10, 0.13, 0.20, 0.95), Color(0.95, 0.72, 0.22, 0.65) if ok else Color(0.30, 0.38, 0.48, 0.45), 12, 2))
			row.mouse_filter = Control.MOUSE_FILTER_IGNORE
			_scroll_content.add_child(row)

			var ic := TextureRect.new()
			var ic_tex := IconGen.get_icon(str(def.get("icon", "crate")))
			if ic_tex != null: ic.texture = ic_tex
			ic.expand_mode = TextureRect.EXPAND_IGNORE_SIZE; ic.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
			ic.anchor_left = 1.0; ic.anchor_right = 1.0; ic.offset_left = -54; ic.offset_right = -14; ic.offset_top = 11; ic.offset_bottom = 51
			ic.mouse_filter = Control.MOUSE_FILTER_IGNORE
			row.add_child(ic)

			var lbl := Label.new()
			lbl.text = ("%s %s ×%d  —  %d ذهب" % ["شراء" if mode == "buy" else "بيع", str(def["name"]), qty, price])
			lbl.anchor_left = 0.0; lbl.anchor_right = 1.0; lbl.offset_left = 165; lbl.offset_right = -64; lbl.offset_top = 14; lbl.offset_bottom = 48
			lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
			lbl.add_theme_font_size_override("font_size", 17)
			row.add_child(lbl)

			var off_copy: Dictionary = off
			_add_btn(row, "tr_" + mode + "_" + oid, "شراء" if mode == "buy" else "بيع", "coin", [0.0, 0.5, 0.0, 0.5], [12, -20, 148, 20],
				Color(0.18, 0.58, 0.32, 0.96) if (mode == "buy" and ok) else (Color(0.84, 0.48, 0.10, 0.96) if ok else Color(0.22, 0.24, 0.30, 0.85)),
				Color(1.0, 0.84, 0.35, 0.95) if ok else Color(0.45, 0.50, 0.58, 0.45), 16,
				func():
					if game != null and game.trade_offer(off_copy):
						_rebuild(), 10)
			y += 68.0

	_scroll_content.custom_minimum_size = Vector2(0.0, y + 20.0)
	_scroll_max = maxf(0.0, y + 20.0 - 380.0)

func _hit_btn(pos: Vector2) -> Dictionary:
	for i in range(_btns.size() - 1, -1, -1):
		var b: Dictionary = _btns[i]
		var nd: Control = b["node"]
		if is_instance_valid(nd) and nd.is_visible_in_tree() and nd.get_global_rect().has_point(pos):
			return b
	return {}

func _begin(idx: int, pos: Vector2) -> void:
	var b: Dictionary = _hit_btn(pos)
	if not b.is_empty():
		_ptr_finger = idx; _ptr_mode = "btn"; _pressed_btn = b
		(b["node"] as Panel).add_theme_stylebox_override("panel", b["sb_press"])
		return
	if _scroll_clip != null and _scroll_clip.get_global_rect().has_point(pos):
		_ptr_finger = idx; _ptr_mode = "scroll"; _ptr_last = pos

func _move(idx: int, pos: Vector2) -> void:
	if idx != _ptr_finger or _ptr_mode != "scroll" or _scroll_content == null:
		return
	var rel: float = pos.y - _ptr_last.y
	_ptr_last = pos
	var clip_h: float = _scroll_clip.size.y if _scroll_clip != null else 380.0
	_scroll_max = maxf(0.0, _scroll_content.custom_minimum_size.y - clip_h)
	_scroll_y = clampf(_scroll_y - rel, 0.0, _scroll_max)
	_scroll_content.position.y = -_scroll_y

func _end(idx: int, pos: Vector2) -> void:
	if idx != _ptr_finger:
		return
	if _ptr_mode == "btn" and not _pressed_btn.is_empty():
		var nd: Panel = _pressed_btn["node"]
		if is_instance_valid(nd):
			nd.add_theme_stylebox_override("panel", _pressed_btn["sb_idle"])
			if nd.get_global_rect().has_point(pos):
				(_pressed_btn["on_tap"] as Callable).call()
	_ptr_finger = -1; _ptr_mode = ""; _pressed_btn = {}

func _input(event: InputEvent) -> void:
	if not is_open_flag:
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
		elif mb.button_index == MOUSE_BUTTON_WHEEL_DOWN and mb.pressed and _scroll_content != null:
			_scroll_y = clampf(_scroll_y + 48.0, 0.0, maxf(0.0, _scroll_content.custom_minimum_size.y - _scroll_clip.size.y))
			_scroll_content.position.y = -_scroll_y
		elif mb.button_index == MOUSE_BUTTON_WHEEL_UP and mb.pressed and _scroll_content != null:
			_scroll_y = clampf(_scroll_y - 48.0, 0.0, maxf(0.0, _scroll_content.custom_minimum_size.y - _scroll_clip.size.y))
			_scroll_content.position.y = -_scroll_y
	elif event is InputEventMouseMotion and _ptr_finger == -99:
		_move(-99, (event as InputEventMouseMotion).position)
	elif event is InputEventKey and event.pressed and ((event as InputEventKey).keycode == KEY_ESCAPE or (event as InputEventKey).keycode == KEY_TAB):
		close_ui()
