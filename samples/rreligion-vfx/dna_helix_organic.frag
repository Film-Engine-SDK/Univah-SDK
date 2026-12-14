#version 450 core

// --------- rReligionVFX™ ----------
// High-Detail Organic Terracotta & Cerulean Molecular DNA (GLSL 450 Core)
// Matches image_d3a3c3.jpg with two-pass normal micro-detail, pulled/flared
// struts, segmented inner core, and macro studio lighting.
// Copyright The Stephanie Michaels Software Company™
// YOU ARE PROHIBITED FROM USING OUR CODE IN COMPETING SOFTWARES LIKE UNITY, UNREAL, HOUDINI, BLENDER, MAYA WITHOUT CREDITING US 
// MENTION THE STEPHANIE MICHAELS SOFTWARE COMPANY, UNIVAH FILM ENGINE AND rReligionVFX 
// Any entity caught ripping off our work will face legal action! We are not bluffing. We have already sued 2 people and won. 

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

// --- Bounds & Helix Architecture ---
const float kBubble           = 1.2;        // object-space bounding sphere
const float kHelixHalfLen     = 0.96;       // vertical half-height along Y (< kBubble)
const float kHelixRadius      = 0.34;       // outer double-helix radius
const float kHelixTurns       = 2.25;       // helical turns across height
const float kGrooveAngle      = 3.14159265; // opposite double-helix strands
const float kSpinSpeed        = 0.28;       // slow studio rotation
const float kSwayAmp          = 0.045;      // gentle organic curve

// --- Outer Rail, Inner Core & Flared Strut Controls ---
const float kOuterRailRad     = 0.042;      // outer backbone tube radius
const float kInnerCoreRad     = 0.024;      // thinner inner/central beaded spine radius
const int   kRungPairs        = 28;         // rung/strut stations along height
const float kStrutBaseRad     = 0.0038;     // delicate filament/strut radius
const float kFlareStrength    = 0.0125;     // flared fillet where struts meet rails/core
const float kRailBlendK       = 0.010;      // organic blend factor
const float kMicroNormalAmp   = 0.00075;    // high-freq normal micro-grain (mapDetail)
const float kMicroNormalFreq  = 165.0;      // micro-grain spatial frequency

// --- Organic Material Palette (Matte-Satin Terracotta, Amber & Cerulean) ---
const vec3  kRailBrown        = vec3(0.56, 0.31, 0.19); // warm terracotta / milk-chocolate brown
const vec3  kRailDark         = vec3(0.35, 0.18, 0.11); // deeper crease / shadow brown
const vec3  kRailHighlight    = vec3(0.68, 0.40, 0.25); // warm ridge/collar highlight
const vec3  kAmberBead        = vec3(0.85, 0.51, 0.25); // warm ochre-amber segment/bead
const vec3  kBlueBead         = vec3(0.25, 0.51, 0.76); // slate-cerulean blue segment/bead
const vec3  kLightBlueBead    = vec3(0.54, 0.74, 0.90); // pale sky-slate accent
const vec3  kSpeckWhite       = vec3(0.94, 0.96, 0.99); // subtle dust/water speck

// --- Background Depth & Specks ---
const int   kSpeckCount       = 32;
const float kSpeckStrength    = 0.70;
const float kBgHelixStrength  = 0.58;

// --- Raymarch & Quality Controls ---
const int   kMaxSteps         = 260;
const int   kRefineSteps      = 6;
const float kHitEps           = 0.0002;
const float kNormalEps        = 0.00035;
const int   kShadowSteps      = 44;
const float kShadowSoftness   = 10.0;
const int   kAoSamples        = 8;

const float kPI  = 3.14159265359;
const float kTAU = 6.28318530718;

vec2 intersectSphere(vec3 ro, vec3 rd, float rad)
{
    float b = dot(ro, rd);
    float c = dot(ro, ro) - rad * rad;
    float h = b * b - c;
    if (h < 0.0)
        return vec2(-1.0);
    h = sqrt(h);
    return vec2(-b - h, -b + h);
}

