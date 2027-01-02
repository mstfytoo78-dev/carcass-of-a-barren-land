# BagView V1.0.0
# By Jv Perm
# 03-19-2000
extends Control
class_name BagView

# The bag as a battle-royale loadout screen: your body on the left with its
# armour and wounds, everything you carry on the right.

const GROUPS := [
	["الأسلحة والأدوات", ["gun", "tool"]],
	["الدروع", ["armor"]],
	["العلاج", ["med"]],
	["الأكل والشرب", ["food"]],
	["الذخيرة", ["ammo"]],
	["تنوضع بالأرض", ["place"]],
	["المواد", ["res"]],
]
const CELL := Vector2(116.0, 102.0)
const GAP := 8.0
const SLOT_W := 150.0
const WOUND_W := 176.0
const DETAIL_H := 118.0

var ui: CraftingUI
var game
var _rig: CharacterRig
var _cells: Dictionary = {}
var _detail: Panel
var _act: Dictionary = {}
var _defs: Dictionary

func setup(owner_ui: CraftingUI, g, area: Vector2) -> void:
	ui = owner_ui
	game = g
	size = area
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	_defs = SurvivalInventory.get_item_defs()
	var left_w := floorf(area.x * 0.47)
	_build_preview(Rect2(SLOT_W + 8.0, 0.0, left_w - SLOT_W - WOUND_W - 16.0, area.y))
	_build_slots(area.y)
	_build_wounds(left_w - WOUND_W, area.y)
	_build_items(Rect2(left_w + 14.0, 0.0, area.x - left_w - 14.0, area.y))

func _process(delta: float) -> void:
	if _rig != null and is_visible_in_tree():
		_rig.update_full_body(delta, 0.0, true, false, 0.0, 0.0, 0.0, false, 0.0, 0.0, 0, 0.0)

func spin(dx: float) -> void:
	ui.bag_yaw += dx * 0.012
	if _rig != null:
		_rig.rotation.y = ui.bag_yaw

func _panel(parent: Control, rect: Rect2, bg: Color, border: Color) -> Panel:
	var p := Panel.new()
	p.position = rect.position
	p.size = rect.size
	p.mouse_filter = Control.MOUSE_FILTER_IGNORE
	p.add_theme_stylebox_override("panel", ui._mk_style(bg, border, 12, 2))
	parent.add_child(p)
	return p

func _label(parent: Control, text: String, rect: Rect2, font_sz: int, col: Color = Color.WHITE, align: int = HORIZONTAL_ALIGNMENT_CENTER) -> Label:
	var l := Label.new()
	l.text = text
	l.add_theme_font_size_override("font_size", font_sz)
	l.add_theme_color_override("font_color", col)
	l.horizontal_alignment = align
	l.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	l.clip_text = true
	l.mouse_filter = Control.MOUSE_FILTER_IGNORE
	parent.add_child(l)
	l.position = rect.position
	l.size = rect.size
	return l

func _icon(parent: Control, icon_name: String, rect: Rect2) -> TextureRect:
	var t := TextureRect.new()
	t.texture = IconGen.get_icon(icon_name)
	t.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	t.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	t.mouse_filter = Control.MOUSE_FILTER_IGNORE
	parent.add_child(t)
	t.position = rect.position
	t.size = rect.size
	return t

func _bar(parent: Control, rect: Rect2, u: float, col: Color) -> void:
	for part in [[1.0, Color(0, 0, 0, 0.55)], [clampf(u, 0.0, 1.0), col]]:
		var c := ColorRect.new()
		c.position = rect.position
		c.size = Vector2(rect.size.x * float(part[0]), rect.size.y)
		c.color = part[1]
		c.mouse_filter = Control.MOUSE_FILTER_IGNORE
		parent.add_child(c)

func _button(parent: Control, id: String, text: String, rect: Rect2, bg: Color, border: Color, font_sz: int, on_tap: Callable) -> Dictionary:
	return ui._add_btn(parent, id, text, "", [0.0, 0.0, 0.0, 0.0],
		[rect.position.x, rect.position.y, rect.end.x, rect.end.y], bg, border, font_sz, on_tap, 10)

