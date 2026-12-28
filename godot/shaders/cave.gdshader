shader_type spatial;
render_mode unshaded;

uniform sampler2D detail : filter_linear_mipmap_anisotropic, repeat_enable;
uniform vec3 lamp_pos = vec3(0.0);

varying vec3 wpos;
varying vec3 wnrm;

void vertex() {
	wpos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	wnrm = NORMAL;
}

// UV/UV2 carry the torch and crystal light painted in at build time.
void fragment() {
	float g = texture(detail, (wpos.xz + wpos.yy * 0.7) * 0.09).r;
	float g2 = texture(detail, vec2(wpos.x + wpos.y, wpos.z - wpos.y) * 0.33).g;
	vec3 rock = pow(COLOR.rgb, vec3(1.6));
	if (UV2.y > 0.5) {
		// Flames flicker; daylight and crystals hold steady.
		float wob = COLOR.r > COLOR.b ? 0.25 * sin(TIME * 9.0 + wpos.x * 3.1 + wpos.z * 2.3 + wpos.y * 7.0) : 0.0;
		ALBEDO = pow(COLOR.rgb, vec3(1.6)) * (1.35 + wob);
	} else {
		vec3 baked = vec3(UV.x, UV.y, UV2.x);
		vec3 to = lamp_pos - wpos;
		float d = length(to);
		float lamp = pow(clamp(1.0 - d / 24.0, 0.0, 1.0), 1.6) * (0.35 + 0.65 * clamp(dot(wnrm, to / max(d, 0.01)), 0.0, 1.0));
		float flick = 0.93 + 0.07 * sin(TIME * 11.0 + wpos.x * 0.7 + wpos.z * 0.9);
		ALBEDO = rock * (baked * flick + vec3(1.0, 0.80, 0.55) * lamp * 1.5) * (0.45 + g * 0.8 + g2 * 0.55);
	}
}
