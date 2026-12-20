import { DataTexture, LinearFilter, RGFormat, Vector2 } from "three";

// A small damped wave grid. Only slopes are uploaded, so the post-process
// can refract everything in the scene with a single filtered texture read.
export function makeRipples(aspect: number) {
  const width = Math.round(178 * Math.max(1, aspect));
  const height = Math.round(178 * Math.max(1, 1 / aspect));
  const pixels = new Uint8Array(width * height * 2).fill(128);
  const map = new DataTexture(pixels, width, height, RGFormat);
  map.magFilter = map.minFilter = LinearFilter;
  map.needsUpdate = true;

  let h = new Float32Array(width * height);
  let previous = h.slice();
  let remaining = 0;
  let accumulated = 0;

  function disturb(from: Vector2, to: Vector2, tap: boolean) {
    const dx = (to.x - from.x) * width;
    const dy = (to.y - from.y) * height;
    const distance = Math.hypot(dx, dy);
    if (!tap && distance < 0.1) return;
    const steps = Math.ceil(distance / 3) || 1;
    const force = tap ? 2.4 : Math.min(0.66, distance * 0.16);
    for (let i = 1; i <= steps; i++) {
      const cx = from.x * width + (dx * i) / steps;
      const cy = from.y * height + (dy * i) / steps;
      for (let y = Math.max(1, Math.floor(cy) - 9); y < Math.min(height - 1, cy + 9); y++) {
        for (let x = Math.max(1, Math.floor(cx) - 9); x < Math.min(width - 1, cx + 9); x++) {
          const r2 = (x - cx) ** 2 + (y - cy) ** 2;
          h[y * width + x] += force * Math.exp(-r2 / 14);
        }
      }
    }
    remaining = 95;
  }

  function update(dt: number) {
    if (remaining <= 0) return;
    accumulated += Math.min(0.05, dt);
    while (accumulated >= 1 / 90 && remaining > 0) {
      accumulated -= 1 / 90;
      remaining--;
      for (let y = 1; y < height - 1; y++) {
        for (let i = y * width + 1; i < (y + 1) * width - 1; i++) {
          const laplace = h[i - 1] + h[i + 1] + h[i - width] + h[i + width] - 4 * h[i];
          previous[i] = (h[i] + (h[i] - previous[i]) * 0.904 + laplace * 0.37) * 0.997;
          pixels[2 * i] = Math.min(255, Math.max(0, 128 + 75 * (h[i + 1] - h[i - 1])));
          pixels[2 * i + 1] = Math.min(255, Math.max(0, 128 + 75 * (h[i + width] - h[i - width])));
        }
      }
      [previous, h] = [h, previous];
    }
    if (!remaining) {
      h.fill(0);
      previous.fill(0);
      pixels.fill(128);
    }
    map.needsUpdate = true;
  }
  return { map, disturb, update };
}
