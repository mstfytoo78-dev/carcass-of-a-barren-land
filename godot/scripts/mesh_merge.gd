# MeshMerge V1.0.0
# By Jv Perm
# 03-19-2000
extends RefCounted
class_name MeshMerge

# Joins the static parts under each pivot into one mesh per material, so a body
# or a gun costs a handful of draw calls instead of one per box. Pivots stay as
# they are, and materials stay shared, so animation and recolouring still work.
static func merge(root: Node3D, skip: Array = []) -> void:
	var groups := {}
	_collect(root, skip, groups)
	for key in groups:
		var grp: Dictionary = groups[key]
		var parts: Array = grp["parts"]
		if parts.size() < 2:
			continue
		var st := SurfaceTool.new()
		for p in parts:
			st.append_from(p.mesh, 0, p.transform)
		var mi := MeshInstance3D.new()
		mi.mesh = st.commit()
		mi.material_override = grp["mat"]
		mi.cast_shadow = grp["shadow"]
		var parent: Node3D = grp["parent"]
		parent.add_child(mi)
		for p in parts:
			parent.remove_child(p)
			p.free()

static func _collect(node: Node, skip: Array, groups: Dictionary) -> void:
	for c in node.get_children():
		if c in skip:
			continue
		var mi := c as MeshInstance3D
		if mi != null and mi.get_child_count() == 0 and mi.material_override != null and mi.visible and mi.mesh is PrimitiveMesh:
			var key := [node.get_instance_id(), mi.material_override.get_instance_id(), mi.cast_shadow]
			if not groups.has(key):
				groups[key] = {"parent": node, "mat": mi.material_override, "shadow": mi.cast_shadow, "parts": []}
			groups[key]["parts"].append(mi)
		else:
			_collect(c, skip, groups)
