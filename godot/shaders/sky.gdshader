shader_type sky;

uniform vec3 top_color : source_color;
uniform vec3 horizon_color : source_color;
uniform vec3 ground_horizon : source_color;
uniform vec3 ground_bottom : source_color;
uniform vec3 sun_dir = vec3(0.0, 1.0, 0.0);
uniform vec3 sun_color : source_color = vec3(1.0, 0.93, 0.70);
uniform vec3 moon_dir = vec3(0.0, -1.0, 0.0);
uniform vec3 moon_color : source_color = vec3(0.83, 0.86, 0.92);
uniform float night = 0.0;
uniform float moon_scale = 1.0;

const float SUN_R = 0.040;
const float MOON_R = 0.036;

float hash(vec3 p) {
	p = fract(p * 0.3183099 + vec3(0.11, 0.17, 0.23));
	p *= 17.0;
	return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

float noise2(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	float a = hash(vec3(i, 1.0));
	float b = hash(vec3(i + vec2(1.0, 0.0), 1.0));
	float c = hash(vec3(i + vec2(0.0, 1.0), 1.0));
	float d = hash(vec3(i + vec2(1.0, 1.0), 1.0));
	return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float crater(vec2 uv, vec2 at, float r) {
	float d = length(uv - at) / r;
	return (1.0 - smoothstep(0.75, 1.0, d)) * 0.20 - (smoothstep(0.8, 1.0, d) - smoothstep(1.0, 1.3, d)) * 0.12;
}

void sky() {
	vec3 dir = normalize(EYEDIR);
	float h = dir.y;
	vec3 col = h > 0.0
		? mix(horizon_color, top_color, pow(clamp(h, 0.0, 1.0), 0.45))
		: mix(ground_horizon, ground_bottom, clamp(-h * 4.0, 0.0, 1.0));

	if (!AT_CUBEMAP_PASS && h > -0.03) {
		float above = smoothstep(-0.03, 0.01, h);

		if (night > 0.0 && h > 0.0) {
			vec3 cell = floor(dir * 150.0);
			float s = hash(cell);
			if (s > 0.994) {
				float d = length(fract(dir * 150.0) - 0.5);
				col += vec3(0.9, 0.93, 1.0) * (1.0 - smoothstep(0.12, 0.38, d)) * night * smoothstep(0.02, 0.25, h) * (0.35 + 0.65 * hash(cell + 7.0));
			}
		}

		float sa = acos(clamp(dot(dir, sun_dir), -1.0, 1.0));
		if (sun_dir.y > -0.08) {
			float disc = 1.0 - smoothstep(SUN_R * 0.85, SUN_R, sa);
			col += sun_color * (exp(-sa * 9.0) * 0.45 + exp(-sa * 2.5) * 0.10) * above;
			col = mix(col, sun_color * 2.2, disc * above);
		}

		if (night > 0.0 && moon_dir.y > -0.08) {
			float moon_r = MOON_R * moon_scale;
			float ma = acos(clamp(dot(dir, moon_dir), -1.0, 1.0));
			col += moon_color * exp(-ma * 16.0 / moon_scale) * 0.14 * moon_scale * night * above;
			if (ma < moon_r) {
				vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), moon_dir));
				vec3 up = cross(moon_dir, right);
				vec2 uv = vec2(dot(dir, right), dot(dir, up)) / moon_r;
				float r = length(uv);
				float z = sqrt(max(0.0, 1.0 - r * r));
				float shade = 0.72 + 0.28 * z;
				float maria = smoothstep(0.42, 0.72, noise2(uv * 2.3 + 4.0));
				shade -= maria * 0.28;
				shade -= (noise2(uv * 9.0) - 0.5) * 0.16;
				shade -= crater(uv, vec2(-0.30, 0.38), 0.22);
				shade -= crater(uv, vec2(0.36, -0.12), 0.17);
				shade -= crater(uv, vec2(-0.08, -0.52), 0.14);
				shade -= crater(uv, vec2(0.18, 0.46), 0.09);
				shade *= mix(0.55, 1.0, smoothstep(-0.35, 0.25, dot(vec3(uv, z), normalize(vec3(0.75, 0.25, 0.6)))));
				float edge = 1.0 - smoothstep(0.93, 1.0, r);
				col = mix(col, moon_color * shade, edge * night * above);
			}
		}
	}
	COLOR = col;
}