vec4 sminMat(vec4 a, vec4 b, float k)
{
    float h = clamp(0.5 + 0.5 * (b.x - a.x) / max(k, 1e-5), 0.0, 1.0);
    float d = mix(b.x, a.x, h) - k * h * (1.0 - h);
    vec3 col = mix(b.yzw, a.yzw, h);
    return vec4(d, col);
}

float hash12(vec2 p)
{
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
}

float hash13(vec3 p3)
{
    p3 = fract(p3 * 0.1031);
    p3 += dot(p3, p3.zyx + 31.32);
    return fract((p3.x + p3.y) * p3.z);
}

vec3 hash31(float n)
{
    return fract(sin(vec3(n, n + 19.7, n + 43.1)) * 43758.5453123);
}

// Smooth 3D value noise & 3-octave FBM for fine organic surface detail.
float vnoise3(vec3 x)
{
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);

    return mix(
        mix(mix(hash13(i + vec3(0, 0, 0)), hash13(i + vec3(1, 0, 0)), f.x),
            mix(hash13(i + vec3(0, 1, 0)), hash13(i + vec3(1, 1, 0)), f.x), f.y),
        mix(mix(hash13(i + vec3(0, 0, 1)), hash13(i + vec3(1, 0, 1)), f.x),
            mix(hash13(i + vec3(0, 1, 1)), hash13(i + vec3(1, 1, 1)), f.x), f.y),
        f.z
    );
}

float fbm3(vec3 p)
{
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 3; i++)
    {
        v += a * vnoise3(p);
        p = p * 2.05 + vec3(12.3, 7.1, 4.9);
        a *= 0.5;
    }
    return v;
}

// Flared strut SDF: widens smoothly near endpoints a and b to mimic organic/filament pull.
float flaredStrutSDF(vec3 p, vec3 a, vec3 b, float baseRad, float flareRad)
{
    vec3 pa = p - a;
    vec3 ba = b - a;
    float len = max(length(ba), 1e-5);
    float t = clamp(dot(pa, ba) / (len * len), 0.0, 1.0);
    float endProximity = pow(max(0.0, 1.0 - 2.15 * min(t, 1.0 - t)), 2.0);
    float rad = baseRad + flareRad * endProximity;
    return length(pa - ba * t) - rad;
}

// Evaluates point along a helical strand at normalized height u in [-1, 1].
vec3 helixPoint(float u, float phase, float radScale, float t)
{
    float theta = u * kHelixTurns * kPI + t * kSpinSpeed + phase;
    float sx = kSwayAmp * sin(u * kPI * 1.15 + t * 0.5);
    float sz = kSwayAmp * cos(u * kPI * 0.95 - t * 0.45);
    float r = kHelixRadius * radScale;
    return vec3(
        cos(theta) * r + sx,
        u * kHelixHalfLen,
        sin(theta) * r + sz
    );
}

float closestHelixU(vec3 p, float uGuess, float phase, float radScale, float t)
{
    float u = clamp(uGuess, -1.0, 1.0);
    float du = 0.015;
    for (int i = 0; i < 4; i++)
    {
        vec3 c0 = helixPoint(u, phase, radScale, t);
        vec3 c1 = helixPoint(clamp(u + du, -1.0, 1.0), phase, radScale, t);
        vec3 c2 = helixPoint(clamp(u - du, -1.0, 1.0), phase, radScale, t);
        vec3 tanV = (c1 - c2) / (2.0 * du);
        float len2 = max(dot(tanV, tanV), 1e-6);
        u = clamp(u + dot(p - c0, tanV) / len2, -1.0, 1.0);
        du *= 0.5;
    }
    return u;
}

