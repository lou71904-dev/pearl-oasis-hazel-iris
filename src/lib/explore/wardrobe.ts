/**
 * The Dogelon wardrobe. Every garment is its own layer, grown off his body so it bends with him, then cut, quilted,
 * stitched, zipped and ribbed in the shader. Measurements are on his body at rest: metres, y up, facing +z.
 */
import * as THREE from "three";
export type Top = "tee" | "polo" | "shirt" | "hoodie" | "sweater" | "henley" | "turtle" | "rugby" | "blouse";
export type Outer = "bomber" | "puffer" | "denim" | "varsity" | "field" | "coat" | "parka" | "biker" | "wind" | "gilet" | "cardigan" | "flightsuit" | "overalls" | "shearling" | "track" | "spacesuit" | "haori";
export type Legs = "jeans" | "cargo" | "joggers" | "chinos" | "shorts" | "slacks" | "track" | "leggings" | "utility";
export type Shoes = "hightop" | "boots" | "runner" | "loafer" | "moon" | "welly" | "sandal";
export type Wear = { /** the last one makes a shirt checked */ top: [Top, number, number?, number?]; outer?: [Outer, number, number, number?]; /** how wide it hangs open, metres from the middle; 0 is zipped */ open?: number; legs?: [Legs, number, number?]; shoes: [Shoes, number, number, number?] };

const TOPS: Top[] = ["tee", "polo", "shirt", "hoodie", "sweater", "henley", "turtle", "rugby", "blouse"];
const OUTERS: Outer[] = ["bomber", "puffer", "denim", "varsity", "field", "coat", "parka", "biker", "wind", "gilet", "cardigan", "flightsuit", "overalls", "shearling", "track", "spacesuit", "haori"];
const LEGS: Legs[] = ["jeans", "cargo", "joggers", "chinos", "shorts", "slacks", "track", "leggings", "utility"];
const SHOES: Shoes[] = ["hightop", "boots", "runner", "loafer", "moon", "welly", "sandal"];
/** thickness, sleeve length, hem, extra room at the hem */
const CUT_TOP: Record<Top, [number, number, number, number]> = { tee: [0.010, 0.275, 0.605, 0.006], polo: [0.011, 0.285, 0.60, 0.004], shirt: [0.011, 0.425, 0.585, 0.008], hoodie: [0.019, 0.43, 0.60, 0.004], sweater: [0.018, 0.43, 0.60, 0.003], henley: [0.011, 0.425, 0.60, 0.004], turtle: [0.013, 0.43, 0.60, 0.002], rugby: [0.014, 0.425, 0.60, 0.006], blouse: [0.014, 0.36, 0.61, 0.014] };
const CUT_OUT: Record<Outer, [number, number, number, number]> = { bomber: [0.027, 0.432, 0.625, 0.010], puffer: [0.036, 0.43, 0.63, 0.006], denim: [0.022, 0.428, 0.625, 0.006], varsity: [0.026, 0.432, 0.62, 0.007], field: [0.025, 0.428, 0.575, 0.014], coat: [0.024, 0.428, 0.57, 0.016], parka: [0.034, 0.43, 0.56, 0.018], biker: [0.021, 0.43, 0.64, 0.004], wind: [0.023, 0.43, 0.61, 0.008], gilet: [0.032, 0.185, 0.625, 0.006], cardigan: [0.022, 0.425, 0.58, 0.010], flightsuit: [0.020, 0.43, 0.10, 0.004], overalls: [0.019, 0.0, 0.10, 0.006], shearling: [0.030, 0.428, 0.62, 0.008], track: [0.021, 0.43, 0.61, 0.006], spacesuit: [0.038, 0.43, 0.10, 0.004], haori: [0.026, 0.40, 0.565, 0.024] };
const CUT_LEG: Record<Legs, [number, number, number]> = { jeans: [0.013, 0.085, 0.002], cargo: [0.019, 0.09, 0.004], joggers: [0.018, 0.125, 0.004], chinos: [0.014, 0.10, 0.002], shorts: [0.020, 0.335, 0.016], slacks: [0.014, 0.075, 0.006], track: [0.017, 0.085, 0.008], leggings: [0.006, 0.11, 0], utility: [0.020, 0.085, 0.004] };

