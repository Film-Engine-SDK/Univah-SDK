#version 450 core

// --------- rReligionVFX ----------
// Beating heart. One short squeeze, then a longer rest.
// Copyright The Stephanie Michaels Software Company™
// Colors are squared by the lighting pass, so keep them up around 0.6 to 0.95
// or the muscle turns black.

in vec3 fragPos;
in vec3 fragNormal;
in vec4 fragColor;
in vec2 fragUV;
in vec3 proxyLocalPos;
in vec3 cameraPos;
in vec3 rayOrigin;
in vec3 rayDirection;

out vec4 FragColor;

uniform mat4 model_matrix;
uniform mat4 view_matrix;
uniform mat4 projection_matrix;
uniform float creatureTime;

// Ray enter and exit for the round volume the heart is drawn inside.
vec2 sphIntersect(in vec3 ro, in vec3 rd, float ra)
{
    float b = dot(ro, rd);
    float c = dot(ro, ro) - ra * ra;
    float h = b * b - c;
    if (h < 0.0) return vec2(-1.0);
    h = sqrt(h);
    return vec2(-b - h, -b + h);
}

// Soft blend. k is the width: 0.02 crisp, 0.10 fleshy, 0.25 very soft.
float sminf(float a, float b, float k)
{
    float h = max(k - abs(a - b), 0.0) / k;
    return min(a, b) - h * h * k * 0.25;
}

// Soft cut. Used for the grooves.
float smaxf(float a, float b, float k)
{
    return -sminf(-a, -b, k);
}

vec2 rot(vec2 p, float a)
{
    float co = cos(a);
    float si = sin(a);
    return mat2(co, -si, si, co) * p;
}

// A tube from point a to point b. r is the radius.
float sdCapsule(vec3 p, vec3 a, vec3 b, float r)
{
    vec3 pa = p - a;
    vec3 ba = b - a;
    float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
    return length(pa - ba * h) - r;
}

// vSys is the ventricular squeeze, aSys is the smaller atrial one before it.
// bpm: 0.7 slow, 1.05 resting, 1.8 exercise.
void heartbeat(float time, out float vSys, out float aSys)
{
    float bpm = 1.05;
    float cycle = fract(time * bpm);
    vSys = smoothstep(0.02, 0.08, cycle) * (1.0 - smoothstep(0.26, 0.46, cycle));
    aSys = smoothstep(0.78, 0.88, cycle) * (1.0 - smoothstep(0.94, 1.0, cycle));
}

