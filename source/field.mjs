const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export class WaterField {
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
