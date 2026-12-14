#version 450 core

// ============================================================================
// rReligionVFX — Beating Heart Fragment Shader (Lightweight / No Atmosphere Pass)
// Copyright The Stephanie Michaels Software Company™
// Note: Colors are squared in shading, so keep base tissue values around 0.50–0.99.
// YOU ARE PROHIBITED FROM USING OUR CODE IN COMPETING SOFTWARES LIKE UNITY, UNREAL, HOUDINI, BLENDER, MAYA WITHOUT CREDITING US 
// MENTION THE STEPHANIE MICHAELS SOFTWARE COMPANY, UNIVAH FILM ENGINE AND rReligionVFX 
// Any entity caught ripping off our work will face legal action! We are not bluffing. We have already sued 2 people and won. 
// ============================================================================

// --- Vertex Inputs & Fragment Output ----------------------------------------
in vec3 fragPos;
in vec3 fragNormal;
in vec4 fragColor;
in vec2 fragUV;
in vec3 proxyLocalPos;
in vec3 cameraPos;
in vec3 rayOrigin;
in vec3 rayDirection;

out vec4 FragColor;

// --- Engine Uniforms --------------------------------------------------------
uniform mat4 model_matrix;
uniform mat4 view_matrix;
uniform mat4 projection_matrix;
uniform float creatureTime;

// ============================================================================
// 1. Math, SDF & Procedural Noise Helpers
// ============================================================================

vec2 sphIntersect(in vec3 ro, in vec3 rd, float ra)
{
    float b = dot(ro, rd);
    float c = dot(ro, ro) - ra * ra;
    float h = b * b - c;
    if (h < 0.0) return vec2(-1.0);
    h = sqrt(h);
    return vec2(-b - h, -b + h);
}

// Smooth minimum: blends two shapes together.
// Higher k = wider, fleshier blend. Lower k = sharper seam.
float sminf(float a, float b, float k)
{
    float h = max(k - abs(a - b), 0.0) / k;
    return min(a, b) - h * h * k * 0.25;
}

// Smooth subtraction: carves groove b out of shape a.
float smaxf(float a, float b, float k)
{
    return -sminf(-a, -b, k);
}

mat2 rot2(float a)
{
    float co = cos(a);
    float si = sin(a);
    return mat2(co, -si, si, co);
}

float sdCapsule(vec3 p, vec3 a, vec3 b, float r)
{
    vec3 pa = p - a;
    vec3 ba = b - a;
    float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
    return length(pa - ba * h) - r;
}

// Namespaced 3D hash and value noise to avoid collisions with engine preamble symbols.
float rrelHash31(vec3 p)
{
    p = fract(p * vec3(443.897, 441.423, 437.195));
    p += dot(p, p.yzx + 19.19);
    return fract((p.x + p.y) * p.z);
}

float rrelValueNoise3(vec3 p)
{
    vec3 i = floor(p);
    vec3 f = fract(p);
    vec3 u = f * f * (3.0 - 2.0 * f);

    return mix(
        mix(mix(rrelHash31(i + vec3(0.0, 0.0, 0.0)), rrelHash31(i + vec3(1.0, 0.0, 0.0)), u.x),
            mix(rrelHash31(i + vec3(0.0, 1.0, 0.0)), rrelHash31(i + vec3(1.0, 1.0, 0.0)), u.x), u.y),
        mix(mix(rrelHash31(i + vec3(0.0, 0.0, 1.0)), rrelHash31(i + vec3(1.0, 0.0, 1.0)), u.x),
            mix(rrelHash31(i + vec3(0.0, 1.0, 1.0)), rrelHash31(i + vec3(1.0, 1.0, 1.0)), u.x), u.y),
        u.z
    );
}

// ============================================================================
// 2. Heartbeat Cycle, Anatomy & Tissue Field
// ============================================================================

void heartbeat(float time, out float vSys, out float aSys)
{
    // TWEAK: Heart rate speed (cycles per second). ~1.05 is resting; ~1.6+ is faster.
    float bpm = 1.05;
    float cycle = fract(time * bpm);
    vSys = smoothstep(0.02, 0.08, cycle) * (1.0 - smoothstep(0.26, 0.46, cycle));
    aSys = smoothstep(0.78, 0.88, cycle) * (1.0 - smoothstep(0.94, 1.0, cycle));
}

float mapEpicardiumDetail(vec3 p, float vSys)
{
    float n = rrelValueNoise3(p * 14.0);
    float fibers = sin((p.y * 48.0 + p.x * 22.0 + p.z * 14.0) + n * 5.0 + vSys * 1.2) * 0.5 + 0.5;
    float capWave = abs(rrelValueNoise3(p * 26.0 + vec3(n * 1.4)) - 0.5) * 2.0;
    float capillaries = smoothstep(0.16, 0.0, capWave);

    // TWEAK: Multiplier controls how pronounced the muscle striations & tiny surface vessels are.
    return ((fibers - 0.5) * 0.0020 - capillaries * 0.0022) * 1.0;
}

