/* ==========================================================================
   WebGL shaders: the nebula, the galaxy, and the yogi lit live by his chakras
   ========================================================================== */

/* A single full-screen triangle */
const VERTEX_SHADER = `
attribute vec2 a;
void main() {
  gl_Position = vec4(a, 0., 1.);
}`;

/* Hash, value noise and fractal noise shared by both fragment shaders */
const NOISE = `
precision highp float;

float h(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float vn(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(h(i), h(i + vec2(1, 0)), f.x),
             mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y);
}

float fbm(vec2 p) {
  float s = 0., a = .5;
  for (int i = 0; i < 5; i++) {
    s += a * vn(p);
    p = mat2(1.6, 1.2, -1.2, 1.6) * p;
    a *= .5;
  }
  return s;
}
`;

/* The nebula, drawn small into its own texture */
const NEBULA_SHADER = NOISE + `
uniform vec2 res;
uniform float t, asp;
uniform vec3 acc;
uniform vec2 pan;

void main() {
  vec2 p = (gl_FragCoord.xy / res - .5) * vec2(asp, 1.) * 2. + pan;
  vec2 q = vec2(fbm(p * .9 + t * .015), fbm(p * .9 + vec2(5.2, 1.3) - t * .012));
  vec2 r = vec2(fbm(p + 2.6 * q + vec2(1.7, 9.2) + t * .02),
                fbm(p + 2.6 * q + vec2(8.3, 2.8) - t * .017));
  float f = fbm(p * 1.1 + 2.4 * r);

  vec3 c = vec3(.030, .012, .036);
  c += vec3(.40, .075, .085) * pow(f, 2.6) * 1.4;
  c += vec3(.06, .10, .42) * pow(q.y * r.x * 2., 2.2) * 1.15;
  c += vec3(1., .40, .15) * pow(max(r.y * f * 1.9 - .24, 0.), 2.) * .62;
  c += acc * pow(max(f * r.x * 2.1 - .14, 0.), 1.8) * .6;
  c *= .55 + .6 * smoothstep(.25, .7, q.x);

  gl_FragColor = vec4(sqrt(c), 1.);
}`;