const COMMON = /* glsl */ `
  varying vec3 vB; uniform vec3 uA, uB2, uC2, uMetal; uniform vec4 uCutG, uSide; uniform float uOpen, uLayer, uLook; uniform sampler2D uArt; uniform vec4 uPrint;
  float hsh(vec3 p){ p = fract(p * vec3(127.1, 311.7, 74.7)); p += dot(p, p.yzx + 19.2); return fract((p.x + p.y) * p.z); }
  float vns(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(mix(hsh(i), hsh(i + vec3(1,0,0)), f.x), mix(hsh(i + vec3(0,1,0)), hsh(i + vec3(1,1,0)), f.x), f.y), mix(mix(hsh(i + vec3(0,0,1)), hsh(i + vec3(1,0,1)), f.x), mix(hsh(i + vec3(0,1,1)), hsh(i + vec3(1,1,1)), f.x), f.y), f.z); }
  float ln(float d, float w){ float a = fwidth(d); return 1. - smoothstep(w, w + max(a, w * .6), abs(d)); }
  float sew(float along, float d){ float a = along * 150.; return ln(d, .0011) * mix(step(.38, fract(a)), .6, smoothstep(.3, .9, fwidth(a))); }
  float far1(float x){ return 1. - smoothstep(.35, 1.1, fwidth(x)); }
  vec3 bumpN(vec3 n, vec3 pos, float h, float face){ vec3 sx = dFdx(pos), sy = dFdy(pos), r1 = cross(sy, n), r2 = cross(n, sx); float det = dot(sx, r1) * face; vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2); return normalize(abs(det) * n - g); }
  // Cloth itself. 0 jersey, 1 denim, 2 cable knit, 3 quilted, 4 leather, 5 satin, 6 canvas, 7 fleece, 8 ripstop, 9 corduroy
  void cloth(float f, vec2 p, inout vec3 c, inout float h, inout float r){
    if (f < .5) { float k = p.x * 900.; h += .00022 * sin(k) * far1(k); r = .9; }
    else if (f < 1.5) { float k = (p.x + p.y) * 1100.; float s = sin(k) * far1(k); h += .00022 * s; c *= .92 + .16 * vns(vec3(p * 160., 1.)) + .06 * s; r = .85; }
    else if (f < 2.5) { float w = .022, x = mod(p.x, w) - w * .5, y = p.y + abs(x) * .9, k = y * 620.; h += .0016 * (1. - abs(x) / w * 2.) + .0006 * sin(k) * far1(k); float cb = abs(sin(p.x * 3.14159 / .044)), tw = sin(p.y * 120. + sign(x) * 1.6); h += .0016 * smoothstep(.75, 1., cb) * tw; c *= .86 + .2 * smoothstep(0., .5, 1. - abs(x) / w * 2.); r = .96; }
    else if (f < 3.5) { float q = abs(sin(p.y * 3.14159 / .052)); h += .0105 * pow(q, .45) + .0012 * vns(vec3(p * 70., 3.)) * (1. - q); c *= .74 + .3 * pow(q, .35); r = .42; }
    else if (f < 4.5) { h += .0009 * vns(vec3(p * 130., 2.)) + .0016 * vns(vec3(p * 32., 5.)); c *= .86 + .2 * vns(vec3(p * 40., 7.)); r = .34; }
    else if (f < 5.5) { h += .0007 * vns(vec3(p * vec2(50., 12.), 2.)); r = .30; }
    else if (f < 6.5) { float a = sin(p.x * 1500.) * sin(p.y * 1500.); h += .0002 * a * far1(p.x * 1500.); c *= .93 + .1 * vns(vec3(p * 220., 4.)); r = .88; }
    else if (f < 7.5) { float v = vns(vec3(p * 300., 1.)); h += .0026 * v * far1(p.x * 300.) ; c *= .82 + .28 * v; r = 1.; }
    else if (f < 8.5) { float g1 = max(ln(mod(p.x, .016) - .008, .0005), ln(mod(p.y, .016) - .008, .0005)); h += .0005 * g1; c *= 1. - .07 * g1; r = .55; }
    else { float k = p.x * 700.; float s = sin(k) * far1(k); h += .0009 * s; c *= .9 + .14 * s; r = .95; }
  }
  // Creases where cloth bunches: elbows, waist, backs of the knees.
  float crease(vec2 p, float amt){ float a = p.y * 46. + 2.6 * vns(vec3(p * 9., 2.)) + 1.5 * sin(p.x * 21.); return amt * .0032 * (sin(a) * .5 + .5) * (.4 + vns(vec3(p * 14., 6.))); }
  float rib(float x){ float k = x * 420.; return .0011 * sin(k) * far1(k); }
`;
const VERT_IN = (kind: "top" | "leg" | "shoe") => kind === "shoe"
  ? `vB = bindP; { float s = smoothstep(.05, .0, bindP.y); transformed += objectNormal * (uCutG.x + .006 * s); transformed.y += 0.; }`
  : kind === "leg" ? `vB = bindP; { float d = smoothstep(.74, .60, bindP.y); transformed += objectNormal * (uCutG.x * (.55 + .45 * d) + uCutG.w * smoothstep(.45, uCutG.z, bindP.y)) * smoothstep(-.004, .018, abs(bindP.x)); }`
  : `vB = bindP; { float t = smoothstep(.56, .70, bindP.y) * smoothstep(.96, .82, bindP.y) * smoothstep(.30, .16, abs(bindP.x)); transformed += objectNormal * (uCutG.x + uCutG.w * smoothstep(.80, .60, bindP.y) * step(abs(bindP.x), .2) + uRound * t * (.5 + .5 * smoothstep(-.05, .12, bindP.z))); }`;

