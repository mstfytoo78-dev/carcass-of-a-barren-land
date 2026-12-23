# Inventory V1.0.0
# By Jv Perm
# 03-19-2000
extends RefCounted
class_name Inventory

signal changed
var items := {"hands": 1}

func count(id: String) -> int:
	return int(items.get(id, 0))

func has(id: String, n: int = 1) -> bool:
	return count(id) >= n

func add(id: String, n: int = 1) -> void:
	items[id] = count(id) + n
	changed.emit()

func remove(id: String, n: int = 1) -> bool:
	if not has(id, n):
		return false
	items[id] = count(id) - n
	if int(items[id]) <= 0:
		items.erase(id)
	changed.emit()
	return true

func can_afford(cost: Dictionary) -> bool:
	for k in cost:
		if not has(str(k), int(cost[k])):
			return false
	return true

func pay(cost: Dictionary) -> bool:
	if not can_afford(cost):
		return false
	for k in cost:
		remove(str(k), int(cost[k]))
	return true

func to_dict() -> Dictionary:
	return items.duplicate()

func load_dict(d: Variant) -> void:
	items = {"hands": 1}
	if d is Dictionary:
		for k in d:
			items[str(k)] = int(d[k])
	changed.emit()