// The organ. Distance in x, muscle color in yzw.
vec4 map(in vec3 p, float time)
{
    float vSys, aSys;
    heartbeat(time, vSys, aSys);

    // Lean. 0.0 is upright. 0.35 is a strong anatomical tilt.
    p.xz = rot(p.xz, 0.18);
    p.yz = rot(p.yz, -0.22);

    // The apex wrings during the squeeze. 0.0 off, 0.45 natural, 0.8 dramatic.
    p.xz = rot(p.xz, vSys * 0.45 * smoothstep(0.35, -0.75, p.y));
    // The apex lifts as the muscle shortens. 0.0 off, 0.07 natural, 0.14 strong.
    p.y += 0.07 * vSys * smoothstep(0.20, -0.70, p.y);

    // How much each part shrinks on its beat. 0.03 subtle, 0.07 natural, 0.12 hard.
    float vS = 1.0 - 0.07 * vSys;
    float aS = 1.0 - 0.05 * aSys;
    vec3 pv = p / vS;
    vec3 pa = p / aS;

    // Left ventricle. Thick wall, forms the apex. The vec3 squishes it.
    vec3 lvP = (pv - vec3(-0.08, -0.14, 0.02)) * vec3(0.80, 0.66, 0.90);
    float lv = (length(lvP) - 0.50) * vS;

    // Right ventricle. Thinner, sits on the front. 1.45 in Z keeps it flat.
    vec3 rvP = (pv - vec3(0.28, -0.02, 0.18)) * vec3(1.15, 0.80, 1.50);
    float rv = (length(rvP) - 0.32) * vS;

    // Atria. Smaller chambers on top, slightly behind the ventricles.
    float la = (length((pa - vec3(-0.22, 0.42, -0.12)) * vec3(1.05, 0.82, 1.15)) - 0.24) * aS;
    float ra = (length((pa - vec3(0.32, 0.38, 0.02)) * vec3(0.92, 0.88, 1.00)) - 0.27) * aS;

    // Auricles, the little ears on the atria. 0.10 is their size. Try 0.06 to 0.14.
    float lau = length((p - vec3(-0.42, 0.30, 0.08)) * vec3(1.30, 0.75, 1.10)) - 0.10;
    float rau = length((p - vec3(0.52, 0.22, 0.16)) * vec3(0.95, 1.55, 1.15)) - 0.09;

    float d = sminf(lv, rv, 0.10);
    d = sminf(d, la, 0.09);
    d = sminf(d, ra, 0.09);
    d = sminf(d, lau, 0.05);
    d = sminf(d, rau, 0.05);

    // Aorta, its arch, the pulmonary trunk, and the superior vena cava.
    // Last number on each line is the vessel radius. 0.06 thin, 0.10 normal.
    float aorta = sdCapsule(p, vec3(-0.02, 0.34, -0.02), vec3(0.04, 0.74, -0.08), 0.095);
    float arch  = sdCapsule(p, vec3(0.04, 0.74, -0.08), vec3(-0.30, 0.80, -0.18), 0.072);
    float pulm  = sdCapsule(p, vec3(0.10, 0.32, 0.14), vec3(-0.02, 0.70, 0.24), 0.080);
    float svc   = sdCapsule(p, vec3(0.34, 0.50, 0.00), vec3(0.28, 0.95, -0.02), 0.060);
    d = sminf(d, aorta, 0.06);
    d = sminf(d, arch, 0.045);
    d = sminf(d, pulm, 0.05);
    d = sminf(d, svc, 0.04);

    // Groove between atria and ventricles. 0.40 is the ring size, 0.045 is the cut depth.
    vec3 g = p - vec3(0.02, 0.20, 0.0);
    float sulcus = length(vec2(length(g.xz) - 0.40, g.y)) - 0.045;
    d = smaxf(d, -sulcus, 0.02);

    // Front groove down to the apex. 0.035 is how deep it bites.
    float iv = sdCapsule(p, vec3(0.02, 0.16, 0.38), vec3(-0.08, -0.62, 0.14), 0.035);
    d = smaxf(d, -iv, 0.018);

    // Coronary arteries on the surface. 0.018 is their thickness. Try 0.012 to 0.028.
    float lad = sdCapsule(p, vec3(0.00, 0.18, 0.42), vec3(-0.12, -0.50, 0.20), 0.018);
    float cx  = sdCapsule(p, vec3(-0.04, 0.24, 0.30), vec3(-0.42, 0.16, 0.02), 0.015);
    float rca = sdCapsule(p, vec3(0.22, 0.26, 0.34), vec3(0.48, 0.02, 0.08), 0.015);
    float coronaries = min(lad, min(cx, rca));
    d = sminf(d, coronaries, 0.025);

    vec3 myo   = vec3(0.82, 0.20, 0.18); // left wall
    vec3 rvCol = vec3(0.70, 0.18, 0.20); // right wall, a little duller
    vec3 atr   = vec3(0.64, 0.24, 0.28); // atria
    vec3 fat   = vec3(0.96, 0.80, 0.50); // fat in the grooves
    vec3 art   = vec3(0.94, 0.36, 0.30); // arteries
    vec3 vein  = vec3(0.48, 0.18, 0.32); // vena cava

    vec3 col = mix(myo, rvCol, smoothstep(0.04, -0.06, rv - lv));
    col = mix(col, atr, smoothstep(0.05, -0.08, min(la, ra) - min(lv, rv)));
    col = mix(col, fat, smoothstep(0.05, 0.0, abs(sulcus)) * 0.9);
    col = mix(col, art, smoothstep(0.035, -0.01, min(aorta, min(arch, pulm))));
    col = mix(col, vein, smoothstep(0.03, -0.01, svc));
    col = mix(col, vec3(0.98, 0.24, 0.20), smoothstep(0.02, -0.008, coronaries));
    col *= 1.0 + 0.16 * vSys; // brightens on the squeeze. 0.0 off, 0.16 natural, 0.4 flashy.

    return vec4(d, col);
}