const TOP = /* glsl */ `
  float x = abs(vB.x), y = vB.y, z = vB.z, K = uLook, L = uLayer; bool arm = x > .185; bool front = z > .0;
  if (x > uCutG.y && arm) discard; if (y < uCutG.z && x < .25) discard;
  if (uSide.z > .5 && vB.x > .255 || uSide.w > .5 && vB.x < -.255) discard;
  float body = step(x, .185), a = atan(vB.x, z), neck = L < .5 ? .965 : .972; 
  float vee = 0.; if (L < .5) { vee = K == 0. ? .030 : K == 1. || K == 2. || K == 5. || K == 7. ? .055 : K == 8. ? .075 : .0; } else { vee = K == 10. ? .20 : K == 16. ? .24 : .03; }
  if (front && y > neck - vee * smoothstep(.055 + vee * .1, .0, x)) discard; if (y > neck) discard;
  bool suit = L > .5 && (K == 11. || K == 15.), bib = L > .5 && K == 12.;
  if (bib) { float strap = step(abs(x - .068 + .0 * y), .017); if (y > .83 && strap < .5) discard; if (x > .165) discard; if (!front && y > .80 && strap < .5) discard; if (front && y > .70 && x > .098 && strap < .5) discard; if (y < .70 && x > .25) discard; }
  if ((suit || bib) && y < .66 && z < -.125) discard;
  float op = uOpen; if (L > .5 && !suit && !bib && front && x < op * (.55 + .45 * smoothstep(.60, .74, y)) + .035 * smoothstep(.86, .97, y) * step(.001, op)) discard;
  vec2 p = arm ? vec2(atan(z + .01, y - (.88 - (x - .18) * .44)) * .055, x) : vec2(a * .155, y); if ((suit || bib) && y < .58) p = vec2(atan(x - .10, z) * .08, y);
  vec3 c = uA; float h = 0., r = .9, m = 0., seam = 0., st = 0.; float cuff = arm ? uCutG.y - x : 9., hem = y - uCutG.z;
  float fab = 0.;
  if (L < .5) fab = K == 4. || K == 6. ? 2. : K == 3. ? 7. : K == 2. ? 6. : K == 8. ? 5. : K == 7. ? 6. : 0.;
  else fab = K == 0. ? 5. : K == 1. || K == 9. ? 3. : K == 2. ? 1. : K == 3. ? (arm ? 4. : 7.) : K == 4. || K == 12. ? 6. : K == 5. ? 7. : K == 6. ? 8. : K == 7. ? 4. : K == 8. ? 8. : K == 10. ? 2. : K == 11. || K == 15. ? 6. : K == 13. ? 4. : K == 14. ? 5. : 5.;
  // colour first
  if (L < .5) { if (K == 7.) { float s = step(.5, fract(y / .088)); c = mix(uA, uB2, arm ? step(.5, fract(x / .09)) : s); } if (K == 2. && uSide.y > .5) { vec2 g = abs(fract(p / .036) - .5); c = mix(uA, uB2, .45 * step(.34, g.x) + .45 * step(.34, g.y)); } if (K == 4.) c = mix(uA, uB2, step(abs(y - .80), .017) + step(abs(y - .755), .007) * 1. ); if (K == 0. && uSide.x > .5) c = mix(uA, uB2, arm ? 1. : 0.); }
  else { if (K == 3.) c = arm ? uB2 : uA; if (K == 8.) c = y > .815 || (arm) ? uB2 : uA; if (K == 14. && arm) { float s = abs(p.x); c = mix(uA, uB2, ln(s - .010, .0042) + ln(s - .026, .0042)); } if (K == 14.) c = mix(c, uB2, arm ? 0. : 0.); if (K == 6.) c = mix(uA, uA * .8, step(y, .72)); if (K == 9. || K == 1.) c = y > .865 && !arm ? uB2 : uA; if (K == 15.) { c = uA; float pad = arm ? step(abs(x - .30), .03) : step(abs(y - .36), .045); c = mix(c, uA * .82, pad); } if (K == 11.) c = uA; if (K == 16.) { c = uA; float wv = sin(p.x * 60. + sin(y * 40.) * 1.2) * sin(y * 52.); c = mix(c, uB2, smoothstep(.55, .62, wv) * .85); } }
  cloth(fab, p, c, h, r);
  h += crease(p, arm ? smoothstep(.05, .0, abs(x - .285)) + .25 : .25 + .75 * smoothstep(.11, .0, hem)) * (fab == 3. ? .4 : 1.);
  // seams where sleeves and sides are sewn on
  float s1 = x - .183; if (L > .5 || K != 4.) { h -= .0018 * ln(s1, .0016); seam = max(seam, ln(s1, .0014)); st = max(st, sew(p.y + p.x, s1 - .006)); } if (!arm) { float sd = abs(a) - 1.57; h -= .0014 * ln(sd * .155, .0014); seam = max(seam, .6 * ln(sd * .155, .0012)); }
  // ribbed ends, or a turned and stitched hem
  bool ribbed = L < .5 ? (K == 3. || K == 4. || K == 6.) : (K == 0. || K == 3. || K == 10. || K == 14.); float band = .030;
  if (ribbed) { float e = max(step(cuff, band), body * step(hem, band)); if (e > .5) { c = (L > .5 && (K == 3. || K == 0.)) ? uC2 : L < .5 ? uA * .88 : uB2; if (L > .5 && K == 3.) { float q = arm ? cuff : hem; c = mix(c, uA, ln(q - .012, .0025) + ln(q - .020, .0025)); } h = .002 + rib(p.x + (arm ? 0. : 0.)); r = .95; } seam = max(seam, .7 * max(ln(cuff - band, .0015), body * ln(hem - band, .0015))); }
  else if (!suit && !bib) { st = max(st, max(arm ? sew(p.x, cuff - .012) : 0., body * sew(p.x, hem - .012))); h += .0012 * max(step(cuff, .012), body * step(hem, .012)); }
  // what closes it
  if (front && !arm) {
    if (L < .5) { float pl = (K == 1. || K == 5. || K == 7.) ? step(.87, y) : K == 2. || K == 8. ? 1. : 0.; if (pl > .5) { h += .0014 * step(x, .012); st = max(st, sew(y, x - .011)); float bt = length(vec2(vB.x, mod(y - .012, .047) - .0235)); if (K != 5. || y > .88) { h += .0016 * smoothstep(.0052, .004, bt); c = mix(c, K == 2. ? vec3(.94) : uB2, smoothstep(.0052, .0044, bt)); } }
      if (K == 3.) { float pk = step(abs(y - .675), .046) * step(x, .105 - .45 * max(0., y - .665)); float e = max(ln(x - (.105 - .45 * max(0., y - .665)), .0016) * step(abs(y - .675), .046), max(ln(y - .721, .0016), 0.) * step(x, .08)); h += .0022 * pk; st = max(st, e); seam = max(seam, .8 * e); for (int i = 0; i < 2; i++) { float sx = vB.x - (i == 0 ? .028 : -.028) - .004 * sin(y * 60.); float cd = ln(sx, .0032) * step(.80, y) * step(y, .925); h += .003 * cd; c = mix(c, uB2, cd); c = mix(c, uMetal, ln(sx, .0040) * step(abs(y - .803), .008)); } } }
    else {
      float zip = (K == 2. || K == 5. || K == 3. || K == 10. || K == 16.) ? 0. : 1.; float ex = op > .001 ? x - op * (.55 + .45 * smoothstep(.60, .74, y)) - .004 : x; if (K == 7.) ex = abs(vB.x - .035 - .10 * max(0., y - .74)); if (bib) zip = 0.;
      if (zip > .5) { float t = ln(ex, .0044); float tooth = step(.5, fract(y * 210.)); c = mix(c, uMetal * (.45 + .55 * tooth), t); m = mix(m, .9, t); r = mix(r, .3, t); h += .0018 * t; st = max(st, sew(y, ex - .012)); if (length(vec2(ex, (y - .865) * .5)) < .006) { c = uMetal; m = 1.; r = .2; h += .003; } }
      else if (!bib) { float px = op > .001 ? ex - .008 : vB.x; h += .0016 * step(abs(px), .012); st = max(st, sew(y, px - .012)); float bt = length(vec2(px, mod(y, .052) - .026)); if (K != 16.) { h += .002 * smoothstep(.0068, .005, bt); float bq = smoothstep(.0068, .0056, bt); c = mix(c, K == 5. ? uC2 : uMetal, bq); m = mix(m, K == 5. ? 0. : .9, bq); r = mix(r, .3, bq); } }
      // pockets
      vec2 q = vec2(x - .098, y - .69); if (K == 4. || K == 5. || K == 6. || K == 2. || K == 11.) { vec2 w = K == 2. ? vec2(.030, .030) : vec2(.036, .040); vec2 o = K == 2. ? vec2(x - .088, y - .825) : q; float ins = step(abs(o.x), w.x) * step(abs(o.y), w.y); float edge = max(ln(abs(o.x) - w.x, .0015) * step(abs(o.y), w.y), ln(abs(o.y) - w.y, .0015) * step(abs(o.x), w.x)); h += .0035 * ins; st = max(st, max(sew(o.y, abs(o.x) - w.x + .005) * step(abs(o.y), w.y), sew(o.x, abs(o.y) - w.y + .005) * step(abs(o.x), w.x))); seam = max(seam, edge); float fl = ins * step(w.y - .020 - .2 * (w.x - abs(o.x)) * .5, o.y); h += .003 * fl; c = mix(c, c * 1.1, fl); float bt = length(o - vec2(0., w.y - .022)); c = mix(c, uMetal, smoothstep(.0055, .0045, bt)); m = mix(m, .9, smoothstep(.0055, .0045, bt)); }
      if (K == 0. || K == 1. || K == 8. || K == 9. || K == 13. || K == 14.) { float sl = (x - .085) * .5 + (y - .69) * .86, al = (x - .085) * .86 - (y - .69) * .5; float w = ln(sl, .004) * step(abs(al), .034); h -= .004 * w; c = mix(c, K == 14. ? uB2 : c * .45, w * .8); st = max(st, sew(al, abs(sl) - .008) * step(abs(al), .038)); }
      if (K == 7.) { for (int i = 0; i < 2; i++) { vec2 o = vec2(vB.x + (i == 0 ? .085 : -.095), y - (i == 0 ? .84 : .71)); float w = ln(o.y - o.x * .5, .003) * step(abs(o.x), .032); c = mix(c, uMetal * (.5 + .5 * step(.5, fract(o.x * 210.))), w); m = mix(m, .9, w); } float lp = step(.86, y) * step(x, .03 + (y - .86) * .7) * step(.022, x); h += .004 * lp; seam = max(seam, .8 * ln(x - (.03 + (y - .86) * .7), .002) * step(.86, y)); }
      if (K == 2.) { float yk = ln(y - .868 + .1 * x, .0014); h -= .001 * yk; st = max(st, sew(vB.x, y - .862 + .1 * x)); float vs = ln(x - .055 - .12 * (y - .64), .0012) * step(y, .79); st = max(st, vs); }
      if (K == 11. || K == 15.) { float bl = step(abs(y - .665), .011); h += .003 * bl; c = mix(c, K == 15. ? uB2 : uA * .7, bl); float bk = step(abs(vB.x), .016) * bl; c = mix(c, uMetal, bk); m = mix(m, .9, bk); }
      if (bib) { float pk = step(x, .052) * step(abs(y - .785), .032); h += .003 * pk; float e = max(ln(x - .052, .0015) * step(abs(y - .785), .032), ln(abs(y - .785) - .032, .0015) * step(x, .052)); seam = max(seam, e); st = max(st, max(sew(y, x - .047) * step(abs(y - .785), .032), sew(vB.x, abs(y - .785) - .027) * step(x, .052))); float bt = length(vec2(x - .068, y - .832)); float bq = smoothstep(.0125, .011, bt); c = mix(c, uMetal, bq); m = mix(m, .95, bq); r = mix(r, .25, bq); h += .004 * bq; st = max(st, sew(vB.x, y - .842)); }
    }
  }
  if (L > .5 && (K == 15.) && arm) { float e = ln(abs(x - .245) - .006, .002); h += .003 * e; }
  if (L > .5 && K == 4.) { float yk = ln(y - .87, .0016) * body; h -= .0014 * yk; st = max(st, body * sew(vB.x, y - .864)); } 
  if (L > .5 && K == 4. && uSide.x > .5) { float b1 = step(abs(y - .735), .013) * body + step(abs(y - .655), .013) * body + step(abs(x - .36), .012) * step(.185, x) + body * step(abs(x - .088), .011) * step(.735, y); b1 = min(b1, 1.); vec2 g2 = fract(vec2(vB.x + vB.y, vB.x - vB.y) * 190.); c = mix(c, vec3(.86, .88, .84) + .5 * vec3(step(.5, g2.x) * step(.5, g2.y)), b1); r = mix(r, .25, b1); h += .001 * b1; }
  if (L > .5 && (K == 13. || K == 6.)) { float fl = max(step(hem, .022) * body * (K == 13. ? 1. : 0.), step(cuff, .024) * (K == 13. ? 1. : 0.)); if (fl > .5) { c = uB2; cloth(7., p * 1.3, c, h, r); h += .006; } }
  vec3 thread = (fab == 1. || K == 12. && L > .5) ? vec3(.80, .48, .16) : mix(c * 1.55 + .05, c * .55, step(.45, dot(c, vec3(.33)))); c = mix(c, c * .42, seam * .75); c = mix(c, thread, st * .8); h += .0006 * st;
  // the official face and name
  vec4 pr = vec4(0.); if (!front && !arm && z < -.01) { vec2 q = vec2(.5 - vB.x / .255, (y - uPrint.y) / .24); if (q.x > 0. && q.x < 1. && q.y > 0. && q.y < 1.) pr = texture2D(uArt, vec2(.5 + q.x * .5, .5 + q.y * .5)) * uPrint.w; }
  if (front && !arm) { vec2 q = uPrint.z > .5 ? vec2(.5 + vB.x / .20, (y - .70) / .20) : vec2(.5 + (vB.x - .088) / .068, (y - .80) / .068); if (q.x > 0. && q.x < 1. && q.y > 0. && q.y < 1.) pr = texture2D(uArt, vec2(q.x * .5, .5 + q.y * .5)) * uPrint.x; }
  if (arm && vB.x < 0. && uPrint.w > .5) { vec2 q = vec2(.5 + p.x / .052, 1. - (x - .205) / .052); if (q.x > 0. && q.x < 1. && q.y > 0. && q.y < 1.) { vec4 t = texture2D(uArt, vec2(.594 + q.x * .312, .18 + q.y * .312)); pr = mix(pr, t, t.a); } }
  c = mix(c, pr.rgb, pr.a * .96); h += .0007 * pr.a; r = mix(r, .6, pr.a * .6);
  // edges fall into shade
  float ed = min(min(cuff, body > .5 && !suit && !bib ? hem : 9.), 9.); c *= .72 + .28 * smoothstep(.0, .010, ed); if (!gl_FrontFacing) c = (L > .5 && (K == 13. || K == 6.) ? uB2 : uC2) * .45;
`;
const LEG = /* glsl */ `
  float x = abs(vB.x), y = vB.y, z = vB.z, K = uLook; if (y < uCutG.z || y > .735) discard; if (z < -.125) discard; if (uCut.x > .5 && vB.x > .005 && y < .30 || uCut.y > .5 && vB.x < -.005 && y < .30) discard;
  float a = atan(x - .10, z); vec2 p = y < .56 ? vec2(a * .08, y) : vec2(atan(vB.x, z) * .15, y); vec3 c = uA; float h = 0., r = .9, m = 0., st = 0., seam = 0., hem = y - uCutG.z;
  float fab = K == 0. ? 1. : K == 1. || K == 8. ? 6. : K == 2. ? 7. : K == 3. ? 6. : K == 4. ? 6. : K == 5. ? 0. : K == 6. ? 5. : K == 7. ? 0. : 6.;
  if (K == 0.) { float fd = smoothstep(.07, .0, x - .10 + .02) * smoothstep(.0, .12, z) * (smoothstep(.16, .0, abs(y - .48)) * .5 + smoothstep(.06, .0, abs(y - .29)) * .6); c = mix(c, c * 1.9 + .06, fd * .6); }
  if (K == 6.) { float s = abs(a - 1.57); c = mix(c, uB2, ln((s - .10) * .08, .0038) + ln((s - .34) * .08, .0038)); }
  cloth(fab, p, c, h, r); h += crease(p, .2 + .8 * smoothstep(.06, .0, abs(y - .30)) + .9 * smoothstep(.07, .0, hem)) * (K == 7. ? .35 : 1.);
  float os = (abs(a) - 1.57) * .08; if (a > 0.) { seam = max(seam, ln(os, .0014)); h -= .0014 * ln(os, .0015); st = max(st, sew(y, os - .005)); } float in1 = (abs(a) - 1.57) * .08; if (a < 0. && y < .5) seam = max(seam, .6 * ln(in1, .0012));
  if (K == 2.) { float e = step(hem, .028); if (e > .5) { c = uA * .85; h = .003 + rib(p.x); } seam = max(seam, .7 * ln(hem - .028, .0015)); } else { st = max(st, sew(p.x, hem - .010)); h += .001 * step(hem, .010); }
  if (K == 5. || K == 3.) { float cr = ln(a * .08, .0016) * step(.0, z) * step(y, .60); h += .002 * cr; c = mix(c, c * 1.18, cr * .6); }
  if (K == 1. || K == 8.) { vec2 o = vec2((a - 1.25) * .08, y - .42); float ins = step(abs(o.x), .038) * step(abs(o.y), .046), fl = ins * step(.022, o.y); h += .006 * ins + .003 * fl; c = mix(c, c * .93, ins); float e = max(ln(abs(o.x) - .038, .0016) * step(abs(o.y), .046), ln(abs(o.y) - .046, .0016) * step(abs(o.x), .038)); seam = max(seam, e); st = max(st, max(sew(o.y, abs(o.x) - .033) * step(abs(o.y), .046), sew(o.x, o.y - .027) * ins)); float bt = length(o - vec2(0., .028)); c = mix(c, uMetal, smoothstep(.006, .005, bt)); m = mix(0., .9, smoothstep(.006, .005, bt)); vec2 f = vec2((a - 1.25) * .08, y - .42) / .052 + .5; f.y += .22; if (f.x > 0. && f.x < 1. && f.y > 0. && f.y < 1.) { vec4 t = texture2D(uArt, vec2(.594 + f.x * .312, .18 + f.y * .312)); c = mix(c, t.rgb, t.a); } }
  if (K == 8.) { float kp = step(abs(y - .29), .055) * step(.0, z); h += .003 * kp; c = mix(c, uB2, kp * .9); seam = max(seam, ln(abs(y - .29) - .055, .0016) * step(.0, z)); }
  float pk = ln((x - .125) + (y - .635) * .55, .002) * step(abs(y - .635), .042) * step(0., z); seam = max(seam, pk); st = max(st, sew(y, (x - .125) + (y - .635) * .55 + .006) * step(abs(y - .635), .042) * step(0., z)); float fl2 = ln(vB.x, .0018) * step(.56, y) * step(0., z); seam = max(seam, fl2);
  float belt = step(abs(y - .692), .013); if (belt > .5) { vec3 b = K == 2. || K == 6. || K == 7. ? uA * .85 : uC2; c = b; h += .004; r = .45; float bk = step(x, .022) * step(0., z); float hole = step(x, .014) * step(abs(y - .692), .006); if (K != 2. && K != 6. && K != 7.) { c = mix(c, uMetal, bk * (1. - hole)); m = bk * (1. - hole); r = mix(r, .22, bk); } }
  vec3 th = K == 0. ? vec3(.80, .48, .16) : mix(c * 1.6 + .04, c * .5, step(.45, dot(c, vec3(.33)))); c = mix(c, c * .42, seam * .75); c = mix(c, th, st * .8); c *= .7 + .3 * smoothstep(0., .012, hem); c *= .78 + .22 * smoothstep(.0, .035, x + max(0., y - .56)); if (!gl_FrontFacing) c = uA * .3;
`;
const SHOE = /* glsl */ `
  float x = abs(vB.x), y = vB.y, z = vB.z, K = uLook, H = K == 0. ? .135 : K == 1. ? .165 : K == 2. ? .088 : K == 3. ? .078 : K == 4. ? .19 : K == 5. ? .23 : .060; if (x > .25 || z < -.16 && y > .1 || y > H + .012 * smoothstep(.06, -.03, z)) discard; if (uCut.x > .5 && vB.x > .005 || uCut.y > .5 && vB.x < -.005) discard;
  vec2 p = vec2(atan(x - .10, z - .02) * .09, y); vec3 c = uA; float h = 0., r = .7, m = 0., st = 0., seam = 0.; float sole = K == 2. ? .034 + .014 * smoothstep(.08, -.05, z) : K == 4. ? .040 : K == 1. ? .030 : .024; 
  cloth(K == 0. ? 6. : K == 1. || K == 3. ? 4. : K == 2. ? 8. : K == 4. ? 3. : K == 5. ? 5. : 4., p * 1.0, c, h, r); if (K == 5.) r = .2;
  if (K == 0.) { float toe = step(.118, z + .25 * (y - .03)); c = mix(c, uB2, toe * step(y, .075)); seam = max(seam, ln(z + .25 * (y - .03) - .118, .0016)); float dx = vB.x - sign(vB.x) * .165; vec2 o = vec2(z + .005, y - .095); if (x > .125) { vec2 f = o / .05 + .5; if (f.x > 0. && f.x < 1. && f.y > 0. && f.y < 1.) { if (vB.x < 0.) f.x = 1. - f.x; vec4 t = texture2D(uArt, vec2(.594 + (1. - f.x) * .312, .18 + f.y * .312)); c = mix(c, vec3(1.), smoothstep(.5, .46, length(f - .5))); c = mix(c, t.rgb, t.a); } } }
  if (K == 2.) { float sw = sin((z * 1.0 + y * 1.4) * 95.); c = mix(c, uC2, smoothstep(.55, .7, sw) * step(.11, x) * step(sole, y)); c = mix(c, uB2, step(.125, z) * .9); }
  if (K == 1.) { st = max(st, max(sew(p.x, y - .125), sew(p.x, y - .068) * step(.05, z))); seam = max(seam, ln(y - .125, .0015)); }
  if (K == 3.) { float s = step(abs(z - .07), .012) * step(.05, y); c = mix(c, uC2, s); h += .003 * s; }
  if (K == 4.) { float s = step(abs(y - .075), .010) + step(abs(y - .135), .010); c = mix(c, uC2, min(s, 1.)); h += .004 * min(s, 1.); }
  if (K == 6.) { float s = step(abs(z - .09), .016) + step(abs(z + .0), .014) ; if (s < .5 && y > sole) discard; }
  if (K == 0. || K == 1. || K == 2.) { float q = abs(x - .10); float lace = step(q, .030) * step(.035, z) * step(sole + .02, y) * step(z, .115); float cr = abs(sin((z + y * 1.2) * 150. + (x - .10) * 45.)), l = smoothstep(.72, .86, cr) * lace; h += .003 * l - .001 * lace; c = mix(c, c * .6, lace * (1. - l)); c = mix(c, K == 1. ? uC2 : vec3(.95), l); }
  float so = step(y, sole); if (so > .5) { c = K == 1. || K == 5. ? uB2 : uB2; float tr = step(.5, fract(p.x * 70.)) * step(y, .011); h = .004 * tr; r = .75; c = mix(c, uC2, ln(y - sole + .007, .002)); c *= y < .010 ? .7 : 1.; } seam = max(seam, ln(y - sole, .0016)); c = mix(c, c * .4, seam * .7); c = mix(c, c * 1.6 + .05, st * .7); c *= .75 + .25 * smoothstep(0., .01, H - y); if (!gl_FrontFacing) c = uA * .25;
`;
const shell = (kind: "top" | "leg" | "shoe", u: Record<string, THREE.IUniform>) => {
  const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.9 });
  m.onBeforeCompile = (q) => {
    Object.assign(q.uniforms, u); q.vertexShader = q.vertexShader.replace("#include <common>", "#include <common>\nattribute vec3 bindP; varying vec3 vB; uniform vec4 uCutG; uniform float uRound;").replace("#include <begin_vertex>", `#include <begin_vertex>\n${VERT_IN(kind)}`);
    q.fragmentShader = q.fragmentShader.replace("#include <common>", `#include <common>\n${COMMON}\nuniform vec4 uCut; float gH, gR, gM;`).replace("#include <map_fragment>", `${kind === "top" ? TOP : kind === "leg" ? LEG : SHOE}\n diffuseColor.rgb = c; gH = h; gR = r; gM = m;`).replace("#include <roughnessmap_fragment>", "float roughnessFactor = gR;").replace("#include <metalnessmap_fragment>", "float metalnessFactor = gM;").replace("#include <normal_fragment_maps>", "normal = bumpN(normal, -vViewPosition, gH * uScaleH, faceDirection);").replace("uniform vec4 uCut;", "uniform vec4 uCut; uniform float uScaleH;");
  }; m.customProgramCacheKey = () => "dgl-wear-" + kind; return m;
};
const C = (c: number) => new THREE.Color(c);
/** The layers one character puts on, innermost first. */
export function dress(w: Wear, art: THREE.Texture, cut: THREE.Vector4, round: number, scale: number, patchy: boolean): { part: "top" | "leg" | "shoe"; mat: THREE.Material }[] {
  const out: { part: "top" | "leg" | "shoe"; mat: THREE.Material }[] = [], metal = C(0xcfd3d8);
  const add = (part: "top" | "leg" | "shoe", look: number, layer: number, cutG: number[], a: number, b: number, c: number, open: number, print: [number, number, number, number], side = 0) => out.push({ part, mat: shell(part, { uA: { value: C(a) }, uB2: { value: C(b) }, uC2: { value: C(c) }, uMetal: { value: metal }, uCutG: { value: new THREE.Vector4(...(cutG as [number, number, number, number])) }, uSide: { value: new THREE.Vector4(side, layer === 0 && w.top[3] ? 1 : 0, cut.z, cut.w) }, uOpen: { value: open }, uLayer: { value: layer }, uLook: { value: look }, uArt: { value: art }, uPrint: { value: new THREE.Vector4(...print) }, uRound: { value: round }, uCut: { value: cut }, uScaleH: { value: scale } }) });
  const o = w.outer, suit = o && ["flightsuit", "spacesuit"].includes(o[0]), bib = o?.[0] === "overalls", shut = o && !w.open && !bib && !suit;
  if (!suit && !(shut && ["spacesuit"].includes(o![0]))) { const t = CUT_TOP[w.top[0]]; add("top", TOPS.indexOf(w.top[0]), 0, t, w.top[1], w.top[2] ?? w.top[1], w.top[2] ?? 0x22252b, 0, [o ? 0 : 1, 0.69, ["tee", "hoodie", "sweater"].includes(w.top[0]) ? 1 : 0, o && !bib ? 0 : 1], patchy ? 1 : 0); }
  if (w.legs && !suit && !bib) { const l = CUT_LEG[w.legs[0]]; add("leg", LEGS.indexOf(w.legs[0]), 0, [l[0], 0, l[1], l[2]], w.legs[1], w.legs[2] ?? 0x2a1c12, w.legs[2] ?? 0x3a2314, 0, [0, 0, 0, 0]); }
  add("shoe", SHOES.indexOf(w.shoes[0]), 0, [w.shoes[0] === "moon" ? 0.026 : 0.011, 0, 0, 0], w.shoes[1], w.shoes[2], w.shoes[3] ?? 0x22252b, 0, [0, 0, 0, 0]);
  if (o) { const t = CUT_OUT[o[0]]; add("top", OUTERS.indexOf(o[0]), 1, t, o[1], o[2], o[3] ?? 0x22252b, w.open ?? 0, [bib ? 0 : ["spacesuit", "flightsuit"].includes(o[0]) ? 1 : 1, 0.69, 0, bib ? 0 : 1], patchy ? 1 : 0); }
  return out;
}
