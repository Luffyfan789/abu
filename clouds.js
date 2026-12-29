// Ease toward the camera position only while a mouse is in use. No idle timeline.
(() => {
  const motion = matchMedia('(prefers-reduced-motion: no-preference) and (any-hover: hover) and (any-pointer: fine) and (min-width: 761px)');
  const layers = Array.from(document.querySelectorAll('[data-depth]'), element => ({
    element, depth: Number(element.dataset.depth)
  }));
  let width, height, time, frame = null;
  let targetX, targetY, u, v, x, y;
  let inView = true;

  function paint() {
    for (const {element, depth} of layers) {
      element.style.transform = x || y
        ? 'translate3d(' + (-x * depth).toFixed(2) + 'px,' + (-y * depth).toFixed(2) + 'px,0)'
        : '';
    }
  }

  function reset() {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
    width = Math.max(innerWidth, 1);
    height = Math.max(innerHeight, 1);
    targetX = targetY = u = v = x = y = 0;
    paint();
  }

  // Two damped stages integrated with elapsed time, independent of display refresh rate.
  function tick(now) {
    const dt = Math.max(0, Math.min(64, now - time)) / 68;
    const k = Math.exp(-dt);
    time = now;
    x = targetX + (x - targetX + (u - targetX) * dt) * k;
    y = targetY + (y - targetY + (v - targetY) * dt) * k;
    u = targetX + (u - targetX) * k;
    v = targetY + (v - targetY) * k;
    if (Math.max(Math.abs(x - targetX), Math.abs(y - targetY), Math.abs(u - targetX), Math.abs(v - targetY)) < .025) {
      x = u = targetX;
      y = v = targetY;
      frame = null;
    } else {
      frame = requestAnimationFrame(tick);
    }
    paint();
  }

  function aim(a, b) {
    if (targetX === a && targetY === b) return;
    targetX = a;
    targetY = b;
    if (frame === null) {
      time = performance.now();
      frame = requestAnimationFrame(tick);
    }
  }

  const unit = s => Math.max(-1, Math.min(1, s));
  function move(e) {
    if (!inView || !motion.matches || document.hidden || e.pointerType !== 'mouse' || e.buttons) return;
    aim(unit(2 * e.clientX / width - 1) * Math.min(20, width * .018),
        unit(2 * e.clientY / height - 1) * Math.min(13, height * .016));
  }

  reset();
  if ('IntersectionObserver' in window) {
    const active = new Set();
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.isIntersecting) active.add(entry.target);
        else active.delete(entry.target);
      }
      inView = active.size > 0;
      if (!inView) reset();
    }, {rootMargin: '230px 0px'});
    for (const section of document.querySelectorAll('.hero, .closing')) observer.observe(section);
  }
  window.addEventListener('pointermove', move, {passive:true});
  window.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'mouse' && (frame !== null || x || y)) reset();
  }, {passive:true});
  document.documentElement.addEventListener('pointerleave', () => aim(0, 0));
  window.addEventListener('blur', () => aim(0, 0));
  window.addEventListener('resize', reset, {passive:true});
  window.addEventListener('pagehide', reset);
  document.addEventListener('visibilitychange', reset);
  motion.addEventListener('change', reset);
})();
