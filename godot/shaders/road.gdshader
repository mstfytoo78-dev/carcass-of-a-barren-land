shader_type spatial;
render_mode specular_disabled;

uniform sampler2D detail : filter_linear_mipmap_anisotropic, repeat_enable;

varying vec3 wpos;

void vertex() {
	wpos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}

// UV.x runs across the road (0..1), UV.y is the distance along it in metres.
float band(float x, float centre, float half_w) {
	float aa = fwidth(x) * 0.8 + 0.0005;
	return 1.0 - smoothstep(half_w - aa, half_w + aa, abs(x - centre));
}

void fragment() {
	float grain = texture(detail, wpos.xz * 0.9).g;
	float patch_n = texture(detail, wpos.xz * 0.06).r;
	vec3 asphalt = vec3(0.115, 0.110, 0.112) * (0.55 + grain * 0.6 + patch_n * 0.5);
	float wear = 0.65 + 0.55 * patch_n;
	float along = mod(UV.y, 7.0);
	float dash = band(UV.x, 0.5, 0.016) * step(along, 4.2);
	float edge = band(UV.x, 0.045, 0.011) + band(UV.x, 0.955, 0.011);
	vec3 col = mix(asphalt, vec3(0.95, 0.62, 0.02) * wear, dash);
	col = mix(col, vec3(0.62, 0.62, 0.58) * wear, clamp(edge, 0.0, 1.0));
	ALBEDO = col;
	EMISSION = vec3(0.95, 0.62, 0.02) * dash * 0.06;
	ROUGHNESS = 1.0;
}
