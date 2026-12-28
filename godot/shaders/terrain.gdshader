shader_type spatial;
render_mode specular_disabled;

uniform sampler2D detail : filter_linear_mipmap_anisotropic, repeat_enable;

varying vec3 wpos;

void vertex() {
	wpos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}

void fragment() {
	float big = texture(detail, wpos.xz * 0.011).r;
	float mid = texture(detail, wpos.xz * 0.075).r;
	float fine = texture(detail, wpos.xz * 0.47).g;
	float grain = texture(detail, wpos.xz * 1.9).g;
	// Vertex colours are authored in sRGB; reading them as linear bleaches the
	// ground into one smooth pale sheet.
	vec3 base = pow(COLOR.rgb, vec3(1.55));
	float k = 0.34 + big * 0.35 + mid * 0.45 + fine * 0.40 + grain * 0.22;
	float tuft = smoothstep(0.60, 0.74, fine) * smoothstep(0.45, 0.65, mid);
	float lum = dot(base, vec3(0.3, 0.59, 0.11));
	ALBEDO = base * k * (1.0 - tuft * 0.28 * (1.0 - smoothstep(0.35, 0.6, lum)));
	ROUGHNESS = 1.0;
}