// Primary DNA SDF + material color (dist, r, g, b).
vec4 mapDNA(vec3 p, float t)
{
    float uInit = clamp(p.y / max(kHelixHalfLen, 1e-4), -1.0, 1.0);
    float endCap = max(abs(p.y) - kHelixHalfLen, 0.0);

    // --- 1. Two Outer Organic Brown Backbone Rails with Knots, Collars & Creases ---
    float uA = closestHelixU(p, uInit, 0.0, 1.0, t);
    vec3 ptA = helixPoint(uA, 0.0, 1.0, t);
    float knotA = 0.0045 * sin(uA * 38.0 + 1.1) * cos(uA * 17.0)
                + 0.0022 * sin(uA * 74.0 + 0.5);
    float dRailA = length(p - ptA) - (kOuterRailRad + knotA) + endCap;
    float creaseA = 0.5 + 0.5 * sin(uA * 26.0 + 0.4);
    float ridgeA = smoothstep(0.75, 0.98, 0.5 + 0.5 * cos(uA * 52.0 + 1.2));
    vec3 colA = mix(kRailDark, kRailBrown, smoothstep(0.18, 0.85, creaseA));
    colA = mix(colA, kRailHighlight, ridgeA * 0.45);

    float uB = closestHelixU(p, uInit, kGrooveAngle, 1.0, t);
    vec3 ptB = helixPoint(uB, kGrooveAngle, 1.0, t);
    float knotB = 0.0045 * sin(uB * 38.0 + 2.7) * cos(uB * 17.0 + 0.8)
                + 0.0022 * sin(uB * 74.0 + 2.1);
    float dRailB = length(p - ptB) - (kOuterRailRad + knotB) + endCap;
    float creaseB = 0.5 + 0.5 * sin(uB * 26.0 + 1.9);
    float ridgeB = smoothstep(0.75, 0.98, 0.5 + 0.5 * cos(uB * 52.0 + 0.3));
    vec3 colB = mix(kRailDark, kRailBrown, smoothstep(0.18, 0.85, creaseB));
    colB = mix(colB, kRailHighlight, ridgeB * 0.45);

    vec4 res = sminMat(vec4(dRailA, colA), vec4(dRailB, colB), kRailBlendK);

    // --- 2. Inner Helical Core with Segmented Amber & Blue Beads ---
    float uCore = closestHelixU(p, uInit, 1.15, 0.36, t);
    vec3 ptCore = helixPoint(uCore, 1.15, 0.36, t);

    float segFreq = 24.0;
    float segIdx = floor((uCore * 0.5 + 0.5) * segFreq + 0.5);
    float uBead = clamp((segIdx / max(segFreq, 1.0)) * 2.0 - 1.0, -1.0, 1.0);
    vec3 cBead = helixPoint(uBead, 1.15, 0.36, t);

    float dCoreSpine = length(p - ptCore) - (kInnerCoreRad * 0.70) + endCap;
    float beadRad = kInnerCoreRad * (0.82 + 0.38 * hash12(vec2(segIdx, 3.7)));
    float dCoreBead = length(p - cBead) - beadRad + endCap;

    float modType = mod(abs(segIdx), 3.0);
    vec3 coreCol = (modType < 0.5) ? kBlueBead
                 : (modType < 1.5) ? kAmberBead
                                   : mix(kLightBlueBead, kAmberBead, 0.35);

    vec4 coreSDF = sminMat(vec4(dCoreSpine, mix(kAmberBead, kBlueBead, 0.5)), vec4(dCoreBead, coreCol), 0.0075);
    res = sminMat(res, coreSDF, kRailBlendK * 0.8);

    // --- 3. Flared Struts & Angled/Secondary Spurs ---
    int maxPair = max(kRungPairs - 1, 1);
    float pPos = (uInit * 0.5 + 0.5) * float(maxPair);
    int pCenter = int(clamp(floor(pPos + 0.5), 0.0, float(maxPair)));
    int p0 = max(0, pCenter - 1);
    int p1 = min(maxPair, pCenter + 1);

    for (int i = p0; i <= p1; i++)
    {
        float uP = (float(i) / float(maxPair)) * 2.0 - 1.0;
        // Slight helical pitch skew on struts for organic asymmetry
        float skewU = clamp(uP + 0.012 * sin(float(i) * 2.3), -1.0, 1.0);

        vec3 oA = helixPoint(uP, 0.0, 1.0, t);
        vec3 oB = helixPoint(uP, kGrooveAngle, 1.0, t);
        vec3 cP = helixPoint(skewU, 1.15, 0.36, t);

        float rnd = hash12(vec2(float(i), 9.13));
        vec3 strutCol = (rnd > 0.45) ? kAmberBead : kBlueBead;

        float dStrutA = flaredStrutSDF(p, oA, cP, kStrutBaseRad, kFlareStrength) + endCap;
        float dStrutB = flaredStrutSDF(p, oB, cP, kStrutBaseRad, kFlareStrength) + endCap;

        // Occasional delicate secondary filament spur between adjacent stations
        float dSpur = 1e5;
        if (i < maxPair && rnd > 0.55)
        {
            float uNext = (float(i + 1) / float(maxPair)) * 2.0 - 1.0;
            vec3 oNext = (mod(float(i), 2.0) < 0.5)
                       ? helixPoint(uNext, 0.0, 1.0, t)
                       : helixPoint(uNext, kGrooveAngle, 1.0, t);
            vec3 midAnchor = mix((mod(float(i), 2.0) < 0.5) ? oA : oB, cP, 0.45);
            dSpur = flaredStrutSDF(p, oNext, midAnchor, kStrutBaseRad * 0.55, kFlareStrength * 0.45) + endCap;
        }

        float dStruts = min(min(dStrutA, dStrutB), dSpur);
        res = sminMat(res, vec4(dStruts, strutCol), 0.0075);
    }

    return res;
}

