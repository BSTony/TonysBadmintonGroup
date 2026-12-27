/**
 * Heavy Blizzard + 30s Snow Accumulation + 30s Bottom-Up Ice Freeze
 * + Santa Clearing Animation (Hammer smashes ice first, then 3s Santa scrapes snow away).
 *
 * Performance-first mobile architecture:
 * - Pre-baked snowflake sprites on a 1x-DPR 30fps canvas on mobile.
 * - Frost/ice canvas renders at ~6fps while accumulating, 0fps when clear, full rAF only during clearing.
 * - Full-screen capture shield prevents accidental clicks on triggering tap and throughout clearing animation.
 * - 10s no-accumulation cooldown after clearing, reset to 10s on any user interaction.
 */
(function () {
  'use strict';

  var prefersReducedMotion = false;
  try {
    prefersReducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch (e) {}
  if (prefersReducedMotion) return;

  var SNOW_FILL_SECONDS = 30;
  var ICE_FILL_SECONDS = 30;
  var COOLDOWN_SECONDS = 10;
  var INITIAL_GRACE_SECONDS = 1;
  var SNOW_SCRAPE_DURATION_MS = 3000;
  var ICE_HIT_DURATION_MS = 500;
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

    // 1. Falling snow canvas
    var snowCanvas = document.createElement('canvas');
    snowCanvas.id = 'snow-canvas';
    snowCanvas.setAttribute('aria-hidden', 'true');
    document.body.appendChild(snowCanvas);

    // 2. Accumulation snow + rising ice + Santa clearing canvas
    var frostCanvas = document.createElement('canvas');
    frostCanvas.id = 'frost-canvas';
    frostCanvas.setAttribute('aria-hidden', 'true');
    document.body.appendChild(frostCanvas);

    // 3. Anti-mistap capture shield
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

      iceVeins = [];
      var veinCount = lowPower ? 18 : 30;
      for (var v = 0; v < veinCount; v++) {
        var sx = ((v * 73 + 19) % 100) / 100;
        var sy = 1 - (((v * 41 + 11) % 92) / 100);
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
      var depth = Math.random();
      var spriteIdx = depth > 0.84 ? 3 : (depth > 0.56 ? 2 : (depth > 0.24 ? 1 : 0));
      var size = spriteIdx === 3
        ? (13 + depth * 8)
        : (spriteIdx === 2 ? (10 + depth * 9) : (spriteIdx === 1 ? (6 + depth * 6) : (3.5 + depth * 3.5)));
      return {
        x: Math.random() * (w + 80) - 40,
        y: randomY ? Math.random() * h : (-size - Math.random() * 60),
        size: size,
        vy: 52 + depth * 115,
        vx: -14 + Math.random() * 44,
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

    // === Accumulation, Ice & Santa Clearing State ===
    var snowSteps = 0;
    var iceSteps = 0;
    var snowDisplay = 0;
    var iceDisplay = 0;
    var cooldownSec = INITIAL_GRACE_SECONDS;
    var secondAccumMs = 0;

    var isClearing = false;
    var clearFinishing = false;
    var clearStartTs = 0;
    var clearSnapSnow = 0;
    var clearSnapIce = 0;
    var clearIceDurationMs = 0;
    var clearIceHitCount = 0;
    var clearIceHitsDone = 0;
    var clearIceSpots = [];
    var clearCrackMarks = [];
    var clearImpactRings = [];
    var clearSnowBands = 3;
    var clearStage = 'idle'; // 'ice' | 'snow' | 'idle'
    var clearUnlockTimer = null;
    var clearParticles = [];
    var shakeAmp = 0;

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
      var active = !disabled && !pausedByOverlay && (hasFrostOrIce() || isClearing);
      shield.classList.toggle('is-active', active);
      if (isClearing) {
        hintPill.textContent = clearStage === 'ice'
          ? '🔨 聖誕老人拿槌子敲冰中...'
          : '🎅 聖誕老人努力刮雪中...';
        hintPill.classList.add('is-visible', 'is-wiping');
      } else if (active && (snowDisplay >= 0.10 || iceDisplay > 0)) {
        hintPill.classList.remove('is-wiping');
        if (iceSteps >= ICE_FILL_SECONDS) {
          hintPill.textContent = '🧊 畫面已全部結冰・輕觸叫聖誕老人破冰除雪';
        } else if (iceDisplay > 0) {
          var icePct = Math.min(100, Math.round((iceSteps / ICE_FILL_SECONDS) * 100));
          hintPill.textContent = '🧊 結冰中 ' + icePct + '%・輕觸叫聖誕老人破冰除雪';
        } else {
          var snowPct = Math.min(100, Math.round((snowSteps / SNOW_FILL_SECONDS) * 100));
          hintPill.textContent = '❄️ 積雪中 ' + snowPct + '%・輕觸叫聖誕老人來鏟雪';
        }
        hintPill.classList.add('is-visible');
      } else {
        hintPill.classList.remove('is-visible', 'is-wiping');
      }
    }

    function spawnIceShatter(cx, cy, count, big) {
      for (var i = 0; i < count; i++) {
        var ang = Math.random() * Math.PI * 2;
        var spd = (big ? 160 : 110) + Math.random() * (big ? 280 : 210);
        clearParticles.push({
          x: cx + (Math.random() - 0.5) * 24,
          y: cy + (Math.random() - 0.5) * 18,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - (big ? 140 : 95),
          size: (big ? 7 : 5) + Math.random() * (big ? 11 : 8),
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 16,
          life: 0.55 + Math.random() * 0.45,
          maxLife: 1.0,
          ice: true
        });
      }
    }

    function spawnSnowSpray(x, y, dir, count) {
      for (var i = 0; i < count; i++) {
        clearParticles.push({
          x: x + dir * (4 + Math.random() * 14),
          y: y + (Math.random() - 0.5) * 32,
          vx: dir * (70 + Math.random() * 170) + (Math.random() - 0.5) * 50,
          vy: -90 - Math.random() * 180,
          size: 4 + Math.random() * 7.5,
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 8,
          life: 0.4 + Math.random() * 0.4,
          maxLife: 0.8,
          ice: false
        });
      }
    }

    function addCrackMark(cx, cy) {
      var rays = [];
      var rayCount = 6 + Math.floor(Math.random() * 3);
      for (var i = 0; i < rayCount; i++) {
        var a = (i / rayCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
        var len = 32 + Math.random() * 52;
        var mx = cx + Math.cos(a) * len * 0.52 + (Math.random() - 0.5) * 10;
        var my = cy + Math.sin(a) * len * 0.52 + (Math.random() - 0.5) * 10;
        var ex = cx + Math.cos(a) * len;
        var ey = cy + Math.sin(a) * len;
        rays.push({ mx: mx, my: my, ex: ex, ey: ey });
      }
      clearCrackMarks.push({ x: cx, y: cy, rays: rays });
    }

    function triggerSantaClear() {
      if (disabled || isClearing || !hasFrostOrIce()) return;
      clearTimeout(clearUnlockTimer);
      isClearing = true;
      clearFinishing = false;
      clearStartTs = performance.now();
      clearSnapSnow = Math.max(snowDisplay, snowSteps / SNOW_FILL_SECONDS);
      clearSnapIce = Math.max(iceDisplay, iceSteps / ICE_FILL_SECONDS);
      clearParticles = [];
      clearCrackMarks = [];
      clearImpactRings = [];
      shakeAmp = 0;

      // Plan ice-hammering hits if ice is present
      if (clearSnapIce > 0.015) {
        clearIceHitCount = Math.max(2, Math.min(5, Math.ceil(clearSnapIce * 5)));
        clearIceDurationMs = clearIceHitCount * ICE_HIT_DURATION_MS;
        clearIceHitsDone = 0;
        clearIceSpots = [];
        var iceTop = Math.max(70, h * (1 - clearSnapIce) + 32);
        var iceBottom = Math.max(iceTop + 40, h - 75);
        for (var i = 0; i < clearIceHitCount; i++) {
          var t = clearIceHitCount === 1 ? 0.5 : (i / (clearIceHitCount - 1));
          var spotX = w * (i % 2 === 0 ? (0.30 + (i * 0.06)) : (0.70 - (i * 0.05)));
          spotX = Math.max(68, Math.min(w - 68, spotX));
          var spotY = iceTop + (iceBottom - iceTop) * t;
          clearIceSpots.push({ x: spotX, y: spotY, dir: i % 2 === 0 ? 1 : -1 });
        }
        clearStage = 'ice';
      } else {
        clearIceHitCount = 0;
        clearIceDurationMs = 0;
        clearIceHitsDone = 0;
        clearIceSpots = [];
        clearStage = 'snow';
      }

      // Plan snow scraping bands (always 3 seconds total to scrape all snow cleanly)
      if (clearSnapSnow > 0.65) clearSnowBands = 5;
      else if (clearSnapSnow > 0.30) clearSnowBands = 3;
      else clearSnowBands = 2;

      // Reset logical snow/ice & arm 10s cooldown
      snowSteps = 0;
      iceSteps = 0;
      snowDisplay = 0;
      iceDisplay = 0;
      secondAccumMs = 0;
      cooldownSec = COOLDOWN_SECONDS;
      frostDirty = true;
      updateShieldUI();
    }

    function handleShieldInteract(e) {
      e.preventDefault();
      e.stopPropagation();
      if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
      if (!isClearing && hasFrostOrIce()) {
        triggerSantaClear();
      } else if (isClearing) {
        cooldownSec = COOLDOWN_SECONDS;
      }
    }

    shield.addEventListener('pointerdown', handleShieldInteract, { passive: false });
    shield.addEventListener('touchstart', handleShieldInteract, { passive: false });
    shield.addEventListener('mousedown', handleShieldInteract, { passive: false });
    shield.addEventListener('click', handleShieldInteract, { passive: false });
    shield.addEventListener('wheel', handleShieldInteract, { passive: false });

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
      if (isClearing) {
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
        triggerSantaClear();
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
        clearTimeout(clearUnlockTimer);
        isClearing = false;
        clearFinishing = false;
        clearStage = 'idle';
        snowSteps = 0;
        iceSteps = 0;
        snowDisplay = 0;
        iceDisplay = 0;
        clearParticles = [];
        clearCrackMarks = [];
        clearImpactRings = [];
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

      if (snowP > 0.001) {
        var fillY = h * (1 - snowP) - snowP * 44;
        var ampScale = snowP >= 0.98 ? 0 : (0.55 + Math.sin(Math.min(1, snowP) * Math.PI) * 0.75);

        // Back shadow drift
        ctx.beginPath();
        ctx.moveTo(0, h);
        for (var i = 0; i < driftSeeds.length; i++) {
          var ds = driftSeeds[i];
          ctx.lineTo(ds.u * w, fillY - 12 * ampScale + ds.w2 * ampScale);
        }
        ctx.lineTo(w, h);
        ctx.closePath();
        ctx.fillStyle = 'rgba(218, 236, 255, 0.85)';
        ctx.fill();

        // Main snowbank body
        ctx.beginPath();
        ctx.moveTo(0, h);
        for (var j = 0; j < driftSeeds.length; j++) {
          var ds2 = driftSeeds[j];
          ctx.lineTo(ds2.u * w, fillY + ds2.w1 * ampScale);
        }
        ctx.lineTo(w, h);
        ctx.closePath();
        var snowGrad = ctx.createLinearGradient(0, Math.max(0, fillY - 24), 0, h);
        snowGrad.addColorStop(0, '#ffffff');
        snowGrad.addColorStop(0.65, '#f6faff');
        snowGrad.addColorStop(1, '#e8f3ff');
        ctx.fillStyle = snowGrad;
        ctx.fill();

        // Frosty side edges creeping inward when snow > 30%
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

        // Sparkles on snow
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

        var iceGrad = ctx.createLinearGradient(0, Math.max(0, iceY - 20), 0, h);
        iceGrad.addColorStop(0, 'rgba(218, 244, 255, 0.88)');
        iceGrad.addColorStop(0.32, 'rgba(154, 217, 250, 0.88)');
        iceGrad.addColorStop(0.72, 'rgba(94, 182, 235, 0.90)');
        iceGrad.addColorStop(1, 'rgba(46, 134, 198, 0.93)');
        ctx.fillStyle = iceGrad;
        ctx.fill();

        ctx.clip();

        // Glass sheen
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

        // Frost veins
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

        // Hammer spiderweb cracks on the ice
        if (clearCrackMarks.length > 0) {
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          for (var cm = 0; cm < clearCrackMarks.length; cm++) {
            var mark = clearCrackMarks[cm];
            for (var r = 0; r < mark.rays.length; r++) {
              var ray = mark.rays[r];
              ctx.moveTo(mark.x, mark.y);
              ctx.lineTo(ray.mx, ray.my);
              ctx.lineTo(ray.ex, ray.ey);
            }
          }
          ctx.stroke();
        }

        // Bright frosty rim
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

    // === Drawing: Cute Chibi Santa (with Hammer OR Snow Shovel/Scraper!) ===
    function drawChibiSanta(ctx, x, y, opts) {
      var dir = opts.dir || 1; // +1 facing right, -1 facing left
      var mode = opts.mode || 'shovel'; // 'hammer' | 'shovel'
      var scale = opts.scale || 1;
      var bob = opts.bob || 0;
      var stride = opts.stride || 0;
      var toolAngle = opts.toolAngle || 0;
      var moundSize = opts.moundSize || 0;
      var bladeHalfH = opts.bladeHalfH || 26;

      ctx.save();
      ctx.translate(x, y + bob);
      ctx.scale(dir * scale, scale);

      // Ground shadow
      ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
      ctx.beginPath();
      ctx.ellipse(0, 34, 24, 6, 0, 0, Math.PI * 2);
      ctx.fill();

      // Speed action lines when dashing with shovel
      if (mode === 'shovel') {
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.55)';
        ctx.lineWidth = 2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-30, -4);
        ctx.lineTo(-46, -4);
        ctx.moveTo(-28, 10);
        ctx.lineTo(-42, 10);
        ctx.stroke();
      }

      // Boots (alternating running kick)
      var footA = Math.sin(stride) * 7;
      var footB = -footA;
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.ellipse(-9 + footA, 29, 8.5, 5, 0, 0, Math.PI * 2);
      ctx.ellipse(9 + footB, 29, 8.5, 5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Red festive coat body
      ctx.fillStyle = '#dc2626';
      ctx.beginPath();
      ctx.ellipse(0, 10, 22, 20, 0, 0, Math.PI * 2);
      ctx.fill();

      // White coat hem trim
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(0, 24, 21, 5.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Black belt + gold buckle
      ctx.fillStyle = '#111827';
      ctx.fillRect(-21, 11, 42, 6);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(3, 9.5, 10, 9);
      ctx.fillStyle = '#111827';
      ctx.fillRect(6, 12, 4, 4);

      // Head
      ctx.fillStyle = '#fed7aa';
      ctx.beginPath();
      ctx.arc(3, -15, 16, 0, Math.PI * 2);
      ctx.fill();

      // Rosy cheek
      ctx.fillStyle = 'rgba(251, 113, 133, 0.72)';
      ctx.beginPath();
      ctx.arc(12, -12, 4, 0, Math.PI * 2);
      ctx.fill();

      // Fluffy white beard
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(7, -5, 10, 0, Math.PI * 2);
      ctx.arc(15, -7, 7.5, 0, Math.PI * 2);
      ctx.arc(-1, -6, 8, 0, Math.PI * 2);
      ctx.fill();

      // Determined cute eyes & nose
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.arc(10, -18, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(10.8, -18.8, 0.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f87171';
      ctx.beginPath();
      ctx.arc(16.5, -14.5, 2.8, 0, Math.PI * 2);
      ctx.fill();

      // Red Santa hat + white brim + dangling pom-pom
      ctx.fillStyle = '#dc2626';
      ctx.beginPath();
      ctx.moveTo(-13, -24);
      ctx.quadraticCurveTo(2, -46, 18, -26);
      ctx.lineTo(-16, -22);
      ctx.closePath();
      ctx.fill();
      // Floppy tail & pom-pom
      ctx.beginPath();
      ctx.moveTo(-10, -34);
      ctx.quadraticCurveTo(-24, -36, -24, -22);
      ctx.lineTo(-14, -22);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(2, -25, 18, 5, -0.06, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(-24, -21, 5.5, 0, Math.PI * 2);
      ctx.fill();

      // === Held Tool ===
      if (mode === 'hammer') {
        // Arm + Big Ice Hammer pivoting at shoulder (10, 2)
        ctx.save();
        ctx.translate(10, 2);
        ctx.rotate(toolAngle);

        // Red sleeve + white cuff + mitten
        ctx.strokeStyle = '#dc2626';
        ctx.lineWidth = 8.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(14, -4);
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(15, -4, 5.2, 0, Math.PI * 2);
        ctx.fill();

        // Wooden hammer handle
        ctx.strokeStyle = '#92400e';
        ctx.lineWidth = 6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(14, 4);
        ctx.lineTo(18, -36);
        ctx.stroke();

        // Big chunky hammer head (metallic steel + gold band)
        ctx.fillStyle = '#475569';
        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.rect(2, -52, 32, 18);
        ctx.fill();
        ctx.stroke();

        // Hammer strike faces & gold highlight
        ctx.fillStyle = '#facc15';
        ctx.fillRect(14, -52, 8, 18);
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(2, -51, 5, 16);
        ctx.fillRect(29, -51, 5, 16);

        ctx.restore();
      } else {
        // Snow Scraper / Shovel pushed briskly ahead of Santa
        ctx.save();
        ctx.translate(10, 6);
        ctx.rotate(toolAngle);

        // Red arm + mitten pushing shovel
        ctx.strokeStyle = '#dc2626';
        ctx.lineWidth = 8.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-2, 0);
        ctx.lineTo(14, 2);
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(15, 2, 5, 0, Math.PI * 2);
        ctx.fill();

        // Wooden shovel handle
        ctx.strokeStyle = '#92400e';
        ctx.lineWidth = 5.5;
        ctx.beginPath();
        ctx.moveTo(6, -1);
        ctx.lineTo(28, 8);
        ctx.stroke();

        // Wide curved snow scraper blade scaled to cover the band cleanly
        var bh = Math.max(24, Math.min(58, bladeHalfH));
        ctx.fillStyle = '#0284c7';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(27, -bh);
        ctx.quadraticCurveTo(36, 0, 26, bh);
        ctx.lineTo(35, bh + 1);
        ctx.quadraticCurveTo(44, 0, 34, -bh);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Silver metal scraping edge
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(35, -bh + 1);
        ctx.quadraticCurveTo(43, 0, 35, bh);
        ctx.stroke();

        // Fluffy snow mound piled in front of the scraper blade!
        if (moundSize > 0.05) {
          var mr = 10 + moundSize * 12;
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(42, 6, mr, 0, Math.PI * 2);
          ctx.arc(44, -bh * 0.42, mr * 0.78, 0, Math.PI * 2);
          ctx.arc(41, bh * 0.55, mr * 0.74, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.restore();
      }

      ctx.restore();
    }

    function updateAndDrawParticles(ctx, dt) {
      // Impact rings from hammer hits
      for (var r = clearImpactRings.length - 1; r >= 0; r--) {
        var ring = clearImpactRings[r];
        ring.life -= dt;
        if (ring.life <= 0) {
          clearImpactRings.splice(r, 1);
          continue;
        }
        var rp = 1 - ring.life / ring.maxLife;
        ctx.save();
        ctx.globalAlpha = (1 - rp) * 0.9;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 3.5 * (1 - rp) + 1;
        ctx.beginPath();
        ctx.arc(ring.x, ring.y, 12 + rp * 64, 0, Math.PI * 2);
        ctx.stroke();

        // Comic impact text "叩!" / "喀嚓!"
        ctx.font = 'bold ' + Math.round(16 + rp * 8) + 'px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#facc15';
        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = 3;
        var ty = ring.y - 24 - rp * 26;
        ctx.strokeText(ring.label, ring.x, ty);
        ctx.fillText(ring.label, ring.x, ty);
        ctx.restore();
      }

      // Flying snow puffs & ice shards
      for (var i = clearParticles.length - 1; i >= 0; i--) {
        var pt = clearParticles[i];
        pt.life -= dt;
        if (pt.life <= 0) {
          clearParticles.splice(i, 1);
          continue;
        }
        pt.vy += 640 * dt;
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.rot += pt.vrot * dt;

        var a = Math.max(0, Math.min(1, pt.life / pt.maxLife));
        ctx.save();
        ctx.translate(pt.x, pt.y);
        ctx.rotate(pt.rot);
        ctx.globalAlpha = a;
        if (pt.ice) {
          ctx.fillStyle = '#bae6fd';
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(0, -pt.size * 0.65);
          ctx.lineTo(pt.size * 0.58, -pt.size * 0.05);
          ctx.lineTo(pt.size * 0.1, pt.size * 0.65);
          ctx.lineTo(-pt.size * 0.5, pt.size * 0.15);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        } else {
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(0, 0, pt.size * 0.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }

    // === Drawing: Full Clearing Sequence (Stage 1 Hammer Ice -> Stage 2 3s Scrape Snow) ===
    function drawClearingFrame(ts, dt) {
      var elapsed = ts - clearStartTs;
      var totalDuration = clearIceDurationMs + SNOW_SCRAPE_DURATION_MS;

      if (elapsed >= totalDuration) {
        frostCtx.clearRect(0, 0, w, h);
        clearParticles = [];
        clearCrackMarks = [];
        clearImpactRings = [];
        if (!clearFinishing) {
          clearFinishing = true;
          cooldownSec = COOLDOWN_SECONDS;
          secondAccumMs = 0;
          clearTimeout(clearUnlockTimer);
          clearUnlockTimer = setTimeout(function () {
            isClearing = false;
            clearFinishing = false;
            clearStage = 'idle';
            updateShieldUI();
          }, 160);
        }
        return;
      }

      frostCtx.clearRect(0, 0, w, h);

      // Subtle micro-shake decay on hammer impact
      var sx = 0, sy = 0;
      if (shakeAmp > 0.2) {
        sx = (Math.random() - 0.5) * shakeAmp * 2;
        sy = (Math.random() - 0.5) * shakeAmp * 2;
        shakeAmp *= Math.pow(0.05, dt);
      } else {
        shakeAmp = 0;
      }

      frostCtx.save();
      frostCtx.translate(sx, sy);

      var tSec = ts * 0.001;
      var santaScale = lowPower ? 0.92 : 1.08;

      if (elapsed < clearIceDurationMs && clearIceHitCount > 0) {
        // ======== STAGE 1: SANTA HAMMERS ICE ========
        if (clearStage !== 'ice') {
          clearStage = 'ice';
          updateShieldUI();
        }

        var hitIdx = Math.min(clearIceHitCount - 1, Math.floor(elapsed / ICE_HIT_DURATION_MS));
        var hitLocal = (elapsed - hitIdx * ICE_HIT_DURATION_MS) / ICE_HIT_DURATION_MS; // 0..1
        var spot = clearIceSpots[hitIdx];
        var prevSpot = hitIdx > 0 ? clearIceSpots[hitIdx - 1] : { x: spot.x - spot.dir * 90, y: spot.y };

        // Trigger impact burst once at peak strike (hitLocal >= 0.52)
        if (clearIceHitsDone <= hitIdx && hitLocal >= 0.52) {
          clearIceHitsDone = hitIdx + 1;
          var strikeX = spot.x + spot.dir * (48 * santaScale);
          var strikeY = spot.y + (10 * santaScale);
          var isFinalIceHit = clearIceHitsDone >= clearIceHitCount;
          addCrackMark(strikeX, strikeY);
          spawnIceShatter(strikeX, strikeY, isFinalIceHit ? (lowPower ? 26 : 42) : (lowPower ? 14 : 22), isFinalIceHit);
          clearImpactRings.push({
            x: strikeX,
            y: strikeY,
            life: 0.42,
            maxLife: 0.42,
            label: isFinalIceHit ? '碎冰！' : (hitIdx % 2 === 0 ? '叩！' : '喀嚓！')
          });
          shakeAmp = isFinalIceHit ? 6.5 : 4.2;
        }

        // Remaining ice drops with each completed hammer hit
        var iceFracRemaining = Math.max(0, 1 - (clearIceHitsDone / clearIceHitCount));
        var currentIceP = clearSnapIce * iceFracRemaining;

        // Draw underlying full snow + remaining ice
        drawSnowAndIce(frostCtx, clearSnapSnow, currentIceP, 1, tSec);

        // Compute Santa's leap + hammer swing pose
        var moveT = Math.min(1, hitLocal / 0.34);
        var moveEase = easeOutCubic(moveT);
        var santaX = prevSpot.x + (spot.x - prevSpot.x) * moveEase;
        var santaY = prevSpot.y + (spot.y - prevSpot.y) * moveEase;
        var hopY = -Math.sin(moveT * Math.PI) * 26;

        var hammerAngle;
        if (hitLocal < 0.36) {
          // Wind hammer high behind/overhead
          hammerAngle = -1.35 * easeOutCubic(hitLocal / 0.36);
        } else if (hitLocal < 0.54) {
          // Fast powerful downward smash onto the ice!
          var smashT = (hitLocal - 0.36) / 0.18;
          hammerAngle = -1.35 + smashT * smashT * 3.10;
        } else {
          // Elastic bounce back
          var recT = (hitLocal - 0.54) / 0.46;
          hammerAngle = 1.75 - easeOutCubic(recT) * 1.25;
        }

        drawChibiSanta(frostCtx, santaX, santaY, {
          dir: spot.dir,
          mode: 'hammer',
          scale: santaScale,
          bob: hopY,
          stride: hitLocal * Math.PI * 2,
          toolAngle: hammerAngle
        });
      } else {
        // ======== STAGE 2: SANTA SCRAPES SNOW OVER 3 SECONDS ========
        if (clearStage !== 'snow') {
          clearStage = 'snow';
          updateShieldUI();
        }

        var snowElapsed = elapsed - clearIceDurationMs;
        var sp = Math.min(1, snowElapsed / SNOW_SCRAPE_DURATION_MS);

        // Snow top coverage (include wave crest margin so every flake is cleared)
        var snowTop = Math.max(0, h * (1 - clearSnapSnow) - 52);
        var snowSpan = Math.max(80, h - snowTop);
        var bandH = snowSpan / clearSnowBands;

        var rawBandPos = sp * clearSnowBands;
        var bandIdx = Math.min(clearSnowBands - 1, Math.floor(rawBandPos));
        var bandU = Math.min(1, rawBandPos - bandIdx);
        // Smooth ease per pass so Santa accelerates briskly and brakes gently at turnarounds
        var sweepU = easeInOutCubic(bandU);
        var dir = (bandIdx % 2 === 0) ? 1 : -1;

        var bandTop = snowTop + bandIdx * bandH;
        var bandBottom = bandTop + bandH;

        var pad = 44;
        var bladeX = dir === 1
          ? (-pad + sweepU * (w + pad * 2))
          : (w + pad - sweepU * (w + pad * 2));

        // Clip remaining snow: untouched bands below + unswept portion of current band
        frostCtx.save();
        frostCtx.beginPath();
        // All untouched bands below current band
        if (bandBottom < h) {
          frostCtx.rect(0, bandBottom, w, h - bandBottom + 4);
        }
        // Unswept portion of current band
        if (dir === 1) {
          if (bladeX < w) {
            frostCtx.rect(Math.max(0, bladeX), bandTop - 2, w - Math.max(0, bladeX) + 4, bandH + 4);
          }
        } else {
          if (bladeX > 0) {
            frostCtx.rect(0, bandTop - 2, Math.min(w, bladeX), bandH + 4);
          }
        }
        frostCtx.clip();
        drawSnowAndIce(frostCtx, clearSnapSnow, 0, 1, tSec);
        frostCtx.restore();

        // Position Santa right behind the shovel blade
        var santaX = bladeX - dir * (36 * santaScale);
        var santaY = Math.max(54, Math.min(h - 46, (bandTop + bandBottom) * 0.5));
        var runCycle = snowElapsed * 0.022;
        var runBob = -Math.abs(Math.sin(runCycle)) * 7;
        var shovelTilt = Math.sin(runCycle * 0.5) * 0.06;

        // Spawn fluffy snow spray as the blade cuts across snow inside viewport
        if (bladeX > 0 && bladeX < w && Math.random() < (lowPower ? 0.55 : 0.78)) {
          spawnSnowSpray(bladeX, santaY + 6, dir, lowPower ? 1 : 2);
        }

        drawChibiSanta(frostCtx, santaX, santaY, {
          dir: dir,
          mode: 'shovel',
          scale: santaScale,
          bob: runBob,
          stride: runCycle,
          toolAngle: shovelTilt,
          bladeHalfH: (bandH * 0.48) / santaScale,
          moundSize: (bladeX > -10 && bladeX < w + 10) ? Math.min(1, 0.25 + bandU * 0.9) : 0
        });
      }

      updateAndDrawParticles(frostCtx, dt);
      frostCtx.restore();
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

      if (!isClearing && isTypingActive()) {
        if (!hasFrostOrIce()) {
          cooldownSec = COOLDOWN_SECONDS;
          secondAccumMs = 0;
        }
      }

      if (!isClearing) {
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

      // 1. Blizzard falling snow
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

      // 2. Frost/ice accumulation OR Santa clearing show
      if (isClearing) {
        drawClearingFrame(ts, dt);
        lastFrostDrawTs = ts;
      } else if (hasFrostOrIce()) {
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