func _build_preview(rect: Rect2) -> void:
	var box := _panel(self, rect, Color(0.05, 0.08, 0.13, 0.96), Color(0.30, 0.40, 0.52, 0.55))
	var holder := SubViewportContainer.new()
	holder.stretch = true
	holder.mouse_filter = Control.MOUSE_FILTER_IGNORE
	box.add_child(holder)
	holder.position = Vector2(3.0, 3.0)
	holder.size = rect.size - Vector2(6.0, 6.0)
	var vp := SubViewport.new()
	vp.own_world_3d = true
	vp.transparent_bg = true
	vp.msaa_3d = Viewport.MSAA_2X
	holder.add_child(vp)

	var env := Environment.new()
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(0.62, 0.68, 0.80)
	env.ambient_light_energy = 0.75
	var we := WorldEnvironment.new()
	we.environment = env
	vp.add_child(we)
	var sun := DirectionalLight3D.new()
	sun.rotation = Vector3(-0.6, PI - 0.5, 0.0)
	sun.light_energy = 1.1
	vp.add_child(sun)
	var cam := Camera3D.new()
	cam.position = Vector3(0.0, 0.98, -3.35)
	cam.rotation.y = PI
	cam.fov = 39.0
	vp.add_child(cam)

	_rig = CharacterRig.new()
	vp.add_child(_rig)
	_rig.setup_full_body(game.player.current_outfit_id, true)
	_rig.equip_weapon("hands")
	_rig.rotation.y = ui.bag_yaw
	_rig.set_armor(game.body.tier("head"), game.body.tier("body"))
	_rig.tint_wounds(game.body.wounds)
	_label(box, "اسحب لتدويره", Rect2(0.0, rect.size.y - 28.0, rect.size.x, 24.0), 13, Color(0.65, 0.72, 0.82))
	ui.spin_area = box

func _build_slots(h: float) -> void:
	var inv: SurvivalInventory = game.inventory
	var body: BodyState = game.body
	var y := 0.0
	for spec in [["head", "الخوذة", "helmet"], ["body", "الدرع", "vest"]]:
		var slot: String = spec[0]
		var id: String = body.worn[slot]
		var spare := body.best_for(slot, inv)
		var on := id != ""
		var e := _button(self, "slot_" + slot, "", Rect2(0.0, y, SLOT_W, 150.0),
			Color(0.11, 0.20, 0.17, 0.96) if on else Color(0.09, 0.12, 0.18, 0.94),
			Color(0.40, 0.92, 0.55, 0.85) if on else Color(0.34, 0.42, 0.54, 0.55), 14,
			func():
				if on:
					body.take_off(slot)
				elif spare != "":
					game.use_item(spare)
				else:
					return
				ui.refresh_bag())
		var card: Panel = e["node"]
		_label(card, str(spec[1]), Rect2(0.0, 4.0, SLOT_W, 24.0), 16, Color(1.0, 0.86, 0.40))
		var ic := _icon(card, str(_defs[id]["icon"]) if on else str(spec[2]), Rect2(45.0, 30.0, 60.0, 56.0))
		if not on:
			ic.modulate = Color(1.0, 1.0, 1.0, 0.25)
		var name_txt: String = str(_defs[id]["name"]) if on else ("اضغط حتى تلبس" if spare != "" else "ما عندك")
		_label(card, name_txt, Rect2(4.0, 90.0, SLOT_W - 8.0, 24.0), 14)
		if on:
			var left := inv.get_durability(id)
			var top := inv.get_max_durability(id)
			_bar(card, Rect2(16.0, 120.0, SLOT_W - 32.0, 7.0), float(left) / float(top), Color(0.36, 0.86, 0.52))
			_label(card, "يحمي %d%%" % roundi(float(_defs[id]["protect"]) * 100.0), Rect2(0.0, 128.0, SLOT_W, 18.0), 12, Color(0.72, 0.90, 0.78))
		y += 160.0
	_label(self, "الذهب: %d" % inv.coins, Rect2(0.0, h - 30.0, SLOT_W, 26.0), 15, Color(1.0, 0.86, 0.36))

func _wound_state(v: float) -> Array:
	if v <= 0.0:
		return ["سليم", Color(0.38, 0.84, 0.52)]
	if v < 30.0:
		return ["خدش", Color(0.96, 0.82, 0.24)]
	if v < 65.0:
		return ["مصاب", Color(1.0, 0.54, 0.14)]
	return ["خطيرة", Color(0.96, 0.22, 0.18)]