// Surface direction for the light. 0.001 is the sample spacing. Leave it.
vec3 calcNormal(in vec3 pos, float dis, in float time)
{
    const vec2 e = vec2(0.001, 0.0);
    return normalize(vec3(map(pos + e.xyy, time).x,
                          map(pos + e.yxy, time).x,
                          map(pos + e.yyx, time).x) - dis);
}

// Soft shade in the grooves. 5 taps. 8 is smoother and heavier. Do not go past 8.
float calcAO(in vec3 pos, in vec3 nor, in float time)
{
    float occ = 0.0;
    for (int i = 0; i < 5; i++)
    {
        float h = 0.02 + 0.35 * float(i) / 4.0;
        vec3 w = normalize(nor + normalize(sin(float(i) + vec3(0.0, 2.0, 4.0))));
        float dd = map(pos + h * w, time).x;
        occ += h - dd;
    }
    return clamp(1.0 - 0.90 * occ, 0.0, 1.0); // 0.90 is shade strength. 0.4 faint, 1.0 deep.
}

// Red cells. A loose field drifting past the organ.
vec4 mapCells(in vec3 pos, in float time)
{
    pos.y += time * 0.05;          // drift speed. 0.0 frozen, 0.05 calm, 0.12 fast.
    const float rep = 1.15;        // spacing. 0.7 dense, 1.15 normal, 1.8 sparse.
    vec3 ip = floor(pos / rep);
    vec3 fp = fract(pos / rep);

    vec4 dr = vec4(1e20);
    for (int i = 0; i < 2; i++)
    for (int j = 0; j < 2; j++)
    for (int k = 0; k < 2; k++)
    {
        vec3 id = ip + vec3(float(i), float(j), float(k));
        vec3 ra = fract(sin(dot(id, vec3(1.0, 123.0, 1231.0))) * vec3(338.545, 278.146, 191.123));
        vec3 r = vec3(float(i), float(j), float(k)) - fp + 0.12 * sin(time * 0.7 + ra * 6.283185);
        float dd = dot(r, r);
        if (dd < dr.x) dr = vec4(dd, r);
    }
    return vec4(sqrt(dr.x) * rep - 0.022, dr.yzw); // 0.022 is cell size. 0.012 small, 0.04 large.
}

vec4 raycastCells(in vec3 ro, in vec3 rd, in float px, in float tmax, in float time)
{
    float t = 0.0;
    vec3 res = vec3(0.0);
    for (int i = 0; i < 256; i++) // search length. Lower finds fewer cells and runs faster.
    {
        vec3 pos = ro + t * rd;
        vec4 h = mapCells(pos, time);
        res = h.yzw;
        if (h.x < 0.0005 * px * t || t > tmax) break;
        t += h.x;
    }
    return (t < tmax) ? vec4(t, res) : vec4(-1.0);
}

float clipDepth(vec3 localPos)
{
    vec4 worldPos = model_matrix * vec4(localPos, 1.0);
    vec4 clipPos = projection_matrix * view_matrix * worldPos;
    return (clipPos.z / clipPos.w + 1.0) * 0.5;
}

