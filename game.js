(() => {
  "use strict";

  const canvas = document.getElementById("scene-canvas");
  const ctx = canvas.getContext("2d");

  const btnGate = document.getElementById("btn-gate");
  const btnRain = document.getElementById("btn-rain");
  const btnGravity = document.getElementById("btn-gravity");
  const gateStateEl = document.getElementById("gate-state");
  const rainStateEl = document.getElementById("rain-state");
  const gravityStateEl = document.getElementById("gravity-state");
  const menuOverlay = document.getElementById("menu-overlay");
  const victoryOverlay = document.getElementById("victory-overlay");
  const gameoverOverlay = document.getElementById("gameover-overlay");
  const victoryScoreEl = document.getElementById("victory-score");
  const victoryValidEl = document.getElementById("victory-valid");
  const gameoverScoreEl = document.getElementById("gameover-score");
  const gameoverValidEl = document.getElementById("gameover-valid");
  const btnVictoryReplay = document.getElementById("btn-victory-replay");
  const btnGameoverRetry = document.getElementById("btn-gameover-retry");
  const btnPlay = document.getElementById("btn-play");
  const hud = document.getElementById("hud");
  const hudLevelEl = document.getElementById("hud-level");
  const hudScoreEl = document.getElementById("hud-score");
  const hudMovesEl = document.getElementById("hud-moves");
  const hudValidEl = document.getElementById("hud-valid");
  const hudTimeEl = document.getElementById("hud-time");
  const hint = document.getElementById("hint");
  const ledgerPanel = document.getElementById("ledger-panel");
  const ledgerTargetEl = document.getElementById("ledger-target");
  const ledgerCurrentEl = document.getElementById("ledger-current");
  const ledgerStatusEl = document.getElementById("ledger-status");
  const btnNewTarget = document.getElementById("btn-new-target");

  let playing = false;
  let targetSum = 5;
  let level = 1;
  let score = 0;
  let moves = 0;
  let validActions = 0;
  let timeExpired = false;
  let remainingTime = 90; // seconds

  function recordValidAction() {
    if (!playing || timeExpired) return;
    validActions += 1;
    if (hudValidEl) hudValidEl.textContent = String(validActions);
  }

  function formatTime(sec) {
    const s = Math.max(0, Math.ceil(sec));
    const mm = String(Math.floor(s / 60)).padStart(2, "0");
    const ss = String(s % 60).padStart(2, "0");
    return `${mm}:${ss}`;
  }

  function updateHUD() {
    if (hudLevelEl) hudLevelEl.textContent = String(level);
    if (hudScoreEl) hudScoreEl.textContent = String(score);
    if (hudMovesEl) hudMovesEl.textContent = String(moves);
    if (hudValidEl) hudValidEl.textContent = String(validActions);
    if (hudTimeEl) {
      hudTimeEl.textContent = formatTime(remainingTime);
      hudTimeEl.classList.toggle("urgent", remainingTime <= 15 && level >= 3);
    }
  }

  let w = 1280;
  let h = 720;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);

  // Interactive state
  let gateOpen = true;
  let gateLift = 1; // 0 = closed, 1 = open (animated)
  let rainOn = false; // Level 1 starts as a calm starter stage
  const GRAVITY_DIRECTIONS = ["down", "up", "left", "right"];
  let gravityDirection = "down";
  let time = 0;
  let lastNow = performance.now();

  function getGravityVector() {
    switch (gravityDirection) {
      case "up":
        return { x: 0, y: -1 };
      case "left":
        return { x: -1, y: 0 };
      case "right":
        return { x: 1, y: 0 };
      case "down":
      default:
        return { x: 0, y: 1 };
    }
  }

  // Simple original Web Audio sound effects (zero external assets)
  let audioCtx = null;
  function ensureAudio() {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) audioCtx = new AC();
    }
    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playBeadSlide() {
    const ctxAudio = ensureAudio();
    if (!ctxAudio) return;
    const now = ctxAudio.currentTime;
    const osc = ctxAudio.createOscillator();
    const gain = ctxAudio.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(280, now);
    osc.frequency.exponentialRampToValueAtTime(110, now + 0.055);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    osc.connect(gain);
    gain.connect(ctxAudio.destination);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  function playGravityShift() {
    const ctxAudio = ensureAudio();
    if (!ctxAudio) return;
    const now = ctxAudio.currentTime;
    const osc = ctxAudio.createOscillator();
    const gain = ctxAudio.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(180, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.14);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.24);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.12, now + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    osc.connect(gain);
    gain.connect(ctxAudio.destination);
    osc.start(now);
    osc.stop(now + 0.27);
  }

  function playBalanceChime() {
    const ctxAudio = ensureAudio();
    if (!ctxAudio) return;
    const now = ctxAudio.currentTime;
    [523.25, 659.25].forEach((freq, i) => {
      const osc = ctxAudio.createOscillator();
      const gain = ctxAudio.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + i * 0.08);
      gain.gain.setValueAtTime(0.001, now + i * 0.08);
      gain.gain.linearRampToValueAtTime(0.12, now + i * 0.08 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.08 + 0.28);
      osc.connect(gain);
      gain.connect(ctxAudio.destination);
      osc.start(now + i * 0.08);
      osc.stop(now + i * 0.08 + 0.3);
    });
  }

  function cycleGravity() {
    const idx = GRAVITY_DIRECTIONS.indexOf(gravityDirection);
    gravityDirection = GRAVITY_DIRECTIONS[(idx + 1) % GRAVITY_DIRECTIONS.length];
    if (gravityStateEl) gravityStateEl.textContent = gravityDirection.toUpperCase();
    playGravityShift();
  }

  // Terrace water levels (0..1)
  const terraceWater = [0.85, 0.72, 0.62, 0.52];

  // Abacus board: 5 rows × 8 columns of movable beads with simple numeric values
  const BEAD_COLS = 8;
  const beadRows = [
    { label: "10", value: 10, beads: Array(BEAD_COLS).fill(0), targets: Array(BEAD_COLS).fill(0) },
    { label: "5", value: 5, beads: Array(BEAD_COLS).fill(0), targets: Array(BEAD_COLS).fill(0) },
    { label: "3", value: 3, beads: Array(BEAD_COLS).fill(0), targets: Array(BEAD_COLS).fill(0) },
    { label: "2", value: 2, beads: Array(BEAD_COLS).fill(0), targets: Array(BEAD_COLS).fill(0) },
    { label: "1", value: 1, beads: Array(BEAD_COLS).fill(0), targets: Array(BEAD_COLS).fill(0) },
  ];
  let draggingBead = null; // { row, idx, startX, origPos, moved }

  function getAbacusRect() {
    const aw = Math.min(460, Math.max(300, w * 0.4));
    const ah = 236;
    return {
      x: w - aw - 20,
      y: h - ah - 54,
      w: aw,
      h: ah,
      padX: 20,
      beadR: 10,
    };
  }

  function getBeadCoords(ab, rowIdx, beadIdx) {
    const rowY = ab.y + 52 + rowIdx * 34;
    const trackLeft = ab.x + 58;
    const trackRight = ab.x + ab.w - 24;
    const usable = trackRight - trackLeft;
    const gap = Math.min(ab.beadR * 2.15, (usable * 0.46) / BEAD_COLS);
    const restX = trackLeft + beadIdx * gap;
    const activeX = trackRight - (BEAD_COLS - 1 - beadIdx) * gap;
    const pos = beadRows[rowIdx].beads[beadIdx];
    const x = restX + (activeX - restX) * pos;
    return { x, y: rowY, restX, activeX, trackLeft, trackRight, usable };
  }

  // Fixed brass stopper obstacles mounted on select rows (normalized position 0..1)
  const FIXED_OBSTACLES = [
    { row: 1, pos: 0.5 },
    { row: 3, pos: 0.5 },
  ];

  function resolveBeadCollisions(ab) {
    const minSpacingPx = ab.beadR * 2.02;

    for (let r = 0; r < beadRows.length; r++) {
      const row = beadRows[r];
      const c0 = getBeadCoords(ab, r, 0);
      const span = Math.max(1, c0.activeX - c0.restX);
      const minGap = minSpacingPx / span;

      // 1. Clamp to board boundaries [0, 1]
      for (let b = 0; b < BEAD_COLS; b++) {
        if (row.beads[b] < 0) row.beads[b] = 0;
        if (row.beads[b] > 1) row.beads[b] = 1;
      }

      // 2. Bead-to-bead collision separation along each rod
      for (let b = 1; b < BEAD_COLS; b++) {
        const leftX = getBeadCoords(ab, r, b - 1).x;
        const curX = getBeadCoords(ab, r, b).x;
        const overlap = leftX + minSpacingPx - curX;
        if (overlap > 0) {
          const shift = overlap / span;
          if (draggingBead && draggingBead.row === r && draggingBead.idx === b) {
            row.beads[b - 1] = Math.max(0, row.beads[b - 1] - shift);
          } else {
            row.beads[b] = Math.min(1, row.beads[b] + shift * 0.5);
            row.beads[b - 1] = Math.max(0, row.beads[b - 1] - shift * 0.5);
          }
        }
      }

      // 3. Fixed obstacle collision checks
      for (const obs of FIXED_OBSTACLES) {
        if (obs.row !== r) continue;
        const obsX = c0.trackLeft + (c0.trackRight - c0.trackLeft) * obs.pos;
        const obsHalf = ab.beadR + 5;
        for (let b = 0; b < BEAD_COLS; b++) {
          const c = getBeadCoords(ab, r, b);
          const dist = c.x - obsX;
          if (Math.abs(dist) < obsHalf) {
            const pushedX = dist >= 0 ? obsX + obsHalf : obsX - obsHalf;
            const pushedNorm = (pushedX - c.restX) / Math.max(1, c.activeX - c.restX);
            row.beads[b] = Math.max(0, Math.min(1, pushedNorm));
          }
        }
      }

      // Keep minGap variable referenced cleanly for boundary safety
      if (minGap < 0) continue;
    }
  }
  function clearAllBeads() {
    for (const row of beadRows) {
      row.targets.fill(0);
    }
    updateLedger();
  }

  function getColumnTotal(colIdx) {
    let total = 0;
    for (const row of beadRows) {
      if (row.targets[colIdx] >= 0.5) {
        total += row.value;
      }
    }
    return total;
  }

  function getAbacusTotal() {
    let total = 0;
    for (let c = 0; c < BEAD_COLS; c++) {
      total += getColumnTotal(c);
    }
    return total;
  }

  // Ambient rain streaks
  const rainDrops = [];
  function initRain() {
    rainDrops.length = 0;
    for (let i = 0; i < 110; i++) {
      rainDrops.push({
        x: Math.random() * w,
        y: Math.random() * h,
        len: 14 + Math.random() * 18,
        speed: 420 + Math.random() * 260,
        alpha: 0.14 + Math.random() * 0.22,
      });
    }
  }

  // Water splash droplets at cascades
  const splashes = [];
  // Moving runoff hazards traveling along the designated water channels
  const runoffHazards = [];
  function initHazards() {
    runoffHazards.length = 0;
    for (let i = 0; i < 4; i++) {
      runoffHazards.push({
        t: i * 0.24,
        speed: 0.085 + (i % 2) * 0.025,
        radius: 9 + (i % 2) * 2,
        spin: Math.random() * Math.PI * 2,
      });
    }
  }
  // Monsoon runoff particles flowing down the hillside and through terrace channels
  const runoffParticles = [];
  function initRunoff() {
    runoffParticles.length = 0;
    for (let i = 0; i < 42; i++) {
      runoffParticles.push({
        t: Math.random(),
        speed: 0.14 + Math.random() * 0.12,
        lane: (Math.random() - 0.5) * 10,
        size: 1.8 + Math.random() * 2.2,
      });
    }
  }
  function spawnSplash(x, y, intensity = 1) {
    if (splashes.length > 160) return;
    splashes.push({
      x: x + (Math.random() - 0.5) * 14,
      y,
      vx: (Math.random() - 0.5) * 45 * intensity,
      vy: -25 - Math.random() * 45 * intensity,
      r: 1.5 + Math.random() * 2.2,
      life: 0.35 + Math.random() * 0.28,
      maxLife: 0.63,
    });
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = window.innerWidth;
    h = window.innerHeight;
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    initRain();
    initRunoff();
    initHazards();
  }

  window.addEventListener("resize", resize);

  function toggleGate() {
    gateOpen = !gateOpen;
    gateStateEl.textContent = gateOpen ? "OPEN" : "CLOSED";
    btnGate.classList.toggle("is-open", gateOpen);
    if (playing) {
      moves += 1;
      recordValidAction();
      updateHUD();
    }
  }

  function toggleRain() {
    rainOn = !rainOn;
    rainStateEl.textContent = rainOn ? "ON" : "OFF";
  }

  function pickNewTarget() {
    const level1Options = [3, 5, 6, 8, 10, 12, 15];
    const higherOptions = [18, 25, 31, 40, 48, 55, 63, 72];
    const options = level <= 1 ? level1Options : higherOptions;
    let next = targetSum;
    while (next === targetSum) {
      next = options[Math.floor(Math.random() * options.length)];
    }
    targetSum = next;
    updateLedger();
  }

  // Level 1 required column targets (first 4 columns must be balanced to complete Level 1)
  const LEVEL1_COL_TARGETS = [5, 3, 2, 1];
  const balancedColsRewarded = [false, false, false, false];
  let level1Completed = false;

  // Level 2 split lanes (columns 0..3 = Lane A, columns 4..7 = Lane B)
  const LEVEL2_LANE_A_TARGET = 12;
  const LEVEL2_LANE_B_TARGET = 15;
  let laneACompleted = false;
  let laneBCompleted = false;
  let level2Completed = false;

  function getLaneTotal(startCol, endCol) {
    let sum = 0;
    for (let c = startCol; c < endCol; c++) {
      sum += getColumnTotal(c);
    }
    return sum;
  }

  function areLevel1ColumnsBalanced() {
    for (let c = 0; c < LEVEL1_COL_TARGETS.length; c++) {
      if (getColumnTotal(c) !== LEVEL1_COL_TARGETS[c]) return false;
    }
    return true;
  }

  function updateLedger() {
    if (!ledgerPanel) return;
    const current = getAbacusTotal();
    ledgerTargetEl.textContent =
      level === 2 ? `A:${LEVEL2_LANE_A_TARGET} B:${LEVEL2_LANE_B_TARGET}` : String(targetSum);
    ledgerCurrentEl.textContent = String(current);
    const diff = targetSum - current;
    ledgerStatusEl.classList.remove("matched", "over");

    if (level === 1 && !level1Completed) {
      // Award +100 the first time each required column is balanced
      for (let c = 0; c < LEVEL1_COL_TARGETS.length; c++) {
        if (!balancedColsRewarded[c] && getColumnTotal(c) === LEVEL1_COL_TARGETS[c]) {
          balancedColsRewarded[c] = true;
          score += 100;
          playBalanceChime();
          updateHUD();
        }
      }

      if (areLevel1ColumnsBalanced()) {
        level1Completed = true;
        score += 500;
        level = 2;
        targetSum = LEVEL2_LANE_A_TARGET + LEVEL2_LANE_B_TARGET;
        remainingTime = Math.min(180, remainingTime + 30);
        ledgerStatusEl.textContent = "Level 1 Complete! (+500)";
        ledgerStatusEl.classList.add("matched");
        updateHUD();
        return;
      }
    }

    if (level === 2 && !level2Completed) {
      const laneA = getLaneTotal(0, 4);
      const laneB = getLaneTotal(4, 8);
      laneACompleted = laneA === LEVEL2_LANE_A_TARGET;
      laneBCompleted = laneB === LEVEL2_LANE_B_TARGET;
      if (laneACompleted && laneBCompleted) {
        level2Completed = true;
        score += 800;
        level = 3;
        remainingTime = Math.min(180, remainingTime + 30);
        ledgerStatusEl.textContent = "Level 2 Complete! (+800)";
        ledgerStatusEl.classList.add("matched");
        updateHUD();
        showVictory();
        return;
      }
      const aTag = laneACompleted ? "✓" : "";
      const bTag = laneBCompleted ? "✓" : "";
      ledgerStatusEl.textContent = `A: ${laneA}/${LEVEL2_LANE_A_TARGET}${aTag} · B: ${laneB}/${LEVEL2_LANE_B_TARGET}${bTag}`;
      return;
    }

    if (diff === 0) {
      ledgerStatusEl.textContent = "Target Matched!";
      ledgerStatusEl.classList.add("matched");
      if (playing) {
        score += 100 * level;
        level += 1;
        remainingTime = Math.min(180, remainingTime + 15);
        updateHUD();
      }
    } else if (diff > 0) {
      ledgerStatusEl.textContent = `Need +${diff}`;
    } else {
      ledgerStatusEl.textContent = `Over by ${Math.abs(diff)}`;
      ledgerStatusEl.classList.add("over");
    }
  }

  function showVictory() {
    playing = false;
    if (victoryScoreEl) victoryScoreEl.textContent = String(score);
    if (victoryValidEl) victoryValidEl.textContent = String(validActions);
    if (victoryOverlay) victoryOverlay.classList.remove("hidden");
    playBalanceChime();
  }

  function showGameOver() {
    playing = false;
    if (gameoverScoreEl) gameoverScoreEl.textContent = String(score);
    if (gameoverValidEl) gameoverValidEl.textContent = String(validActions);
    if (gameoverOverlay) gameoverOverlay.classList.remove("hidden");
  }

  function startGame() {
    playing = true;
    level = 1;
    level1Completed = false;
    laneACompleted = false;
    laneBCompleted = false;
    level2Completed = false;
    timeExpired = false;
    validActions = 0;
    score = 0;
    moves = 0;
    targetSum = 11; // Sum of Level 1 required column targets [5, 3, 2, 1]
    remainingTime = 120; // Calm starter stage timer (02:00)
    rainOn = false;
    if (rainStateEl) rainStateEl.textContent = "OFF";
    menuOverlay.classList.add("hidden");
    if (victoryOverlay) victoryOverlay.classList.add("hidden");
    if (gameoverOverlay) gameoverOverlay.classList.add("hidden");
    hud.classList.remove("hidden");
    hint.classList.remove("hidden");
    ledgerPanel.classList.remove("hidden");
    balancedColsRewarded.fill(false);
    clearAllBeads();
    updateLedger();
    updateHUD();
  }

  btnPlay.addEventListener("click", startGame);
  if (btnVictoryReplay) btnVictoryReplay.addEventListener("click", startGame);
  if (btnGameoverRetry) btnGameoverRetry.addEventListener("click", startGame);
  btnNewTarget.addEventListener("click", pickNewTarget);
  btnGate.addEventListener("click", toggleGate);
  btnRain.addEventListener("click", toggleRain);
  btnGravity.addEventListener("click", cycleGravity);

  window.addEventListener("keydown", (e) => {
    if (!playing) {
      if (e.code === "Enter" || e.code === "Space") {
        e.preventDefault();
        startGame();
      }
      return;
    }
    if (e.code === "Space") {
      e.preventDefault();
      toggleGate();
    } else if (e.key === "r" || e.key === "R") {
      toggleRain();
    } else if (e.key === "g" || e.key === "G") {
      cycleGravity();
    } else if (e.key === "c" || e.key === "C") {
      clearAllBeads();
    }
  });

  // Geometry helpers relative to viewport so everything stays on a single screen
  function getSluiceRect() {
    return {
      x: w * 0.23,
      y: h * 0.31,
      w: Math.max(48, w * 0.05),
      h: Math.max(76, h * 0.13),
    };
  }

  function getTerraces() {
    return [
      { left: w * 0.26, right: w * 0.90, top: h * 0.38, bottom: h * 0.49, spillX: w * 0.72 },
      { left: w * 0.18, right: w * 0.94, top: h * 0.50, bottom: h * 0.62, spillX: w * 0.36 },
      { left: w * 0.10, right: w * 0.96, top: h * 0.63, bottom: h * 0.76, spillX: w * 0.68 },
      { left: w * 0.04, right: w * 0.98, top: h * 0.77, bottom: h * 0.91, spillX: w * 0.46 },
    ];
  }

  canvas.addEventListener("pointerdown", (e) => {
    if (!playing) return;
    const rect = canvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;

    // 1. Check draggable abacus beads first
    const ab = getAbacusRect();
    for (let r = 0; r < beadRows.length; r++) {
      for (let b = 0; b < BEAD_COLS; b++) {
        const c = getBeadCoords(ab, r, b);
        const dx = px - c.x;
        const dy = py - c.y;
        if (dx * dx + dy * dy <= (ab.beadR + 6) * (ab.beadR + 6)) {
          draggingBead = {
            row: r,
            idx: b,
            startX: px,
            origPos: beadRows[r].beads[b],
            moved: false,
          };
          canvas.setPointerCapture?.(e.pointerId);
          return;
        }
      }
    }

    // 2. Otherwise check sluice gate click
    const sg = getSluiceRect();
    const pad = 22;
    if (
      px >= sg.x - pad &&
      px <= sg.x + sg.w + pad &&
      py >= sg.y - pad &&
      py <= sg.y + sg.h + pad
    ) {
      toggleGate();
    }
  });

  canvas.addEventListener("pointermove", (e) => {
    if (!draggingBead) return;
    const rect = canvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const ab = getAbacusRect();
    const c = getBeadCoords(ab, draggingBead.row, draggingBead.idx);
    if (Math.abs(px - draggingBead.startX) > 3) {
      draggingBead.moved = true;
    }
    const raw = (px - c.restX) / Math.max(1, c.activeX - c.restX);
    beadRows[draggingBead.row].beads[draggingBead.idx] = Math.max(0, Math.min(1, raw));
  });

  function endBeadDrag() {
    if (!draggingBead) return;
    const { row, idx, origPos, moved } = draggingBead;
    const cur = beadRows[row].beads[idx];
    // Quick click toggles; drag smoothly settles to nearest valid position (0 or 1)
    const nextPos = moved ? (cur >= 0.5 ? 1 : 0) : (origPos >= 0.5 ? 0 : 1);
    const changed = nextPos !== origPos;
    beadRows[row].targets[idx] = nextPos;
    draggingBead = null;
    moves += 1;
    if (changed) {
      playBeadSlide();
      recordValidAction();
    }
    updateHUD();
    updateLedger();
  }

  canvas.addEventListener("pointerup", endBeadDrag);
  canvas.addEventListener("pointercancel", endBeadDrag);

  function update(dt) {
    time += dt;

    // Countdown timer while playing (highlights red under 15s on challenging stage)
    if (playing && !timeExpired && remainingTime > 0) {
      remainingTime = Math.max(0, remainingTime - dt);
      if (hudTimeEl) {
        hudTimeEl.textContent = formatTime(remainingTime);
        hudTimeEl.classList.toggle("urgent", remainingTime <= 15 && level >= 3);
      }
      if (remainingTime <= 0) {
        timeExpired = true;
        if (ledgerStatusEl) {
          ledgerStatusEl.textContent = `Time Up! (${validActions} valid)`;
          ledgerStatusEl.classList.add("over");
        }
        showGameOver();
      }
    }

    // Smooth sluice gate lift
    const targetLift = gateOpen ? 1 : 0;
    gateLift += (targetLift - gateLift) * Math.min(1, dt * 6);

    // Smooth bead movement between valid abacus positions (0 and 1)
    const beadEase = 1 - Math.exp(-14 * dt);
    for (let r = 0; r < beadRows.length; r++) {
      const row = beadRows[r];
      for (let b = 0; b < BEAD_COLS; b++) {
        if (draggingBead && draggingBead.row === r && draggingBead.idx === b) continue;
        row.beads[b] += (row.targets[b] - row.beads[b]) * beadEase;
      }
    }
    resolveBeadCollisions(getAbacusRect());

    // Water flow simulation across the 4 terraces
    const inflow = gateLift * 0.36 + (rainOn ? 0.04 : 0);
    for (let i = 0; i < terraceWater.length; i++) {
      const prevFlow = i === 0 ? inflow : terraceWater[i - 1] * (0.14 + gateLift * 0.16);
      const outflow = 0.09 + terraceWater[i] * 0.14;
      terraceWater[i] = Math.max(0.12, Math.min(1, terraceWater[i] + (prevFlow - outflow) * dt * 0.6));
    }

    // Rain following current gravityDirection
    const gVec = getGravityVector();
    if (rainOn) {
      for (const r of rainDrops) {
        r.x += gVec.x * r.speed * dt + (gVec.y !== 0 ? -r.speed * 0.12 * dt : 0);
        r.y += gVec.y * r.speed * dt;
        if (r.y > h + 20) {
          r.y = -20;
          r.x = Math.random() * w;
        } else if (r.y < -20) {
          r.y = h + 20;
          r.x = Math.random() * w;
        }
        if (r.x > w + 20) {
          r.x = -20;
          r.y = Math.random() * h;
        } else if (r.x < -20) {
          r.x = w + 20;
          r.y = Math.random() * h;
        }
      }
    }

    // Cascade splashes
    const terraces = getTerraces();
    for (let i = 0; i < terraces.length; i++) {
      const t = terraces[i];
      const flow = i === 0 ? gateLift : terraceWater[i] * (0.25 + gateLift * 0.75);
      if (flow > 0.18 && Math.random() < flow * 0.45) {
        spawnSplash(t.spillX, t.bottom + 8, flow);
      }
    }

    for (let i = splashes.length - 1; i >= 0; i--) {
      const s = splashes[i];
      s.life -= dt;
      s.vx += gVec.x * 190 * dt;
      s.vy += gVec.y * 190 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      if (s.life <= 0) splashes.splice(i, 1);
    }

    // Advance monsoon runoff along the hillside & terrace channels
    const runoffFactor = (rainOn ? 0.85 : 0.15) + gateLift * 0.75;
    for (const p of runoffParticles) {
      p.t += p.speed * runoffFactor * dt;
      if (p.t >= 1) p.t -= 1;
    }

    // Advance moving runoff hazards along the designated channel path
    for (const hz of runoffHazards) {
      const blockedAtGate = gateLift < 0.15 && hz.t > 0.18 && hz.t < 0.26;
      if (!blockedAtGate) {
        hz.t += hz.speed * runoffFactor * dt;
        hz.spin += dt * (1.8 + runoffFactor * 1.4);
      }
      if (hz.t >= 1) hz.t -= 1;
    }
  }

  function drawSkyAndHills() {
    const sky = ctx.createLinearGradient(0, 0, 0, h * 0.6);
    if (rainOn) {
      sky.addColorStop(0, "#1c333e");
      sky.addColorStop(0.55, "#3b5f69");
      sky.addColorStop(1, "#6d9391");
    } else {
      sky.addColorStop(0, "#2f6b8a");
      sky.addColorStop(0.55, "#67a4b5");
      sky.addColorStop(1, "#c4e2d5");
    }
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // Distant misty mountains
    ctx.fillStyle = rainOn ? "#2f4e52" : "#497978";
    ctx.beginPath();
    ctx.moveTo(0, h * 0.38);
    ctx.quadraticCurveTo(w * 0.22, h * 0.14, w * 0.46, h * 0.30);
    ctx.quadraticCurveTo(w * 0.72, h * 0.10, w, h * 0.29);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    // Closer hillside silhouette
    const hillGrad = ctx.createLinearGradient(0, h * 0.22, 0, h);
    hillGrad.addColorStop(0, "#2e5e3e");
    hillGrad.addColorStop(0.45, "#254d31");
    hillGrad.addColorStop(1, "#183321");
    ctx.fillStyle = hillGrad;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.26);
    ctx.bezierCurveTo(w * 0.18, h * 0.22, w * 0.28, h * 0.33, w * 0.48, h * 0.34);
    ctx.bezierCurveTo(w * 0.72, h * 0.35, w * 0.86, h * 0.28, w, h * 0.31);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    // Upper stone reservoir / mountain stream feeding the sluice gate
    const sg = getSluiceRect();
    const resGrad = ctx.createLinearGradient(0, h * 0.27, 0, sg.y + sg.h);
    resGrad.addColorStop(0, "#6dc9e8");
    resGrad.addColorStop(1, "#2a7da1");
    ctx.fillStyle = resGrad;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.32);
    ctx.quadraticCurveTo(w * 0.12, h * 0.29, sg.x + 8, sg.y + sg.h * 0.45);
    ctx.lineTo(sg.x + 8, sg.y + sg.h * 0.92);
    ctx.quadraticCurveTo(w * 0.10, h * 0.42, 0, h * 0.41);
    ctx.closePath();
    ctx.fill();

    // Animated ripples in upper reservoir
    ctx.save();
    ctx.strokeStyle = "rgba(220, 248, 255, 0.45)";
    ctx.lineWidth = 2;
    for (let i = 0; i < 4; i++) {
      const rx = ((time * (28 + i * 6) + i * 70) % Math.max(80, sg.x));
      const ry = h * 0.34 + i * 9;
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx + 26, ry + 1.5);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawTerraces() {
    const terraces = getTerraces();

    for (let i = 0; i < terraces.length; i++) {
      const t = terraces[i];
      const level = terraceWater[i];
      const bundH = t.bottom - t.top;

      // Earthen terrace wall (riser)
      const wallGrad = ctx.createLinearGradient(0, t.bottom, 0, t.bottom + 24);
      wallGrad.addColorStop(0, "#4b6e35");
      wallGrad.addColorStop(0.5, "#5c4a32");
      wallGrad.addColorStop(1, "#33291b");
      ctx.fillStyle = wallGrad;
      ctx.beginPath();
      ctx.moveTo(t.left, t.top);
      ctx.lineTo(t.right, t.top);
      ctx.lineTo(t.right + 16, t.bottom + 18);
      ctx.lineTo(t.left - 12, t.bottom + 18);
      ctx.closePath();
      ctx.fill();

      // Paddy water surface
      const waterTop = t.top + (1 - level) * 10;
      const wGrad = ctx.createLinearGradient(0, waterTop, 0, t.bottom);
      wGrad.addColorStop(0, `rgba(116, 206, 224, ${0.55 + level * 0.35})`);
      wGrad.addColorStop(1, `rgba(42, 118, 128, ${0.65 + level * 0.3})`);
      ctx.fillStyle = wGrad;
      ctx.beginPath();
      ctx.moveTo(t.left + 4, waterTop);
      ctx.lineTo(t.right - 4, waterTop);
      ctx.lineTo(t.right + 6, t.bottom);
      ctx.lineTo(t.left - 4, t.bottom);
      ctx.closePath();
      ctx.fill();

      // Water shimmer lines
      ctx.save();
      ctx.strokeStyle = `rgba(225, 250, 255, ${0.18 + gateLift * 0.28})`;
      ctx.lineWidth = 1.6;
      const flowDir = i % 2 === 0 ? 1 : -1;
      for (let s = 0; s < 5; s++) {
        const span = t.right - t.left - 80;
        const offset = ((time * (45 + gateLift * 55) + s * 110) % Math.max(100, span));
        const sx = flowDir > 0 ? t.left + 30 + offset : t.right - 30 - offset;
        const sy = waterTop + ((s + 1) / 6) * (t.bottom - waterTop);
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + 34, sy);
        ctx.stroke();
      }
      ctx.restore();

      // Swaying green rice stalks planted in neat rows
      const cols = Math.max(14, Math.floor((t.right - t.left) / 28));
      const rows = 2;
      for (let r = 0; r < rows; r++) {
        const ry = t.top + bundH * (0.42 + r * 0.36);
        for (let c = 0; c < cols; c++) {
          const rx = t.left + 20 + ((t.right - t.left - 40) * c) / (cols - 1);
          const sway = Math.sin(time * 2.1 + c * 0.6 + i) * (3 + (rainOn ? 2.5 : 0));
          const stalkH = 12 + level * 14 + r * 3;
          ctx.strokeStyle = r === 0 ? "#4ade80" : "#22c55e";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(rx, ry);
          ctx.quadraticCurveTo(rx + sway * 0.5, ry - stalkH * 0.6, rx + sway, ry - stalkH);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(rx + 4, ry);
          ctx.quadraticCurveTo(rx + 4 + sway * 0.4, ry - stalkH * 0.5, rx + 7 + sway, ry - stalkH * 0.88);
          ctx.stroke();
        }
      }

      // Grassy front bund edge
      ctx.strokeStyle = "#5a8f3d";
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(t.left - 2, t.bottom + 1);
      ctx.lineTo(t.right + 4, t.bottom + 1);
      ctx.stroke();

      // Terrace level label
      ctx.fillStyle = "rgba(255, 252, 235, 0.82)";
      ctx.font = "700 11px 'Segoe UI', system-ui, sans-serif";
      ctx.textAlign = "left";
      ctx.fillText(`TERRACE ${i + 1}`, t.left + 12, t.bottom + 14);

      // Water channel cascade / spillway down to next level
      const flowStrength = i === 0 ? Math.max(0.2, gateLift) : terraceWater[i] * (0.2 + gateLift * 0.8);
      const nextTop = i < terraces.length - 1 ? terraces[i + 1].top + 10 : h;
      const chW = 14 + flowStrength * 12;

      const cGrad = ctx.createLinearGradient(t.spillX, t.bottom, t.spillX, nextTop);
      cGrad.addColorStop(0, `rgba(170, 238, 255, ${0.4 + flowStrength * 0.55})`);
      cGrad.addColorStop(1, `rgba(74, 178, 214, ${0.35 + flowStrength * 0.5})`);
      ctx.fillStyle = cGrad;
      ctx.fillRect(t.spillX - chW / 2, t.bottom - 2, chW, nextTop - t.bottom + 4);

      // Animated falling foam streaks
      ctx.strokeStyle = `rgba(255, 255, 255, ${0.25 + flowStrength * 0.55})`;
      ctx.lineWidth = 2;
      for (let f = 0; f < 3; f++) {
        const fy = t.bottom + ((time * (90 + flowStrength * 110) + f * 18) % Math.max(16, nextTop - t.bottom));
        ctx.beginPath();
        ctx.moveTo(t.spillX + (f - 1) * 4, fy);
        ctx.lineTo(t.spillX + (f - 1) * 4, Math.min(nextTop, fy + 10));
        ctx.stroke();
      }
    }

    // Bottom drainage stream
    const drainGrad = ctx.createLinearGradient(0, h * 0.91, 0, h);
    drainGrad.addColorStop(0, "#3589a8");
    drainGrad.addColorStop(1, "#18475c");
    ctx.fillStyle = drainGrad;
    ctx.fillRect(0, h * 0.91, w, h * 0.09);
  }

  function drawMainChannelAndSluice() {
    const sg = getSluiceRect();
    const t0 = getTerraces()[0];

    // Main water channel exiting the sluice gate into Terrace 1
    ctx.save();
    const chGrad = ctx.createLinearGradient(sg.x + sg.w, sg.y + sg.h * 0.5, t0.left + 30, t0.top + 12);
    chGrad.addColorStop(0, `rgba(128, 218, 242, ${0.25 + gateLift * 0.7})`);
    chGrad.addColorStop(1, `rgba(62, 162, 198, ${0.2 + gateLift * 0.65})`);
    ctx.fillStyle = chGrad;
    ctx.beginPath();
    ctx.moveTo(sg.x + sg.w - 4, sg.y + sg.h * 0.56);
    ctx.lineTo(t0.left + 44, t0.top + 4);
    ctx.lineTo(t0.left + 28, t0.top + 28);
    ctx.lineTo(sg.x + sg.w - 4, sg.y + sg.h * 0.94);
    ctx.closePath();
    ctx.fill();

    // Flowing streaks when open
    if (gateLift > 0.08) {
      ctx.strokeStyle = `rgba(235, 252, 255, ${gateLift * 0.7})`;
      ctx.lineWidth = 2;
      for (let i = 0; i < 4; i++) {
        const p = (time * 1.8 + i * 0.25) % 1;
        const sx = sg.x + sg.w + (t0.left + 24 - (sg.x + sg.w)) * p;
        const sy = sg.y + sg.h * 0.72 + (t0.top + 14 - (sg.y + sg.h * 0.72)) * p;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + 10, sy + 4);
        ctx.stroke();
      }
    }
    ctx.restore();

    // Stone sluice pillars
    ctx.fillStyle = "#5c6469";
    ctx.fillRect(sg.x - 10, sg.y, 12, sg.h + 10);
    ctx.fillRect(sg.x + sg.w - 2, sg.y, 12, sg.h + 10);

    // Top wooden crossbeam
    ctx.fillStyle = "#5c381f";
    ctx.fillRect(sg.x - 16, sg.y - 8, sg.w + 32, 16);

    // Sliding wooden shutter (lifts upward as gateLift -> 1)
    const shutterH = sg.h * 0.62;
    const closedY = sg.y + sg.h - shutterH + 4;
    const openY = sg.y + 8;
    const shutterY = closedY + (openY - closedY) * gateLift;

    const wood = ctx.createLinearGradient(sg.x, shutterY, sg.x + sg.w, shutterY);
    wood.addColorStop(0, "#7c4b27");
    wood.addColorStop(0.5, "#a06636");
    wood.addColorStop(1, "#5c3518");
    ctx.fillStyle = wood;
    ctx.fillRect(sg.x + 2, shutterY, sg.w - 4, shutterH);

    // Plank lines
    ctx.strokeStyle = "rgba(40, 20, 8, 0.45)";
    ctx.lineWidth = 1.5;
    for (let p = 1; p < 4; p++) {
      const py = shutterY + (shutterH * p) / 4;
      ctx.beginPath();
      ctx.moveTo(sg.x + 2, py);
      ctx.lineTo(sg.x + sg.w - 2, py);
      ctx.stroke();
    }

    // Iron lifting rod & handwheel
    const cx = sg.x + sg.w / 2;
    ctx.strokeStyle = "#cbd5e1";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx, sg.y - 24);
    ctx.lineTo(cx, shutterY);
    ctx.stroke();

    ctx.strokeStyle = gateOpen ? "#7dd3fc" : "#fde68a";
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(cx, sg.y - 26, 12, 0, Math.PI * 2);
    ctx.stroke();

    // Label badge above sluice gate
    ctx.fillStyle = "rgba(10, 24, 30, 0.78)";
    ctx.strokeStyle = gateOpen ? "rgba(125, 211, 252, 0.7)" : "rgba(253, 230, 138, 0.7)";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(cx - 48, sg.y - 62, 96, 22, 11);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = gateOpen ? "#7dd3fc" : "#fde68a";
    ctx.font = "800 10px 'Segoe UI', system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(gateOpen ? "SLUICE: OPEN" : "SLUICE: CLOSED", cx, sg.y - 51);
  }

  function drawSplashesAndRain() {
    for (const s of splashes) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, s.life / s.maxLife);
      ctx.fillStyle = "#e0f7ff";
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (rainOn) {
      const gVec = getGravityVector();
      ctx.save();
      ctx.lineCap = "round";
      for (const r of rainDrops) {
        ctx.strokeStyle = `rgba(200, 238, 255, ${r.alpha})`;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(r.x, r.y);
        if (gVec.y !== 0) {
          ctx.lineTo(r.x - r.len * 0.12, r.y + gVec.y * r.len);
        } else {
          ctx.lineTo(r.x + gVec.x * r.len, r.y);
        }
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  function drawBeadCounter() {
    if (!playing) return;
    const ab = getAbacusRect();

    // Wooden frame
    ctx.save();
    ctx.fillStyle = "rgba(38, 22, 12, 0.88)";
    ctx.strokeStyle = "rgba(212, 166, 86, 0.75)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(ab.x, ab.y, ab.w, ab.h, 14);
    ctx.fill();
    ctx.stroke();

    // Header
    ctx.fillStyle = "#fde68a";
    ctx.font = "800 11px 'Segoe UI', system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText("ABACUS BOARD (DRAG · C TO CLEAR)", ab.x + 14, ab.y + 20);

    ctx.fillStyle = "#7dd3fc";
    ctx.textAlign = "right";
    ctx.font = "800 13px 'Segoe UI', system-ui, sans-serif";
    ctx.fillText(`Total: ${getAbacusTotal().toLocaleString()}`, ab.x + ab.w - 14, ab.y + 20);

    // Subtle vertical center divider bar separating left/right columns (stronger in Level 2 split-lane mode)
    const divX = ab.x + 58 + (ab.w - 82) * 0.5;
    ctx.strokeStyle = level >= 2 ? "rgba(253, 230, 138, 0.85)" : "rgba(212, 166, 86, 0.35)";
    ctx.lineWidth = level >= 2 ? 3 : 2;
    ctx.beginPath();
    ctx.moveTo(divX, ab.y + 34);
    ctx.lineTo(divX, ab.y + ab.h - 14);
    ctx.stroke();

    if (level >= 2) {
      const laneA = getLaneTotal(0, 4);
      const laneB = getLaneTotal(4, 8);
      ctx.font = "800 9px 'Segoe UI', system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = laneACompleted ? "#6ee7b7" : "#fde68a";
      ctx.fillText(`LANE A: ${laneA}/${LEVEL2_LANE_A_TARGET}${laneACompleted ? " ✓" : ""}`, ab.x + 58 + (ab.w - 82) * 0.25, ab.y + 36);
      ctx.fillStyle = laneBCompleted ? "#6ee7b7" : "#fde68a";
      ctx.fillText(`LANE B: ${laneB}/${LEVEL2_LANE_B_TARGET}${laneBCompleted ? " ✓" : ""}`, ab.x + 58 + (ab.w - 82) * 0.75, ab.y + 36);
    }

    // Rods & beads
    for (let r = 0; r < beadRows.length; r++) {
      const c0 = getBeadCoords(ab, r, 0);

      // Row label
      ctx.fillStyle = "rgba(235, 244, 240, 0.8)";
      ctx.font = "700 11px 'Segoe UI', system-ui, sans-serif";
      ctx.textAlign = "left";
      ctx.fillText(beadRows[r].label, ab.x + 14, c0.y);

      // Brass rod
      ctx.strokeStyle = "#c99b4a";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(c0.trackLeft - 8, c0.y);
      ctx.lineTo(c0.trackRight + 8, c0.y);
      ctx.stroke();

      // Draw fixed obstacle rivets on this row
      for (const obs of FIXED_OBSTACLES) {
        if (obs.row !== r) continue;
        const ox = c0.trackLeft + (c0.trackRight - c0.trackLeft) * obs.pos;
        ctx.fillStyle = "#d97706";
        ctx.strokeStyle = "#fef3c7";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(ox, c0.y, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // Beads
      for (let b = 0; b < BEAD_COLS; b++) {
        const c = getBeadCoords(ab, r, b);
        const isDragging = draggingBead && draggingBead.row === r && draggingBead.idx === b;
        const active = beadRows[r].beads[b] >= 0.5;

        const g = ctx.createRadialGradient(c.x - 3, c.y - 4, 2, c.x, c.y, ab.beadR);
        if (isDragging || active) {
          g.addColorStop(0, "#fff2c2");
          g.addColorStop(0.55, "#e0a143");
          g.addColorStop(1, "#7c4b14");
        } else {
          g.addColorStop(0, "#b8e9ff");
          g.addColorStop(0.55, "#3b9bc4");
          g.addColorStop(1, "#184f6e");
        }

        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(c.x, c.y, isDragging ? ab.beadR + 1.5 : ab.beadR, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = isDragging ? "#ffffff" : "rgba(255, 255, 255, 0.45)";
        ctx.lineWidth = isDragging ? 2 : 1;
        ctx.stroke();

        // Draw numeric value on each bead
        ctx.fillStyle = isDragging || active ? "#2b1604" : "#072230";
        ctx.font = "800 9px 'Segoe UI', system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(String(beadRows[r].value), c.x, c.y + 0.5);
      }
    }

    // Automatic total value for every column
    const footerY = ab.y + ab.h - 18;
    ctx.fillStyle = "rgba(235, 244, 240, 0.72)";
    ctx.font = "700 10px 'Segoe UI', system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText("COL", ab.x + 14, footerY);

    const colStart = ab.x + 58;
    const colSpan = ab.w - 82;
    for (let col = 0; col < BEAD_COLS; col++) {
      const cx = colStart + (colSpan * (col + 0.5)) / BEAD_COLS;
      const colTotal = getColumnTotal(col);
      const req = level === 1 && col < LEVEL1_COL_TARGETS.length ? LEVEL1_COL_TARGETS[col] : null;
      const isBalanced = req !== null && colTotal === req;
      ctx.fillStyle = isBalanced
        ? "#6ee7b7"
        : colTotal > 0
          ? "#fde68a"
          : "rgba(158, 184, 196, 0.6)";
      ctx.font = "800 10px 'Segoe UI', system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(req !== null ? `${colTotal}/${req}` : String(colTotal), cx, footerY);
    }

    ctx.restore();
  }

  function drawMonsoonRunoff() {
    const sg = getSluiceRect();
    const ts = getTerraces();
    // Path points: hillside ridge -> reservoir -> sluice -> terrace channels -> drainage stream
    const pts = [
      { x: w * 0.06, y: h * 0.24 },
      { x: w * 0.14, y: h * 0.34 },
      { x: sg.x + sg.w * 0.5, y: sg.y + sg.h * 0.72 },
      { x: ts[0].left + 32, y: ts[0].top + 22 },
      { x: ts[0].spillX, y: ts[0].bottom },
      { x: ts[1].spillX, y: ts[1].top + 26 },
      { x: ts[1].spillX, y: ts[1].bottom },
      { x: ts[2].spillX, y: ts[2].top + 26 },
      { x: ts[2].spillX, y: ts[2].bottom },
      { x: ts[3].spillX, y: ts[3].top + 26 },
      { x: ts[3].spillX, y: h * 0.94 },
    ];

    const segCount = pts.length - 1;
    const strength = rainOn ? 0.55 + gateLift * 0.45 : 0.15 + gateLift * 0.35;

    ctx.save();
    // Soft runoff ribbon down the hillside slope into the upper reservoir
    ctx.strokeStyle = `rgba(128, 224, 248, ${0.22 + strength * 0.4})`;
    ctx.lineWidth = 8 + (rainOn ? 4 : 0);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    ctx.quadraticCurveTo(w * 0.09, h * 0.31, pts[1].x, pts[1].y);
    ctx.stroke();

    // Flowing runoff foam/droplet particles along the full terrace channel path
    ctx.fillStyle = `rgba(220, 249, 255, ${0.35 + strength * 0.55})`;
    for (const p of runoffParticles) {
      const scaled = p.t * segCount;
      const idx = Math.min(segCount - 1, Math.floor(scaled));
      const frac = scaled - idx;
      const a = pts[idx];
      const b = pts[idx + 1];
      // Dim downstream particles when sluice gate is closed
      if (idx >= 2 && gateLift < 0.08 && !rainOn) continue;
      const x = a.x + (b.x - a.x) * frac + p.lane * 0.45;
      const y = a.y + (b.y - a.y) * frac;
      ctx.beginPath();
      ctx.arc(x, y, p.size * (0.7 + strength * 0.4), 0, Math.PI * 2);
      ctx.fill();
    }

    // Moving runoff hazards (warning debris/boulders) along the channel path
    for (const hz of runoffHazards) {
      const scaled = hz.t * segCount;
      const idx = Math.min(segCount - 1, Math.floor(scaled));
      const frac = scaled - idx;
      const a = pts[idx];
      const b = pts[idx + 1];
      const x = a.x + (b.x - a.x) * frac;
      const y = a.y + (b.y - a.y) * frac;

      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(hz.spin);

      // Warning ring
      ctx.strokeStyle = "rgba(252, 165, 165, 0.85)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, hz.radius + 4, 0, Math.PI * 2);
      ctx.stroke();

      // Hazard boulder/debris body
      ctx.fillStyle = "#7f1d1d";
      ctx.strokeStyle = "#f87171";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const ang = (Math.PI * 2 * k) / 6;
        const rad = k % 2 === 0 ? hz.radius : hz.radius * 0.76;
        if (k === 0) ctx.moveTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
        else ctx.lineTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  function drawGravityArrow() {
    if (!playing) return;
    const cx = w - 46;
    const cy = 96;
    const radius = 24;

    let angle = Math.PI / 2; // down
    if (gravityDirection === "up") angle = -Math.PI / 2;
    else if (gravityDirection === "left") angle = Math.PI;
    else if (gravityDirection === "right") angle = 0;

    ctx.save();
    ctx.translate(cx, cy);

    // Clean circular badge
    ctx.fillStyle = "rgba(12, 28, 34, 0.78)";
    ctx.strokeStyle = "rgba(125, 211, 252, 0.65)";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Directional arrow
    ctx.rotate(angle);
    ctx.strokeStyle = "#fde68a";
    ctx.fillStyle = "#fde68a";
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    ctx.beginPath();
    ctx.moveTo(-10, 0);
    ctx.lineTo(9, 0);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(11, 0);
    ctx.lineTo(3, -6);
    ctx.lineTo(3, 6);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  function render() {
    drawSkyAndHills();
    drawTerraces();
    drawMainChannelAndSluice();
    drawMonsoonRunoff();
    drawSplashesAndRain();
    drawBeadCounter();
    drawGravityArrow();
  }

  function loop(now) {
    const dt = Math.min(0.05, (now - lastNow) / 1000 || 0);
    lastNow = now;
    update(dt);
    render();
    requestAnimationFrame(loop);
  }

  resize();
  requestAnimationFrame(loop);
})();