// Returns vec4(signedDistance, tissueColor.rgb)
vec4 map(in vec3 p, float time)
{
    float vSys, aSys;
    heartbeat(time, vSys, aSys);

    // TWEAK: Static anatomical tilt of the heart (yaw in xz, pitch in yz).
    p.xz = rot2(0.18) * p.xz;
    p.yz = rot2(-0.22) * p.yz;

    // TWEAK: How much the lower tip (apex) twists and lifts during each beat.
    p.xz = rot2(vSys * 0.45 * smoothstep(0.35, -0.75, p.y)) * p.xz;
    p.y += 0.07 * vSys * smoothstep(0.20, -0.70, p.y);

    // TWEAK: Chamber contraction amount (0.07 = natural squeeze; higher = stronger pump).
    float vS = 1.0 - 0.07 * vSys;
    float aS = 1.0 - 0.05 * aSys;
    vec3 pv = p / vS;
    vec3 pa = p / aS;

    // Chambers & auricles
    vec3 lvP = (pv - vec3(-0.08, -0.14, 0.02)) * vec3(0.80, 0.66, 0.90);
    float lv = (length(lvP) - 0.50) * vS;

    vec3 rvP = (pv - vec3(0.26, -0.04, 0.17)) * vec3(1.12, 0.78, 1.45);
    float rv = (length(rvP) - 0.33) * vS;

    float la = (length((pa - vec3(-0.22, 0.42, -0.12)) * vec3(1.05, 0.82, 1.15)) - 0.24) * aS;
    float ra = (length((pa - vec3(0.32, 0.38, 0.02)) * vec3(0.92, 0.88, 1.00)) - 0.27) * aS;

    float lau = length((p - vec3(-0.42, 0.30, 0.08)) * vec3(1.30, 0.75, 1.10)) - 0.10;
    float rau = length((p - vec3(0.52, 0.22, 0.16)) * vec3(0.95, 1.55, 1.15)) - 0.09;

    float d = sminf(lv, rv, 0.10);
    d = sminf(d, la, 0.09);
    d = sminf(d, ra, 0.09);
    d = sminf(d, lau, 0.05);
    d = sminf(d, rau, 0.05);

    // Great vessels & upper arch branches
    float aorta  = sdCapsule(p, vec3(-0.02, 0.34, -0.02), vec3(0.04, 0.74, -0.08), 0.095);
    float arch1  = sdCapsule(p, vec3(0.04, 0.74, -0.08),  vec3(-0.14, 0.84, -0.14), 0.082);
    float arch2  = sdCapsule(p, vec3(-0.14, 0.84, -0.14), vec3(-0.34, 0.74, -0.22), 0.070);
    float descAo = sdCapsule(p, vec3(-0.34, 0.74, -0.22), vec3(-0.28, 0.22, -0.28), 0.064);
    float pulm   = sdCapsule(p, vec3(0.10, 0.32, 0.14),  vec3(-0.04, 0.70, 0.22),  0.080);
    float pulmL  = sdCapsule(p, vec3(-0.04, 0.70, 0.22), vec3(-0.36, 0.64, 0.14),  0.052);
    float svc    = sdCapsule(p, vec3(0.34, 0.50, 0.00),  vec3(0.28, 0.95, -0.02),  0.060);

    float br1 = sdCapsule(p, vec3(0.01, 0.78, -0.10),  vec3(0.04, 1.02, -0.08), 0.026);
    float br2 = sdCapsule(p, vec3(-0.12, 0.83, -0.14), vec3(-0.12, 1.04, -0.13), 0.020);
    float br3 = sdCapsule(p, vec3(-0.24, 0.80, -0.18), vec3(-0.26, 1.02, -0.17), 0.020);

    d = sminf(d, aorta, 0.06);
    d = sminf(d, arch1, 0.045);
    d = sminf(d, arch2, 0.045);
    d = sminf(d, descAo, 0.04);
    d = sminf(d, pulm, 0.05);
    d = sminf(d, pulmL, 0.04);
    d = sminf(d, svc, 0.04);
    d = sminf(d, br1, 0.018);
    d = sminf(d, br2, 0.015);
    d = sminf(d, br3, 0.015);

    // Sulcus & interventricular grooves
    vec3 g = p - vec3(0.02, 0.20, 0.0);
    float sulcus = length(vec2(length(g.xz) - 0.40, g.y)) - 0.045;
    d = smaxf(d, -sulcus, 0.02);

    float iv = sdCapsule(p, vec3(0.02, 0.16, 0.38), vec3(-0.08, -0.62, 0.14), 0.035);
    d = smaxf(d, -iv, 0.018);

    // Coronary arteries & surface branches
    float lad     = sdCapsule(p, vec3(0.00, 0.18, 0.42),  vec3(-0.12, -0.50, 0.20), 0.018);
    float ladSub1 = sdCapsule(p, vec3(-0.04, 0.02, 0.38), vec3(-0.26, -0.18, 0.26), 0.010);
    float ladSub2 = sdCapsule(p, vec3(-0.08, -0.22, 0.31),vec3(-0.24, -0.38, 0.18), 0.009);
    float cx      = sdCapsule(p, vec3(-0.04, 0.24, 0.30), vec3(-0.42, 0.16, 0.02),  0.015);
    float cxSub   = sdCapsule(p, vec3(-0.24, 0.20, 0.18), vec3(-0.38, -0.06, 0.14), 0.009);
    float rca     = sdCapsule(p, vec3(0.22, 0.26, 0.34),  vec3(0.48, 0.02, 0.08),   0.015);
    float rcaSub  = sdCapsule(p, vec3(0.36, 0.14, 0.22),  vec3(0.24, -0.24, 0.22),  0.009);

    float coronaries = min(
        min(min(lad, ladSub1), min(ladSub2, cx)),
        min(min(cxSub, rca), rcaSub)
    );
    d = sminf(d, coronaries, 0.020);
    d += mapEpicardiumDetail(p, vSys);

    // TWEAK: Base tissue colors (keep ~0.50–0.99 because they are squared during shading).
    vec3 myo   = vec3(0.86, 0.22, 0.19);
    vec3 rvCol = vec3(0.74, 0.20, 0.22);
    vec3 atr   = vec3(0.68, 0.25, 0.29);
    vec3 fat   = vec3(0.97, 0.83, 0.54);
    vec3 art   = vec3(0.96, 0.38, 0.30);
    vec3 vein  = vec3(0.50, 0.20, 0.35);

    vec3 col = mix(myo, rvCol, smoothstep(0.04, -0.06, rv - lv));
    col = mix(col, atr, smoothstep(0.05, -0.08, min(la, ra) - min(lv, rv)));
    col = mix(col, fat, smoothstep(0.045, 0.0, abs(sulcus)) * 0.85);
    col = mix(col, art, smoothstep(0.035, -0.01, min(min(aorta, arch1), min(arch2, pulm))));
    col = mix(col, vein, smoothstep(0.03, -0.01, svc));
    col = mix(col, vec3(0.99, 0.26, 0.20), smoothstep(0.022, -0.008, coronaries));
    col *= 1.0 + 0.16 * vSys;

    return vec4(d, col);
}