func _build_wounds(x: float, h: float) -> void:
	var box := _panel(self, Rect2(x, 0.0, WOUND_W, h), Color(0.08, 0.11, 0.17, 0.94), Color(0.34, 0.42, 0.54, 0.55))
	_label(box, "الإصابات", Rect2(0.0, 6.0, WOUND_W, 26.0), 17, Color(1.0, 0.86, 0.40))
	var body: BodyState = game.body
	var y := 40.0
	for part in BodyState.PARTS:
		var v := body.wound(part)
		var st := _wound_state(v)
		_label(box, str(BodyState.PART_NAMES[part]), Rect2(62.0, y, WOUND_W - 72.0, 24.0), 14, Color.WHITE, HORIZONTAL_ALIGNMENT_RIGHT)
		_label(box, str(st[0]), Rect2(10.0, y, 56.0, 24.0), 13, st[1], HORIZONTAL_ALIGNMENT_LEFT)
		_bar(box, Rect2(10.0, y + 28.0, WOUND_W - 20.0, 6.0), 1.0 - v / 100.0, st[1])
		y += 48.0

	var p: PlayerController = game.player
	var hp_u := p.hp / p.max_hp
	_label(box, "الصحة %d%%" % roundi(hp_u * 100.0), Rect2(0.0, y + 8.0, WOUND_W, 24.0), 15)
	_bar(box, Rect2(10.0, y + 36.0, WOUND_W - 20.0, 10.0), hp_u, Color(0.90, 0.26, 0.26))

	var med := "medkit" if game.inventory.has("medkit") else ("bandage" if game.inventory.has("bandage") else "")
	if med != "" and (hp_u < 0.99 or body.hurt()):
		_button(box, "bag_heal", "داوي (%s)" % str(_defs[med]["name"]), Rect2(8.0, h - 58.0, WOUND_W - 16.0, 48.0),
			Color(0.16, 0.60, 0.34, 0.96), Color(0.50, 1.0, 0.66, 0.92), 13,
			func():
				game.use_item(med)
				ui.refresh_bag())

func _build_items(rect: Rect2) -> void:
	var inv: SurvivalInventory = game.inventory
	var clip := Control.new()
	clip.position = rect.position
	clip.size = Vector2(rect.size.x, rect.size.y - DETAIL_H - 8.0)
	clip.clip_contents = true
	clip.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(clip)
	var content := Control.new()
	content.mouse_filter = Control.MOUSE_FILTER_IGNORE
	clip.add_child(content)
	ui._scroll_clip = clip
	ui._scroll_content = content

	var cols := maxi(1, int((rect.size.x + GAP) / (CELL.x + GAP)))
	var y := 0.0
	var first := ""
	for group in GROUPS:
		var ids: Array[String] = []
		for k in inv.items:
			var id := str(k)
			if id != "hands" and inv.count(id) > 0 and (group[1] as Array).has(str(_defs.get(id, {"type": "res"})["type"])):
				ids.append(id)
		if ids.is_empty():
			continue
		_label(content, str(group[0]), Rect2(0.0, y, rect.size.x - 4.0, 28.0), 16, Color(1.0, 0.78, 0.32), HORIZONTAL_ALIGNMENT_RIGHT)
		y += 30.0
		for i in ids.size():
			var id := ids[i]
			if first == "":
				first = id
			var at := Vector2(rect.size.x - float(i % cols + 1) * (CELL.x + GAP) + GAP, y + float(i / cols) * (CELL.y + GAP))
			_cell(content, id, at)
		y += float((ids.size() - 1) / cols + 1) * (CELL.y + GAP) + 4.0
	content.size = Vector2(rect.size.x, y)
	content.custom_minimum_size = Vector2(0.0, y)

	_detail = _panel(self, Rect2(rect.position.x, rect.size.y - DETAIL_H, rect.size.x, DETAIL_H),
		Color(0.08, 0.11, 0.17, 0.96), Color(0.95, 0.54, 0.22, 0.65))
	if not _cells.has(ui.bag_sel):
		ui.bag_sel = first
	_show_detail()