void main()
{
    float time = mod(creatureTime, 48.0); // loop length in seconds. Try 12.0 to 48.0.

    vec3 rdWorld = normalize(fragPos - cameraPos);
    mat4 invModel = inverse(model_matrix);
    vec3 ro = (invModel * vec4(cameraPos, 1.0)).xyz;
    vec3 rd = (invModel * vec4(rdWorld, 0.0)).xyz;
    rd = normalize(rd);

    vec4 sum = vec4(0.0);
    float ft = -1.0;
    float hitT = -1.0;

    // Bubble the heart lives in. Keep this equal to bubbleRadius in createSeaCreature().
    vec2 b = sphIntersect(ro, rd, 1.2);
    if (b.y > 0.0)
    {
        float tmax = b.y;
        float t = max(0.0, b.x);
        for (int i = 0; i < 192 && t < tmax; i++) // step budget. 96 faster, 192 normal. Do not raise this.
        {
            vec4 res = map(ro + t * rd, time);
            float dis = res.x;
            // Outside step, then the thinnest inside slice. Lower than 0.008 gets very slow.
            float dt = (dis > 0.0) ? dis * 0.8 + 0.001 : max(-dis + 0.002, 0.010);

            if (dis < 0.0)
            {
                if (ft < 0.0) {
                    ft = t;
                    hitT = t;
                }

                vec3 pos = ro + t * rd;
                vec3 nor = calcNormal(pos, res.x, time);
                float occ = calcAO(pos, nor, time);

                // 40 is a solid organ. 22 is gel. 8 is glass.
                vec4 tmp = vec4(res.yzw * res.yzw, min(40.0 * dt, 1.0));

                float ll = 16.0 * exp2(-1.6 * t); // light strength. 8 dim, 16 natural, 30 bright.
                tmp.rgb *= (0.55 + 0.45 * dot(nor, -rd)) * ll * 3.0 / (1.0 + ll);

                // Wet surface. 4.0 is the tightness: 2.0 soft, 4.0 tissue, 8.0 plastic.
                float fre = clamp(1.0 + dot(nor, rd), 0.0, 1.0);
                tmp.rgb += pow(fre, 4.0) * vec3(0.90, 0.30, 0.26) * 0.40;

                // Shadow tint, then overall brightness. 1.35 natural. Try 1.0 to 1.8.
                tmp.rgb *= 1.35 * mix(tmp.rgb * 0.05 + vec3(0.22, 0.02, 0.03), vec3(1.0), occ * 1.25);

                tmp.rgb *= tmp.a;
                sum += tmp * (1.0 - sum.a);
                if (sum.a > 0.985) break;
            }
            t += dt;
        }
    }

    sum = clamp(sum, 0.0, 1.0);

    float cellFar = (ft > 0.0) ? ft : 10.0; // how far cells search when the heart is missed. Try 6.0 to 12.0.
    vec4 cells = raycastCells(ro, rd, 2.0 / 2.5, cellFar, time);

    vec3 prem = sum.rgb;
    float a = sum.a;
    if (cells.x > 0.0)
    {
        float fre = clamp(dot(normalize(cells.yzw), rd), 0.0, 1.0);
        float k = fre * 0.28;                 // cell strength. 0.0 hides them, 0.28 normal, 0.6 crowds the heart.
        vec3 cellColor = vec3(0.70, 0.04, 0.05); // cell color. Each channel is 0.0 to 1.0.
        prem = prem * (1.0 - k) + cellColor * k;
        a = a + k - a * k;
        if (hitT < 0.0)
            hitT = cells.x;
    }

    if (a < 0.004 || hitT < 0.0)
        discard;

    vec3 straight = max(prem / a, vec3(0.0));
    straight = pow(straight, vec3(0.62, 0.50, 0.48)); // color curve. Lower is brighter. 0.8, 0.8, 0.8 is flatter.

    FragColor = vec4(straight * a, a);
    gl_FragDepth = clipDepth(ro + rd * hitT);
}
