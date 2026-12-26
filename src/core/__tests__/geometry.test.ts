import { describe, expect, it } from 'vitest';
import {
  buildArrowGeometry,
  buildFrontlineGeometry,
  getPolygonCentroid,
  lngLatToMercator,
  mercatorToLngLat,
} from '../geometry';
import type { LngLat } from '../types';

function assertAllFinite(points: LngLat[]): void {
  for (const [lng, lat] of points) {
    expect(Number.isFinite(lng)).toBe(true);
    expect(Number.isFinite(lat)).toBe(true);
  }
}

describe('geometry engine', () => {
  it('round-trips Web Mercator coordinates accurately and clamps poles', () => {
    const orig: LngLat = [13.405, 52.52];
    const back = mercatorToLngLat(lngLatToMercator(orig));
    expect(back[0]).toBeCloseTo(orig[0], 6);
    expect(back[1]).toBeCloseTo(orig[1], 6);

    const pole = mercatorToLngLat(lngLatToMercator([0, 90]));
    expect(pole[1]).toBeLessThanOrEqual(85.06);
  });

  it('scales city-block (100m) assault arrows proportionally without tail inversion', () => {
    // ~110m north-south segment in Paris
    const shortArrow: LngLat[] = [
      [2.3522, 48.8566],
      [2.3522, 48.8576],
    ];
    const result = buildArrowGeometry(shortArrow, 'assault', 1, false);
    expect(result).not.toBeNull();
    expect(result!.polygonRings).not.toBeNull();

    const ring = result!.polygonRings![0];
    assertAllFinite(ring);

    // Every polygon vertex should stay within a tight bounding box (~300m, not 2km!)
    const lats = ring.map((p) => p[1]);
    const spanDeg = Math.max(...lats) - Math.min(...lats);
    expect(spanDeg).toBeLessThan(0.0025);
  });

  it('connects dashed arrow shafts cleanly to the arrowhead neck', () => {
    const pts: LngLat[] = [
      [2, 48],
      [6, 49.5],
      [11, 49],
    ];
    const result = buildArrowGeometry(pts, 'planned', 1, true);
    expect(result).not.toBeNull();
    assertAllFinite(result!.centerLine);
    assertAllFinite(result!.polygonRings![0]);

    // Last point of dashed shaft should sit near the arrowhead base/notch
    const shaftEnd = lngLatToMercator(result!.centerLine.at(-1)!);
    const headTip = lngLatToMercator(result!.polygonRings![0][0]);
    expect(Math.hypot(headTip[0] - shaftEnd[0], headTip[1] - shaftEnd[1])).toBeGreaterThan(100);
  });

  it('handles 180-degree foldbacks, NaN widthScale, and antimeridian crossings cleanly', () => {
    // 180-degree foldback path
    const foldback: LngLat[] = [
      [10, 50],
      [12, 50],
      [10, 50],
    ];
    const arrow = buildArrowGeometry(foldback, 'assault', Number.NaN, false);
    expect(arrow).not.toBeNull();
    assertAllFinite(arrow!.polygonRings![0]);

    const front = buildFrontlineGeometry(foldback, 'standard', false, false, 1);
    expect(front).not.toBeNull();
    for (const tick of front!.ticks) {
      assertAllFinite(tick);
      expect(tick[0][0] !== tick[1][0] || tick[0][1] !== tick[1][1]).toBe(true);
    }

    // Antimeridian crossing (Pacific 176°E -> 176°W)
    const pacific: LngLat[] = [
      [176, 20],
      [-176, 22],
    ];
    const pacificArrow = buildArrowGeometry(pacific, 'naval', 1, false);
    expect(pacificArrow).not.toBeNull();
    // Midpoint should be near ±180°, NOT 0° (Greenwich)!
    expect(Math.abs(pacificArrow!.labelPoint[0])).toBeGreaterThan(170);
  });

  it('computes area-weighted polygon centroid unaffected by duplicate edge vertices', () => {
    // Square from [0,0] to [10,10] with many extra clustered points along the left edge
    const denseLeftSquare: LngLat[] = [
      [0, 0],
      [0, 2],
      [0, 4],
      [0, 6],
      [0, 8],
      [0, 10],
      [10, 10],
      [10, 0],
    ];
    const centroid = getPolygonCentroid(denseLeftSquare);
    expect(centroid[0]).toBeCloseTo(5, 1);
    expect(centroid[1]).toBeCloseTo(5, 0);
  });
});