func _cell(parent: Control, id: String, at: Vector2) -> void:
	var inv: SurvivalInventory = game.inventory
	var def: Dictionary = _defs.get(id, {"name": id, "icon": "crate", "type": "res"})
	var e := _button(parent, "item_" + id, "", Rect2(at, CELL), Color(0.10, 0.14, 0.22, 0.96), Color(0.32, 0.44, 0.58, 0.55), 12,
		func(): _select(id))
	var card: Panel = e["node"]
	_icon(card, str(def["icon"]), Rect2(34.0, 16.0, 48.0, 46.0))
	_label(card, str(def["name"]), Rect2(3.0, 68.0, CELL.x - 6.0, 24.0), 13)
	if inv.count(id) > 1:
		_label(card, "×%d" % inv.count(id), Rect2(8.0, 3.0, 60.0, 20.0), 13, Color(1.0, 0.86, 0.36), HORIZONTAL_ALIGNMENT_LEFT)
	if game.body.worn.values().has(id):
		_label(card, "ملبوس", Rect2(CELL.x - 62.0, 3.0, 54.0, 20.0), 12, Color(0.45, 0.95, 0.60), HORIZONTAL_ALIGNMENT_RIGHT)
	var top := inv.get_max_durability(id)
	if top > 0:
		_bar(card, Rect2(14.0, 93.0, CELL.x - 28.0, 4.0), float(inv.get_durability(id)) / float(top), Color(0.36, 0.86, 0.52))
	_cells[id] = e

func _select(id: String) -> void:
	ui.bag_sel = id
	ui.bag_note = ""
	_show_detail()

func _action_for(id: String) -> String:
	match str(_defs.get(id, {}).get("type", "")):
		"food", "med": return "استعمال"
		"armor": return "انزعها" if game.body.worn.values().has(id) else "البسها"
		"gun", "tool": return "تجهيز"
		"place": return "ضعه"
	return {"fuel": "عبّي السيارة", "repair_kit": "صلّح السيارة"}.get(id, "")

func _show_detail() -> void:
	for c in _detail.get_children():
		c.queue_free()
	ui._btns.erase(_act)
	_act = {}
	for id in _cells:
		var on: bool = id == ui.bag_sel
		var style: StyleBoxFlat = _cells[id]["sb_idle"]
		style.border_color = Color(1.0, 0.82, 0.30, 1.0) if on else Color(0.32, 0.44, 0.58, 0.55)
		style.bg_color = Color(0.22, 0.20, 0.14, 0.98) if on else Color(0.10, 0.14, 0.22, 0.96)
	var id: String = ui.bag_sel
	if not _cells.has(id):
		return
	var inv: SurvivalInventory = game.inventory
	var def: Dictionary = _defs.get(id, {"name": id, "icon": "crate"})
	var w := _detail.size.x
	var action := _action_for(id)
	var text_x := 174.0 if action != "" else 12.0
	var text_w := w - text_x - 84.0
	_icon(_detail, str(def["icon"]), Rect2(w - 70.0, 14.0, 58.0, 54.0))
	var title := "%s ×%d" % [str(def["name"]), inv.count(id)]
	if inv.get_max_durability(id) > 0:
		title += "  •  المتانة %d/%d" % [inv.get_durability(id), inv.get_max_durability(id)]
	_label(_detail, title, Rect2(text_x, 8.0, text_w, 28.0), 18, Color(1.0, 0.86, 0.40), HORIZONTAL_ALIGNMENT_RIGHT)
	var info := _label(_detail, str(SurvivalInventory.DESCRIPTIONS.get(id, "")), Rect2(text_x, 40.0, text_w, 44.0), 15, Color(0.88, 0.92, 0.98), HORIZONTAL_ALIGNMENT_RIGHT)
	info.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	if ui.bag_note != "":
		_label(_detail, ui.bag_note, Rect2(text_x, 88.0, text_w, 24.0), 14, Color(0.55, 0.95, 0.68), HORIZONTAL_ALIGNMENT_RIGHT)
	if action == "":
		return
	_act = _button(_detail, "bag_act", action, Rect2(12.0, 32.0, 150.0, 54.0),
		Color(0.86, 0.44, 0.10, 0.96), Color(1.0, 0.84, 0.35, 0.92), 17,
		func(): _do(id))

func _do(id: String) -> void:
	var kind := str(_defs.get(id, {}).get("type", ""))
	var msg: String = game.use_item(id)
	if kind in ["gun", "tool"] or (kind == "place" and msg == ""):
		ui.close_ui()
		return
	ui.bag_note = msg
	ui.refresh_bag()
