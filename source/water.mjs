import { WaterField } from './field.mjs';
import { createBloom, floatBloom, paintBlooms } from './blooms.mjs';
import { createPainter } from './optics.mjs';

const mounted = new WeakSet();
const step = 1 / 120;
const ignore = [
  '[data-water-ignore]', 'button', 'a[href]', 'input', 'textarea', 'select', 'option',
  'label', 'summary', 'iframe', 'canvas', 'audio[controls]', 'video[controls]',
  '[contenteditable]:not([contenteditable="false"])', '[draggable="true"]',
  '[tabindex]', '[inert]', 'dialog', '[role="dialog"]', '[role="menu"]',
  '[role="button"]', '[role="link"]', '[role="slider"]', '[role="switch"]',
  '[role="checkbox"]', '[role="radio"]', '[role="combobox"]', '[role="textbox"]',
  '[role="option"]', '[role="tab"]', '[role="menuitem"]', '[role="spinbutton"]',
].join(',');
const backdrop = [
  'radial-gradient(ellipse at 34% 28%, #fbfcfe 3%, transparent 79%)',
  'linear-gradient(133deg, #f5f8fc 0%, #f6f9fc 48%, #eef3f9 100%)',
].join(',');
const flatWater = () => 0;

export function mount(host, { quality = 'auto', background = false } = {}) {
  if (!host || host.nodeType !== 1 || !host.ownerDocument?.defaultView) {
    throw new TypeError('mount expects an element in a browser document');
  }
  if (quality !== 'auto' && quality !== 'low') throw new TypeError('quality must be auto or low');
  if (mounted.has(host)) throw new Error('This element already has a water surface');

  const doc = host.ownerDocument;
  const view = doc.defaultView;
  const low = quality === 'low';
  const motion = view.matchMedia('(prefers-reduced-motion: reduce)');
  const connection = view.navigator.connection;
  const events = new view.AbortController();
  const layer = doc.createElement('div');
  layer.style.cssText = 'position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:0';
  if (background) {
    layer.style.position = 'fixed';
    layer.style.zIndex = '-1';
  }
  layer.style.background = backdrop;
  layer.dataset.waterRenderer = 'static';
  layer.setAttribute('aria-hidden', 'true');
  host.prepend(layer);
  mounted.add(host);

  let renderer, waterCanvas, bloomCanvas, bloomBrush, field, flowers, sampleHeight;
  let raf = 0, clock = 0, lastTick = null, lastPaint = 0, carry = 0;
  let width = 0, height = 0, lastDpr = 0, slowFrames = 0;
  let paused = false, destroyed = false, preferWebGL = true, stalled = false;
  let waterDirty = false;
  let track = null, tap = null, movingPointer = null;

  function initCanvas() {
    const canvas = doc.createElement('canvas');
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none';
    return canvas;
  }

  function resetPointer() {
    track = tap = movingPointer = null;
  }

  function stopLoop() {
    if (raf) view.cancelAnimationFrame(raf);
    raf = 0;
    lastTick = null;
    carry = 0;
    resetPointer();
  }

  function removeCanvases() {
    stopLoop();
    waterCanvas?.removeEventListener('webglcontextlost', contextLost);
    renderer?.dispose();
    layer.replaceChildren();
    layer.dataset.waterRenderer = 'static';
    renderer = waterCanvas = bloomCanvas = bloomBrush = field = flowers = sampleHeight = null;
    width = height = lastDpr = 0;
  }

  function contextLost() {
    preferWebGL = false;
    removeCanvases();
    sync();
  }

  function buildCanvases() {
    waterCanvas = initCanvas();
    for (const mode of (preferWebGL ? ['webgl', 'canvas2d'] : ['canvas2d'])) {
      try {
        renderer = createPainter(waterCanvas, mode);
        if (renderer) break;
      } catch {
        // Try the next renderer with a fresh canvas.
      }
      waterCanvas = initCanvas();
    }
    if (!renderer) return false;
    bloomCanvas = initCanvas();
    bloomBrush = bloomCanvas.getContext('2d');
    if (!bloomBrush) return false;
    if (renderer.mode === 'webgl') waterCanvas.addEventListener('webglcontextlost', contextLost);
    layer.append(waterCanvas, bloomCanvas);
    layer.dataset.waterRenderer = renderer.mode;
    return true;
  }

  function resize(nextWidth, nextHeight, dpr) {
    const preserve = width > 0 && height > 0 && (width < 620) === (nextWidth < 620);
    if (preserve) {
      for (const bloom of flowers) {
        bloom.x *= nextWidth / width;
        bloom.y *= nextHeight / height;
      }
    } else {
      const anchors = nextWidth < 620
        ? [[.068, .28, 28], [.93, .48, 29], [.074, .77, 25]]
        : [[.078, .31, 47], [.925, .27, 41], [.133, .70, 39], [.931, .73, 49]];
      flowers = anchors.map(([x, y, size], index) => createBloom(x * nextWidth, y * nextHeight, size, index));
    }
    width = nextWidth;
    height = nextHeight;
    lastDpr = dpr;
    for (const canvas of [waterCanvas, bloomCanvas]) {
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
    }
    field = new WaterField(width, height, low || renderer.mode === 'canvas2d');
    sampleHeight = field.heightAt.bind(field);
    renderer.paint(field);
    paintBlooms(bloomBrush, flowers, width, height);
    waterDirty = false;
    resetPointer();
  }

  function sync() {
    if (destroyed) return;
    if (motion.matches || connection?.saveData || stalled) {
      if (waterCanvas) removeCanvases();
      return;
    }
    if (paused || doc.hidden || !host.isConnected) {
      stopLoop();
      return;
    }
    const w = layer.clientWidth, h = layer.clientHeight;
    if (w < 2 || h < 2) {
      stopLoop();
      return;
    }
    try {
      if (!renderer && !buildCanvases()) throw new Error('No canvas renderer');
      const dpr = Math.min(view.devicePixelRatio || 1, low ? 1 : 1.5, Math.sqrt(1_300_000 / (w * h)));
      if (w !== width || h !== height || dpr !== lastDpr) resize(w, h, dpr);
      requestTick();
    } catch {
      stalled = true;
      removeCanvases();
    }
  }

  function requestTick() {
    if (!raf) raf = view.requestAnimationFrame(tick);
  }

  function tick(now) {
    raf = 0;
    if (doc.hidden || !host.isConnected || !field) {
      stopLoop();
      return;
    }
    const interval = low ? 39 : 30;
    if (field.quiet && !waterDirty && now - lastPaint < interval) {
      requestTick();
      return;
    }
    const start = view.performance.now();
    try {
      carry += lastTick === null ? 1 / 60 : Math.min(.050, (now - lastTick) / 1000);
      lastTick = now;
      while (carry >= step) {
        clock += step;
        carry -= step;
        if (!field.quiet) {
          field.step();
          waterDirty = true;
        }
        for (const bloom of flowers) {
          floatBloom(bloom, step, clock, field.quiet ? flatWater : sampleHeight, width, height);
        }
      }
      if (waterDirty && (renderer.mode === 'webgl' && !low || now - lastPaint >= interval)) {
        renderer.paint(field);
        waterDirty = false;
      }
      if (now - lastPaint >= interval) {
        paintBlooms(bloomBrush, flowers, width, height);
        lastPaint = now;
      }
      const cost = view.performance.now() - start;
      slowFrames = cost > 34 ? slowFrames + 1 : Math.max(0, slowFrames - 1);
      if (slowFrames >= 4) throw new Error('Sustained render stalls');
      requestTick();
    } catch {
      stalled = true;
      removeCanvases();
    }
  }

  function onHost(path) {
    return path.includes(host) && !path.some(target => target.matches?.(ignore));
  }

  function hit(x, y) {
    const target = doc.elementFromPoint(x, y);
    // A shadow tree is exposed as its host by document.elementFromPoint.
    return target && (host.contains(target) || host.getRootNode().host === target)
      && !target.closest(ignore);
  }

  function local(clientX, clientY, bounds) {
    const x = (clientX - bounds.left) * width / bounds.width;
    const y = (clientY - bounds.top) * height / bounds.height;
    return x >= 0 && x < width && y >= 0 && y < height ? {x, y, clientX, clientY} : null;
  }

  function onBloom(point) {
    return flowers.some(flower => Math.hypot(point.x - flower.x, point.y - flower.y) < flower.size * .49);
  }

  function inputReady() {
    return !!field && !paused && !doc.hidden && host.isConnected && layer.clientWidth > 1 && layer.clientHeight > 1;
  }

  function down(event) {
    if (!inputReady() || !event.isPrimary || event.button !== 0 || event.buttons !== 1) return;
    resetPointer();
    if (!onHost(event.composedPath()) || !hit(event.clientX, event.clientY)) return;
    const point = local(event.clientX, event.clientY, layer.getBoundingClientRect());
    if (!point) return;
    const isTouch = event.pointerType === 'touch';
    tap = {point, id: event.pointerId, time: event.timeStamp, touch: isTouch, open: !onBloom(point)};
    track = {...point, time: event.timeStamp, id: event.pointerId};
  }

  function move(event) {
    if (!inputReady() || !event.isPrimary) return;
    if (event.pointerType === 'touch' || event.buttons > 1 || !onHost(event.composedPath()) || !hit(event.clientX, event.clientY)) {
      if (event.pointerType !== 'touch') resetPointer();
      return;
    }
    if (tap?.id === event.pointerId) {
      if (Math.hypot(event.clientX - tap.point.clientX, event.clientY - tap.point.clientY) <= 5) return;
      movingPointer = tap.id;
      tap = null;
    }
    if (event.buttons && movingPointer !== event.pointerId) {
      track = null;
      return;
    }
    const point = local(event.clientX, event.clientY, layer.getBoundingClientRect());
    const previous = track;
    track = point && {...point, time: event.timeStamp, id: event.pointerId};
    if (!track || previous?.id !== event.pointerId) return;
    const dt = (track.time - previous.time) / 1000;
    const distance = Math.hypot(track.x - previous.x, track.y - previous.y);
    if (dt <= 0 || dt >= .15 || distance < .7 || distance > Math.max(width, height) * .37) return;
    // Pointer events can leap over a control between two samples.
    const pieces = Math.ceil(Math.hypot(track.clientX - previous.clientX, track.clientY - previous.clientY) / 8);
    for (let i = 1; i < pieces; i++) {
      const fraction = i / pieces;
      if (!hit(previous.clientX + fraction * (track.clientX - previous.clientX),
          previous.clientY + fraction * (track.clientY - previous.clientY))) return;
    }
    field.stroke(previous.x, previous.y, track.x, track.y, distance / dt);
    waterDirty = true;
    requestTick();
  }

  function up(event) {
    const start = tap;
    resetPointer();
    if (!inputReady() || !start?.open || start.id !== event.pointerId
        || !event.isPrimary || event.button !== 0 || event.buttons
        || event.timeStamp - start.time > (start.touch ? 430 : 360)
        || Math.hypot(event.clientX - start.point.clientX, event.clientY - start.point.clientY) > (start.touch ? 9 : 5)
        || !onHost(event.composedPath()) || !hit(event.clientX, event.clientY)) return;
    const point = local(event.clientX, event.clientY, layer.getBoundingClientRect());
    if (!point || onBloom(point)) return;
    field.drop(point.x, point.y);
    waterDirty = true;
    requestTick();
  }

  const listeners = { capture: true, passive: true, signal: events.signal };
  for (const [type, handle] of Object.entries({
    pointerdown: down, pointermove: move, pointerup: up, pointercancel: resetPointer, scroll: resetPointer,
    pointerout: event => { if (!event.relatedTarget) resetPointer(); },
    visibilitychange: sync,
  })) doc.addEventListener(type, handle, listeners);
  view.addEventListener('blur', resetPointer, { ...listeners, capture: false });
  view.addEventListener('resize', sync, listeners);
  motion.addEventListener('change', sync, listeners);
  connection?.addEventListener?.('change', sync, listeners);
  const observer = new view.ResizeObserver(sync);
  observer.observe(host);
  sync();

  return Object.freeze({
    pause() {
      if (destroyed || paused) return;
      paused = true;
      stopLoop();
    },
    resume() {
      if (destroyed) return;
      paused = false;
      sync();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      observer.disconnect();
      events.abort();
      removeCanvases();
      layer.remove();
      mounted.delete(host);
    },
  });
}
