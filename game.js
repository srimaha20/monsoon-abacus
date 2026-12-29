(() => {
  "use strict";

  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");

  // UI elements
  const hud = document.getElementById("hud");
  const hudScore = document.getElementById("hud-score");
  const hudLevel = document.getElementById("hud-level");
  const hudCombo = document.getElementById("hud-combo");
  const hudLives = document.getElementById("hud-lives");

  const overlayStart = document.getElementById("overlay-start");
  const overlayPause = document.getElementById("overlay-pause");
  const overlayGameOver = document.getElementById("overlay-gameover");

  const startBest = document.getElementById("start-best");
  const goScore = document.getElementById("go-score");
  const goBest = document.getElementById("go-best");
  const goLevel = document.getElementById("go-level");
  const goDrops = document.getElementById("go-drops");

  const btnPlay = document.getElementById("btn-play");
  const btnPlayAgain = document.getElementById("btn-play-again");
  const btnResume = document.getElementById("btn-resume");
  const btnRestartPause = document.getElementById("btn-restart-pause");
  const btnClear = document.getElementById("btn-clear");
  const btnMute = document.getElementById("btn-mute");
  const btnPause = document.getElementById("btn-pause");

  const BEST_KEY = "monsoon_abacus_best_v1";

  // Game state
  let width = 1280;
  let height = 720;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);

  let mode = "start"; // "start" | "playing" | "paused" | "gameover"
  let score = 0;
  let bestScore = Number(localStorage.getItem(BEST_KEY) || 0);
  let level = 1;
  let combo = 1;
  let comboTimer = 0;
  let lives = 3;
  const maxLives = 3;
  let dropsCleared = 0;
  let spawnTimer = 0;
  let shakeTime = 0;
  let lightningAlpha = 0;
  let lightningCooldown = 9;
  let lastTime = 0;

  // Audio synthesizer (Web Audio API)
  let audioCtx = null;
  let muted = false;

  function ensureAudio() {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) audioCtx = new AC();
    }
    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
  }

  function playWoodClack(pitchScale = 1) {
    if (muted) return;
    ensureAudio();
    if (!audioCtx) return;

    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(240 * pitchScale, now);
    osc.frequency.exponentialRampToValueAtTime(95 * pitchScale, now + 0.055);

    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);

    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  function playChime(comboStep = 1, isGolden = false) {
    if (muted) return;
    ensureAudio();
    if (!audioCtx) return;

    // Warm pentatonic scale
    const scale = [392.0, 440.0, 523.25, 587.33, 659.25, 783.99, 880.0];
    const base = scale[(comboStep - 1) % scale.length];
    const now = audioCtx.currentTime;

    const playNote = (freq, delay, vol, dur) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + delay);
      gain.gain.setValueAtTime(0.0001, now + delay);
      gain.gain.linearRampToValueAtTime(vol, now + delay + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + delay + dur);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now + delay);
      osc.stop(now + delay + dur + 0.02);
    };

    playNote(base, 0, 0.16, 0.35);
    if (isGolden) {
      playNote(base * 1.25, 0.06, 0.14, 0.4);
      playNote(base * 1.5, 0.12, 0.12, 0.48);
    } else {
      playNote(base * 1.5, 0.05, 0.08, 0.28);
    }
  }

  function playSplash() {
    if (muted) return;
    ensureAudio();
    if (!audioCtx) return;

    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.22);

    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  // Background ambient rain
  const ambientRain = [];
  function initAmbientRain() {
    ambientRain.length = 0;
    const count = 95;
    for (let i = 0; i < count; i++) {
      ambientRain.push({
        x: Math.random() * width,
        y: Math.random() * height,
        len: 14 + Math.random() * 22,
        speed: 420 + Math.random() * 340,
        alpha: 0.12 + Math.random() * 0.22,
      });
    }
  }

  // Particles, ripples & popups
  const particles = [];
  const ripples = [];
  const popups = [];
  const drops = [];

  // Abacus model: 3 rods (Hundreds, Tens, Ones)
  const rodCount = 3;
  const rodLabels = ["100", "10", "1"];
  const rodWeights = [100, 10, 1];
  const rods = [];

  function initRods() {
    rods.length = 0;
    for (let i = 0; i < rodCount; i++) {
      rods.push({
        heavenActive: false, // 0 or 5
        earthCount: 0,       // 0..4 active beads pushed up
        heavenPos: 0,        // animated 0..1
        earthPos: [0, 0, 0, 0], // animated 0..1 per bead
      });
    }
  }

  function getAbacusValue() {
    let total = 0;
    for (let i = 0; i < rodCount; i++) {
      const r = rods[i];
      total += ((r.heavenActive ? 5 : 0) + r.earthCount) * rodWeights[i];
    }
    return total;
  }

  function clearAbacus(withSound = true) {
    let changed = false;
    for (const r of rods) {
      if (r.heavenActive || r.earthCount > 0) changed = true;
      r.heavenActive = false;
      r.earthCount = 0;
    }
    if (withSound && changed) playWoodClack(0.8);
  }

  // Compute responsive abacus geometry
  function getAbacusLayout() {
    const abW = Math.min(460, Math.max(270, width * 0.56));
    const abH = Math.min(250, Math.max(185, height * 0.32));
    const x = (width - abW) / 2;
    const basinH = Math.max(28, height * 0.055);
    const y = height - basinH - abH - 12;
    const frameThick = 14;
    const innerX = x + frameThick;
    const innerW = abW - frameThick * 2;
    const innerTop = y + frameThick;
    const innerBottom = y + abH - frameThick;
    const beamY = innerTop + (innerBottom - innerTop) * 0.34;
    const beamH = 12;

    const beadW = Math.min(68, innerW / (rodCount * 1.48));
    const beadH = Math.min(26, (innerBottom - beamY - beamH) / 5.4);

    const rodX = [];
    for (let i = 0; i < rodCount; i++) {
      rodX.push(innerX + innerW * ((i + 0.5) / rodCount));
    }

    return {
      x,
      y,
      w: abW,
      h: abH,
      frameThick,
      innerX,
      innerW,
      innerTop,
      innerBottom,
      beamY,
      beamH,
      beadW,
      beadH,
      rodX,
      basinY: height - basinH,
    };
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    initAmbientRain();
  }

  window.addEventListener("resize", resize);

  // HUD helpers
  function renderLives() {
    hudLives.innerHTML = "";
    for (let i = 0; i < maxLives; i++) {
      const el = document.createElement("span");
      el.className = i < lives ? "life-drop" : "life-drop lost";
      hudLives.appendChild(el);
    }
  }

  function updateHUD() {
    hudScore.textContent = String(score);
    hudLevel.textContent = String(level);
    hudCombo.textContent = `×${combo}`;
    renderLives();
  }

  function resetGame() {
    score = 0;
    level = 1;
    combo = 1;
    comboTimer = 0;
    lives = maxLives;
    dropsCleared = 0;
    spawnTimer = 0.6;
    shakeTime = 0;
    drops.length = 0;
    particles.length = 0;
    ripples.length = 0;
    popups.length = 0;
    clearAbacus(false);
    updateHUD();
  }

  function startGame() {
    ensureAudio();
    resetGame();
    mode = "playing";
    overlayStart.classList.add("hidden");
    overlayPause.classList.add("hidden");
    overlayGameOver.classList.add("hidden");
    hud.classList.remove("hidden");
  }

  function togglePause() {
    if (mode === "playing") {
      mode = "paused";
      overlayPause.classList.remove("hidden");
      btnPause.textContent = "▶";
    } else if (mode === "paused") {
      mode = "playing";
      overlayPause.classList.add("hidden");
      btnPause.textContent = "⏸";
      lastTime = performance.now();
    }
  }

  function endGame() {
    mode = "gameover";
    if (score > bestScore) {
      bestScore = score;
      localStorage.setItem(BEST_KEY, String(bestScore));
    }
    goScore.textContent = String(score);
    goBest.textContent = String(bestScore);
    goLevel.textContent = String(level);
    goDrops.textContent = String(dropsCleared);
    startBest.textContent = String(bestScore);
    overlayGameOver.classList.remove("hidden");
  }

  // Spawn raindrops scaled by level
  function spawnDrop() {
    const layout = getAbacusLayout();
    const isGolden = level >= 2 && Math.random() < 0.16;
    let value;
    let label;

    if (level === 1) {
      value = 1 + Math.floor(Math.random() * 9);
      label = String(value);
    } else if (level === 2) {
      value = 10 + Math.floor(Math.random() * 40);
      label = String(value);
    } else if (level === 3) {
      if (Math.random() < 0.28) {
        const a = 3 + Math.floor(Math.random() * 9);
        const b = 2 + Math.floor(Math.random() * 9);
        value = a + b;
        label = `${a}+${b}`;
      } else {
        value = 12 + Math.floor(Math.random() * 88);
        label = String(value);
      }
    } else {
      if (Math.random() < 0.25) {
        const a = 10 + Math.floor(Math.random() * 25);
        const b = 5 + Math.floor(Math.random() * 20);
        value = a + b;
        label = `${a}+${b}`;
      } else {
        value = 100 + Math.floor(Math.random() * Math.min(899, 120 * (level - 2)));
        label = String(value);
      }
    }

    // Avoid spawning identical value as current abacus immediately
    if (value === getAbacusValue()) {
      value = value < 9 ? value + 1 : value - 1;
      label = String(value);
    }

    const r = isGolden ? 34 : 30;
    const minX = Math.max(r + 24, layout.x - 40);
    const maxX = Math.min(width - r - 24, layout.x + layout.w + 40);
    const x = minX + Math.random() * Math.max(40, maxX - minX);
    const baseSpeed = 30 + level * 5.2 + Math.random() * 10;

    drops.push({
      x,
      y: -r - 12,
      r,
      value,
      label,
      speed: isGolden ? baseSpeed * 0.85 : baseSpeed,
      isGolden,
      swayPhase: Math.random() * Math.PI * 2,
      alpha: 1,
    });
  }

  function burstParticles(x, y, color, count = 18) {
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
      const spd = 70 + Math.random() * 190;
      particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 40,
        size: 2.5 + Math.random() * 3.5,
        color,
        life: 0.45 + Math.random() * 0.35,
        maxLife: 0.8,
      });
    }
  }

  function addRipple(x, y, color = "rgba(155, 226, 255, 0.55)") {
    ripples.push({ x, y, r: 8, maxR: 60 + Math.random() * 24, color, life: 0.7, maxLife: 0.7 });
  }

  function addPopup(x, y, text, color = "#ffd479") {
    popups.push({ x, y, text, color, life: 0.9, maxLife: 0.9 });
  }

  function checkMatches() {
    if (mode !== "playing") return;
    const val = getAbacusValue();
    if (val === 0) return;

    const layout = getAbacusLayout();
    let matched = false;

    for (let i = drops.length - 1; i >= 0; i--) {
      const d = drops[i];
      if (d.value === val && d.y > -d.r) {
        matched = true;
        drops.splice(i, 1);
        dropsCleared += 1;

        const basePts = d.isGolden ? 200 : 100;
        const pts = basePts * combo;
        score += pts;

        if (score > bestScore) {
          bestScore = score;
          localStorage.setItem(BEST_KEY, String(bestScore));
        }

        const newLevel = 1 + Math.floor(dropsCleared / 6);
        if (newLevel > level) {
          level = newLevel;
          addPopup(width / 2, layout.y - 36, `LEVEL ${level}!`, "#9be2ff");
        }

        combo = Math.min(8, combo + 1);
        comboTimer = 4.2;

        burstParticles(d.x, d.y, d.isGolden ? "#ffd479" : "#9be2ff", d.isGolden ? 26 : 18);
        addPopup(d.x, d.y - 10, combo > 2 ? `+${pts} ×${combo - 1}` : `+${pts}`, d.isGolden ? "#ffd479" : "#e8f9ff");
        playChime(combo, d.isGolden);
      }
    }

    if (matched) {
      updateHUD();
      // Gently clear abacus after a match so next number starts fresh
      setTimeout(() => {
        if (mode === "playing" && getAbacusValue() === val) {
          clearAbacus(false);
        }
      }, 110);
    }
  }

  // Pointer interaction with abacus beads
  function getBeadCenter(layout, rodIdx, isHeaven, earthIdx) {
    const rx = layout.rodX[rodIdx];
    const r = rods[rodIdx];

    if (isHeaven) {
      const upY = layout.innerTop + layout.beadH * 0.62;
      const downY = layout.beamY - layout.beadH * 0.56;
      const cy = upY + (downY - upY) * r.heavenPos;
      return { x: rx, y: cy };
    }

    const deckTop = layout.beamY + layout.beamH;
    const deckBottom = layout.innerBottom;
    const spacing = layout.beadH + 4;
    const restY = deckBottom - layout.beadH * 0.56 - (3 - earthIdx) * spacing;
    const activeY = deckTop + layout.beadH * 0.56 + earthIdx * spacing;
    const cy = restY + (activeY - restY) * r.earthPos[earthIdx];
    return { x: rx, y: cy };
  }

  function handlePointerDown(clientX, clientY) {
    if (mode !== "playing") return;
    ensureAudio();

    const rect = canvas.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    const layout = getAbacusLayout();

    // Check beads
    const hitW = layout.beadW * 0.65;
    const hitH = layout.beadH * 0.72;

    for (let i = 0; i < rodCount; i++) {
      // Heaven bead
      const hc = getBeadCenter(layout, i, true, 0);
      if (Math.abs(px - hc.x) <= hitW && Math.abs(py - hc.y) <= hitH) {
        rods[i].heavenActive = !rods[i].heavenActive;
        playWoodClack(rods[i].heavenActive ? 1.2 : 0.95);
        checkMatches();
        return;
      }

      // Earth beads (0 is top-most, 3 is bottom-most)
      for (let e = 0; e < 4; e++) {
        const ec = getBeadCenter(layout, i, false, e);
        if (Math.abs(px - ec.x) <= hitW && Math.abs(py - ec.y) <= hitH) {
          const isCurrentlyActive = e < rods[i].earthCount;
          if (isCurrentlyActive) {
            rods[i].earthCount = e;
            playWoodClack(0.9 + e * 0.05);
          } else {
            rods[i].earthCount = e + 1;
            playWoodClack(1.05 + e * 0.06);
          }
          checkMatches();
          return;
        }
      }
    }
  }

  canvas.addEventListener("pointerdown", (e) => {
    handlePointerDown(e.clientX, e.clientY);
  });

  // Keyboard shortcuts
  window.addEventListener("keydown", (e) => {
    if (e.code === "Space" || e.code === "Escape") {
      if (mode === "playing") {
        e.preventDefault();
        clearAbacus(true);
      }
    } else if (e.key === "p" || e.key === "P") {
      if (mode === "playing" || mode === "paused") {
        togglePause();
      }
    } else if (e.key === "m" || e.key === "M") {
      muted = !muted;
      btnMute.textContent = muted ? "🔇" : "🔊";
    }
  });

  // Button listeners
  btnPlay.addEventListener("click", startGame);
  btnPlayAgain.addEventListener("click", startGame);
  btnResume.addEventListener("click", togglePause);
  btnRestartPause.addEventListener("click", startGame);
  btnClear.addEventListener("click", () => clearAbacus(true));
  btnPause.addEventListener("click", togglePause);
  btnMute.addEventListener("click", () => {
    muted = !muted;
    btnMute.textContent = muted ? "🔇" : "🔊";
  });

  // Update loop
  function update(dt) {
    // Ambient rain always falls
    for (const r of ambientRain) {
      r.x -= r.speed * 0.16 * dt;
      r.y += r.speed * dt;
      if (r.y > height + 30 || r.x < -30) {
        r.x = Math.random() * (width + 180);
        r.y = -30;
      }
    }

    // Subtle distant lightning
    if (lightningAlpha > 0) {
      lightningAlpha = Math.max(0, lightningAlpha - dt * 1.6);
    } else {
      lightningCooldown -= dt;
      if (lightningCooldown <= 0) {
        lightningAlpha = 0.16 + Math.random() * 0.12;
        lightningCooldown = 8 + Math.random() * 14;
      }
    }

    // Smooth bead interpolation
    const lerpRate = Math.min(1, dt * 18);
    for (const r of rods) {
      const targetH = r.heavenActive ? 1 : 0;
      r.heavenPos += (targetH - r.heavenPos) * lerpRate;
      for (let e = 0; e < 4; e++) {
        const targetE = e < r.earthCount ? 1 : 0;
        r.earthPos[e] += (targetE - r.earthPos[e]) * lerpRate;
      }
    }

    // Screen shake decay
    if (shakeTime > 0) {
      shakeTime = Math.max(0, shakeTime - dt);
    }

    // Particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      p.vy += 320 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.life <= 0) particles.splice(i, 1);
    }

    // Ripples
    for (let i = ripples.length - 1; i >= 0; i--) {
      const rp = ripples[i];
      rp.life -= dt;
      rp.r += (rp.maxR - rp.r) * dt * 4.2;
      if (rp.life <= 0) ripples.splice(i, 1);
    }

    // Popups
    for (let i = popups.length - 1; i >= 0; i--) {
      const pop = popups[i];
      pop.life -= dt;
      pop.y -= 36 * dt;
      if (pop.life <= 0) popups.splice(i, 1);
    }

    if (mode !== "playing") return;

    // Combo decay
    if (combo > 1) {
      comboTimer -= dt;
      if (comboTimer <= 0) {
        combo = 1;
        updateHUD();
      }
    }

    // Spawn raindrops
    spawnTimer -= dt;
    const maxDrops = Math.min(4, 1 + Math.floor(level * 0.65));
    if (spawnTimer <= 0 && drops.length < maxDrops) {
      spawnDrop();
      spawnTimer = Math.max(1.8, 3.8 - level * 0.28);
    }

    // Move falling drops
    const layout = getAbacusLayout();
    const missY = layout.y - 6;

    for (let i = drops.length - 1; i >= 0; i--) {
      const d = drops[i];
      d.swayPhase += dt * 1.8;
      d.y += d.speed * dt;
      d.x += Math.sin(d.swayPhase) * 12 * dt;

      if (d.y + d.r * 0.7 >= missY) {
        drops.splice(i, 1);
        lives = Math.max(0, lives - 1);
        combo = 1;
        shakeTime = 0.22;
        addRipple(d.x, layout.basinY + 14, "rgba(255, 140, 140, 0.7)");
        burstParticles(d.x, missY, "#7fd4f5", 14);
        playSplash();
        updateHUD();

        if (lives <= 0) {
          endGame();
          return;
        }
      }
    }
  }

  // Drawing helpers
  function drawBackground(layout) {
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, "#0b1a24");
    grad.addColorStop(0.55, "#15303f");
    grad.addColorStop(1, "#0b1820");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Distant lightning glow
    if (lightningAlpha > 0) {
      ctx.fillStyle = `rgba(180, 232, 255, ${lightningAlpha})`;
      ctx.fillRect(0, 0, width, height);
    }

    // Soft clouds band at top
    ctx.save();
    ctx.fillStyle = "rgba(8, 18, 25, 0.55)";
    for (let i = 0; i < 6; i++) {
      const cx = (width / 5) * i;
      const cr = 110 + (i % 2) * 38;
      ctx.beginPath();
      ctx.arc(cx, -25, cr, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Ambient rain streaks
    ctx.save();
    ctx.lineCap = "round";
    for (const r of ambientRain) {
      ctx.strokeStyle = `rgba(170, 224, 248, ${r.alpha})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(r.x, r.y);
      ctx.lineTo(r.x - r.len * 0.16, r.y + r.len);
      ctx.stroke();
    }
    ctx.restore();

    // Water basin at bottom
    const basinGrad = ctx.createLinearGradient(0, layout.basinY, 0, height);
    basinGrad.addColorStop(0, "rgba(38, 102, 130, 0.55)");
    basinGrad.addColorStop(1, "rgba(10, 26, 36, 0.92)");
    ctx.fillStyle = basinGrad;
    ctx.fillRect(0, layout.basinY, width, height - layout.basinY);

    ctx.strokeStyle = "rgba(155, 226, 255, 0.25)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, layout.basinY);
    ctx.lineTo(width, layout.basinY);
    ctx.stroke();

    // Ripples
    for (const rp of ripples) {
      const a = Math.max(0, rp.life / rp.maxLife);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.strokeStyle = rp.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(rp.x, rp.y, rp.r, rp.r * 0.24, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawRoundedRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function drawBead(cx, cy, w, h, active, isHeaven) {
    ctx.save();
    ctx.translate(cx, cy);

    // Shadow
    ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
    ctx.beginPath();
    ctx.ellipse(0, 3, w * 0.5, h * 0.48, 0, 0, Math.PI * 2);
    ctx.fill();

    // Bead body gradient
    const g = ctx.createRadialGradient(-w * 0.16, -h * 0.22, h * 0.1, 0, 0, w * 0.56);
    if (active) {
      if (isHeaven) {
        g.addColorStop(0, "#ffe4a1");
        g.addColorStop(0.55, "#d89c3e");
        g.addColorStop(1, "#7c4c17");
      } else {
        g.addColorStop(0, "#b8eeff");
        g.addColorStop(0.55, "#3fa6d4");
        g.addColorStop(1, "#184f6e");
      }
    } else {
      g.addColorStop(0, "#b37c4d");
      g.addColorStop(0.6, "#754424");
      g.addColorStop(1, "#3b2010");
    }

    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(0, 0, w * 0.5, h * 0.48, 0, 0, Math.PI * 2);
    ctx.fill();

    // Rim highlight
    ctx.strokeStyle = active ? "rgba(255, 255, 255, 0.45)" : "rgba(255, 224, 180, 0.18)";
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Specular dot
    ctx.fillStyle = "rgba(255, 255, 255, 0.35)";
    ctx.beginPath();
    ctx.ellipse(-w * 0.18, -h * 0.18, w * 0.12, h * 0.11, -0.35, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function drawAbacus(layout) {
    // Frame shadow
    ctx.save();
    ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
    drawRoundedRect(layout.x + 4, layout.y + 10, layout.w, layout.h, 16);
    ctx.fill();
    ctx.restore();

    // Backplate (translucent dark slate)
    ctx.fillStyle = "rgba(10, 22, 29, 0.72)";
    drawRoundedRect(layout.innerX, layout.innerTop, layout.innerW, layout.innerBottom - layout.innerTop, 6);
    ctx.fill();

    // Brass vertical rods
    for (let i = 0; i < rodCount; i++) {
      const rx = layout.rodX[i];
      const rodGrad = ctx.createLinearGradient(rx - 4, 0, rx + 4, 0);
      rodGrad.addColorStop(0, "#7a5b28");
      rodGrad.addColorStop(0.5, "#f0c975");
      rodGrad.addColorStop(1, "#6e4f20");
      ctx.fillStyle = rodGrad;
      ctx.fillRect(rx - 3.5, layout.innerTop, 7, layout.innerBottom - layout.innerTop);
    }

    // Outer wood frame
    const woodGrad = ctx.createLinearGradient(layout.x, layout.y, layout.x, layout.y + layout.h);
    woodGrad.addColorStop(0, "#6d4227");
    woodGrad.addColorStop(0.5, "#4c2b17");
    woodGrad.addColorStop(1, "#2f190d");

    ctx.strokeStyle = woodGrad;
    ctx.lineWidth = layout.frameThick;
    drawRoundedRect(
      layout.x + layout.frameThick / 2,
      layout.y + layout.frameThick / 2,
      layout.w - layout.frameThick,
      layout.h - layout.frameThick,
      12
    );
    ctx.stroke();

    // Horizontal reckoning bar (beam)
    const beamGrad = ctx.createLinearGradient(0, layout.beamY, 0, layout.beamY + layout.beamH);
    beamGrad.addColorStop(0, "#875633");
    beamGrad.addColorStop(0.5, "#59341d");
    beamGrad.addColorStop(1, "#2e190c");
    ctx.fillStyle = beamGrad;
    ctx.fillRect(layout.innerX - 2, layout.beamY, layout.innerW + 4, layout.beamH);

    // Draw beads
    for (let i = 0; i < rodCount; i++) {
      const r = rods[i];
      const hc = getBeadCenter(layout, i, true, 0);
      drawBead(hc.x, hc.y, layout.beadW, layout.beadH, r.heavenActive, true);

      for (let e = 0; e < 4; e++) {
        const ec = getBeadCenter(layout, i, false, e);
        drawBead(ec.x, ec.y, layout.beadW, layout.beadH, e < r.earthCount, false);
      }

      // Rod place-value label
      ctx.fillStyle = "rgba(255, 224, 168, 0.72)";
      ctx.font = "700 11px 'Segoe UI', system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(rodLabels[i], layout.rodX[i], layout.beamY + layout.beamH / 2 + 0.5);
    }

    // Current value badge centered above the abacus
    const currentVal = getAbacusValue();
    const badgeW = 92;
    const badgeH = 30;
    const bx = layout.x + layout.w / 2 - badgeW / 2;
    const by = layout.y - badgeH - 8;

    ctx.fillStyle = "rgba(11, 24, 32, 0.78)";
    ctx.strokeStyle = "rgba(212, 166, 86, 0.65)";
    ctx.lineWidth = 1.5;
    drawRoundedRect(bx, by, badgeW, badgeH, 15);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = currentVal > 0 ? "#ffd479" : "#9eb8c4";
    ctx.font = "800 16px 'Segoe UI', system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(currentVal), bx + badgeW / 2, by + badgeH / 2 + 0.5);
  }

  function drawDrop(d) {
    ctx.save();
    ctx.translate(d.x, d.y);

    // Glow
    ctx.shadowColor = d.isGolden ? "rgba(255, 212, 121, 0.75)" : "rgba(110, 212, 255, 0.65)";
    ctx.shadowBlur = 18;

    // Teardrop silhouette
    const r = d.r;
    const g = ctx.createRadialGradient(-r * 0.25, -r * 0.2, r * 0.1, 0, 0, r * 1.15);
    if (d.isGolden) {
      g.addColorStop(0, "#fff4c9");
      g.addColorStop(0.55, "#f0b748");
      g.addColorStop(1, "#9c6216");
    } else {
      g.addColorStop(0, "#e8fbff");
      g.addColorStop(0.55, "#59c3f0");
      g.addColorStop(1, "#1c6b94");
    }

    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, -r * 1.32);
    ctx.bezierCurveTo(r * 0.95, -r * 0.35, r * 1.08, r * 0.85, 0, r * 0.96);
    ctx.bezierCurveTo(-r * 1.08, r * 0.85, -r * 0.95, -r * 0.35, 0, -r * 1.32);
    ctx.closePath();
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.strokeStyle = "rgba(255, 255, 255, 0.55)";
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Number label
    ctx.fillStyle = d.isGolden ? "#2b1a04" : "#06202e";
    ctx.font = `800 ${d.label.length > 3 ? 17 : 21}px 'Segoe UI', system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(d.label, 0, r * 0.1);

    ctx.restore();
  }

  function render() {
    ctx.save();
    if (shakeTime > 0) {
      const mag = shakeTime * 22;
      ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
    }

    const layout = getAbacusLayout();
    drawBackground(layout);

    for (const d of drops) drawDrop(d);
    drawAbacus(layout);

    // Particles
    for (const p of particles) {
      const a = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Floating score popups
    for (const pop of popups) {
      const a = Math.max(0, pop.life / pop.maxLife);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.fillStyle = pop.color;
      ctx.font = "800 18px 'Segoe UI', system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(pop.text, pop.x, pop.y);
      ctx.restore();
    }

    ctx.restore();
  }

  function loop(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000 || 0);
    lastTime = now;

    update(dt);
    render();
    requestAnimationFrame(loop);
  }

  // Init
  startBest.textContent = String(bestScore);
  initRods();
  resize();
  updateHUD();
  lastTime = performance.now();
  requestAnimationFrame(loop);
})();
