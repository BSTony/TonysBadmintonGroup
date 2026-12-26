/**
 * Lightweight adaptive snowfall effect (single GPU-friendly canvas).
 * - Deferred start after page idle so initial lobby load is never blocked.
 * - Pre-rendered sprite stamps (zero per-frame shadowBlur / gradients).
 * - Mobile capped at 1x DPR, 28 flakes, 30fps; auto-pauses when hidden or in heavy views.
 */
(function () {
  'use strict';

  var prefersReducedMotion = false;
  try {
    prefersReducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch (e) {}
  if (prefersReducedMotion) return;

  function scheduleStart() {
    var boot = function () {
      if (typeof window.requestIdleCallback === 'function') {
        window.requestIdleCallback(initSnow, { timeout: 1200 });
      } else {
        setTimeout(initSnow, 650);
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

    // 0: Small soft snow dot
    (function () {
      var s = 12;
      var c = document.createElement('canvas');
      c.width = s;
      c.height = s;
      var g = c.getContext('2d');
      var r = s / 2;
      var grad = g.createRadialGradient(r, r, 0.5, r, r, r);
      if (dark) {
        grad.addColorStop(0, 'rgba(255, 255, 255, 0.98)');
        grad.addColorStop(0.55, 'rgba(235, 246, 255, 0.72)');
        grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      } else {
        grad.addColorStop(0, 'rgba(255, 255, 255, 0.98)');
        grad.addColorStop(0.55, 'rgba(186, 224, 255, 0.78)');
        grad.addColorStop(1, 'rgba(147, 197, 253, 0)');
      }
      g.fillStyle = grad;
      g.fillRect(0, 0, s, s);
      sprites.push(c);
    })();

    // 1: Medium glowing snowflake puff
    (function () {
      var s = 20;
      var c = document.createElement('canvas');
      c.width = s;
      c.height = s;
      var g = c.getContext('2d');
      var r = s / 2;
      var grad = g.createRadialGradient(r, r, 1, r, r, r);
      if (dark) {
        grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
        grad.addColorStop(0.45, 'rgba(230, 244, 255, 0.8)');
        grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      } else {
        grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
        grad.addColorStop(0.5, 'rgba(165, 212, 255, 0.82)');
        grad.addColorStop(1, 'rgba(147, 197, 253, 0)');
      }
      g.fillStyle = grad;
      g.fillRect(0, 0, s, s);
      sprites.push(c);
    })();

    // 2: Delicate 6-point crystal star
    (function () {
      var s = 24;
      var c = document.createElement('canvas');
      c.width = s;
      c.height = s;
      var g = c.getContext('2d');
      var cx = s / 2;
      var cy = s / 2;
      var arm = 8.5;
      g.translate(cx, cy);
      g.strokeStyle = dark ? 'rgba(255, 255, 255, 0.92)' : 'rgba(147, 197, 253, 0.9)';
      g.lineWidth = dark ? 1.4 : 1.6;
      g.lineCap = 'round';
      for (var i = 0; i < 6; i++) {
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(0, -arm);
        g.moveTo(0, -arm * 0.56);
        g.lineTo(-2.4, -arm * 0.78);
        g.moveTo(0, -arm * 0.56);
        g.lineTo(2.4, -arm * 0.78);
        g.stroke();
        g.rotate(Math.PI / 3);
      }
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.arc(0, 0, 1.8, 0, Math.PI * 2);
      g.fill();
      sprites.push(c);
    })();

    return sprites;
  }

  function hasHeavyOverlayOpen() {
    var ids = ['group-buy-view', 'unified-room-overlay', 'bh-container'];
    for (var i = 0; i < ids.length; i++) {
      var el = document.getElementById(ids[i]);
      if (el && !el.classList.contains('hidden')) return true;
    }
    return false;
  }

  function initSnow() {
    if (document.getElementById('snow-canvas')) return;

    var canvas = document.createElement('canvas');
    canvas.id = 'snow-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.appendChild(canvas);

    var ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) {
      canvas.remove();
      return;
    }

    document.documentElement.classList.add('snow-canvas-active');

    var lowPower = (window.innerWidth <= 760) || ((navigator.hardwareConcurrency || 4) <= 4);
    var dpr = lowPower ? 1 : Math.min(window.devicePixelRatio || 1, 1.5);
    var targetFps = lowPower ? 30 : 50;
    var frameStep = 1000 / targetFps;
    var flakeCount = lowPower ? 28 : 48;

    var w = window.innerWidth;
    var h = window.innerHeight;
    var dark = isDarkTheme();
    var sprites = buildSprites(dark);
    var flakes = [];

    function resizeCanvas() {
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function makeFlake(randomY) {
      var depth = Math.random(); // 0 = far, 1 = near
      var spriteIdx = depth > 0.78 ? 2 : (depth > 0.35 ? 1 : 0);
      var size = spriteIdx === 2
        ? (11 + depth * 6)
        : (spriteIdx === 1 ? (6 + depth * 6) : (4 + depth * 4));
      return {
        x: Math.random() * w,
        y: randomY ? Math.random() * h : (-size - Math.random() * 40),
        size: size,
        vy: 18 + depth * 36,            // px / sec
        vx: -6 + Math.random() * 14,    // gentle drift
        amp: 8 + depth * 18,            // sway amplitude
        freq: 0.4 + Math.random() * 0.7,
        phase: Math.random() * Math.PI * 2,
        alpha: 0.45 + depth * 0.45,
        sprite: spriteIdx
      };
    }

    resizeCanvas();
    for (var i = 0; i < flakeCount; i++) {
      flakes.push(makeFlake(true));
    }

    // Fade canvas in gently on next frame
    requestAnimationFrame(function () {
      canvas.classList.add('is-ready');
    });

    var rafId = 0;
    var lastFrameTs = 0;
    var lastCheckTs = 0;
    var pausedByOverlay = false;

    function tick(ts) {
      if (document.hidden) {
        rafId = 0;
        return;
      }

      if (ts - lastCheckTs > 900) {
        lastCheckTs = ts;
        var nowDark = isDarkTheme();
        if (nowDark !== dark) {
          dark = nowDark;
          sprites = buildSprites(dark);
        }
        var heavy = hasHeavyOverlayOpen();
        if (heavy !== pausedByOverlay) {
          pausedByOverlay = heavy;
          if (pausedByOverlay) {
            ctx.clearRect(0, 0, w, h);
          }
        }
      }

      if (pausedByOverlay) {
        rafId = requestAnimationFrame(tick);
        return;
      }

      if (lastFrameTs && (ts - lastFrameTs) < frameStep) {
        rafId = requestAnimationFrame(tick);
        return;
      }

      var dt = lastFrameTs ? Math.min((ts - lastFrameTs) / 1000, 0.08) : 0.033;
      lastFrameTs = ts;

      ctx.clearRect(0, 0, w, h);

      var tSec = ts * 0.001;
      for (var i = 0; i < flakes.length; i++) {
        var f = flakes[i];
        f.y += f.vy * dt;
        f.x += f.vx * dt;

        var drawX = f.x + Math.sin(tSec * f.freq + f.phase) * f.amp;

        if (f.y > h + f.size) {
          f.y = -f.size;
          f.x = Math.random() * w;
        } else if (drawX < -f.size * 2) {
          f.x = w + f.size;
        } else if (drawX > w + f.size * 2) {
          f.x = -f.size;
        }

        ctx.globalAlpha = f.alpha;
        ctx.drawImage(sprites[f.sprite], drawX, f.y, f.size, f.size);
      }
      ctx.globalAlpha = 1;

      rafId = requestAnimationFrame(tick);
    }

    function startLoop() {
      if (!rafId && !document.hidden) {
        lastFrameTs = 0;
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
      else startLoop();
    });

    var resizeTimer = null;
    window.addEventListener('resize', function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () {
        var nw = window.innerWidth;
        var nh = window.innerHeight;
        // Ignore minor mobile URL-bar height jitter while scrolling
        if (nw === w && Math.abs(nh - h) < 90) return;
        resizeCanvas();
      }, 220);
    }, { passive: true });

    startLoop();
  }

  scheduleStart();
})();