// High-frequency detail field (mapD) used strictly for normal calculation so
// fine surface grain catches crisp micro-highlights without affecting raymarching.
vec4 mapDetail(vec3 p, float t)
{
    vec4 base = mapDNA(p, t);
    float grain = fbm3(p * kMicroNormalFreq) - 0.5;
    base.x += kMicroNormalAmp * grain;
    return base;
}

vec3 calcNormal(vec3 p, float t)
{
    vec2 e = vec2(kNormalEps, -kNormalEps);
    return normalize(
        e.xyy * mapDetail(p + e.xyy, t).x +
        e.yyx * mapDetail(p + e.yyx, t).x +
        e.yxy * mapDetail(p + e.yxy, t).x +
        e.xxx * mapDetail(p + e.xxx, t).x
    );
}

float refineHit(vec3 ro, vec3 rd, float tLo, float tHi, float tAnim, out vec3 outAlbedo)
{
    float lo = tLo;
    float hi = tHi;
    outAlbedo = mapDNA(ro + rd * hi, tAnim).yzw;
    for (int i = 0; i < kRefineSteps; i++)
    {
        float mid = 0.5 * (lo + hi);
        vec4 s = mapDNA(ro + rd * mid, tAnim);
        if (s.x <= 0.0)
        {
            hi = mid;
            outAlbedo = s.yzw;
        }
        else
        {
            lo = mid;
        }
    }
    float tFinal = 0.5 * (lo + hi);
    outAlbedo = mapDNA(ro + rd * tFinal, tAnim).yzw;
    return tFinal;
}

float calcSoftShadow(vec3 ro, vec3 rd, float mint, float tmax, float k, float t)
{
    vec2 sph = intersectSphere(ro, rd, kBubble);
    if (sph.y < 0.0)
        return 1.0;
    float limit = min(tmax, sph.y);

    float res = 1.0;
    float dist = mint;
    for (int i = 0; i < kShadowSteps; i++)
    {
        if (dist > limit)
            break;
        float h = mapDNA(ro + rd * dist, t).x;
        res = min(res, k * h / max(dist, 1e-4));
        dist += clamp(h * 0.85, 0.004, 0.075);
        if (res < 0.002)
            break;
    }
    return clamp(res, 0.0, 1.0);
}

float calcAO(vec3 pos, vec3 nor, float t)
{
    float occ = 0.0;
    for (int i = 0; i < kAoSamples; i++)
    {
        float fi = float(i);
        vec3 rnd = hash31(fi * 4.73 + 0.91) * 2.0 - 1.0;
        float h = 0.005 + 0.005 * fi;
        vec3 dir = normalize(nor + rnd * 0.72);
        float d = mapDNA(pos + dir * h, t).x;
        occ += max(0.0, h - d);
    }
    occ /= float(kAoSamples);
    return clamp(1.0 - occ * 19.0, 0.14, 1.0);
}