/* The final picture: nebula, stars, galaxy, sun, shadow, the lit figure and dust */
const COMPOSITE_SHADER = NOISE + `
uniform sampler2D neb, body, mats, alb;
uniform vec2 res, anc, cam;
uniform float S, t, rise, px;
uniform vec4 L[7];
uniform float Y[7];
uniform vec3 acc;

float star(vec2 p, float th) {
  vec2 i = floor(p), f = fract(p) - .5;
  float r = h(i);
  if (r < th) return 0.;
  vec2 o = vec2(h(i + 7.1), h(i + 3.7)) - .5;
  float d = length(f - o * .7);
  return exp(-d * d * 260.) * (.55 + .45 * sin(t * (.6 + r * 2.) + r * 90.)) + .03 * exp(-d * 26.);
}

/* his spine leans a little: the sideways place of the chakra at each height */
float spx(float y) {
  return -.34 + .76 * smoothstep(4.4, 6.7, y) + .1 * smoothstep(6.7, 9., y);
}

void main() {
  vec2 f = gl_FragCoord.xy, uv = f / res;
  vec2 w = cam + (f - anc) / S;

  /* nebula and stars */
  vec3 nb = texture2D(neb, uv).rgb;
  nb *= nb;
  vec3 c = nb * nb * 1.5 + nb * .1;
  vec2 sp = f / px;
  c += vec3(1., .93, .84) * star(sp / 38. + cam * .25, .8) * .6
     + vec3(1., .82, .62) * star(sp / 90. + cam * .5 + 9., .78) * .8;

  /* the galaxy disc he sits on */
  vec2 q = vec2(w.x, (w.y - .15) / .2);
  float r = length(q), a = atan(q.y, q.x);
  float arm = .5 + .5 * sin(a * 2. + log(r + .3) * 5. - t * .22);
  arm = mix(arm, 1., .25) * (.45 + .9 * vn(vec2(cos(a + log(r + .3) * 2.4 - t * .07),
                                                sin(a + log(r + .3) * 2.4 - t * .07)) * 2.6 + r * .9));
  float disc = arm * exp(-r * .27) * smoothstep(1.2, 3., r) * 1.1 + exp(-r * .75) * .7;
  vec3 dc = mix(vec3(1., .78, .5), mix(vec3(.80, .30, .10), acc, .35), smoothstep(1., 6., r)) * disc;
  c += dc * .62;

  /* halo around him */
  float ba = 0.;
  float ha = length((w - vec2(0., 4.6)) / vec2(3.7, 5.));
  c += mix(vec3(.85, .34, .12), acc, .45) * exp(-ha * ha * 1.6) * .2;

  /* a low sun behind his right shoulder, where the light in the photograph comes from */
  vec2 su = w - vec2(2.5, 6.1);
  float sd = dot(su, su);
  c += mix(vec3(1., .50, .17), acc, .18) * (exp(-sd * .62) * .5 + exp(-sd * .11) * .24);

  /* soft shadow he and the mat cast on the dust below */
  vec2 g0 = (w - vec2(-4., -1.757)) / vec2(8.918, 11.31);
  vec2 gs = g0 + vec2(.02, .045);
  if (gs.x > 0. && gs.x < 1. && gs.y > 0. && gs.y < 1.)
    c *= 1. - .6 * texture2D(mats, gs, 5.).r * smoothstep(1.4, -.6, w.y)
         * smoothstep(0., .12, gs.x) * smoothstep(1., .88, gs.x) * smoothstep(0., .06, gs.y);

  /* he breathes: a gentle sway of the upper body */
  vec2 b = w;
  float calm = smoothstep(3.3, 2.7, abs(w.x));
  b.x /= 1. + .012 * calm * sin(t * .9) * exp(-pow((w.y - 4.6) / 1.6, 2.));
  b.y -= .03 * calm * sin(t * .9) * smoothstep(2., 6., w.y);
  vec2 g = (b - vec2(-4., -1.757)) / vec2(8.918, 11.31);

  if (g.x > 0. && g.x < 1. && g.y > 0. && g.y < 1.) {
    vec4 T = texture2D(body, g), m4 = texture2D(mats, g);
    T.a = m4.r;
    ba = T.a;
    if (T.a > .01) {
      vec3 n;
      n.xy = T.xy * 2. - 1.;
      n.z = sqrt(max(1. - dot(n.xy, n.xy), 0.));
      vec3 p = vec3(b, 1.);

      /* undo the film curve used below, so the photograph keeps its own look, then cool it for night */
      vec3 ph = min(texture2D(alb, g).rgb, vec3(.985)), al = pow(ph, vec3(2.2));
      vec3 k = -log(1. - pow(ph, vec3(1.613))) / 1.45 * mix(vec3(1., .9, .84), vec3(.8) + acc * .25, .28);
      k += al * (acc * .35 + vec3(.09, .035, .03))
         + pow(1. - n.z, 2.) * mix(vec3(1., .5, .2), acc, .4) * (.08 + al) * .7;

      /* the seven chakra lights */
      for (int i = 0; i < 7; i++) {
        vec3 l = vec3(spx(Y[i]), Y[i], 2.15) - p;
        float d2 = dot(l, l);
        k += L[i].rgb * L[i].a * (.25 + .75 * max(dot(n, normalize(l)), 0.)) / (1. + d2 * d2 * .3) * (al * 2.6 + .03);
      }

      /* soften the outline into the sky */
      float wr = 1. - texture2D(mats, g, 4.5).r;
      k = mix(k, k * .75 + c * 1.15, smoothstep(.08, .6, wr) * .6);

      /* energy rising up the spine */
      float in1 = smoothstep(.35, .6, b.y) * smoothstep(rise + .25, rise - .15, b.y);
      float fl = .6 + .4 * sin(b.y * 5. - t * 3.2);
      k += in1 * (mix(acc, vec3(1.), .35) * exp(-abs(b.x - spx(b.y)) * 22.) * fl * .38
                + acc * exp(-abs(b.x - spx(b.y)) * 5.) * .12);

      c = mix(c, k, T.a);
    }
  }
  c += dc * .75 * (1. - .8 * ba) * smoothstep(.25, -.5, w.y) * exp(-r * .05);

  /* dust drifts in front, so the mat settles into the scene */
  float fg = fbm(vec2(w.x * .42 - t * .03, w.y * .75 + t * .015) + fbm(w * .5 + 4.) * 1.3);
  fg *= smoothstep(.1, -1.5, w.y + .11 * (w.x - .4) * sign(.4 - w.x) * .6);
  c = mix(c, nb * nb * 1.5 + mix(vec3(.30, .10, .07), acc * .35, .3) * (.12 + fg * .8), clamp(fg * 1.05, 0., .8));

  /* vignette, film curve and a little grain */
  vec2 v = uv - .5;
  c *= 1. - dot(v, v) * .8;
  c = 1. - exp(-c * 1.45);
  c = pow(c, vec3(.62));
  c += (h(f + fract(t)) - .5) / 110.;

  gl_FragColor = vec4(c, 1.);
}`;
