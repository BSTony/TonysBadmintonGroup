/**
 * Heavy Blizzard + 60s Snow Accumulation + 60s Bottom-Up Ice Freeze + Windshield Wiper.
 * Performance-first mobile architecture:
 * - Pre-baked snowflake sprites on a 1x-DPR 30fps canvas on mobile.
 * - Frost/ice canvas renders at 4fps while accumulating, 0fps when clear, full rAF only during ~1.25s wipe.
 * - Full-screen capture shield prevents accidental clicks on triggering tap and throughout wipe animation.
 * - 20s no-accumulation cooldown after clearing, reset to 20s on any user interaction.
 */
(function () {
  'use strict';

  var prefersReducedMotion = false;
  try {
    prefersReducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch (e) {}
  if (prefersReducedMotion) return;

  var SNOW_FILL_SECONDS = 60;
  var ICE_FILL_SECONDS = 60;
  var COOLDOWN_SECONDS = 20;
  var INITIAL_GRACE_SECONDS = 2;
  var STORAGE_KEY = 'tb_snow_effect_disabled';

  function scheduleStart() {
    var boot = function () {
      if (typeof window.requestIdleCallback === 'function') {
        window.requestIdleCallback(initBlizzard, { timeout: 900 });
      } else {
        setTimeout(initBlizzard, 350);
      }
    };
    if (document.readyState === 'complete') {
      boot();
    } else {
      window.addEventListener('load', boot, { once: true });
    }
  }

  function isDarkTheme() {
    var cl = document.documentElement.classList;
    return cl.contains('christmas') || cl.contains('halloween');
  }

  function buildSprites(dark) {
    var sprites = [];

    // 0: Tiny crisp snow speck (far layer)
    (function () {
      var s = 10;
      var c = document.createElement('canvas');
      c.width = s;
      c.height = s;
      var g = c.getContext('2d');
      var r = s / 2;
      var grad = g.createRadialGradient(r, r, 0.4, r, r, r);
      grad.addColorStop(0, 'rgba(255,255,255,0.96)');
      grad.addColorStop(0.55, dark ? 'rgba(225,242,255,0.68)' : 'rgba(175,218,255,0.75)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, s, s);
      sprites.push(c);
    })();

    // 1: Medium fluffy snow puff
    (function () {
      var s = 18;
      var c = document.createElement('canvas');
      c.width = s;
      c.height = s;
      var g = c.getContext('2d');
      var r = s / 2;
      var grad = g.createRadialGradient(r, r, 1, r, r, r);
      grad.addColorStop(0, 'rgba(255,255,255,1)');
      grad.addColorStop(0.48, dark ? 'rgba(230,245,255,0.82)' : 'rgba(160,210,255,0.82)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, s, s);
      sprites.push(c);
    })();

    // 2: Large foreground snow clump
    (function () {
      var s = 26;
      var c = document.createElement('canvas');
      c.width = s;
      c.height = s;
      var g = c.getContext('2d');
      var r = s / 2;
      var grad = g.createRadialGradient(r, r, 1.5, r, r, r);
      grad.addColorStop(0, 'rgba(255,255,255,0.98)');
      grad.addColorStop(0.45, dark ? 'rgba(235,248,255,0.75)' : 'rgba(155,205,255,0.75)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, s, s);
      sprites.push(c);
    })();

    // 3: 6-point crystal snowflake
    (function () {
      var s = 26;
      var c = document.createElement('canvas');
      c.width = s;
      c.height = s;
      var g = c.getContext('2d');
      var cx = s / 2;
      var cy = s / 2;
      var arm = 9.5;
      g.translate(cx, cy);
      g.strokeStyle = dark ? 'rgba(255,255,255,0.94)' : 'rgba(125,188,250,0.92)';
      g.lineWidth = dark ? 1.5 : 1.7;
      g.lineCap = 'round';
      for (var i = 0; i < 6; i++) {
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(0, -arm);
        g.moveTo(0, -arm * 0.54);
        g.lineTo(-2.7, -arm * 0.78);
        g.moveTo(0, -arm * 0.54);
        g.lineTo(2.7, -arm * 0.78);
        g.stroke();
        g.rotate(Math.PI / 3);
      }
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.arc(0, 0, 2, 0, Math.PI * 2);
      g.fill();
      sprites.push(c);
    })();

    return sprites;
  }

  function isOverlayBlocking() {
    var ids = [
      'group-buy-view',
      'unified-room-overlay',
      'bh-container',
      'end-game-modal',
      'itemDetailModal',
      'groupBuyCheckoutModal',
      'gbItemEditModal',
      'gbSavePresetModal',
      'character-select-modal',
      'easter-egg-modal',
      'xm-boss'
    ];
    for (var i = 0; i < ids.length; i++) {
      var el = document.getElementById(ids[i]);
      if (el && !el.classList.contains('hidden')) return true;
    }
    return false;
  }

  function isTypingActive() {
    var ae = document.activeElement;
    if (!ae) return false;
    var tag = (ae.tagName || '').toUpperCase();
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || ae.isContentEditable;
  }

  function easeInOutCubic(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  function easeOutCubic(t) {
    return 1 - Math.pow(1 - t, 3);
  }

  function initBlizzard() {
    if (document.getElementById('snow-canvas')) return;

    var disabled = false;
    try {
      disabled = sessionStorage.getItem(STORAGE_KEY) === '1';
    } catch (e) {}

    // 1. Falling snow canvas (behind modals, above app background)
    var snowCanvas = document.createElement('canvas');
    snowCanvas.id = 'snow-canvas';
    snowCanvas.setAttribute('aria-hidden', 'true');
    document.body.appendChild(snowCanvas);

    // 2. Accumulation snow + rising ice + windshield wiper canvas
    var frostCanvas = document.createElement('canvas');
    frostCanvas.id = 'frost-canvas';
    frostCanvas.setAttribute('aria-hidden', 'true');
    document.body.appendChild(frostCanvas);

    // 3. Anti-mistap capture shield (only pointer-events:auto when snow/ice > 0 or wiping)
    var shield = document.createElement('div');
    shield.id = 'snow-shield';
    shield.setAttribute('aria-hidden', 'true');
    var hintPill = document.createElement('div');
    hintPill.id = 'snow-hint-pill';
    shield.appendChild(hintPill);
    document.body.appendChild(shield);

    // 4. Discreet toggle pill so users can pause/resume snow anytime
    var toggleBtn = document.createElement('button');
    toggleBtn.id = 'snow-toggle-btn';
    toggleBtn.type = 'button';
    toggleBtn.title = disabled ? '開啟大雪特效' : '暫停大雪特效';
    toggleBtn.setAttribute('aria-label', toggleBtn.title);
    toggleBtn.textContent = disabled ? '☀️' : '❄️';
    document.body.appendChild(toggleBtn);

    var snowCtx = snowCanvas.getContext('2d', { alpha: true });
    var frostCtx = frostCanvas.getContext('2d', { alpha: true });
    if (!snowCtx || !frostCtx) {
      snowCanvas.remove();
      frostCanvas.remove();
      shield.remove();
      toggleBtn.remove();
      return;
    }

    document.documentElement.classList.add('snow-canvas-active');

    var lowPower = (window.innerWidth <= 760) || ((navigator.hardwareConcurrency || 4) <= 4);
    var dpr = lowPower ? 1 : Math.min(window.devicePixelRatio || 1, 1.5);
    var snowFps = lowPower ? 30 : 50;
    var snowStepMs = 1000 / snowFps;
    var flakeCount = lowPower ? 58 : 112;

    var w = window.innerWidth;
    var h = window.innerHeight;
    var dark = isDarkTheme();
    var sprites = buildSprites(dark);
    var flakes = [];

    // Pre-baked organic geometry for snowdrift wave & ice crystals
    var driftSeeds = [];
    var icePeaks = [];
    var iceVeins = [];
    var snowSparkles = [];

    function buildGeometry() {
      driftSeeds = [];
      for (var i = 0; i <= 28; i++) {
        var u = i / 28;
        var wave1 = Math.sin(u * Math.PI * 2.4 + 0.5) * 16 + Math.cos(u * Math.PI * 5.2) * 8;
        var wave2 = Math.sin(u * Math.PI * 3.1 + 2.1) * 14 + Math.cos(u * Math.PI * 6.5) * 6;
        driftSeeds.push({ u: u, w1: wave1, w2: wave2 });
      }

      icePeaks = [];
      for (var k = 0; k <= 36; k++) {
        var uk = k / 36;
        var jagged = ((k % 2 === 0 ? 1 : -1) * (10 + (k * 17) % 14)) + Math.sin(uk * Math.PI * 4.5) * 12;
        icePeaks.push({ u: uk, j: jagged });
      }

      // Deterministic frost crack branches across viewport (fast straight segments)
      iceVeins = [];
      var veinCount = lowPower ? 18 : 30;
      for (var v = 0; v < veinCount; v++) {
        var sx = ((v * 73 + 19) % 100) / 100;
        var sy = 1 - (((v * 41 + 11) % 92) / 100); // distributed bottom to top
        var ang = -Math.PI / 2 + (((v * 29) % 100) / 100 - 0.5) * 1.4;
        var len = 0.06 + ((v * 13) % 10) * 0.011;
        var ex = sx + Math.cos(ang) * len;
        var ey = sy + Math.sin(ang) * len;
        var b1x = (sx + ex) * 0.5 + Math.cos(ang + 0.75) * len * 0.48;
        var b1y = (sy + ey) * 0.5 + Math.sin(ang + 0.75) * len * 0.48;
        var b2x = (sx + ex) * 0.65 + Math.cos(ang - 0.78) * len * 0.42;
        var b2y = (sy + ey) * 0.65 + Math.sin(ang - 0.78) * len * 0.42;
        iceVeins.push({ sx: sx, sy: sy, ex: ex, ey: ey, b1x: b1x, b1y: b1y, b2x: b2x, b2y: b2y });
      }

      snowSparkles = [];
      var spCount = lowPower ? 24 : 42;
      for (var sp = 0; sp < spCount; sp++) {
        snowSparkles.push({
          x: ((sp * 67 + 13) % 98 + 1) / 100,
          y: ((sp * 37 + 7) % 96 + 2) / 100,
          r: 1.4 + (sp % 3) * 0.9,
          phase: sp * 0.85
        });
      }
    }

    function resizeCanvases() {
      w = window.innerWidth;
      h = window.innerHeight;
      var cw = Math.max(1, Math.round(w * dpr));
      var ch = Math.max(1, Math.round(h * dpr));
      snowCanvas.width = cw;
      snowCanvas.height = ch;
      frostCanvas.width = cw;
      frostCanvas.height = ch;
      snowCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      frostCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      buildGeometry();
    }

    function makeFlake(randomY) {
      var depth = Math.random(); // 0 = distant, 1 = close heavy flake
      var spriteIdx = depth > 0.84 ? 3 : (depth > 0.56 ? 2 : (depth > 0.24 ? 1 : 0));
      var size = spriteIdx === 3
        ? (13 + depth * 8)
        : (spriteIdx === 2 ? (10 + depth * 9) : (spriteIdx === 1 ? (6 + depth * 6) : (3.5 + depth * 3.5)));
      return {
        x: Math.random() * (w + 80) - 40,
        y: randomY ? Math.random() * h : (-size - Math.random() * 60),
        size: size,
        vy: 52 + depth * 115,           // brisk blizzard fall speed (px/s)
        vx: -14 + Math.random() * 44,   // angled blizzard drift
        amp: 12 + depth * 26,
        freq: 0.7 + Math.random() * 1.1,
        phase: Math.random() * Math.PI * 2,
        alpha: 0.55 + depth * 0.45,
        sprite: spriteIdx
      };
    }

    resizeCanvases();
    for (var i = 0; i < flakeCount; i++) {
      flakes.push(makeFlake(true));
    }

    // === Accumulation, Ice & Wiper State ===
    var snowSteps = 0;          // integer seconds of snow accumulated (0..60)
    var iceSteps = 0;           // integer seconds of ice frozen (0..60)
    var snowDisplay = 0;        // smoothly interpolated 0..1
    var iceDisplay = 0;         // smoothly interpolated 0..1
    var cooldownSec = INITIAL_GRACE_SECONDS; // counts down to 0 before accumulation starts
    var secondAccumMs = 0;

    var isWiping = false;
    var wipeFinishing = false;
    var wipeStartTs = 0;
    var wipeDurationMs = 1150;
    var wipeTwoPass = false;
    var wipeSnapSnow = 0;
    var wipeSnapIce = 0;
    var wipeUnlockTimer = null;
    var wipeParticles = [];

    var pausedByOverlay = false;
    var rafId = 0;
    var lastLoopTs = 0;
    var lastSnowDrawTs = 0;
    var lastFrostDrawTs = 0;
    var lastEnvCheckTs = 0;
    var frostDirty = false;

    function hasFrostOrIce() {
      return snowSteps > 0 || iceSteps > 0 || snowDisplay > 0.004 || iceDisplay > 0.004;
    }

    function updateShieldUI() {
      var active = !disabled && !pausedByOverlay && (hasFrostOrIce() || isWiping);
      shield.classList.toggle('is-active', active);
      if (isWiping) {
        hintPill.textContent = wipeSnapIce > 0.05 ? '🧊 雨刷破冰除雪中...' : '❄️ 雨刷除雪中...';
        hintPill.classList.add('is-visible', 'is-wiping');
      } else if (active && (snowDisplay >= 0.12 || iceDisplay > 0)) {
        hintPill.classList.remove('is-wiping');
        if (iceSteps >= ICE_FILL_SECONDS) {
          hintPill.textContent = '🧊 畫面已全部結冰・輕觸啟動雨刷破冰';
        } else if (iceDisplay > 0) {
          var icePct = Math.min(100, Math.round((iceSteps / ICE_FILL_SECONDS) * 100));
          hintPill.textContent = '🧊 結冰中 ' + icePct + '%・輕觸啟動雨刷破冰';
        } else {
          var snowPct = Math.min(100, Math.round((snowSteps / SNOW_FILL_SECONDS) * 100));
          hintPill.textContent = '❄️ 積雪中 ' + snowPct + '%・輕觸啟動雨刷除雪';
        }
        hintPill.classList.add('is-visible');
      } else {
        hintPill.classList.remove('is-visible', 'is-wiping');
      }
    }

    function spawnWipeBurst(angleRad, count, isIceMode, dir) {
      var px = w * 0.5;
      var py = h + 18;
      var maxR = Math.hypot(w * 0.5, h + 18);
      var d = dir || 1;
      for (var i = 0; i < count; i++) {
        var r = maxR * (0.2 + Math.random() * 0.75);
        var x = px + Math.sin(angleRad) * r;
        var y = py - Math.cos(angleRad) * r;
        if (x < -20 || x > w + 20 || y < -20 || y > h + 20) continue;
        var icePiece = isIceMode && Math.random() < 0.65;
        wipeParticles.push({
          x: x,
          y: y,
          vx: (Math.cos(angleRad) * d * (130 + Math.random() * 220)) + (Math.random() - 0.5) * 90,
          vy: -140 - Math.random() * 220,
          size: icePiece ? (5 + Math.random() * 8) : (4 + Math.random() * 7),
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 12,
          life: 0.45 + Math.random() * 0.45,
          maxLife: 0.9,
          ice: icePiece
        });
      }
    }

    function triggerWiper() {
      if (disabled || isWiping || !hasFrostOrIce()) return;
      clearTimeout(wipeUnlockTimer);
      isWiping = true;
      wipeFinishing = false;
      wipeStartTs = performance.now();
      wipeSnapSnow = Math.max(snowDisplay, snowSteps / SNOW_FILL_SECONDS);
      wipeSnapIce = Math.max(iceDisplay, iceSteps / ICE_FILL_SECONDS);
      wipeTwoPass = (wipeSnapIce > 0.02 || wipeSnapSnow > 0.45);
      wipeDurationMs = wipeTwoPass ? 1320 : 950;
      wipeParticles = [];

      // Immediate shatter burst if frozen
      if (wipeSnapIce > 0.04) {
        for (var b = 0; b < 18; b++) {
          wipeParticles.push({
            x: Math.random() * w,
            y: h - Math.random() * h * Math.max(0.25, wipeSnapIce),
            vx: (Math.random() - 0.5) * 260,
            vy: -120 - Math.random() * 260,
            size: 6 + Math.random() * 9,
            rot: Math.random() * Math.PI * 2,
            vrot: (Math.random() - 0.5) * 14,
            life: 0.55 + Math.random() * 0.35,
            maxLife: 0.9,
            ice: true
          });
        }
      }

      // Reset logical snow/ice & start 20s cooldown once wipe completes
      snowSteps = 0;
      iceSteps = 0;
      snowDisplay = 0;
      iceDisplay = 0;
      secondAccumMs = 0;
      cooldownSec = COOLDOWN_SECONDS;
      frostDirty = true;
      updateShieldUI();
    }

    function resetCooldown() {
      if (disabled || isWiping) return;
      if (hasFrostOrIce()) {
        triggerWiper();
        return;
      }
      cooldownSec = COOLDOWN_SECONDS;
      secondAccumMs = 0;
    }

    // Shield intercepts the wake-up tap/click/touch completely to prevent accidental button presses
    function handleShieldInteract(e) {
      e.preventDefault();
      e.stopPropagation();
      if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
      if (!isWiping && hasFrostOrIce()) {
        triggerWiper();
      } else if (isWiping) {
        // Keep locking & reset cooldown
        cooldownSec = COOLDOWN_SECONDS;
      }
    }

    shield.addEventListener('pointerdown', handleShieldInteract, { passive: false });
    shield.addEventListener('touchstart', handleShieldInteract, { passive: false });
    shield.addEventListener('mousedown', handleShieldInteract, { passive: false });
    shield.addEventListener('click', handleShieldInteract, { passive: false });
    shield.addEventListener('wheel', handleShieldInteract, { passive: false });

    // Global user interaction listeners: reset 20s cooldown when clear, or trigger wiper on wheel/key
    function onUserActivity(e) {
      if (disabled) return;
      if (e && e.target && (e.target === toggleBtn || toggleBtn.contains(e.target))) return;
      if (pausedByOverlay) {
        snowSteps = 0;
        iceSteps = 0;
        snowDisplay = 0;
        iceDisplay = 0;
        cooldownSec = COOLDOWN_SECONDS;
        secondAccumMs = 0;
        return;
      }
      if (isWiping) {
        if (e && (e.type === 'wheel' || e.type === 'keydown')) {
          e.preventDefault();
        }
        cooldownSec = COOLDOWN_SECONDS;
        return;
      }
      if (hasFrostOrIce()) {
        if (e && (e.type === 'wheel' || e.type === 'keydown')) {
          e.preventDefault();
        }
        triggerWiper();
        return;
      }
      cooldownSec = COOLDOWN_SECONDS;
      secondAccumMs = 0;
    }

    window.addEventListener('pointerdown', onUserActivity, { capture: true, passive: true });
    window.addEventListener('touchstart', onUserActivity, { capture: true, passive: true });
    window.addEventListener('scroll', onUserActivity, { capture: true, passive: true });
    window.addEventListener('input', onUserActivity, { capture: true, passive: true });
    window.addEventListener('wheel', onUserActivity, { capture: true, passive: false });
    window.addEventListener('keydown', onUserActivity, { capture: true, passive: false });

    // Toggle snow button
    toggleBtn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      disabled = !disabled;
      try {
        sessionStorage.setItem(STORAGE_KEY, disabled ? '1' : '0');
      } catch (err) {}
      toggleBtn.textContent = disabled ? '☀️' : '❄️';
      toggleBtn.title = disabled ? '開啟大雪特效' : '暫停大雪特效';
      toggleBtn.setAttribute('aria-label', toggleBtn.title);

      if (disabled) {
        clearTimeout(wipeUnlockTimer);
        isWiping = false;
        wipeFinishing = false;
        snowSteps = 0;
        iceSteps = 0;
        snowDisplay = 0;
        iceDisplay = 0;
        wipeParticles = [];
        snowCtx.clearRect(0, 0, w, h);
        frostCtx.clearRect(0, 0, w, h);
        snowCanvas.classList.remove('is-ready');
        document.documentElement.classList.remove('snow-canvas-active');
        updateShieldUI();
        stopLoop();
      } else {
        cooldownSec = INITIAL_GRACE_SECONDS;
        secondAccumMs = 0;
        document.documentElement.classList.add('snow-canvas-active');
        snowCanvas.classList.add('is-ready');
        startLoop();
      }
    });

    // === Drawing: Snowdrift & Ice Layer ===
    function drawSnowAndIce(ctx, snowP, iceP, alphaScale, tSec) {
      if (snowP <= 0.001 && iceP <= 0.001) return;
      ctx.save();
      ctx.globalAlpha = alphaScale;

      // 1. Rising snowdrift (0 -> 100% full white screen)
      if (snowP > 0.001) {
        var fillY = h * (1 - snowP) - snowP * 44; // -44 at p=1 guarantees crest covers top edge
        var ampScale = snowP >= 0.98 ? 0 : (0.55 + Math.sin(Math.min(1, snowP) * Math.PI) * 0.75);

        // Back shadow drift for soft 3D depth
        ctx.beginPath();
        ctx.moveTo(0, h);
        for (var i = 0; i < driftSeeds.length; i++) {
          var ds = driftSeeds[i];
          var x = ds.u * w;
          var y = fillY - 12 * ampScale + ds.w2 * ampScale;
          ctx.lineTo(x, y);
        }
        ctx.lineTo(w, h);
        ctx.closePath();
        ctx.fillStyle = 'rgba(218, 236, 255, 0.85)';
        ctx.fill();

        // Main snowbank body (fluffy bright white)
        ctx.beginPath();
        ctx.moveTo(0, h);
        for (var j = 0; j < driftSeeds.length; j++) {
          var ds2 = driftSeeds[j];
          var x2 = ds2.u * w;
          var y2 = fillY + ds2.w1 * ampScale;
          ctx.lineTo(x2, y2);
        }
        ctx.lineTo(w, h);
        ctx.closePath();
        var snowGrad = ctx.createLinearGradient(0, Math.max(0, fillY - 24), 0, h);
        snowGrad.addColorStop(0, '#ffffff');
        snowGrad.addColorStop(0.65, '#f6faff');
        snowGrad.addColorStop(1, '#e8f3ff');
        ctx.fillStyle = snowGrad;
        ctx.fill();

        // Subtle frosty border creeping from screen edges when snow > 30%
        if (snowP > 0.3 && snowP < 0.99) {
          var edgeAlpha = Math.min(0.65, (snowP - 0.3) * 0.95);
          var edgeThick = 24 + (snowP - 0.3) * 85;
          var leftG = ctx.createLinearGradient(0, 0, edgeThick, 0);
          leftG.addColorStop(0, 'rgba(255,255,255,' + edgeAlpha.toFixed(3) + ')');
          leftG.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = leftG;
          ctx.fillRect(0, 0, edgeThick, h);

          var rightG = ctx.createLinearGradient(w, 0, w - edgeThick, 0);
          rightG.addColorStop(0, 'rgba(255,255,255,' + edgeAlpha.toFixed(3) + ')');
          rightG.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = rightG;
          ctx.fillRect(w - edgeThick, 0, edgeThick, h);
        }

        // Subtle twinkling snow sparkles on the piled snow
        if (snowP > 0.15) {
          ctx.fillStyle = 'rgba(255,255,255,0.92)';
          for (var sp = 0; sp < snowSparkles.length; sp++) {
            var sObj = snowSparkles[sp];
            var sy = sObj.y * h;
            if (sy < fillY + 18) continue;
            var tw = 0.45 + 0.55 * Math.sin(tSec * 2.2 + sObj.phase);
            ctx.globalAlpha = alphaScale * tw * 0.75;
            ctx.beginPath();
            ctx.arc(sObj.x * w, sy, sObj.r, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.globalAlpha = alphaScale;
        }
      }

      // 2. Rising crystalline glacier ice (starts from bottom once snow is 100% full)
      if (iceP > 0.001) {
        var iceY = h * (1 - iceP) - iceP * 38;
        var jagScale = iceP >= 0.98 ? 0 : 1;

        ctx.save();
        ctx.beginPath();
        ctx.moveTo(0, h);
        for (var k = 0; k < icePeaks.length; k++) {
          var pk = icePeaks[k];
          ctx.lineTo(pk.u * w, iceY + pk.j * jagScale);
        }
        ctx.lineTo(w, h);
        ctx.closePath();

        // Translucent glacier ice body
        var iceGrad = ctx.createLinearGradient(0, Math.max(0, iceY - 20), 0, h);
        iceGrad.addColorStop(0, 'rgba(218, 244, 255, 0.88)');
        iceGrad.addColorStop(0.32, 'rgba(154, 217, 250, 0.88)');
        iceGrad.addColorStop(0.72, 'rgba(94, 182, 235, 0.90)');
        iceGrad.addColorStop(1, 'rgba(46, 134, 198, 0.93)');
        ctx.fillStyle = iceGrad;
        ctx.fill();

        // Clip internal reflections & frost crystal cracks inside the ice shape
        ctx.clip();

        // Diagonal icy glass reflection bands
        ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
        ctx.beginPath();
        ctx.moveTo(w * 0.12, h);
        ctx.lineTo(w * 0.36, h);
        ctx.lineTo(w * 0.72, 0);
        ctx.lineTo(w * 0.48, 0);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
        ctx.beginPath();
        ctx.moveTo(w * 0.62, h);
        ctx.lineTo(w * 0.74, h);
        ctx.lineTo(w * 1.05, 0);
        ctx.lineTo(w * 0.93, 0);
        ctx.closePath();
        ctx.fill();

        // Crystalline frost veins / crack lines
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.52)';
        ctx.lineWidth = 1.3;
        ctx.lineCap = 'round';
        ctx.beginPath();
        for (var v = 0; v < iceVeins.length; v++) {
          var vn = iceVeins[v];
          var vsy = vn.sy * h;
          if (vsy < iceY - 30) continue;
          ctx.moveTo(vn.sx * w, vsy);
          ctx.lineTo(vn.ex * w, vn.ey * h);
          ctx.moveTo((vn.sx + vn.ex) * 0.5 * w, (vn.sy + vn.ey) * 0.5 * h);
          ctx.lineTo(vn.b1x * w, vn.b1y * h);
          ctx.moveTo((vn.sx * 0.35 + vn.ex * 0.65) * w, (vn.sy * 0.35 + vn.ey * 0.65) * h);
          ctx.lineTo(vn.b2x * w, vn.b2y * h);
        }
        ctx.stroke();

        // Bright frosty rim along the jagged freezing front
        if (iceP < 0.98) {
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          for (var m = 0; m < icePeaks.length; m++) {
            var pkm = icePeaks[m];
            if (m === 0) ctx.moveTo(pkm.u * w, iceY + pkm.j * jagScale);
            else ctx.lineTo(pkm.u * w, iceY + pkm.j * jagScale);
          }
          ctx.stroke();
        }
        ctx.restore();
      }

      ctx.restore();
    }

    // === Drawing: Windshield Wiper & Real-Time Cleared Arc ===
    function drawWiperBlade(ctx, angleRad, retractOffsetY, pushSnow, pushDir) {
      var px = w * 0.5;
      var py = h + 18 + retractOffsetY;
      var armLen = Math.hypot(w * 0.5, h + 18) + 28;
      var bladeStart = armLen * 0.16;
      var bladeEnd = armLen * 0.98;
      var dir = pushDir || 1;

      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(angleRad);

      // Soft contact shadow under wiper blade
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.28)';
      ctx.lineWidth = 11;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(3, -bladeStart);
      ctx.lineTo(3, -bladeEnd);
      ctx.stroke();

      // Snow ridge pushed ahead of the rubber squeegee
      if (pushSnow > 0.05) {
        ctx.strokeStyle = 'rgba(240, 249, 255, ' + Math.min(0.9, pushSnow).toFixed(2) + ')';
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(6 * dir, -bladeStart * 1.1);
        ctx.lineTo(6 * dir, -bladeEnd * 0.95);
        ctx.stroke();
      }

      // Metallic wiper arm from pivot hub to mid-blade
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 6.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -armLen * 0.56);
      ctx.stroke();

      // Metallic arm highlight
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-1.5, -14);
      ctx.lineTo(-1.5, -armLen * 0.54);
      ctx.stroke();

      // Main rubber squeegee blade
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 8.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, -bladeStart);
      ctx.lineTo(0, -bladeEnd);
      ctx.stroke();

      // Blade spine accent
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(-2, -bladeStart - 6);
      ctx.lineTo(-2, -bladeEnd + 6);
      ctx.stroke();

      // Bracket joints along blade
      ctx.fillStyle = '#64748b';
      var joints = [0.28, 0.56, 0.82];
      for (var j = 0; j < joints.length; j++) {
        ctx.fillRect(-5, -armLen * joints[j] - 4, 10, 8);
      }

      // Pivot cap hub at bottom center
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#94a3b8';
      ctx.beginPath();
      ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

    function drawWiperFrame(ts, dt) {
      var elapsed = ts - wipeStartTs;
      var p = Math.min(1, elapsed / wipeDurationMs);

      if (p >= 1) {
        frostCtx.clearRect(0, 0, w, h);
        wipeParticles = [];
        if (!wipeFinishing) {
          wipeFinishing = true;
          cooldownSec = COOLDOWN_SECONDS;
          secondAccumMs = 0;
          clearTimeout(wipeUnlockTimer);
          wipeUnlockTimer = setTimeout(function () {
            isWiping = false;
            wipeFinishing = false;
            updateShieldUI();
          }, 160);
        }
        return;
      }

      var maxDeg = 104;
      var maxRad = (maxDeg * Math.PI) / 180;
      var leftBound = -Math.PI / 2 - maxRad - 0.15;
      var rightBound = -Math.PI / 2 + maxRad + 0.15;
      var px = w * 0.5;
      var py = h + 18;
      var clipR = Math.hypot(w, h) + 140;

      frostCtx.clearRect(0, 0, w, h);

      var angle = -maxRad;
      var retractY = 0;
      var pushIntensity = 0;
      var pushDir = 1;

      if (wipeTwoPass) {
        if (p < 0.12) {
          // Rise into left edge
          var u0 = easeOutCubic(p / 0.12);
          retractY = (1 - u0) * 110;
          angle = -maxRad;
          drawSnowAndIce(frostCtx, wipeSnapSnow, wipeSnapIce, 1, ts * 0.001);
        } else if (p < 0.54) {
          // Pass 1: Left -> Right (clears thick snow/ice, leaves light 18% mist)
          var u1 = easeInOutCubic((p - 0.12) / 0.42);
          angle = -maxRad + u1 * (maxRad * 2);
          var bladeA1 = -Math.PI / 2 + angle;
          pushIntensity = 0.85;
          pushDir = 1;

          // Thin mist left behind on swept left side
          frostCtx.save();
          frostCtx.beginPath();
          frostCtx.moveTo(px, py);
          frostCtx.arc(px, py, clipR, leftBound, bladeA1, false);
          frostCtx.closePath();
          frostCtx.clip();
          drawSnowAndIce(frostCtx, wipeSnapSnow * 0.92, wipeSnapIce * 0.5, 0.2, ts * 0.001);
          frostCtx.restore();

          // Full uncleared snow/ice on unswept right side
          frostCtx.save();
          frostCtx.beginPath();
          frostCtx.moveTo(px, py);
          frostCtx.arc(px, py, clipR, bladeA1, rightBound, false);
          frostCtx.closePath();
          frostCtx.clip();
          drawSnowAndIce(frostCtx, wipeSnapSnow, wipeSnapIce, 1, ts * 0.001);
          frostCtx.restore();

          if (Math.random() < 0.75) {
            spawnWipeBurst(angle, lowPower ? 2 : 3, wipeSnapIce > 0.04, 1);
          }
        } else if (p < 0.88) {
          // Pass 2: Right -> Left (wipes remaining 18% mist 100% sparkling clean!)
          var u2 = easeInOutCubic((p - 0.54) / 0.34);
          angle = maxRad - u2 * (maxRad * 2);
          var bladeA2 = -Math.PI / 2 + angle;
          pushIntensity = 0.3;
          pushDir = -1;

          frostCtx.save();
          frostCtx.beginPath();
          frostCtx.moveTo(px, py);
          frostCtx.arc(px, py, clipR, leftBound, bladeA2, false);
          frostCtx.closePath();
          frostCtx.clip();
          drawSnowAndIce(frostCtx, wipeSnapSnow * 0.92, wipeSnapIce * 0.5, 0.2 * (1 - u2 * 0.3), ts * 0.001);
          frostCtx.restore();

          if (Math.random() < 0.35) {
            spawnWipeBurst(angle, 1, false, -1);
          }
        } else {
          // Retract smoothly below bottom edge
          var u3 = easeInOutCubic((p - 0.88) / 0.12);
          angle = -maxRad;
          retractY = u3 * 140;
        }
      } else {
        // Single crisp sweep for light/medium snow
        if (p < 0.14) {
          var s0 = easeOutCubic(p / 0.14);
          retractY = (1 - s0) * 110;
          angle = -maxRad;
          drawSnowAndIce(frostCtx, wipeSnapSnow, wipeSnapIce, 1, ts * 0.001);
        } else if (p < 0.80) {
          var s1 = easeInOutCubic((p - 0.14) / 0.66);
          angle = -maxRad + s1 * (maxRad * 2);
          var bladeAs = -Math.PI / 2 + angle;
          pushIntensity = 0.7;
          pushDir = 1;

          frostCtx.save();
          frostCtx.beginPath();
          frostCtx.moveTo(px, py);
          frostCtx.arc(px, py, clipR, bladeAs, rightBound, false);
          frostCtx.closePath();
          frostCtx.clip();
          drawSnowAndIce(frostCtx, wipeSnapSnow, wipeSnapIce, 1, ts * 0.001);
          frostCtx.restore();

          if (Math.random() < 0.6) {
            spawnWipeBurst(angle, lowPower ? 1 : 2, false, 1);
          }
        } else {
          var s2 = easeInOutCubic((p - 0.80) / 0.20);
          angle = maxRad;
          retractY = s2 * 140;
        }
      }

      // Draw wiper blade on top
      drawWiperBlade(frostCtx, angle, retractY, pushIntensity, pushDir);

      // Update & draw flying snow/ice chunks
      for (var i = wipeParticles.length - 1; i >= 0; i--) {
        var pt = wipeParticles[i];
        pt.life -= dt;
        if (pt.life <= 0) {
          wipeParticles.splice(i, 1);
          continue;
        }
        pt.vy += 680 * dt;
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.rot += pt.vrot * dt;

        var a = Math.max(0, Math.min(1, pt.life / pt.maxLife));
        frostCtx.save();
        frostCtx.translate(pt.x, pt.y);
        frostCtx.rotate(pt.rot);
        frostCtx.globalAlpha = a;
        if (pt.ice) {
          frostCtx.fillStyle = '#bae6fd';
          frostCtx.strokeStyle = '#ffffff';
          frostCtx.lineWidth = 1;
          frostCtx.beginPath();
          frostCtx.moveTo(0, -pt.size * 0.6);
          frostCtx.lineTo(pt.size * 0.55, 0);
          frostCtx.lineTo(0, pt.size * 0.6);
          frostCtx.lineTo(-pt.size * 0.45, pt.size * 0.1);
          frostCtx.closePath();
          frostCtx.fill();
          frostCtx.stroke();
        } else {
          frostCtx.fillStyle = '#ffffff';
          frostCtx.beginPath();
          frostCtx.arc(0, 0, pt.size * 0.5, 0, Math.PI * 2);
          frostCtx.fill();
        }
        frostCtx.restore();
      }
    }

    // === Main Animation Loop ===
    function tick(ts) {
      if (disabled || document.hidden) {
        rafId = 0;
        return;
      }

      var rawDtMs = lastLoopTs ? Math.min(ts - lastLoopTs, 120) : 33;
      lastLoopTs = ts;
      var dt = rawDtMs / 1000;

      // Environment check once every 650ms
      if (ts - lastEnvCheckTs > 650) {
        lastEnvCheckTs = ts;
        var nowDark = isDarkTheme();
        if (nowDark !== dark) {
          dark = nowDark;
          sprites = buildSprites(dark);
        }
        var blocking = isOverlayBlocking();
        if (blocking !== pausedByOverlay) {
          pausedByOverlay = blocking;
          toggleBtn.classList.toggle('is-hidden', pausedByOverlay);
          if (pausedByOverlay) {
            snowCtx.clearRect(0, 0, w, h);
            frostCtx.clearRect(0, 0, w, h);
            updateShieldUI();
          } else {
            frostDirty = true;
            updateShieldUI();
          }
        }
      }

      if (pausedByOverlay) {
        rafId = requestAnimationFrame(tick);
        return;
      }

      // If user is actively typing in a form field, keep resetting 20s cooldown
      if (!isWiping && isTypingActive()) {
        if (!hasFrostOrIce()) {
          cooldownSec = COOLDOWN_SECONDS;
          secondAccumMs = 0;
        }
      }

      // Advance 1-second accumulation clock when not wiping
      if (!isWiping) {
        secondAccumMs += rawDtMs;
        if (secondAccumMs >= 1000) {
          var ticks = Math.floor(secondAccumMs / 1000);
          secondAccumMs -= ticks * 1000;
          for (var tk = 0; tk < ticks; tk++) {
            if (cooldownSec > 0) {
              cooldownSec = Math.max(0, cooldownSec - 1);
            } else if (snowSteps < SNOW_FILL_SECONDS) {
              snowSteps += 1;
              frostDirty = true;
              updateShieldUI();
            } else if (iceSteps < ICE_FILL_SECONDS) {
              iceSteps += 1;
              frostDirty = true;
              updateShieldUI();
            }
          }
        }

        // Smooth interpolation toward current 1-second target
        var targetSnow = snowSteps / SNOW_FILL_SECONDS;
        var targetIce = iceSteps / ICE_FILL_SECONDS;
        if (Math.abs(targetSnow - snowDisplay) > 0.0005) {
          snowDisplay += (targetSnow - snowDisplay) * Math.min(1, dt * 6);
          frostDirty = true;
        } else {
          snowDisplay = targetSnow;
        }
        if (Math.abs(targetIce - iceDisplay) > 0.0005) {
          iceDisplay += (targetIce - iceDisplay) * Math.min(1, dt * 6);
          frostDirty = true;
        } else {
          iceDisplay = targetIce;
        }
      }

      // 1. Draw blizzard snowfall (paced to 30fps on mobile, 50fps desktop)
      if (!lastSnowDrawTs || (ts - lastSnowDrawTs) >= snowStepMs) {
        var snowDt = lastSnowDrawTs ? Math.min((ts - lastSnowDrawTs) / 1000, 0.08) : 0.033;
        lastSnowDrawTs = ts;
        snowCtx.clearRect(0, 0, w, h);

        var tSec = ts * 0.001;
        var gust = Math.sin(tSec * 0.42) * 32 + Math.sin(tSec * 1.15) * 14;
        for (var i = 0; i < flakes.length; i++) {
          var f = flakes[i];
          f.y += f.vy * snowDt;
          f.x += (f.vx + gust * (0.45 + f.sprite * 0.22)) * snowDt;

          var drawX = f.x + Math.sin(tSec * f.freq + f.phase) * f.amp;

          if (f.y > h + f.size) {
            f.y = -f.size;
            f.x = Math.random() * (w + 100) - 50;
          } else if (drawX < -f.size * 2) {
            f.x += w + f.size * 3;
          } else if (drawX > w + f.size * 2) {
            f.x -= w + f.size * 3;
          }

          snowCtx.globalAlpha = f.alpha;
          snowCtx.drawImage(sprites[f.sprite], drawX, f.y, f.size, f.size);
        }
        snowCtx.globalAlpha = 1;
      }

      // 2. Draw frost/ice or wiper layer
      if (isWiping) {
        drawWiperFrame(ts, dt);
        lastFrostDrawTs = ts;
      } else if (hasFrostOrIce()) {
        // Render accumulation at ~6fps (every 160ms) while smoothly rising -> ultra light on mobile!
        if (frostDirty && (!lastFrostDrawTs || (ts - lastFrostDrawTs) >= 160)) {
          lastFrostDrawTs = ts;
          frostDirty = false;
          frostCtx.clearRect(0, 0, w, h);
          drawSnowAndIce(frostCtx, snowDisplay, iceDisplay, 1, ts * 0.001);
        }
      } else if (frostDirty) {
        frostDirty = false;
        frostCtx.clearRect(0, 0, w, h);
      }

      rafId = requestAnimationFrame(tick);
    }

    function startLoop() {
      if (!disabled && !rafId && !document.hidden) {
        lastLoopTs = 0;
        lastSnowDrawTs = 0;
        lastFrostDrawTs = 0;
        rafId = requestAnimationFrame(tick);
      }
    }

    function stopLoop() {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    }

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) stopLoop();
      else {
        // Don't jump huge steps while tab was hidden
        secondAccumMs = 0;
        startLoop();
      }
    });

    var resizeTimer = null;
    window.addEventListener('resize', function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () {
        var nw = window.innerWidth;
        var nh = window.innerHeight;
        if (nw === w && Math.abs(nh - h) < 90) return;
        resizeCanvases();
        frostDirty = true;
      }, 220);
    }, { passive: true });

    if (!disabled) {
      requestAnimationFrame(function () {
        snowCanvas.classList.add('is-ready');
      });
      startLoop();
    } else {
      document.documentElement.classList.remove('snow-canvas-active');
    }
  }

  scheduleStart();
})();