// Macro studio lighting with material-specific sheen, subtle warm rim/SSS,
// soft shadow penumbras, and crevice AO.
vec3 shadeOrganicDNA(vec3 pos, vec3 nor, vec3 rd, vec3 albedo, float t)
{
    vec3 V = -rd;
    float ao = calcAO(pos, nor, t);
    float microTint = 0.88 + 0.24 * fbm3(pos * kMicroNormalFreq);

    // Distinguish brown rails from blue/amber beads for material response
    float isBlueBead = smoothstep(0.35, 0.65, albedo.b - albedo.r);
    float isAmberBead = smoothstep(0.25, 0.55, albedo.r - albedo.b) * smoothstep(0.15, 0.35, albedo.g);
    float beadFactor = clamp(isBlueBead + isAmberBead, 0.0, 1.0);

    vec3 keyDir  = normalize(vec3(0.55, 0.68, 0.58));
    vec3 fillDir = normalize(vec3(-0.65, -0.35, 0.55));
    vec3 rimDir  = normalize(vec3(-0.72, 0.42, -0.58));

    float sha = calcSoftShadow(pos + nor * 0.0025, keyDir, 0.003, 2.2, kShadowSoftness, t);

    // Soft studio diffuse + wrap
    float ndl = dot(nor, keyDir);
    float diff = clamp((ndl + 0.35) / 1.35, 0.0, 1.0) * mix(0.28, 1.0, sha);

    // Subtle organic sheen (low on brown rails, slightly higher on beads)
    vec3 H = normalize(keyDir + V);
    float specPow = mix(20.0, 52.0, beadFactor);
    float specAmt = mix(0.16, 0.62, beadFactor) * sha;
    float spec = pow(max(dot(nor, H), 0.0), specPow) * specAmt;

    // Gentle cool/warm rim & bounce
    float fresnel = pow(1.0 - max(dot(nor, V), 0.0), 3.5);
    vec3 rimCol = mix(vec3(0.55, 0.42, 0.32), vec3(0.42, 0.58, 0.76), beadFactor);
    vec3 rim = rimCol * fresnel * mix(0.25, 0.48, beadFactor);
    vec3 fill = albedo * max(dot(nor, fillDir), 0.0) * vec3(0.55, 0.62, 0.72) * 0.28;

    vec3 tintedAlbedo = albedo * microTint;
    vec3 col = tintedAlbedo * (diff * vec3(1.05, 0.98, 0.92) + 0.14) + fill + rim + vec3(spec);
    col *= ao;

    // Gentle tone curve & gamma 2.2
    col = max(col, vec3(0.0));
    col = (col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14);
    return pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2));
}

// Soft background helix + subtle specks inside kBubble.
vec4 evalBgAndSpecks(vec3 ro, vec3 rd, float tStart, float tEnd, float hitT, bool hitMain, float t)
{
    vec3 accum = vec3(0.0);
    float alpha = 0.0;

    if (kBgHelixStrength > 0.001)
    {
        float bgMaxT = hitMain ? hitT : tEnd;
        int steps = 20;
        float dt = max(bgMaxT - tStart, 0.0) / float(steps);
        for (int i = 0; i < steps; i++)
        {
            float dist = tStart + (float(i) + 0.5) * dt;
            vec3 p = ro + rd * dist;
            float u = clamp(p.y / kHelixHalfLen, -1.0, 1.0);
            float ang = u * 2.1 * kPI - t * 0.18 + 1.5;
            vec3 bgCenter = vec3(cos(ang) * 0.68 - 0.14, u * kHelixHalfLen, sin(ang) * 0.68 - 0.34);
            float d = length(p - bgCenter) - 0.04;
            if (d < 0.055)
            {
                float w = (1.0 - smoothstep(0.0, 0.055, d)) * kBgHelixStrength * dt * 2.5;
                vec3 col = mix(kRailBrown, kBlueBead, 0.45 + 0.45 * sin(u * 4.0));
                accum += col * w;
                alpha = max(alpha, clamp(w * 2.0, 0.0, 0.45));
            }
        }
    }

    if (kSpeckStrength > 0.001)
    {
        float limitT = hitMain ? hitT : tEnd;
        for (int i = 0; i < kSpeckCount; i++)
        {
            float fi = float(i);
            vec3 rnd = hash31(fi * 3.17 + 0.53);
            float ang = rnd.x * kTAU + t * (0.05 + 0.09 * rnd.y);
            float rad = 0.25 + 0.80 * rnd.z;
            float yPos = (rnd.y * 2.0 - 1.0) * 0.92 + sin(t * 0.25 + fi) * 0.04;

            vec3 pPos = vec3(cos(ang) * rad, yPos, sin(ang) * rad);
            float proj = dot(pPos - ro, rd);
            if (proj <= max(tStart, 0.001) || proj >= limitT)
                continue;

            float perp = length((ro + rd * proj) - pPos);
            float pRad = mix(0.003, 0.012, rnd.z);
            float dotVal = exp(-(perp * perp) / max(pRad * pRad * 0.35, 1e-7)) * 0.75 * kSpeckStrength;

            if (dotVal > 0.001)
            {
                vec3 pCol = (rnd.z > 0.6) ? kSpeckWhite : kBlueBead;
                accum += pCol * dotVal;
                alpha = max(alpha, clamp(dotVal, 0.0, 0.75));
            }
        }
    }

    vec3 outCol = pow(clamp(accum, 0.0, 1.0), vec3(1.0 / 2.2));
    return vec4(outCol, clamp(alpha, 0.0, 1.0));
}

