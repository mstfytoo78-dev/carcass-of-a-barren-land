shader_type spatial;
render_mode blend_mix, depth_draw_opaque, cull_disabled;

uniform sampler2D detail : filter_linear_mipmap, repeat_enable;
// Red channel: how deep the ground lies under the surface, 0..1 over 7 m.
uniform sampler2D depth_map : filter_linear, repeat_disable;
uniform vec3 sky_tint : source_color = vec3(0.55, 0.70, 0.88);

varying vec3 wpos;

void vertex() {
	wpos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}

float waves(vec2 p) {
	return texture(detail, p * 0.045 + TIME * vec2(0.011, 0.008)).r
		+ texture(detail, p * 0.11 - TIME * vec2(0.017, 0.012)).r * 0.6;
}

void fragment() {
	float d = texture(depth_map, wpos.xz / 1000.0 + 0.5).r;
	vec2 p = wpos.xz;
	float h = waves(p);
	float hx = waves(p + vec2(0.35, 0.0)) - h;
	float hz = waves(p + vec2(0.0, 0.35)) - h;
	vec3 n = normalize(vec3(-hx * 2.2, 1.0, -hz * 2.2));
	if (!FRONT_FACING) {
		n = -n;
	}
	NORMAL = normalize((VIEW_MATRIX * vec4(n, 0.0)).xyz);
	float fres = pow(1.0 - clamp(dot(NORMAL, VIEW), 0.0, 1.0), 4.0);
	vec3 col = mix(vec3(0.035, 0.22, 0.22), vec3(0.004, 0.045, 0.11), smoothstep(0.02, 0.75, d));
	col *= 0.8 + 0.35 * h;
	float foam = (1.0 - smoothstep(0.0, 0.11, d)) * smoothstep(0.75, 1.15, h + 0.18 * sin(TIME * 1.6 - d * 90.0));
	ALBEDO = mix(col, vec3(0.75, 0.82, 0.85), foam);
	EMISSION = sky_tint * fres * 0.55;
	ROUGHNESS = 0.12;
	SPECULAR = 0.6;
	ALPHA = clamp(mix(0.50, 0.93, smoothstep(0.0, 0.55, d)) + fres * 0.3 + foam, 0.0, 0.97);
}
