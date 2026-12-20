import { expect, test } from "vitest";
import { PerspectiveCamera, Vector2 } from "three";
import { emberDistance, length, makeFlightCamera, strand } from "@/components/embers/route";
import { duration } from "@/components/embers/timeline";

test("the traveling light moves continuously forward and rewinds along the same strand", () => {
  const trajectory = Array.from({ length: duration * 100 + 1 }, (_, i) => emberDistance(i / 100));
  for (let i = 1; i < trajectory.length; i++) {
    const delta = trajectory[i] - trajectory[i - 1];
    expect(delta).toBeGreaterThanOrEqual(0);
    expect(delta).toBeLessThan(0.6);
  }
  for (let i = trajectory.length - 1; i >= 0; i -= 23) expect(emberDistance(i / 100)).toBe(trajectory[i]);
});

test.each([16 / 9, 390 / 844])("the glowing tip stays in frame through the chase at aspect %f", (aspect) => {
  const camera = new PerspectiveCamera(53.13, aspect, 0.1, 50);
  const chase = makeFlightCamera();
  for (const pointer of [new Vector2(-1, 1), new Vector2(1, -1)]) {
    for (let i = 0; i < duration * 50; i++) {
      const p = i / 50,
        distance = emberDistance(p);
      const amount = chase(p, distance, camera, pointer, Math.max(0, 1 - aspect) * 1.1);
      if (amount < 1 && p > 2.04) continue;
      camera.updateMatrixWorld();
      const tip = strand.getPointAt(distance / length).project(camera);
      expect(Math.max(Math.abs(tip.x), Math.abs(tip.y)), `scroll ${p}`).toBeLessThan(0.88);
      expect(Math.abs(tip.z)).toBeLessThan(1);
    }
  }
});
