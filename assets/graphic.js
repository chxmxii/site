// text / graphic mode switch (remembered) + cinematic scroll scenes
const root = document.documentElement;
root.classList.add("js");
const modeBtn = document.getElementById("mode");
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const clamp = (v) => Math.min(1, Math.max(0, v));

const scenes = [...document.querySelectorAll(".cine .scene")];
const dense = [...document.querySelectorAll(".cine .c-proj, .cine .c-work, .cine .c-edu, .cine .c-certs")];
// scenes glide toward the scroll position instead of jumping with each wheel step
const cur = new Map(scenes.map((s) => [s, 0]));
let target = new Map(), gliding = false;
function tick() {
  if (!root.classList.contains("graphic")) return;
  const vh = innerHeight;
  // the statue steps back while screenshots, timeline or cards are on screen
  root.classList.toggle("dim", dense.some((s) => { const r = s.getBoundingClientRect(); return r.top < vh * 0.5 && r.bottom > vh * 0.5; }));
  root.style.setProperty("--scroll", (scrollY / Math.max(1, document.documentElement.scrollHeight - vh)).toFixed(4));
  if (calm) return;
  target = new Map();
  for (const s of scenes) {
    const r = s.getBoundingClientRect();
    if (r.bottom < -vh || r.top > 2 * vh) continue; // off screen
    target.set(s, clamp(-r.top / (r.height - vh)));
  }
  if (!gliding) { gliding = true; requestAnimationFrame(glide); }
}
function glide() {
  let moving = false;
  for (const [s, t] of target) {
    let p = cur.get(s);
    p += (t - p) * 0.09;
    if (Math.abs(t - p) < 0.0005) p = t; else moving = true;
    cur.set(s, p);
    s.style.setProperty("--p", p.toFixed(4));
    s.style.setProperty("--in", clamp(p / 0.4).toFixed(4));
    s.style.setProperty("--out", clamp((p - 0.8) / 0.2).toFixed(4));
  }
  gliding = moving;
  if (moving) requestAnimationFrame(glide);
}
let queued = false;
addEventListener("scroll", () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; tick(); }); } }, { passive: true });
addEventListener("resize", tick);

// project videos only download and play while on screen
const vio = new IntersectionObserver((es) => es.forEach((e) => {
  if (e.isIntersecting && root.classList.contains("graphic") && !calm) { e.target.preload = "auto"; e.target.play().catch(() => {}); }
  else e.target.pause();
}), { rootMargin: "50% 0px" });
document.querySelectorAll(".c-shot video").forEach((v) => vio.observe(v));

const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { threshold: 0.3 });
document.querySelectorAll(".fade").forEach((el) => io.observe(el));

const icon = modeBtn.innerHTML;
const setMode = (graphic) => {
  root.classList.toggle("graphic", graphic);
  if (graphic) modeBtn.textContent = "Text"; else modeBtn.innerHTML = icon;
  modeBtn.setAttribute("aria-label", graphic ? "Text mode" : "Cinema mode");
  localStorage.mode = graphic ? "graphic" : "text";
  if (graphic) requestAnimationFrame(tick);
};
// entering cinema mode: a quick letterbox wipe (skipped for reduced motion)
let rolling = false;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function roll() {
  rolling = true;
  const l = document.createElement("div");
  l.className = "leader";
  l.innerHTML = '<i class="bar t"></i><i class="bar b"></i>';
  document.body.append(l);
  await wait(20); l.classList.add("shut");
  await wait(480); setMode(true); scrollTo(0, 0);
  await wait(80); l.classList.remove("shut");
  await wait(500); l.remove(); rolling = false;
}
modeBtn.onclick = () => {
  if (rolling) return;
  if (!root.classList.contains("graphic") && !calm) return roll();
  setMode(!root.classList.contains("graphic")); scrollTo(0, 0);
};
setMode(root.classList.contains("graphic"));
