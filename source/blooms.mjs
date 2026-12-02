const TAU = 2 * Math.PI;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const clamp = (value, min, max) => Math.max(min, Math.min(value, max));

const HEADINGS = [.51, 3.38, 2.06, -1.10];
const DRIFT_SPEED = 8.2;
const WAVE_TRANSPORT = 850;
export function createBloom(x, y, size, index) {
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

export function floatBloom(bloom, dt, time, heightAt, width, height) {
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

export function paintBlooms(ctx, flowers, width, height) {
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
