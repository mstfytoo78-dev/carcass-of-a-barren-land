shader_type spatial;
render_mode specular_disabled;

uniform sampler2D detail : filter_linear_mipmap_anisotropic, repeat_enable;
uniform vec3 sand_light : source_color = vec3(0.800, 0.695, 0.490);
uniform vec3 sand_dark : source_color = vec3(0.690, 0.570, 0.375);

varying vec3 wpos;

void vertex() {
	wpos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}

float hash(vec2 p) {
	return fract(sin(dot(mod(p, 289.0), vec2(127.1, 311.7))) * 43758.5453);
}

float vnoise(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
		mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}

// Wind ripples: sine bands bent by two octaves of noise.
float ripple(vec2 p) {
	float warp = vnoise(p * 0.11) * 9.0 + vnoise(p * 0.37) * 2.2;
	float r = sin((p.x * 0.86 + p.y * 0.52) * 4.2 + warp) * 0.5 + 0.5;
	return r * r * (0.55 + vnoise(p * 0.05) * 0.45);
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
	float sandy = clamp(UV.x, 0.0, 1.0);
	float tuft = smoothstep(0.60, 0.74, fine) * smoothstep(0.45, 0.65, mid) * (1.0 - sandy);
	float lum = dot(base, vec3(0.3, 0.59, 0.11));
	vec3 ground = base * k * (1.0 - tuft * 0.28 * (1.0 - smoothstep(0.35, 0.6, lum)));
	if (sandy > 0.001) {
		float drift = vnoise(wpos.xz * 0.021) * 0.65 + vnoise(wpos.xz * 0.083) * 0.35;
		vec3 sand = mix(sand_dark, sand_light, smoothstep(0.2, 0.8, drift));
		float near = 1.0 - smoothstep(22.0, 70.0, length(VERTEX));
		float h = ripple(wpos.xz);
		sand *= 0.93 + h * 0.12 * near + (grain - 0.5) * 0.22 + (fine - 0.5) * 0.10;
		ground = mix(ground, sand, sandy);
		float e = 0.06;
		vec2 slope = vec2(ripple(wpos.xz + vec2(e, 0.0)) - h, ripple(wpos.xz + vec2(0.0, e)) - h) / e;
		vec3 bend = vec3(-slope.x, 0.0, -slope.y) * 0.11 * sandy * near;
		NORMAL = normalize(NORMAL + (VIEW_MATRIX * vec4(bend, 0.0)).xyz);
	}
	ALBEDO = ground;
	ROUGHNESS = 1.0;
}