float computeFragDepth(vec3 localPos)
{
    vec4 worldPos = model_matrix * vec4(localPos, 1.0);
    vec4 clipPos = projection_matrix * view_matrix * worldPos;
    return clamp((clipPos.z / max(clipPos.w, 1e-6)) * 0.5 + 0.5, 0.0, 1.0);
}

void main()
{
    vec3 worldRayDir = normalize(fragPos - cameraPos);
    mat4 invModel = inverse(model_matrix);
    vec3 ro = (invModel * vec4(cameraPos, 1.0)).xyz;
    vec3 rd = normalize((invModel * vec4(worldRayDir, 0.0)).xyz);

    vec2 bounds = intersectSphere(ro, rd, kBubble);
    if (bounds.y < 0.0)
        discard;

    float tStart = max(bounds.x, 0.0);
    float tEnd   = bounds.y;

    float tPrev = tStart;
    float prevD = mapDNA(ro + rd * tStart, creatureTime).x;
    float t     = tStart + max(prevD * 0.6, kHitEps);

    bool hit = false;
    vec3 hitAlbedo = vec3(0.0);
    float hitT = tStart;

    for (int i = 0; i < kMaxSteps; i++)
    {
        if (t > tEnd)
            break;

        vec3 p = ro + rd * t;
        vec4 s = mapDNA(p, creatureTime);
        float d = s.x;

        if (d <= kHitEps)
        {
            hit = true;
            hitT = (prevD > 0.0 && d <= 0.0)
                ? refineHit(ro, rd, tPrev, t, creatureTime, hitAlbedo)
                : t;
            if (d > 0.0)
                hitAlbedo = s.yzw;
            break;
        }

        float stepLen = max(d * 0.6, kHitEps);
        if (i > 0 && d < prevD * 0.5 && prevD < 0.03)
            stepLen *= 0.5;

        tPrev = t;
        prevD = d;
        t += stepLen;
    }

    vec4 atm = evalBgAndSpecks(ro, rd, tStart, tEnd, hitT, hit, creatureTime);

    if (!hit && atm.a <= 0.004)
        discard;

    vec3 finalRgb = vec3(0.0);
    float finalAlpha = 0.0;
    float depthT = tEnd;

    if (hit)
    {
        vec3 surfPos = ro + rd * hitT;
        vec3 nor = calcNormal(surfPos, creatureTime);
        finalRgb = shadeOrganicDNA(surfPos, nor, rd, hitAlbedo, creatureTime);
        finalAlpha = 1.0;
        depthT = hitT;
    }

    if (atm.a > 0.004)
    {
        finalRgb = hit ? (finalRgb + atm.rgb * (1.0 - finalRgb * 0.4)) : atm.rgb;
        finalAlpha = max(finalAlpha, atm.a);
        if (!hit)
            depthT = tStart + 0.5 * (tEnd - tStart);
    }

    FragColor = vec4(clamp(finalRgb, 0.0, 1.0), finalAlpha);
    gl_FragDepth = computeFragDepth(ro + rd * depthT);
}