// ============================================================================
// 3. Surface Normals, Ambient Occlusion & Shading
// ============================================================================

vec3 calcNormal(in vec3 pos, float dis, in float time)
{
    const vec2 e = vec2(0.001, 0.0);
    return normalize(vec3(map(pos + e.xyy, time).x,
                          map(pos + e.yxy, time).x,
                          map(pos + e.yyx, time).x) - dis);
}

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

    // TWEAK: Groove shadow depth (0.90 = natural; lower = softer shadows; 1.2+ = heavier).
    return clamp(1.0 - 0.90 * occ, 0.0, 1.0);
}

vec4 shadeTissueSample(vec3 pos, vec3 rd, vec3 keyDir, vec4 res, float dt, float t, float time)
{
    vec3 nor = calcNormal(pos, res.x, time);
    float occ = calcAO(pos, nor, time);

    // TWEAK: Tissue density/opacity accumulation (40.0 = solid organ; lower = slightly softer edge).
    vec4 tmp = vec4(res.yzw * res.yzw, min(40.0 * dt, 1.0));

    // TWEAK: Main light brightness & falloff (16.0 = balanced; 8 = moodier; 28 = brighter).
    float ll = 16.0 * exp2(-1.6 * t);
    float wrap = clamp((dot(nor, keyDir) + 0.45) / 1.45, 0.0, 1.0);
    tmp.rgb *= (0.45 + 0.55 * mix(max(dot(nor, -rd), 0.0), wrap, 0.65)) * ll * 3.0 / (1.0 + ll);

    // TWEAK: Subsurface scatter, rim glow, and wet specular highlight strengths.
    float sss = pow(clamp(dot(rd, -keyDir + nor * 0.55), 0.0, 1.0), 2.5);
    float fre = clamp(1.0 + dot(nor, rd), 0.0, 1.0);
    vec3 halfVec = normalize(keyDir - rd);
    float spec = pow(max(dot(nor, halfVec), 0.0), 34.0);

    tmp.rgb += pow(fre, 3.5) * vec3(0.92, 0.32, 0.26) * 0.42;
    tmp.rgb += vec3(1.0, 0.42, 0.24) * sss * 0.26;
    tmp.rgb += vec3(1.0, 0.90, 0.84) * spec * 0.36;

    // TWEAK: Overall heart brightness multiplier (1.35 = natural; try 1.0 to 1.8).
    tmp.rgb *= 1.35 * mix(tmp.rgb * 0.05 + vec3(0.22, 0.02, 0.03), vec3(1.0), occ * 1.25);
    tmp.rgb *= tmp.a;
    return tmp;
}

