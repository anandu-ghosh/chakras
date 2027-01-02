/* ==========================================================================
   The seven chakras
   Loads the page text and chakra settings from data/chakras.json, builds the
   seven sections, and draws the sky, the yogi and the lotuses as you scroll.
   ========================================================================== */

(async () => {
  const root = document.documentElement;
  root.classList.add("js");

  const $ = (selector) => document.querySelector(selector);
  const $$ = (selector) => [...document.querySelectorAll(selector)];

  /* ---------- data ---------- */

  const data = await fetch("data/chakras.json").then((r) => r.json());
  const LANG = data.languages;
  const FONT = data.fonts;
  const ART = data.images;

  /* id, colour (k), height on the spine (y), petal count (p), colour as rgb */
  const C = data.chakras.map((c) => ({
    id: c.id,
    k: c.colour,
    y: c.height,
    p: c.petals,
    rgb: [1, 3, 5].map((i) => parseInt(c.colour.slice(i, i + 2), 16)),
    breath: c.breath /* { rounds, phases: [[kind, seconds, cue?], ...] } */,
  }));

  /* ---------- build the page ---------- */

  $("#seven").outerHTML = C.map(
    (c, i) =>
      `<section class="ch${i % 2 ? " rt" : ""}" id="${c.id}" style="--k:${c.k}">
         <div class="in"><div class="copy"></div></div>
       </section>`,
  ).join("");

  $("#labels").innerHTML = C.map((c) => `<a href="#${c.id}" style="--k:${c.k}"></a>`).join("");

  $("#rail").innerHTML = C.map(
    (c) => `<a href="#${c.id}" style="--k:${c.k}"><span></span></a>`,
  ).join("");

  /* one mood button per chakra, root to crown */
  $("#mood .moods").innerHTML = C.map(
    (c, i) => `<button type="button" data-i="${i}" style="--k:${c.k}"></button>`,
  ).join("");

  const labels = $$("#labels a");
  const rails = $$("#rail a");
  const secs = [$("#top"), ...$$(".ch"), $("#whole")];

  /* guided breaths: which chakra (k), the current phase, and how full the breath is (level) */
  const breath = { k: -1, phase: "", n: 0, level: 0, target: 0, tau: 1, timers: [], run: 0 };
  const panel = $("#breath");

  /* ---------- languages ---------- */

  let lang = "en";
  let lw = [];

  function say(l) {
    lang = l;
    const t = LANG[l];
    root.lang = l;

    /* load the script's fonts the first time a language is picked */
    if (FONT[l] && !$("#f-" + l)) {
      const link = document.createElement("link");
      link.id = "f-" + l;
      link.rel = "stylesheet";
      link.href = `https://fonts.googleapis.com/css2?family=${FONT[l]}&display=swap`;
      document.head.append(link);
    }

    $("#top h1").textContent = t.title;
    $("#top p").textContent = t.intro;
    $("#top .btn").textContent = t.begin;

    const fields = ["where", "element", "closeBy", "seedSound", "practice"];

    $$(".ch .copy").forEach((el, i) => {
      const c = t.chakras[i];

      /* only Latin letters may be split: Indic letters join, so those names move as one */
      const parts = l === "en" ? [...c.name] : [c.name];
      const letters = parts
        .map((ch, j) => `<i aria-hidden="true" style="--n:${j}">${ch}</i>`)
        .join("");
      const facts = fields.map((f) => `<dt>${t.fieldLabels[f]}</dt><dd>${c[f]}</dd>`).join("");

      el.innerHTML = `
        <h2 aria-label="${c.name}">${letters}</h2>
        <p class="en">${c.type}</p>
        <p class="t">${c.text}</p>
        <p class="t">${c.body}</p>
        <dl>${facts}</dl>
        <div class="practice">
          <p class="pl">${t.checkIn.practiceLabel}</p>
          <p class="pn">${c.breathing.name}</p>
          <p class="ph">${c.breathing.how}</p>
          <button type="button" data-i="${i}">${t.checkIn.startBreathing}</button>
        </div>`;

      const short = l === "en" ? c.type.replace(" chakra", "") : c.name;
      labels[i].textContent = short;
      rails[i].firstChild.textContent = short;
      rails[i].setAttribute("aria-label", c.name);
    });

    $("#whole h2").textContent = t.whole.title;
    $("#whole .t").textContent = t.whole.text;
    $("#whole ol").innerHTML = t.whole.steps.map((s) => `<li>${s}</li>`).join("");
    $("#whole .btn").textContent = t.whole.back;
    $("footer p").textContent = t.footer;

    /* mood check-in */
    $("#mood h2").textContent = t.checkIn.title;
    $$("#mood .moods button").forEach((b, i) => (b.textContent = t.chakras[i].mood));
    $$("#mood .mood-links a").forEach((a) => (a.textContent = t.checkIn[a.dataset.t]));
    renderBreath();

    $$("#lang button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.l === l));
  }

  try {
    const saved = localStorage.getItem("chakra-lang");
    if (LANG[saved]) lang = saved;
  } catch {}
  say(lang);

  $("#lang").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;

    /* stay in the same chakra although the text changes length */
    const s = secs[Math.max(0, cur)];
    const before = s.getBoundingClientRect();
    const f = (H / 2 - before.top) / before.height;
    say(b.dataset.l);
    size();
    const after = s.getBoundingClientRect();
    scrollTo({ top: scrollY + after.top + f * after.height - H / 2, behavior: "instant" });

    try {
      localStorage.setItem("chakra-lang", lang);
    } catch {}
  });

  const still = matchMedia("(prefers-reduced-motion:reduce)");

  /* ---------- WebGL: nebula, galaxy, and a figure lit live by its chakras ---------- */

  const sky = $("#sky");
  let G = null;

  function initGL() {
    const opts = { alpha: false, antialias: false, powerPreference: "high-performance" };
    const gl = sky.getContext("webgl2", opts) || sky.getContext("webgl", opts);
    if (!gl) return null;

    const prog = (fs) => {
      const p = gl.createProgram();
      for (const [type, src] of [
        [gl.VERTEX_SHADER, VERTEX_SHADER],
        [gl.FRAGMENT_SHADER, fs],
      ]) {
        const s = gl.createShader(type);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
        gl.attachShader(p, s);
      }
      gl.bindAttribLocation(p, 0, "a");
      gl.linkProgram(p);
      const u = {};
      return { p, u: (n) => (n in u ? u[n] : (u[n] = gl.getUniformLocation(p, n))) };
    };

    const target = (w, h) => {
      const tx = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tx);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      for (const [k, v] of [
        [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
        [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
        [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
        [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
      ])
        gl.texParameteri(gl.TEXTURE_2D, k, v);
      const fb = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tx, 0);
      return { tx, fb, w, h };
    };

    const picture = (im) => {
      const t = target(1, 1);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, im);
      if (self.WebGL2RenderingContext && gl instanceof WebGL2RenderingContext) {
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      }
      return t;
    };

    /* one triangle that covers the screen */
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    return {
      gl,
      nb: prog(NEBULA_SHADER),
      co: prog(COMPOSITE_SHADER),
      body: picture(IMG.normals),
      mats: picture(IMG.mask),
      alb: picture(IMG.colour),
      neb: target(320, 200),
    };
  }

  /* live effects are an extra: until they run, or if the device drops them, the finished pictures stay on screen */
  const IMG = {};
  let drops = 0;

  const live = () => {
    try {
      G = initGL();
    } catch (e) {
      G = null;
      console.error(e);
    }
    root.classList.toggle("gl", !!G);
  };

  Promise.all(
    Object.entries(ART).map(
      ([key, src]) =>
        new Promise((ok, no) => {
          const img = new Image();
          img.onload = () => {
            IMG[key] = img;
            ok();
          };
          img.onerror = no;
          img.src = src;
        }),
    ),
  ).then(live, (e) => console.error(e));

  sky.addEventListener("webglcontextlost", (e) => {
    drops++;
    G = null;
    root.classList.remove("gl");
    if (drops < 3) e.preventDefault();
  });
  sky.addEventListener("webglcontextrestored", live);

  /* smoothstep */
  const ss = (a, b, v) => {
    v = Math.min(1, Math.max(0, (v - a) / (b - a)));
    return v * v * (3 - 2 * v);
  };

  /* his spine leans a little: the sideways place of the chakra at each height */
  const spx = (y) => -0.34 + 0.76 * ss(4.4, 6.7, y) + 0.1 * ss(6.7, 9, y);

  /* ---------- layout and camera ---------- */

  const fx = $("#fx");
  let x = fx.getContext("2d"); /* let: the share card borrows the lotus drawing for a moment */
  let soft = 1,
    slow = 0,
    W,
    H,
    D,
    Q,
    small;
  let mid = [],
    keys = [];

  function size() {
    W = Math.max(1, innerWidth);
    H = Math.max(1, innerHeight);
    D = Math.min(devicePixelRatio || 1, 2);
    Q = Math.min(D, W > 1500 ? 1 : 1.4) * soft;
    small = W <= 820;

    fx.width = W * D;
    fx.height = H * D;
    sky.width = W * Q;
    sky.height = H * Q;

    /* pin the text while the camera moves, if every chakra's text fits on screen */
    const tallest = Math.max(...$$(".ch .copy").map((e) => e.offsetHeight));
    root.classList.toggle("pin", !small && tallest < H - 136);
    lw = labels.map((e) => e.offsetWidth);

    /* the scroll position at the middle of each section */
    mid = secs.map((s) => {
      const r = s.getBoundingClientRect();
      return r.top + scrollY + (small ? H * 0.62 : r.height / 2);
    });
    mid[0] = Math.min(mid[0], H / 2);

    /* camera keyframes: whole figure, then each chakra close up, then whole figure */
    const full = small
      ? Math.min((W * 0.92) / 8.6, (H * 0.5) / 10.7)
      : Math.min((H * 0.82) / 10.7, (W * 0.5) / 8.6);
    const zoom = small ? Math.min(full * 1.5, H * 0.075) : full * 1.55;
    const overview = {
      x: 0.42,
      y: 3.95,
      ax: small ? 0.5 : 0.69,
      ay: small ? 0.355 : 0.51,
      S: full,
    };

    keys = [
      overview,
      ...C.map((c, i) => ({
        x: spx(c.y),
        y: c.y,
        ax: small ? 0.5 : i % 2 ? 0.29 : 0.7,
        ay: small ? 0.27 : 0.5,
        S: zoom,
      })),
      overview,
    ];
  }

  new ResizeObserver(size).observe(document.body);
  addEventListener("resize", size);
  size();
  document.fonts?.ready.then(size);

  /* ---------- opening screen: mood check-in ---------- */

  const mood = $("#mood");
  const behind = [$("main"), $("footer"), $("#labels"), $("#rail")];

  function openMood() {
    mood.hidden = false;
    behind.forEach((e) => (e.inert = true));
    root.style.overflow = "hidden";
    mood.focus();
  }

  function closeMood() {
    if (mood.hidden) return;
    behind.forEach((e) => (e.inert = false));
    root.style.overflow = "";
    mood.classList.add("leaving");
    setTimeout(
      () => {
        mood.hidden = true;
        mood.classList.remove("leaving");
      },
      still.matches ? 0 : 600,
    );
  }

  /* scroll to a section and move keyboard focus to its heading */
  function go(id) {
    const section = document.getElementById(id);
    section.scrollIntoView();
    const heading = section.querySelector("h1, h2");
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }

  mood.addEventListener("click", (e) => {
    const b = e.target.closest(".moods button");
    const a = e.target.closest(".mood-links a");
    if (b) {
      const i = +b.dataset.i;
      closeMood();
      go(C[i].id);
      startBreath(i, "mood", 3);
    } else if (a) {
      e.preventDefault();
      closeMood();
      go(a.getAttribute("href").slice(1));
    }
  });

  addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (!mood.hidden) closeMood();
    else if (breath.k >= 0) stopBreath();
  });

  /* ---------- guided breaths: each chakra has its own pattern, with short pauses in between ---------- */

  const SETTLE = 1600;

  /* the usual words for each kind of phase; a phase can name its own (e.g. "inLeft", "hum") */
  const CUE = { in: "breatheIn", out: "breatheOut", hold: "hold", rest: "pause" };

  function renderBreath() {
    if (breath.k < 0) return;
    const t = LANG[lang],
      words = t.checkIn,
      c = t.chakras[breath.k],
      ph = breath.phase,
      running = ph !== "" && ph !== "done";

    panel.querySelector(".kind").textContent =
      breath.from === "mood" ? c.kindLine : c.breathing.name;
    panel.querySelector(".cue").textContent =
      ph === "done" ? words.done : running ? words[breath.cue || CUE[ph]] : "";
    panel.querySelector(".count").textContent = running
      ? words.breathCount.replace("{n}", breath.n).replace("{total}", breath.total)
      : "";

    const toggle = panel.querySelector(".sound");
    toggle.textContent = sound ? words.soundOn : words.soundOff;
    toggle.classList.toggle("off", !sound);
    panel.querySelector(".stop").textContent = words.stop;
    panel.classList.toggle("inhale", breath.full);
  }

  function phase(kind, secs, cue, n, total) {
    Object.assign(breath, { phase: kind, cue, n, total });
    if (kind === "in" || kind === "out") {
      breath.full = kind === "in";
      breath.target = breath.full ? 1 : 0;
      breath.tau = secs / 3;
      panel.querySelector(".ring").style.transitionDuration = secs + "s";
      if (cue === "hum") hum(secs);
      else whoosh(kind, secs);
    }
    /* say it out loud too, so it can be followed with closed eyes (short pauses stay quiet) */
    if (kind === "in" || kind === "out" || kind === "hold") {
      speak((t) => t.checkIn[cue || CUE[kind]]);
    }
    renderBreath();
  }

  /* from: "mood" (show the kind line) or "practice" (show the practice's name) */
  function startBreath(k, from, rounds) {
    stopBreath(true);
    const pattern = C[k].breath;
    rounds = rounds || pattern.rounds;
    Object.assign(breath, { k, from, full: false });
    panel.style.setProperty("--k", C[k].k);
    /* on wide screens, sit under the lotus, away from the text (which alternates sides) */
    panel.classList.toggle("left", k % 2 === 1);
    panel.classList.toggle("right", k % 2 === 0);
    panel.classList.remove("leaving");
    panel.hidden = false;
    wakeAudio(); /* must happen inside the tap, or the browser keeps the sound off */
    phase("", 0, null, 0, rounds);

    /* first say the kind line or the practice's name, then begin once it has been heard */
    const run = ++breath.run;
    speak(
      (t) => (from === "mood" ? t.chakras[k].kindLine : t.chakras[k].breathing.name),
      () => run === breath.run && schedule(k, from, pattern, rounds),
    );
  }

  /* settle, then the pattern round after round, then a closing word and the share card */
  function schedule(k, from, pattern, rounds) {
    const steps = [];
    let at = SETTLE;
    for (let n = 1; n <= rounds; n++) {
      for (const [kind, secs, cue] of pattern.phases) {
        steps.push([at, () => phase(kind, secs, cue, n, rounds)]);
        at += secs * 1000;
      }
    }
    steps.push([
      at,
      () => {
        phase("done", 0, null, 0, rounds);
        speak((t) => t.checkIn.done);
      },
    ]);
    steps.push([
      at + 2500,
      () => {
        stopBreath(false, true);
        openCard(k, from, rounds);
      },
    ]);
    breath.timers = steps.map(([ms, fn]) => setTimeout(fn, ms));
  }

  /* keepVoice: let the closing words finish when the practice ends on its own */
  function stopBreath(now, keepVoice) {
    breath.timers.forEach(clearTimeout);
    breath.timers = [];
    breath.target = 0;
    breath.full = false;
    breath.run++;
    silence();
    if (!keepVoice) synth?.cancel();
    if (breath.k < 0) return;
    breath.k = -1;
    if (now || still.matches) {
      panel.hidden = true;
      return;
    }
    panel.classList.add("leaving");
    breath.timers.push(setTimeout(() => (panel.hidden = true), 600));
  }

  panel.querySelector(".stop").addEventListener("click", () => stopBreath());

  /* each chakra section's "Begin breathing" button */
  $("main").addEventListener("click", (e) => {
    const b = e.target.closest(".practice button");
    if (b) startBreath(+b.dataset.i, "practice");
  });

  /* ---------- breathing sounds, made in the browser: airy noise for breath, a soft tone for humming ---------- */

  let sound = true;
  try {
    sound = localStorage.getItem("chakra-sound") !== "off";
  } catch {}

  let audio = null,
    master = null,
    noise = null;
  const sounding = new Set();

  function wakeAudio() {
    if (!audio) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      audio = new AC();
      master = audio.createGain();
      master.gain.value = sound ? 1 : 0;
      master.connect(audio.destination);

      /* two seconds of soft brown noise, looped: it sounds like moving air */
      noise = audio.createBuffer(1, audio.sampleRate * 2, audio.sampleRate);
      const d = noise.getChannelData(0);
      let last = 0;
      for (let i = 0; i < d.length; i++) {
        last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
        d[i] = last * 3.5;
      }
    }
    if (audio.state === "suspended") audio.resume();
    return audio;
  }

  function play(node, gain, end) {
    const v = { node, gain };
    sounding.add(v);
    node.onended = () => sounding.delete(v);
    node.start();
    node.stop(end + 0.05);
  }

  /* fade out whatever is sounding */
  function silence() {
    if (!audio) return;
    const t = audio.currentTime;
    sounding.forEach(({ node, gain }) => {
      const g = gain.gain;
      if (g.cancelAndHoldAtTime) g.cancelAndHoldAtTime(t);
      else g.cancelScheduledValues(t);
      g.setTargetAtTime(0, t, 0.08);
      node.stop(t + 0.4);
    });
  }

  /* breathing in rises in pitch and swells; breathing out falls and fades */
  function whoosh(kind, secs) {
    if (!audio) return;
    const t = audio.currentTime,
      end = t + secs;
    const src = audio.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    const band = audio.createBiquadFilter();
    band.type = "bandpass";
    band.Q.value = 0.7;
    const g = audio.createGain();
    g.gain.setValueAtTime(0, t);

    if (kind === "in") {
      /* starts soft, grows as the lungs fill, eases off at the top */
      band.frequency.setValueAtTime(380, t);
      band.frequency.exponentialRampToValueAtTime(1300, end);
      g.gain.linearRampToValueAtTime(0.6, t + 0.6);
      g.gain.linearRampToValueAtTime(0.9, t + secs * 0.8);
    } else {
      /* strongest at the start, fading as the air runs out */
      band.frequency.setValueAtTime(1100, t);
      band.frequency.exponentialRampToValueAtTime(260, end);
      g.gain.linearRampToValueAtTime(0.8, t + 0.4);
    }
    g.gain.linearRampToValueAtTime(0, end);

    src.connect(band).connect(g).connect(master);
    play(src, g, end);
  }

  /* the humming bee breath: a low, gently wavering hum */
  function hum(secs) {
    if (!audio) return;
    const t = audio.currentTime,
      end = t + secs;
    const g = audio.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.1, t + 0.6);
    g.gain.setValueAtTime(0.1, end - 1.2);
    g.gain.exponentialRampToValueAtTime(0.0001, end);
    const soft = audio.createBiquadFilter();
    soft.type = "lowpass";
    soft.frequency.value = 900;
    soft.connect(g).connect(master);

    const tones = [
      [136, "sine", 1],
      [272, "triangle", 0.35],
      [408, "sine", 0.12],
    ].map(([f, type, v]) => {
      const o = audio.createOscillator();
      o.type = type;
      o.frequency.value = f;
      const level = audio.createGain();
      level.gain.value = v;
      o.connect(level).connect(soft);
      return o;
    });

    const wobble = audio.createOscillator(),
      depth = audio.createGain();
    wobble.frequency.value = 5;
    depth.gain.value = 1.5;
    wobble.connect(depth);
    tones.forEach((o) => depth.connect(o.frequency));
    [...tones, wobble].forEach((o) => play(o, g, end));
  }

  panel.querySelector(".sound").addEventListener("click", () => {
    sound = !sound;
    try {
      localStorage.setItem("chakra-sound", sound ? "on" : "off");
    } catch {}
    if (wakeAudio()) master.gain.setTargetAtTime(sound ? 1 : 0, audio.currentTime, 0.1);
    if (!sound) synth?.cancel(); /* the switch covers the voice too */
    renderBreath();
  });

  /* ---------- spoken cues: the device's own voice, in the page's language when it has one ---------- */

  const synth = window.speechSynthesis;
  let speechVoices = [];
  const loadVoices = () => (speechVoices = synth ? synth.getVoices() : []);
  if (synth) {
    loadVoices();
    synth.addEventListener?.("voiceschanged", loadVoices);
  }

  /* a voice for a language, preferring an Indian one (en-IN, hi-IN, ...) */
  function voiceFor(l) {
    const all = speechVoices.filter((v) => v.lang.toLowerCase().replace("_", "-").startsWith(l));
    return all.find((v) => /-in$/i.test(v.lang.replace("_", "-"))) || all[0] || null;
  }

  /* pick(t) chooses the words from a language's texts; after() runs once they have been said */
  function speak(pick, after) {
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      after?.();
    };
    if (!synth || !sound) return finish();

    /* no voice for this language on the device: say it in English rather than mispronounce it */
    let l = lang,
      voice = voiceFor(l);
    if (!voice && speechVoices.length) {
      l = "en";
      voice = voiceFor("en");
    }
    const u = new SpeechSynthesisUtterance(pick(LANG[l]));
    u.lang = voice ? voice.lang : l;
    if (voice) u.voice = voice;
    u.rate = 0.9;
    u.onend = u.onerror = finish;
    if (after)
      setTimeout(finish, 9000); /* a voice that never answers must not hold the practice up */
    synth.cancel();
    synth.speak(u);
  }

  /* ---------- completion card: an image to keep or share ---------- */

  const doneBox = $("#done");
  const SITE = ($('link[rel="canonical"]')?.href || location.href).split("#")[0];
  let cardFile = null,
    shareText = "",
    shareUrl = "",
    backdrop = null;

  const loadImage = (src) =>
    new Promise((ok, no) => {
      const im = new Image();
      im.onload = () => ok(im);
      im.onerror = no;
      im.src = src;
    });

  /* centred text that shrinks until it fits */
  function fitText(k2, text, y, size, family, weight, max) {
    do {
      k2.font = `${weight} ${size}px ${family}`;
      size -= 2;
    } while (k2.measureText(text).width > max && size > 12);
    k2.fillText(text, 540, y);
  }

  /* centred text over as many lines as it needs */
  function wrapText(k2, text, y, lineHeight, max) {
    const lines = [];
    let line = "";
    for (const word of text.split(" ")) {
      const test = line ? line + " " + word : word;
      if (k2.measureText(test).width > max && line) {
        lines.push(line);
        line = word;
      } else line = test;
    }
    lines.push(line);
    lines.forEach((l, i) => k2.fillText(l, 540, y + i * lineHeight));
  }

  async function drawCard(k, from, rounds, mins) {
    const t = LANG[lang],
      c = t.chakras[k],
      words = t.checkIn,
      col = C[k],
      mood = from === "mood";
    const body = getComputedStyle(document.body).fontFamily;
    const head = getComputedStyle($("#top h1")).fontFamily;
    await document.fonts.ready;
    backdrop ||= await loadImage("images/background.jpg");

    const N = 1080,
      cv = document.createElement("canvas");
    cv.width = cv.height = N;
    const k2 = cv.getContext("2d");

    /* the night sky from the page, with the chakra's colour glowing through it */
    k2.drawImage(backdrop, -480, 0, 1728, 1080);
    k2.fillStyle = "rgba(20,8,14,.5)";
    k2.fillRect(0, 0, N, N);
    const cy = mood ? 330 : 370,
      R = mood ? 175 : 195;
    const glowing = k2.createRadialGradient(540, cy, 0, 540, cy, 520);
    glowing.addColorStop(0, rgba(col, 0.38));
    glowing.addColorStop(1, rgba(col, 0));
    k2.fillStyle = glowing;
    k2.fillRect(0, 0, N, N);
    const fade = k2.createLinearGradient(0, 560, 0, N);
    fade.addColorStop(0, "rgba(20,8,14,0)");
    fade.addColorStop(0.45, "rgba(20,8,14,.82)");
    fade.addColorStop(1, "rgba(20,8,14,.94)");
    k2.fillStyle = fade;
    k2.fillRect(0, 560, N, N - 560);

    /* the chakra's lotus, fully open, drawn by the same code as the page */
    const page = x;
    x = k2;
    try {
      dust(k, 540, cy, R, 1, 3);
      lotus(k, 540, cy, R, 1, 3, 0);
    } finally {
      x = page;
    }

    /* the words */
    k2.textAlign = "center";
    k2.textBaseline = "alphabetic";
    let y = mood ? 616 : 680;
    k2.fillStyle = col.k;
    /* spaced capitals suit Latin letters only: Indic letters must stay joined */
    if ("letterSpacing" in k2) k2.letterSpacing = lang === "en" ? "4px" : "0px";
    fitText(k2, words.cardLabel.toUpperCase(), y, 26, body, 600, 940);
    if ("letterSpacing" in k2) k2.letterSpacing = "0px";
    k2.fillStyle = "#fff4e6";
    fitText(k2, c.breathing.name, (y += 82), 66, head, 400, 960);
    k2.fillStyle = "#ecd2bb";
    fitText(k2, `${c.name} · ${c.type}`, (y += 58), 32, body, 500, 960);
    const date = new Date().toLocaleDateString(lang + "-IN", {
      day: "numeric",
      month: "long",
      year: "numeric",
    });
    const stats = [words.rounds.replace("{n}", rounds), words.minutes.replace("{m}", mins), date];
    fitText(k2, stats.join("  ·  "), (y += 50), 28, body, 400, 960);
    if (mood) {
      k2.fillStyle = "#fbe6d3";
      k2.font = `400 32px ${body}`;
      wrapText(k2, `“${c.kindLine}”`, (y += 76), 46, 880);
    }
    k2.fillStyle = "rgba(236,210,187,.7)";
    const site = SITE.replace(/^https?:\/\//, "").replace(/\/$/, "");
    fitText(k2, `${t.title}  ·  ${site}`, 1040, 24, body, 400, 960);
    return cv;
  }

  async function openCard(k, from, rounds) {
    const t = LANG[lang],
      c = t.chakras[k],
      words = t.checkIn;
    const secs = rounds * C[k].breath.phases.reduce((s, p) => s + p[1], 0);
    const cv = await drawCard(k, from, rounds, Math.max(1, Math.round(secs / 60)));
    const blob = await new Promise((ok) => cv.toBlob(ok, "image/jpeg", 0.92));
    cardFile = new File([blob], `chakra-${C[k].id}-breath.jpg`, { type: "image/jpeg" });

    /* the link takes friends straight to this chakra */
    shareUrl = SITE + "#" + C[k].id;
    shareText = words.shareText.replace("{practice}", c.breathing.name).replace("{chakra}", c.name);
    const enc = encodeURIComponent;

    doneBox.style.setProperty("--k", C[k].k);
    $("#done h2").textContent = words.wellDone;
    const img = $("#done .card");
    if (img.src.startsWith("blob:")) URL.revokeObjectURL(img.src);
    img.src = URL.createObjectURL(blob);
    img.alt = `${words.cardLabel}: ${c.breathing.name}, ${c.name}`;
    $("#done .share").textContent = words.share;
    $("#done .share").hidden = !navigator.share;
    $("#done .download").textContent = words.download;
    $("#done .share-on span").textContent = words.shareOn;
    $("#done .close").textContent = words.close;
    $("#done .wa").href = `https://wa.me/?text=${enc(shareText + " " + shareUrl)}`;
    $("#done .fb").href = `https://www.facebook.com/sharer/sharer.php?u=${enc(shareUrl)}`;
    $("#done .xx").href = `https://x.com/intent/post?text=${enc(shareText)}&url=${enc(shareUrl)}`;
    $("#done .li").href = `https://www.linkedin.com/sharing/share-offsite/?url=${enc(shareUrl)}`;
    doneBox.showModal();
  }

  /* the phone's own share sheet: sends the picture itself where the device allows it */
  $("#done .share").addEventListener("click", async () => {
    const withImage = { files: [cardFile], text: shareText + " " + shareUrl };
    try {
      if (navigator.canShare?.(withImage)) await navigator.share(withImage);
      else await navigator.share({ text: shareText, url: shareUrl });
    } catch {} /* the share sheet was closed */
  });

  $("#done .download").addEventListener("click", () => {
    const a = document.createElement("a");
    a.href = $("#done .card").src;
    a.download = cardFile.name;
    a.click();
  });

  $("#done .close").addEventListener("click", () => doneBox.close());

  /* a tap outside the card closes it */
  doneBox.addEventListener("click", (e) => {
    const r = doneBox.getBoundingClientRect();
    const outside =
      e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    if (e.target === doneBox && outside) doneBox.close();
  });

  /* the sections were built after the page loaded, so follow a link like #heart now;
     without a link, open on the mood check-in */
  if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  else openMood();

  const mix = (a, b, f) => a + (b - a) * f;

  /* where we are in the story: 0 = top, 1..7 = chakras, 8 = the end */
  function where() {
    const m = scrollY + H / 2;
    let i = 0;
    while (i < mid.length - 2 && m > mid[i + 1]) i++;
    return i + (ss(0.2, 0.8, (m - mid[i]) / (mid[i + 1] - mid[i])) || 0);
  }

  /* a little parallax from the mouse */
  let mx = 0,
    my = 0,
    px = 0,
    py = 0;
  addEventListener("pointermove", (e) => {
    if (e.pointerType === "mouse") {
      mx = e.clientX / W - 0.5;
      my = e.clientY / H - 0.5;
    }
  });

  /* ---------- lotuses and particles ---------- */

  const TAU = Math.PI * 2;
  const rgba = (c, a) => `rgba(${c.rgb},${Math.max(0, a)})`;

  /* a soft glow sprite per chakra colour */
  const glow = C.map((c) => {
    const g = document.createElement("canvas");
    g.width = g.height = 128;
    const k = g.getContext("2d");
    const r = k.createRadialGradient(64, 64, 0, 64, 64, 64);
    r.addColorStop(0, "#fff");
    r.addColorStop(0.12, rgba(c, 0.95));
    r.addColorStop(0.4, rgba(c, 0.28));
    r.addColorStop(1, rgba(c, 0));
    k.fillStyle = r;
    k.fillRect(0, 0, 128, 128);
    return g;
  });

  const dot = (i, X, Y, r, a) => {
    x.globalAlpha = Math.max(0, Math.min(1, a));
    x.drawImage(glow[i], X - r, Y - r, r * 2, r * 2);
    x.globalAlpha = 1;
  };

  const petal = (k, r0, r1, w) => {
    const l = r1 - r0,
      m = r0 + l * 0.4,
      q = r0 + l * 0.65;
    k.beginPath();
    k.moveTo(0, -r0);
    k.bezierCurveTo(w, -m, w * 0.95, -q, 0, -r1);
    k.bezierCurveTo(-w * 0.95, -q, -w, -m, 0, -r0);
  };

  const poly = (n, r, rot) => {
    x.beginPath();
    for (let i = 0; i < n; i++) {
      const a = rot + (i * TAU) / n;
      x[i ? "lineTo" : "moveTo"](Math.cos(a) * r, Math.sin(a) * r);
    }
    x.closePath();
  };

  /* the crown: ten rings of one hundred petals, drawn once */
  const crown = Array.from({ length: 10 }, (_, j) => {
    const g = document.createElement("canvas");
    g.width = g.height = 900;
    const k = g.getContext("2d");
    k.translate(450, 450);
    const r0 = 120 + j * 31;
    for (let i = 0; i < 100; i++) {
      k.save();
      k.rotate((i * TAU) / 100 + j * 0.031);
      petal(k, r0, r0 + 48, r0 * 0.036);
      k.fillStyle = `hsla(${285 - j * 9},100%,${76 - j * 1.5}%,.2)`;
      k.fill();
      k.strokeStyle = `hsla(${290 - j * 11},100%,82%,.75)`;
      k.lineWidth = 1;
      k.stroke();
      k.restore();
    }
    return g;
  });

  /* the geometric shape (yantra) inside each lotus */
  const up = -Math.PI / 2;
  const yantra = [
    (r) => {
      poly(4, r * 1.25, Math.PI / 4);
      x.stroke();
      poly(3, r * 0.8, -up);
      x.stroke();
    },
    (r) => {
      x.beginPath();
      x.arc(0, 0, r, 0, TAU);
      x.stroke();
      x.beginPath();
      x.arc(0, 0, r * 0.92, 0.1, Math.PI - 0.1);
      x.quadraticCurveTo(0, r * 0.75, r * 0.915, r * 0.09);
      x.fill();
      x.stroke();
    },
    (r) => {
      poly(3, r * 1.1, -up);
      x.stroke();
      x.beginPath();
      x.arc(0, 0, r * 1.12, 0, TAU);
      x.stroke();
    },
    (r) => {
      poly(3, r * 1.1, up);
      x.stroke();
      poly(3, r * 1.1, -up);
      x.stroke();
    },
    (r) => {
      poly(3, r * 1.12, -up);
      x.stroke();
      x.beginPath();
      x.arc(0, 0, r * 0.56, 0, TAU);
      x.stroke();
    },
    (r) => {
      x.beginPath();
      x.arc(0, 0, r * 1.15, 0, TAU);
      x.stroke();
      poly(3, r * 1.05, -up);
      x.stroke();
    },
    () => {},
  ];

  function lotus(i, X, Y, R, a, t, spin) {
    const c = C[i],
      n = c.p;
    x.save();
    x.translate(X, Y);
    x.globalCompositeOperation = "lighter";
    dot(i, 0, 0, R * 1.5 * a, 0.42 * a);

    /* the crown uses its pre-drawn rings */
    if (i === 6) {
      crown.forEach((g, j) => {
        const o = ss(j * 0.05, j * 0.05 + 0.5, a);
        x.save();
        x.rotate((j % 2 ? -1 : 1) * (t * 0.03 + spin * 0.12) * (1 - j * 0.05));
        const s = R * 2.25 * o;
        x.globalAlpha = o * 0.85;
        x.drawImage(g, -s / 2, -s / 2, s, s);
        x.restore();
      });
      dot(6, 0, 0, R * (0.42 + 0.04 * Math.sin(t * 1.6)), a);
      x.restore();
      return;
    }

    /* petals unfold one after another */
    x.save();
    x.rotate(i === 5 ? 0 : t * 0.05 + spin * 0.25);
    const r0 = R * 0.42;
    const w = n === 2 ? R * 0.36 : Math.min(R * 0.36, ((R * 0.7 * Math.PI) / n) * 1.05);
    const gr = x.createRadialGradient(0, 0, r0, 0, 0, R);
    gr.addColorStop(0, rgba(c, 0.05));
    gr.addColorStop(1, rgba(c, 0.42));

    for (let k = 0; k < n; k++) {
      const o = ss((k / n) * 0.45, (k / n) * 0.45 + 0.55, a);
      const b = 1 + 0.025 * Math.sin(t * 1.3 + ((k * TAU) / n) * 2);
      if (o <= 0) continue;
      x.save();
      x.rotate((n === 2 ? Math.PI / 2 : 0) + (k * TAU) / n - (1 - o) * 0.9);
      x.globalAlpha = o;
      petal(x, r0 * 1.02, r0 + (R * 1.02 - r0) * o * b, w * o);
      x.fillStyle = gr;
      x.fill();
      x.strokeStyle = rgba(c, 0.95);
      x.lineWidth = 1.6;
      x.stroke();
      petal(x, r0 * 1.1, r0 + (R * 0.8 - r0) * o * b, w * 0.5 * o);
      x.strokeStyle = "rgba(255,255,255,.35)";
      x.lineWidth = 1;
      x.stroke();
      x.restore();
    }
    x.restore();

    /* inner ring and slow dashed outer ring */
    x.globalAlpha = a;
    x.strokeStyle = rgba(c, 0.9);
    x.lineWidth = 1.5;
    x.beginPath();
    x.arc(0, 0, r0 * a, 0, TAU);
    x.stroke();
    x.strokeStyle = rgba(c, 0.4);
    x.setLineDash([2, 9]);
    x.lineDashOffset = -t * 8;
    x.beginPath();
    x.arc(0, 0, R * 1.12 * a, 0, TAU);
    x.stroke();
    x.setLineDash([]);

    /* dark centre with the yantra */
    x.globalCompositeOperation = "source-over";
    x.fillStyle = "rgba(20,8,14,.5)";
    x.beginPath();
    x.arc(0, 0, r0 * a, 0, TAU);
    x.fill();
    x.globalCompositeOperation = "lighter";
    x.strokeStyle = rgba(c, 0.85);
    x.fillStyle = rgba(c, 0.2);
    yantra[i](r0 * 0.76 * a, t);

    /* the seed letter, shrunk to fit */
    x.fillStyle = "#fff";
    x.shadowColor = c.k;
    x.shadowBlur = 18;
    const ch = LANG[lang].chakras[i].seedLetter;
    const face =
      'px Gotu,Mukta,Manjari,"Mukta Malar","Noto Sans Kannada","Noto Sans Devanagari",sans-serif';
    let fs = r0 * 0.62 * a;
    x.font = fs + face;
    const cw = x.measureText(ch).width;
    if (cw > r0 * a * 0.8) {
      fs *= (r0 * a * 0.8) / cw;
      x.font = fs + face;
    }
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.fillText(ch, 0, r0 * 0.05);
    x.restore();
  }

  const P = Array.from({ length: 150 }, () => [Math.random(), Math.random(), Math.random()]);

  /* each element moves in its own way: earth settles, water waves, fire flares, air breathes, sound rings out, light gathers, crown rises */
  const move = [
    (a, b, u) => [(a - 0.5) * 2.4, -0.9 + u * 2],
    (a, b, u, t) => {
      const X = (u * 2 - 1) * 1.7;
      return [X, (a - 0.5) * 1.5 + Math.sin(X * 3.5 + t + b) * 0.16];
    },
    (a, b, u) => {
      const r = 0.3 + u * 1.3;
      return [Math.cos(a * TAU) * r, Math.sin(a * TAU) * r - u * u * 0.5];
    },
    (a, b, u, t) => {
      const r = 0.75 + b * 0.5 + 0.28 * Math.sin(t * 0.8),
        g = a * TAU + t * 0.08;
      return [Math.cos(g) * r, Math.sin(g) * r];
    },
    (a, b, u, t) => {
      const v = (Math.floor(b * 4) / 4 + t * 0.12) % 1,
        r = 0.4 + v * 1.2;
      return [Math.cos(a * TAU) * r, Math.sin(a * TAU) * r, Math.sin(v * Math.PI)];
    },
    (a, b, u) => {
      const r = 1.6 * (1 - u) + 0.1,
        g = a * TAU + u * u * 4;
      return [Math.cos(g) * r, Math.sin(g) * r];
    },
    (a, b, u) => [(a - 0.5) * 1.8 * (1 - u * 0.5), 0.9 - u * 2.3],
  ];

  function dust(i, X, Y, R, a, t) {
    x.globalCompositeOperation = "lighter";
    for (const [p, q, s] of P) {
      const u = (s + t * (0.05 + q * 0.08)) % 1;
      const [dx, dy, al] = move[i](p, q, u, t);
      const A = (al ?? Math.sin(u * Math.PI)) * a * 0.9;
      dot(i, X + dx * R, Y + dy * R, 1.5 + q * q * 7, A);
    }
    x.globalCompositeOperation = "source-over";
  }

  /* ---------- frame ---------- */

  let p = where(),
    T = 6,
    last = performance.now(),
    spin = 0,
    cur = -1,
    sy = scrollY,
    vel = 0;

  function frame(now) {
    requestAnimationFrame(frame);
    try {
      draw(now);
    } catch (e) {
      if (!frame.e) console.error((frame.e = e));
    }
  }

  function draw(now) {
    /* a slow device gets a softer sky instead of a stutter */
    const gap = now - last;
    if (G && gap < 400) slow = gap > 42 ? slow + 1 : Math.max(0, slow - 1);
    if (slow > 50 && soft > 0.45) {
      soft *= 0.75;
      slow = 0;
      size();
    }

    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const calm = still.matches;
    if (!calm) T += dt;

    /* ease toward the scroll position */
    const goal = where();
    if (!(p >= 0)) p = goal;
    p = calm ? goal : p + (goal - p) * (1 - Math.exp(-dt * 6));

    vel += ((scrollY - sy) / H - vel) * 0.15;
    sy = scrollY;
    if (!calm) spin += vel * 2.2;
    if (!calm && !small) {
      px += (mx - px) * 0.04;
      py += (my - py) * 0.04;
    }

    /* camera between the two nearest keyframes */
    const i = Math.min(7, Math.floor(p)),
      f = p - i,
      A = keys[i],
      B = keys[i + 1];
    const S = mix(A.S, B.S, f);
    const wy = mix(A.y, B.y, f);
    const wx = mix(A.x, B.x, f);
    const ax = mix(A.ax, B.ax, f) * W - px * 26;
    const ay = mix(A.ay, B.ay, f) * H - py * 18;

    const all = Math.max(1 - p * 1.6, (p - 7.4) / 0.6, 0);
    const breathe = 0.03 * Math.sin(T * 0.9);

    /* how brightly each chakra shines */
    const lit = C.map((c, j) => {
      const own = Math.max(0, 1 - Math.abs(p - 1 - j) * 1.5);
      const passed = ss(j + 0.7, j + 1.2, p) * 0.42;
      return Math.min(
        1.3,
        Math.max(
          own * 1.25,
          passed,
          0.1,
          Math.min(1, all) * (0.72 + 0.35 * Math.max(0, Math.sin(T * 1.5 - j * 0.7))),
        ),
      );
    });

    /* the accent colour of the current chakra, saffron in between */
    const acc = [0, 0, 0];
    let ws = 0;
    C.forEach((c, j) => {
      const w = Math.max(0, 1 - Math.abs(p - 1 - j));
      ws += w;
      c.rgb.forEach((v, k) => (acc[k] += (v / 255) ** 2 * w));
    });
    [1, 0.46, 0.16].forEach((v, k) => (acc[k] += v * Math.max(0, 1 - ws)));

    /* how far the energy has risen up the spine */
    const rise =
      all > 0 && (p < 0.7 || p > 7.3)
        ? mix(p < 1 ? C[0].y : 9, 9, Math.min(1, all))
        : C[0].y + Math.max(0, mix(0, 8.4, (p - 1) / 6));

    if (G) {
      const { gl, nb, co, body, mats, alb, neb } = G;

      /* nebula into its small texture */
      gl.bindFramebuffer(gl.FRAMEBUFFER, neb.fb);
      gl.viewport(0, 0, neb.w, neb.h);
      gl.useProgram(nb.p);
      gl.uniform2f(nb.u("res"), neb.w, neb.h);
      gl.uniform1f(nb.u("t"), T);
      gl.uniform1f(nb.u("asp"), Math.max(W / H, 0.75));
      gl.uniform3fv(nb.u("acc"), acc);
      gl.uniform2f(nb.u("pan"), p * 0.22 + px * 0.1, p * 0.3);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      /* everything else onto the screen */
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, sky.width, sky.height);
      gl.useProgram(co.p);
      [
        ["neb", neb],
        ["body", body],
        ["mats", mats],
        ["alb", alb],
      ].forEach(([name, tex], unit) => {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, tex.tx);
        gl.uniform1i(co.u(name), unit);
      });
      gl.activeTexture(gl.TEXTURE0);

      gl.uniform2f(co.u("res"), sky.width, sky.height);
      gl.uniform2f(co.u("anc"), ax * Q, (H - ay) * Q);
      gl.uniform2f(co.u("cam"), wx, wy);
      gl.uniform1f(co.u("S"), S * Q);
      gl.uniform1f(co.u("px"), Q);
      gl.uniform1f(co.u("t"), T);
      gl.uniform1f(co.u("rise"), rise);
      gl.uniform3fv(co.u("acc"), acc);
      gl.uniform4fv(
        co.u("L"),
        C.flatMap((c, j) => [...c.rgb.map((v) => (v / 255) ** 2), lit[j] * 1.5]),
      );
      gl.uniform1fv(
        co.u("Y"),
        C.map((c) => c.y),
      );
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    /* 2D layer: the still picture when WebGL is off, then lights, labels and lotuses */
    x.setTransform(D, 0, 0, D, 0, 0);
    x.clearRect(0, 0, W, H);
    if (!G && IMG.figure) {
      x.drawImage(IMG.figure, ax - (4 + wx) * S, ay - (9.553 - wy) * S, 8.918 * S, 11.31 * S);
    }

    const R = small ? Math.min(W * 0.33, H * 0.2) : Math.min(W * 0.19, H * 0.34);

    /* during guided breaths the chosen lotus swells on the in-breath and settles on the out-breath */
    breath.level += (breath.target - breath.level) * (1 - Math.exp(-dt / breath.tau));
    const swell = calm ? 0 : breath.level * 0.14;
    const off = (small ? 2.5 : 3.15) * S;

    C.forEach((c, j) => {
      const Y = ay - (c.y + breathe * ss(2, 6, c.y) - wy) * S;
      const X = ax + (spx(c.y) - wx) * S;
      if (Y < -300 || Y > H + 300) {
        labels[j].style.visibility = "hidden";
        return;
      }

      x.globalCompositeOperation = "lighter";
      dot(j, X, Y, S * (0.45 + 0.35 * lit[j]), Math.min(1, lit[j] * 1.05 + 0.1));

      /* labels and leader lines, only on the opening view */
      const la = Math.min(1, Math.max(0, 1 - p * 3));
      if (la > 0) {
        x.globalAlpha = la * 0.55;
        x.strokeStyle = c.k;
        x.lineWidth = 1;
        x.beginPath();
        x.moveTo(X + S * 0.42, Y);
        x.lineTo(ax + off, Y);
        x.stroke();
        x.globalAlpha = 1;
      }
      x.globalCompositeOperation = "source-over";

      const l = labels[j].style;
      l.visibility = la > 0.02 ? "visible" : "hidden";
      l.opacity = la;
      l.transform = `translate(${Math.min(ax + off, W - lw[j] - 2)}px,${Y - 22}px)`;

      /* the lotus blooms while its section is in view */
      const a = ss(0.52, 0.06, Math.abs(p - 1 - j));
      if (a > 0.01) {
        const r = j === breath.k ? R * (1 + swell) : R;
        dust(j, X, Y, r, a, T);
        lotus(j, X, Y, r, a, T, spin);
      }
    });

    /* update the rail, the live section and the accent colour when the section changes */
    const s = Math.round(goal);
    if (s !== cur) {
      cur = s;
      $("#rail").classList.toggle("on", s > 0);
      secs.forEach((e, k) => e.classList.toggle("live", k === s));
      rails.forEach((e, k) =>
        k === s - 1 ? e.setAttribute("aria-current", "true") : e.removeAttribute("aria-current"),
      );
      root.style.setProperty("--c", C[s - 1]?.k || "#f39a4a");
    }
  }

  requestAnimationFrame(frame);
})();
