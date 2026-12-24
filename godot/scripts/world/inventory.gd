# Inventory V1.0.0
# By Jv Perm
# 03-19-2000
extends RefCounted
class_name Inventory

signal changed
# A view over SurvivalInventory: building, harvesting, the trader and the
# crafting panel all spend and earn from the same store.
var store: SurvivalInventory
var items: Dictionary:
	get: return store.items
	set(v): store.items = v

func _init(s: SurvivalInventory = null) -> void:
	store = s if s != null else SurvivalInventory.new()
	store.changed.connect(_on_store_changed)

func _on_store_changed() -> void:
	changed.emit()

func count(id: String) -> int:
	return int(items.get(id, 0))

func has(id: String, n: int = 1) -> bool:
	return count(id) >= n

func add(id: String, n: int = 1) -> void:
	store.add(id, n)

func remove(id: String, n: int = 1) -> bool:
	return store.remove(id, n)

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