// ============================================================================
// 4. Drifting Cells & Depth Output
// ============================================================================

vec4 mapCells(in vec3 pos, in float time)
{
    // TWEAK: Cell drift speed (0.05 = calm; 0.0 = frozen; 0.12 = faster).
    pos.y += time * 0.05;

    // TWEAK: Cell spacing (1.15 = normal; smaller = more cells; larger = sparser).
    const float rep = 1.15;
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

    // TWEAK: Cell radius (0.022 = normal; 0.012 = smaller; 0.04 = larger).
    return vec4(sqrt(dr.x) * rep - 0.022, dr.yzw);
}

vec4 raycastCells(in vec3 ro, in vec3 rd, in float px, in float tmax, in float time)
{
    float t = 0.0;
    vec3 res = vec3(0.0);

    // TWEAK: Cell search step cap (256 = standard; lower for lighter GPU load).
    for (int i = 0; i < 256; i++)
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

// ============================================================================
// 5. Raymarch Entry Point
// ============================================================================

void main()
{
    // TWEAK: Animation loop duration in seconds before wrapping.
    float time = mod(creatureTime, 48.0);

    vec3 rdWorld = normalize(fragPos - cameraPos);
    mat4 invModel = inverse(model_matrix);
    vec3 ro = (invModel * vec4(cameraPos, 1.0)).xyz;
    vec3 rd = normalize((invModel * vec4(rdWorld, 0.0)).xyz);

    vec4 sum = vec4(0.0);
    float ft = -1.0;
    float hitT = -1.0;

    // TWEAK: Key light direction (x = left/right, y = up/down, z = front/back).
    vec3 keyDir = normalize(vec3(0.45, 0.68, 0.58));

    // TWEAK: Bounding sphere radius for the heart volume (keep aligned with your proxy mesh).
    vec2 b = sphIntersect(ro, rd, 1.2);
    if (b.y > 0.0)
    {
        float tmax = b.y;
        float t = max(0.0, b.x);

        // TWEAK: Heart raymarch step cap (192 = standard quality; lower for lighter GPU load).
        for (int i = 0; i < 192 && t < tmax; i++)
        {
            vec4 res = map(ro + t * rd, time);
            float dis = res.x;
            float dt = (dis > 0.0) ? dis * 0.8 + 0.001 : max(-dis + 0.002, 0.010);

            if (dis < 0.0)
            {
                if (ft < 0.0) {
                    ft = t;
                    hitT = t;
                }

                vec4 tmp = shadeTissueSample(ro + t * rd, rd, keyDir, res, dt, t, time);
                sum += tmp * (1.0 - sum.a);
                if (sum.a > 0.985) break;
            }
            t += dt;
        }
    }

    sum = clamp(sum, 0.0, 1.0);

    // TWEAK: Max distance cells search when missing the heart (10.0 = default; 6.0–12.0).
    float cellFar = (ft > 0.0) ? ft : 10.0;
    vec4 cells = raycastCells(ro, rd, 2.0 / 2.5, cellFar, time);

    vec3 prem = sum.rgb;
    float a = sum.a;
    if (cells.x > 0.0)
    {
        float fre = clamp(dot(normalize(cells.yzw), rd), 0.0, 1.0);

        // TWEAK: Cell visibility strength (0.0 = hidden, 0.28 = normal, 0.6 = heavier).
        float k = fre * 0.28;

        // TWEAK: Cell color (RGB channels from 0.0 to 1.0).
        vec3 cellColor = vec3(0.70, 0.04, 0.05);

        prem = prem * (1.0 - k) + cellColor * k;
        a = a + k - a * k;
        if (hitT < 0.0)
            hitT = cells.x;
    }

    if (a < 0.004 || hitT < 0.0)
        discard;

    vec3 straight = max(prem / a, vec3(0.0));

    // TWEAK: Final gamma/tone curve (lower values = brighter; 0.5–0.8 is a good range).
    straight = pow(straight, vec3(0.62, 0.50, 0.48));

    FragColor = vec4(straight * a, a);
    gl_FragDepth = clipDepth(ro + rd * hitT);
}
