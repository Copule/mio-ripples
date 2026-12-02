/*! mio-ripples · 澪的涟漪
 * Required Notice: Copyright 2026 YUMEC
 * License: https://polyformproject.org/licenses/noncommercial/1.0.0
 */
(() => {
"use strict";

const {WaterField} = (() => {
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

class WaterField {
  constructor(width, height, low = false) {
    this.width = width;
    this.height = height;
    const cell = Math.max(low ? 2.5 : 1.7, Math.max(width, height) / (low ? 215 : 359));
    this.cols = Math.max(5, Math.round(width / cell) + 1);
    this.rows = Math.max(5, Math.round(height / cell) + 1);
    this.scaleX = (this.cols - 1) / width;
    this.scaleY = (this.rows - 1) / height;
    const cells = this.cols * this.rows;
    this.surface = new Float32Array(cells);
    this.velocity = new Float32Array(cells);
    this.nextSurface = new Float32Array(cells);
    this.drag = new Float32Array(cells);
    for (let y = 0; y < this.rows; y++) {
      for (let x = 0; x < this.cols; x++) {
        const edge = Math.min(x, y, this.cols - 1 - x, this.rows - 1 - y);
        this.drag[y * this.cols + x] = .985 - .032 * Math.max(0, 1 - edge / 4);
      }
    }
    this.energy = 0;
    this.quiet = true;
  }

  drop(x, y) {
    const radius = Math.max(2.65, 6.5 * Math.min(this.scaleX, this.scaleY));
    return this.disturb(x, y, x, y, radius, .125, .235, true);
  }

  stroke(fromX, fromY, toX, toY, speed) {
    const pace = clamp(speed / 1100, 0, 1.8);
    const radius = 1.8 + .8 * pace;
    this.disturb(fromX, fromY, toX, toY, radius, .037 + .11 * pace, .042 + .16 * pace, false);
  }

  disturb(fromX, fromY, toX, toY, radius, displacement, momentum, drop) {
    const ax = fromX * this.scaleX, ay = fromY * this.scaleY;
    const bx = toX * this.scaleX, by = toY * this.scaleY;
    const dx = bx - ax, dy = by - ay;
    const lengthSq = dx * dx + dy * dy || 1;
    const reach = radius * 2.75;
    const endX = Math.min(this.cols - 1, Math.ceil(Math.max(ax, bx) + reach));
    const endY = Math.min(this.rows - 1, Math.ceil(Math.max(ay, by) + reach));
    for (let y = Math.max(0, Math.floor(Math.min(ay, by) - reach)); y <= endY; y++) {
      for (let x = Math.max(0, Math.floor(Math.min(ax, bx) - reach)); x <= endX; x++) {
        const t = clamp(((x - ax) * dx + (y - ay) * dy) / lengthSq, 0, 1);
        const distance = Math.hypot(x - (ax + t * dx), y - (ay + t * dy)) / radius;
        if (distance >= 2.75) continue;
        const q = distance * distance;
        // A compact displaced center with a reverse rim. For a swept segment
        // the signed profile is measured across the path, once per cell.
        const form = (1 - (drop ? .5 : .84) * q) * Math.exp(-q / 2);
        const taper = clamp((2.75 - distance) * 2, 0, 1);
        const i = y * this.cols + x;
        this.surface[i] = clamp(this.surface[i] - displacement * form * taper, -1.2, 1.2);
        this.velocity[i] = clamp(this.velocity[i] - momentum * form * taper, -.53, .53);
      }
    }
    this.quiet = false;
    this.energy = Math.max(this.energy, displacement);
  }

  step() {
    const {cols, rows, surface, nextSurface, velocity, drag} = this;
    let energy = 0;
    for (let y = 0; y < rows; y++) {
      const row = y * cols;
      // Reflect the ghost cells across each wall for a free, damped edge.
      const above = y === 0 ? cols : row - cols;
      const below = y === rows - 1 ? row - cols : row + cols;
      for (let x = 0; x < cols; x++) {
        const left = x === 0 ? 1 : x - 1;
        const right = x === cols - 1 ? x - 1 : x + 1;
        const i = row + x, z = surface[i];
        const axial = surface[row + left] + surface[row + right] + surface[above + x] + surface[below + x] - 4 * z;
        const diagonal = surface[above + left] + surface[above + right] + surface[below + left] + surface[below + right] - 4 * z;
        const speed = (velocity[i] + .172 * axial + .043 * diagonal - .0011 * z) * drag[i];
        velocity[i] = speed;
        nextSurface[i] = z + speed;
        energy = Math.max(energy, Math.abs(nextSurface[i]), Math.abs(speed) * 2);
      }
    }
    this.surface = nextSurface;
    this.nextSurface = surface;
    this.energy = energy;
    if (energy < .0018) {
      this.quiet = true;
      this.surface.fill(0);
      this.velocity.fill(0);
    }
  }

  heightAt(x, y) {
    const {cols, rows, surface} = this;
    const u = clamp(x * this.scaleX, 0, cols - 1);
    const v = clamp(y * this.scaleY, 0, rows - 1);
    const cx = Math.min(cols - 2, Math.floor(u));
    const cy = Math.min(rows - 2, Math.floor(v));
    const i = cy * cols + cx;
    const a = u - cx, b = v - cy;
    const top = surface[i] + a * (surface[i + 1] - surface[i]);
    const bottom = surface[i + cols] + a * (surface[i + cols + 1] - surface[i + cols]);
    return top + b * (bottom - top);
  }
}

return {WaterField};
})();

const {createBloom, floatBloom, paintBlooms} = (() => {
const TAU = 2 * Math.PI;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const clamp = (value, min, max) => Math.max(min, Math.min(value, max));

const HEADINGS = [.51, 3.38, 2.06, -1.10];
const DRIFT_SPEED = 8.2;
const WAVE_TRANSPORT = 850;
function createBloom(x, y, size, index) {
  const flowers = Array.from({ length: 19 }, (_, i) => {
    const distance = Math.sqrt((i + .32) / 19) * .8;
    const angle = i * GOLDEN_ANGLE + index * 2.3;
    return {
      x: Math.cos(angle) * distance,
      y: Math.sin(angle) * distance,
      z: .53 * Math.sqrt(1 - distance * distance / .68),
      size: .24 + .038 * Math.sin(i * 5.61 + index),
      spin: i * 1.13 + index,
    };
  });
  return {
    x, y, size, flowers, phase: index * 2.17 + .38,
    direction: index % 2 === 0 ? 1 : -1,
    heading: HEADINGS[index % HEADINGS.length], driftSignX: 1, driftSignY: 1,
    lastWaterLevel: null, levelRate: 0, currentX: 0, currentY: 0,
    angle: index * .32, slopeX: 0, slopeY: 0, tiltX: 0, tiltY: 0,
    filteredX: 0, filteredY: 0, filteredZ: 0, lift: 0,
    tiltSpeedX: 0, tiltSpeedY: 0, liftSpeed: 0,
  };
}

function floatBloom(bloom, dt, time, heightAt, width, height) {
  const {x, y, size} = bloom;
  const radius = size * .35;
  const center = heightAt(x, y);
  let mean = 0, slopeX = 0, slopeY = 0;
  // Fit the first angular harmonic over a ring inside the bloom footprint.
  // Higher spatial frequencies cancel in the sum before touching the spring.
  for (let i = 0; i < 8; i++) {
    const angle = TAU * i / 8;
    const u = Math.cos(angle), v = Math.sin(angle);
    const sample = heightAt(x + u * radius, y + v * radius);
    mean += sample;
    slopeX += sample * u;
    slopeY += sample * v;
  }
  bloom.slopeX = slopeX * 4.3 / radius;
  bloom.slopeY = slopeY * 4.3 / radius;
  const cap = Math.max(1, Math.hypot(bloom.slopeX, bloom.slopeY) / .145);
  const wash = 1 - Math.exp(-dt / .046);
  const expressiveTilt = 2.25;
  bloom.filteredX += (bloom.slopeX / cap * expressiveTilt - bloom.filteredX) * wash;
  bloom.filteredY += (bloom.slopeY / cap * expressiveTilt - bloom.filteredY) * wash;
  bloom.filteredZ += (clamp((5 * center + mean * 1.45) * 2.6, -7, 7) - bloom.filteredZ) * wash;

  // Estimate traveling-wave direction from the change in water level and the
  // spatial slope. Unlike raw slope, this points the same way on both faces
  // of a traveling crest. The damped current carries the flower past the crest.
  const level = center * .60 + (mean / 8) * .40;
  if (bloom.lastWaterLevel === null) bloom.lastWaterLevel = level;
  const derivative = clamp((level - bloom.lastWaterLevel) / dt, -18, 18);
  bloom.lastWaterLevel = level;
  bloom.levelRate += (derivative - bloom.levelRate) * (1 - Math.exp(-dt / .026));
  const transport = -WAVE_TRANSPORT * bloom.levelRate;
  const fluxX = transport * bloom.slopeX, fluxY = transport * bloom.slopeY;
  const limit = Math.max(1, Math.hypot(fluxX, fluxY) / 80);
  const currentEase = 1 - Math.exp(-dt / (limit > 1 || Math.hypot(fluxX, fluxY) > 4 ? .10 : .36));
  bloom.currentX += (fluxX / limit - bloom.currentX) * currentEase;
  bloom.currentY += (fluxY / limit - bloom.currentY) * currentEase;

  const stiffness = clamp(510 - 3 * size, 330, 470);
  const resistance = 1.85 * Math.sqrt(stiffness);
  bloom.tiltSpeedX += (stiffness * (bloom.filteredX - bloom.tiltX) - resistance * bloom.tiltSpeedX) * dt;
  bloom.tiltSpeedY += (stiffness * (bloom.filteredY - bloom.tiltY) - resistance * bloom.tiltSpeedY) * dt;
  bloom.liftSpeed += (430 * (bloom.filteredZ - bloom.lift) - 41 * bloom.liftSpeed) * dt;
  bloom.tiltX += bloom.tiltSpeedX * dt;
  bloom.tiltY += bloom.tiltSpeedY * dt;
  bloom.lift += bloom.liftSpeed * dt;

  const p = bloom.phase + time * .35;
  const edge = Math.min(size * .53, width * .24, height * .24);
  const heading = bloom.heading + .38 * Math.sin(p * .77);
  const speed = DRIFT_SPEED + 1.08 * Math.sin(p * 1.15 + .7);
  const idleX = bloom.driftSignX * Math.cos(heading) * speed;
  const idleY = bloom.driftSignY * Math.sin(heading) * speed;
  const vx = idleX + bloom.currentX - 16 * bloom.filteredX;
  const vy = idleY + bloom.currentY - 16 * bloom.filteredY;
  const speedLimit = Math.max(1, Math.hypot(vx, vy) / 68);
  bloom.x = clamp(x + dt * vx / speedLimit, edge, width - edge);
  bloom.y = clamp(y + dt * vy / speedLimit, edge, height - edge);
  if ((bloom.x === edge && idleX < 0) || (bloom.x === width - edge && idleX > 0)) bloom.driftSignX *= -1;
  if ((bloom.y === edge && idleY < 0) || (bloom.y === height - edge && idleY > 0)) bloom.driftSignY *= -1;
  bloom.angle += dt * (.057 * bloom.direction + .035 * Math.sin(p) + .49 * (bloom.filteredX - bloom.filteredY));
}

function paintSepals(ctx, size, light, spin) {
  ctx.rotate(spin);
  for (let petal = 0; petal < 4; petal++) {
    const length = size * (petal % 3 === 0 ? 1.08 : .93);
    const tint = Math.round(9 * Math.sin(petal * 1.8 + spin));
    ctx.fillStyle = `rgb(${clamp(207 + light + tint, 0, 255)}, ${clamp(224 + light + tint, 0, 255)}, ${clamp(242 + light + tint * .6, 0, 255)})`;
    ctx.beginPath();
    ctx.moveTo(-.10 * size, .11 * size);
    ctx.bezierCurveTo(-.32 * size, -.20 * length, -.83 * size, -.43 * length, -.62 * size, -.74 * length);
    ctx.bezierCurveTo(-.36 * size, -1.13 * length, .43 * size, -1.03 * length, .54 * size, -.72 * length);
    ctx.bezierCurveTo(.65 * size, -.34 * length, .31 * size, -.16 * length, .10 * size, .1 * size);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.rotate(TAU / 4);
  }
  ctx.fillStyle = '#dee8cc';
  ctx.beginPath();
  ctx.arc(0, 0, size * .17, 0, TAU);
  ctx.fill();
}

function paintBlooms(ctx, flowers, width, height) {
  ctx.setTransform(ctx.canvas.width / width, 0, 0, ctx.canvas.height / height, 0, 0);
  ctx.clearRect(0, 0, width, height);
  for (const bloom of flowers) {
    const {x, y, size, tiltX, tiltY, lift, angle} = bloom;
    ctx.save();
    ctx.translate(x + 2 - tiltX * 7, y + size * .13 - tiltY * 7);
    ctx.scale(size * .56, size * .40);
    const shade = ctx.createRadialGradient(0, 0, .35, 0, 0, 1.18);
    shade.addColorStop(0, 'rgba(88, 124, 156, .23)');
    shade.addColorStop(1, 'rgba(110, 141, 173, 0)');
    ctx.fillStyle = shade;
    ctx.fillRect(-1.2, -1.2, 2.4, 2.4);
    ctx.restore();

    const scale = size * .52, c = Math.cos(angle), s = Math.sin(angle);
    const projected = bloom.flowers.map(flower => {
      const u = flower.x * c - flower.y * s;
      const v = flower.x * s + flower.y * c;
      const depth = flower.z + u * tiltX + v * tiltY;
      return {flower, u: u - flower.z * tiltX, v: v * .88 - depth * .35, depth, light: 22 + 36 * depth - 19 * u - 20 * v};
    }).sort((a, b) => a.v + .24 * a.depth - b.v - .24 * b.depth);
    for (const item of projected) {
      ctx.save();
      ctx.translate(x + item.u * scale, y + item.v * scale - lift * .49);
      const petalSize = item.flower.size * scale;
      ctx.scale(1, clamp(.77 - .35 * item.v - .20 * tiltY, .50, 1));
      ctx.lineWidth = .29;
      ctx.strokeStyle = 'rgba(104, 139, 178, .33)';
      paintSepals(ctx, petalSize, item.light, item.flower.spin + angle);
      ctx.restore();
    }
  }
}

return {createBloom, floatBloom, paintBlooms};
})();

const {createPainter} = (() => {
const vertexSource = `
attribute vec2 corner;
varying vec2 place;
void main() {
  place = vec2((corner.x + 1.0) * .5, (1.0 - corner.y) * .5);
  gl_Position = vec4(corner, 0.0, 1.0);
}
`;

const fragmentSource = `
precision mediump float;
varying vec2 place;
uniform sampler2D field;

vec3 moon(vec2 point) {
  vec2 d = (point - vec2(.34, .27)) * vec2(.92, .73);
  float glow = exp(-2.35 * dot(d, d));
  float band = 1.0 - smoothstep(0.0, .80, abs(.78 * point.x + .52 * point.y - .53));
  return vec3(.933, .951, .974) + glow * vec3(.030, .027, .021)
    + band * vec3(.023, .020, .015);
}

void main() {
  vec3 water = texture2D(field, place).rgb - vec3(128.0 / 255.0);
  vec2 slope = water.rg * 3.85;
  vec3 normal = normalize(vec3(-slope, 1.0));
  vec3 color = moon(clamp(place + slope * .031, 0.0, 1.0));
  float direction = dot(normal.xy, vec2(-.58, -.81));
  float fall = max(0.0, -direction);
  color = mix(color, vec3(.72, .827, .922), .80 * fall / (1.0 + .5 * fall));
  color = mix(color, vec3(1.0), clamp(max(0.0, direction) * .85, 0.0, .72));
  float gleam = pow(max(0.0, dot(normal, vec3(-.25, -.31, .917))), 26.0);
  color += vec3(.093, .099, .110) * gleam * smoothstep(.018, .22, length(slope));
  color -= max(0.0, -water.b) * vec3(.079, .054, .025);
  gl_FragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
}
`;

function shader(gl, type, text) {
  const part = gl.createShader(type);
  if (!part) throw new Error('Water shader unavailable');
  gl.shaderSource(part, text);
  gl.compileShader(part);
  if (!gl.getShaderParameter(part, gl.COMPILE_STATUS)) {
    gl.deleteShader(part);
    throw new Error('Water shader failed to compile');
  }
  return part;
}

function makeProgram(gl) {
  let vertex, fragment, program;
  try {
    vertex = shader(gl, gl.VERTEX_SHADER, vertexSource);
    fragment = shader(gl, gl.FRAGMENT_SHADER, fragmentSource);
    program = gl.createProgram();
    if (!program) throw new Error('Water program unavailable');
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('Water program failed to link');
    return program;
  } catch (error) {
    if (program) gl.deleteProgram(program);
    throw error;
  } finally {
    if (vertex) gl.deleteShader(vertex);
    if (fragment) gl.deleteShader(fragment);
  }
}

function measure(field, consume) {
  const {surface, cols, rows} = field;
  for (let y = 0; y < rows; y++) {
    const row = y * cols;
    const above = Math.max(0, y - 1) * cols;
    const below = Math.min(rows - 1, y + 1) * cols;
    for (let x = 0; x < cols; x++) {
      const offset = row + x;
      const dx = surface[row + Math.min(cols - 1, x + 1)] - surface[row + Math.max(0, x - 1)];
      const dy = surface[below + x] - surface[above + x];
      consume(offset, x / (cols - 1), y / (rows - 1), dx, dy, surface[offset]);
    }
  }
}

function webglPainter(canvas) {
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, powerPreference: 'low-power' });
  if (!gl) return null;
  let program, triangle, texture;
  let pixels, cols, rows;

  function dispose() {
    if (texture) gl.deleteTexture(texture);
    if (triangle) gl.deleteBuffer(triangle);
    if (program) gl.deleteProgram(program);
  }

  try {
    program = makeProgram(gl);
    triangle = gl.createBuffer();
    texture = gl.createTexture();
    if (!triangle || !texture) throw new Error('Water buffers unavailable');
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, triangle);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const location = gl.getAttribLocation(program, 'corner');
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, 2, gl.FLOAT, false, 0, 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    for (const axis of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, axis, gl.CLAMP_TO_EDGE);
    for (const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, filter, gl.LINEAR);
    gl.uniform1i(gl.getUniformLocation(program, 'field'), 0);
  } catch (error) {
    dispose();
    if (!gl.isContextLost()) gl.getExtension('WEBGL_lose_context')?.loseContext();
    throw error;
  }

  return {
    mode: 'webgl',
    paint(water) {
      if (cols !== water.cols || rows !== water.rows) {
        ({cols, rows} = water);
        pixels = new Uint8ClampedArray(cols * rows * 4);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, cols, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      }
      measure(water, (offset, x, y, dx, dy, height) => {
        const k = offset * 4;
        pixels[k] = 128 + 158 * dx;
        pixels[k + 1] = 128 + 158 * dy;
        pixels[k + 2] = 128 + 87 * height;
        pixels[k + 3] = 255;
      });
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, cols, rows, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose() {
      dispose();
      if (!gl.isContextLost()) gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}

function canvasPainter(canvas) {
  const ctx = canvas.getContext('2d', { alpha: false });
  const buffer = canvas.ownerDocument.createElement('canvas');
  const brush = buffer.getContext('2d', { alpha: false });
  if (!ctx || !brush) return null;
  let image;
  return {
    mode: 'canvas2d',
    paint(water) {
      if (!image || image.width !== water.cols || image.height !== water.rows) {
        buffer.width = water.cols;
        buffer.height = water.rows;
        image = brush.createImageData(water.cols, water.rows);
      }
      const pixels = image.data;
      measure(water, (offset, x, y, dx, dy, height) => {
        const glow = Math.exp(-2.35 * (((x - .34) * .92) ** 2 + ((y - .27) * .73) ** 2));
        const p = Math.min(1, Math.abs(.78 * x + .52 * y - .53) / .8);
        const band = 1 - p * p * (3 - 2 * p);
        const light = (.58 * dx + .81 * dy) * 1.48;
        const dark = Math.min(.72, Math.max(0, -light));
        const silver = Math.min(.82, Math.max(0, light));
        const trough = Math.max(0, -height);
        const k = offset * 4;
        pixels[k] = (238 + glow * 7.65 + band * 5.87) * (1 - dark) + 160 * dark + 13 * silver - 6 * trough;
        pixels[k + 1] = (242.5 + glow * 6.88 + band * 5.10) * (1 - dark) + 193 * dark + 11 * silver - 4 * trough;
        pixels[k + 2] = (248.4 + glow * 5.35 + band * 3.83) * (1 - dark) + 223 * dark + 6 * silver - 2 * trough;
        pixels[k + 3] = 255;
      });
      brush.putImageData(image, 0, 0);
      ctx.drawImage(buffer, 0, 0, canvas.width, canvas.height);
    },
    dispose() { buffer.width = buffer.height = 1; },
  };
}

function createPainter(canvas, mode) {
  return mode === 'webgl' ? webglPainter(canvas) : canvasPainter(canvas);
}

return {createPainter};
})();

const {mount} = (() => {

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

function mount(host, { quality = 'auto', background = false } = {}) {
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

return {mount};
})();
  function start() {
    const body = document.body;
    if (!body || body.querySelector(':scope > [data-water-renderer]')) return;
    if (getComputedStyle(body).isolation !== 'isolate') body.style.isolation = 'isolate';
    mount(body, { background: true, quality });
  }
  const quality = document.currentScript?.dataset.waterQuality === 'low' ? 'low' : 'auto';
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();
