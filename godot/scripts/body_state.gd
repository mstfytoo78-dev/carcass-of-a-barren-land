# BodyState V1.0.0
# By Jv Perm
# 03-19-2000
extends RefCounted
class_name BodyState

# What the player wears and where they are hurt.

signal changed()

const PARTS := ["head", "torso", "arm_l", "arm_r", "leg_l", "leg_r"]
const PART_NAMES := {
	"head": "الرأس", "torso": "الصدر",
	"arm_l": "اليد اليسرى", "arm_r": "اليد اليمنى",
	"leg_l": "الرجل اليسرى", "leg_r": "الرجل اليمنى",
}
const HIT_WEIGHTS := {"head": 0.14, "torso": 0.46, "arm_l": 0.11, "arm_r": 0.11, "leg_l": 0.09, "leg_r": 0.09}
const SLOT_OF := {"head": "head", "torso": "body"}

var worn: Dictionary = {"head": "", "body": ""}
var wounds: Dictionary = {}
var _rng := RandomNumberGenerator.new()

func tier(slot: String) -> int:
	var id := str(worn[slot])
	return 0 if id == "" else int(SurvivalInventory.get_item_defs()[id]["tier"])

func wear(id: String, inv: SurvivalInventory) -> bool:
	var def: Dictionary = SurvivalInventory.get_item_defs().get(id, {})
	if str(def.get("type", "")) != "armor" or not inv.has(id):
		return false
	worn[str(def["slot"])] = id
	changed.emit()
	return true

func take_off(slot: String) -> void:
	if str(worn[slot]) != "":
		worn[slot] = ""
		changed.emit()

# Best piece in the bag for a slot, "" when there is none.
func best_for(slot: String, inv: SurvivalInventory) -> String:
	var defs := SurvivalInventory.get_item_defs()
	var best := ""
	for id in inv.items:
		var d: Dictionary = defs.get(str(id), {})
		if str(d.get("slot", "")) == slot and inv.has(str(id)):
			if best == "" or int(d["tier"]) > int(defs[best]["tier"]):
				best = str(id)
	return best

# Drops worn pieces that were sold or lost.
func check(inv: SurvivalInventory) -> void:
	for slot in worn:
		if str(worn[slot]) != "" and not inv.has(str(worn[slot])):
			take_off(slot)

func _pick(kind: String) -> String:
	match kind:
		"fall": return "leg_l" if _rng.randf() < 0.5 else "leg_r"
		"drown": return ""
		"bite": return ["leg_l", "leg_r", "arm_l", "arm_r"][_rng.randi_range(0, 3)]
	var roll := _rng.randf()
	for part in PARTS:
		roll -= float(HIT_WEIGHTS[part])
		if roll <= 0.0:
			return part
	return "torso"

# Returns what gets through the armor and marks the part that was hit.
func hit(amt: float, inv: SurvivalInventory, kind: String = "", part: String = "") -> float:
	if part == "":
		part = _pick(kind)
	if part == "":
		return amt
	var slot := str(SLOT_OF.get(part, ""))
	if slot != "" and kind != "fall" and str(worn[slot]) != "":
		var id := str(worn[slot])
		if inv.has(id):
			var kept := amt * float(SurvivalInventory.get_item_defs()[id]["protect"])
			inv.damage_tool(id, maxi(1, roundi(kept)))
			amt -= kept
			if not inv.has(id):
				worn[slot] = ""
		else:
			worn[slot] = ""
	wounds[part] = minf(100.0, float(wounds.get(part, 0.0)) + amt * 2.5)
	changed.emit()
	return amt

func wound(part: String) -> float:
	return float(wounds.get(part, 0.0))

func hurt() -> bool:
	return not wounds.is_empty()

func _ease(part: String, by: float) -> void:
	var left := wound(part) - by
	if left <= 0.0:
		wounds.erase(part)
	else:
		wounds[part] = left

func heal(item_id: String) -> void:
	if item_id == "medkit":
		wounds.clear()
	elif item_id == "bandage":
		var worst := ""
		for part in wounds:
			if worst == "" or wound(part) > wound(worst):
				worst = part
		if worst != "":
			_ease(worst, 60.0)
	else:
		for part in wounds.keys():
			_ease(part, 15.0)
	changed.emit()

# Small cuts close on their own once nothing is hitting you.
func tick(delta: float) -> void:
	for part in wounds.keys():
		_ease(part, delta * 1.2)

func halve() -> void:
	for part in wounds.keys():
		wounds[part] = wound(part) * 0.5
	changed.emit()

func to_dict() -> Dictionary:
	return {"worn": worn.duplicate(), "wounds": wounds.duplicate()}

func load_dict(d: Variant, inv: SurvivalInventory) -> void:
	worn = {"head": "", "body": ""}
	wounds = {}
	if d is Dictionary:
		var defs := SurvivalInventory.get_item_defs()
		for slot in worn:
			var id := str((d as Dictionary).get("worn", {}).get(slot, ""))
			if str(defs.get(id, {}).get("slot", "")) == slot and inv.has(id):
				worn[slot] = id
		for part in (d as Dictionary).get("wounds", {}):
			if PARTS.has(str(part)):
				wounds[str(part)] = clampf(float(d["wounds"][part]), 0.0, 100.0)
	changed.emit()
