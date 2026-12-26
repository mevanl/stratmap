import type { ArrowStyle, FrontlineStyle, LngLat } from './types';

type Point2D = [number, number];

const EARTH_RADIUS = 6378137;
const MAX_LAT = 85.05112878;
const MIN_PATH_METERS = 10;
const EPSILON = 1e-6;

export function lngLatToMercator([lng, lat]: LngLat): Point2D {
  const clampedLat = Math.max(-MAX_LAT, Math.min(MAX_LAT, lat));
  const x = (lng * Math.PI * EARTH_RADIUS) / 180;
  const y = Math.log(Math.tan(Math.PI / 4 + (clampedLat * Math.PI) / 360)) * EARTH_RADIUS;
  return [x, y];
}

export function mercatorToLngLat([x, y]: Point2D): LngLat {
  const lng = (x * 180) / (Math.PI * EARTH_RADIUS);
  const lat = ((2 * Math.atan(Math.exp(y / EARTH_RADIUS)) - Math.PI / 2) * 180) / Math.PI;
  return [lng, lat];
}

function isFiniteLngLat(pt: LngLat): boolean {
  return Number.isFinite(pt[0]) && Number.isFinite(pt[1]);
}

/**
 * Unwraps consecutive longitudes across the ±180° antimeridian so shapes
 * crossing the Pacific project smoothly rather than wrapping backwards.
 */
function unwrapLongitudes(points: LngLat[]): LngLat[] {
  const valid = points.filter(isFiniteLngLat);
  if (valid.length === 0) return [];

  const out: LngLat[] = [[valid[0][0], valid[0][1]]];
  for (let i = 1; i < valid.length; i++) {
    let lng = valid[i][0];
    const prevLng = out[i - 1][0];
    while (lng - prevLng > 180) lng -= 360;
    while (lng - prevLng < -180) lng += 360;
    out.push([lng, valid[i][1]]);
  }
  return out;
}

function dist(a: Point2D, b: Point2D): number {
  return Math.hypot(b[0] - a[0], b[1] - a[1]);
}

function polylineLength(pts: Point2D[]): number {
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    total += dist(pts[i - 1], pts[i]);
  }
  return total;
}

function cleanPoints(pts: Point2D[]): Point2D[] {
  if (pts.length <= 1) return pts;
  const out: Point2D[] = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const prev = out.at(-1);
    if (prev && dist(prev, pts[i]) > 1) {
      out.push(pts[i]);
    }
  }
  return out;
}

function lerpPoint(a: Point2D, b: Point2D, t: number): Point2D {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

function evaluateCentripetalSegment(
  p0: Point2D,
  p1: Point2D,
  p2: Point2D,
  p3: Point2D,
  steps: number
): Point2D[] {
  const alpha = 0.5;
  const t0 = 0;
  const t1 = t0 + Math.max(EPSILON, dist(p0, p1) ** alpha);
  const t2 = t1 + Math.max(EPSILON, dist(p1, p2) ** alpha);
  const t3 = t2 + Math.max(EPSILON, dist(p2, p3) ** alpha);

  const out: Point2D[] = [];
  for (let s = 1; s <= steps; s++) {
    const t = t1 + ((t2 - t1) * s) / steps;
    const a1 = lerpPoint(p0, p1, (t - t0) / (t1 - t0));
    const a2 = lerpPoint(p1, p2, (t - t1) / (t2 - t1));
    const a3 = lerpPoint(p2, p3, (t - t2) / (t3 - t2));
    const b1 = lerpPoint(a1, a2, (t - t0) / (t2 - t0));
    const b2 = lerpPoint(a2, a3, (t - t1) / (t3 - t1));
    out.push(lerpPoint(b1, b2, (t - t1) / (t2 - t1)));
  }
  return out;
}

/**
 * True centripetal Catmull-Rom (alpha = 0.5) smoothing in Web Mercator meters.
 * Eliminates loops and cusps on unevenly spaced waypoints.
 */
function smoothMercatorPath(pts: Point2D[], segmentsPerSpan = 14): Point2D[] {
  if (pts.length <= 2) return pts;

  const out: Point2D[] = [pts[0]];
  for (let i = 0; i < pts.length - 1; i++) {
    const p1 = pts[i];
    const p2 = pts[i + 1];
    // Extrapolate phantom end control points so endpoint tangents stay smooth
    const p0: Point2D = i === 0 ? [2 * p1[0] - p2[0], 2 * p1[1] - p2[1]] : pts[i - 1];
    const p3: Point2D =
      i === pts.length - 2 ? [2 * p2[0] - p1[0], 2 * p2[1] - p1[1]] : pts[i + 2];

    out.push(...evaluateCentripetalSegment(p0, p1, p2, p3, segmentsPerSpan));
  }
  return out;
}

function resamplePolyline(pts: Point2D[], count: number): Point2D[] {
  const total = polylineLength(pts);
  if (total === 0 || pts.length < 2) return pts;

  const out: Point2D[] = [pts[0]];
  const step = total / Math.max(1, count);
  let target = step;
  let accum = 0;

  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const segLen = dist(a, b);
    if (segLen < EPSILON) continue;

    while (accum + segLen >= target && out.length < count) {
      const ratio = (target - accum) / segLen;
      out.push(lerpPoint(a, b, ratio));
      target += step;
    }
    accum += segLen;
  }

  const lastPt = pts.at(-1);
  if (lastPt) out.push(lastPt);
  return out;
}

function normalizeVector(dx: number, dy: number): Point2D | null {
  const len = Math.hypot(dx, dy);
  if (len < EPSILON) return null;
  return [dx / len, dy / len];
}

/**
 * Computes unit tangent at `index` with safe fallback for 180-degree foldbacks.
 */
function getUnitTangent(pts: Point2D[], index: number): Point2D | null {
  const prev = pts[Math.max(0, index - 1)];
  const next = pts[Math.min(pts.length - 1, index + 1)];
  const centered = normalizeVector(next[0] - prev[0], next[1] - prev[1]);
  if (centered) return centered;

  if (index < pts.length - 1) {
    const forward = normalizeVector(pts[index + 1][0] - pts[index][0], pts[index + 1][1] - pts[index][1]);
    if (forward) return forward;
  }
  if (index > 0) {
    return normalizeVector(pts[index][0] - pts[index - 1][0], pts[index][1] - pts[index - 1][1]);
  }
  return null;
}

interface ArrowHeadFrame {
  tip: Point2D;
  neck: Point2D;
  dir: Point2D;
  normal: Point2D;
  shaftPts: Point2D[];
  headLength: number;
  headHalfWidth: number;
}

/**
 * Splits a dense Mercator path at exact arc-length `headLength` before the tip
 * so shafts meet arrowheads cleanly without gaps.
 */
function computeArrowHeadFrame(
  dense: Point2D[],
  headLength: number,
  headHalfWidth: number
): ArrowHeadFrame | null {
  const tip = dense.at(-1);
  if (!tip) return null;
  let remaining = headLength;
  let splitIdx = dense.length - 1;
  let neck: Point2D = dense[0];

  while (splitIdx > 0) {
    const segLen = dist(dense[splitIdx], dense[splitIdx - 1]);
    if (segLen >= remaining && segLen > EPSILON) {
      neck = lerpPoint(dense[splitIdx], dense[splitIdx - 1], remaining / segLen);
      break;
    }
    remaining -= segLen;
    splitIdx -= 1;
    neck = dense[splitIdx];
  }

  const shaftPts = dense.slice(0, Math.max(1, splitIdx));
  const shaftEnd = shaftPts.at(-1);
  if (shaftEnd && dist(shaftEnd, neck) > EPSILON) {
    shaftPts.push(neck);
  }
  if (shaftPts.length < 2) {
    shaftPts.unshift(dense[0]);
  }

  const dir =
    normalizeVector(tip[0] - neck[0], tip[1] - neck[1]) ??
    getUnitTangent(dense, dense.length - 1);
  if (!dir) return null;

  return {
    tip,
    neck,
    dir,
    normal: [-dir[1], dir[0]],
    shaftPts,
    headLength,
    headHalfWidth,
  };
}

function buildDashedArrowHead(frame: ArrowHeadFrame): LngLat[][] {
  const headBase: Point2D = [
    frame.tip[0] - frame.dir[0] * frame.headLength,
    frame.tip[1] - frame.dir[1] * frame.headLength,
  ];
  const wingLeft: Point2D = [
    headBase[0] + frame.normal[0] * frame.headHalfWidth,
    headBase[1] + frame.normal[1] * frame.headHalfWidth,
  ];
  const wingRight: Point2D = [
    headBase[0] - frame.normal[0] * frame.headHalfWidth,
    headBase[1] - frame.normal[1] * frame.headHalfWidth,
  ];
  const notch: Point2D = [
    headBase[0] + frame.dir[0] * (frame.headLength * 0.2),
    headBase[1] + frame.dir[1] * (frame.headLength * 0.2),
  ];
  return [[frame.tip, wingLeft, notch, wingRight, frame.tip].map(mercatorToLngLat)];
}

function buildAssaultArrowPolygon(
  frame: ArrowHeadFrame,
  baseHalfWidth: number
): LngLat[][] | null {
  const { shaftPts } = frame;
  const leftSide: Point2D[] = [];
  const rightSide: Point2D[] = [];

  for (let i = 0; i < shaftPts.length; i++) {
    const frac = shaftPts.length > 1 ? i / (shaftPts.length - 1) : 1;
    const hw = baseHalfWidth * (0.52 + 0.48 * frac);
    const tan = getUnitTangent(shaftPts, i) ?? frame.dir;
    const norm: Point2D = [-tan[1], tan[0]];
    leftSide.push([shaftPts[i][0] + norm[0] * hw, shaftPts[i][1] + norm[1] * hw]);
    rightSide.push([shaftPts[i][0] - norm[0] * hw, shaftPts[i][1] - norm[1] * hw]);
  }

  const headBase: Point2D = [
    frame.tip[0] - frame.dir[0] * frame.headLength,
    frame.tip[1] - frame.dir[1] * frame.headLength,
  ];
  const barbLeft: Point2D = [
    headBase[0] + frame.normal[0] * frame.headHalfWidth,
    headBase[1] + frame.normal[1] * frame.headHalfWidth,
  ];
  const barbRight: Point2D = [
    headBase[0] - frame.normal[0] * frame.headHalfWidth,
    headBase[1] - frame.normal[1] * frame.headHalfWidth,
  ];

  const startTan = getUnitTangent(shaftPts, 0) ?? frame.dir;
  const shaftLen = polylineLength(shaftPts);
  const notchDepth = Math.min(baseHalfWidth * 0.45, shaftLen * 0.22);
  const tailNotch: Point2D = [
    shaftPts[0][0] + startTan[0] * notchDepth,
    shaftPts[0][1] + startTan[1] * notchDepth,
  ];

  const ringMerc: Point2D[] = [
    ...leftSide,
    barbLeft,
    frame.tip,
    barbRight,
    ...rightSide.toReversed(),
    tailNotch,
    leftSide[0],
  ];

  return [ringMerc.map(mercatorToLngLat)];
}

export interface ArrowGeometryResult {
  polygonRings: LngLat[][] | null;
  centerLine: LngLat[];
  labelPoint: LngLat;
}

export function buildArrowGeometry(
  rawPoints: LngLat[],
  style: ArrowStyle,
  widthScale: number,
  curved: boolean
): ArrowGeometryResult | null {
  const unwrapped = unwrapLongitudes(rawPoints);
  if (unwrapped.length < 2) return null;

  const mercRaw = cleanPoints(unwrapped.map(lngLatToMercator));
  if (mercRaw.length < 2) return null;

  const smoothed = curved ? smoothMercatorPath(mercRaw, 16) : mercRaw;
  const totalLen = polylineLength(smoothed);
  if (totalLen < MIN_PATH_METERS) return null;

  const sampleCount = Math.min(72, Math.max(18, Math.round(smoothed.length * 1.4)));
  const dense = resamplePolyline(smoothed, sampleCount);
  const midPoint = mercatorToLngLat(dense[Math.floor(dense.length / 2)]);

  const safeScale = Number.isFinite(widthScale)
    ? Math.max(0.4, Math.min(2.5, widthScale))
    : 1;
  // Scale proportionally across both city-block (50m) and continental (3000km) distances
  const baseHalfWidth = Math.min(totalLen * 0.036 * safeScale, totalLen * 0.11, 95_000 * safeScale);
  const headLength = Math.min(totalLen * 0.36, baseHalfWidth * 3.1);
  const headHalfWidth = baseHalfWidth * (style === 'supply' ? 1.7 : 2.25);

  const frame = computeArrowHeadFrame(dense, headLength, headHalfWidth);
  if (!frame) return null;

  if (style !== 'assault') {
    return {
      polygonRings: buildDashedArrowHead(frame),
      centerLine: frame.shaftPts.map(mercatorToLngLat),
      labelPoint: midPoint,
    };
  }

  return {
    polygonRings: buildAssaultArrowPolygon(frame, baseHalfWidth),
    centerLine: dense.map(mercatorToLngLat),
    labelPoint: midPoint,
  };
}

export interface FrontlineGeometryResult {
  line: LngLat[];
  ticks: LngLat[][];
  shadeRibbon: LngLat[][] | null;
  labelPoint: LngLat;
}

function buildFrontlineTicks(
  smoothed: Point2D[],
  totalLen: number,
  style: FrontlineStyle,
  sideSign: number,
  tickLen: number
): LngLat[][] {
  if (style === 'dashed') return [];
  const tickCount = Math.max(3, Math.min(36, Math.round(totalLen / (tickLen * 2.3))));
  const tickSamples = resamplePolyline(smoothed, tickCount);
  const ticks: LngLat[][] = [];

  for (let i = 1; i < tickSamples.length - 1; i++) {
    const p = tickSamples[i];
    const tan = getUnitTangent(tickSamples, i);
    if (!tan) continue;
    const norm: Point2D = [-tan[1] * sideSign, tan[0] * sideSign];

    if (style === 'fortified') {
      const span = tickLen * 0.5;
      const a: Point2D = [p[0] - tan[0] * span, p[1] - tan[1] * span];
      const b: Point2D = [p[0] + norm[0] * tickLen * 1.15, p[1] + norm[1] * tickLen * 1.15];
      const c: Point2D = [p[0] + tan[0] * span, p[1] + tan[1] * span];
      ticks.push([a, b, c].map(mercatorToLngLat));
    } else {
      const tip: Point2D = [p[0] + norm[0] * tickLen, p[1] + norm[1] * tickLen];
      ticks.push([p, tip].map(mercatorToLngLat));
    }
  }
  return ticks;
}

export function buildFrontlineGeometry(
  rawPoints: LngLat[],
  style: FrontlineStyle,
  flipSide: boolean,
  curved: boolean,
  widthScale: number
): FrontlineGeometryResult | null {
  const unwrapped = unwrapLongitudes(rawPoints);
  if (unwrapped.length < 2) return null;

  const mercRaw = cleanPoints(unwrapped.map(lngLatToMercator));
  if (mercRaw.length < 2) return null;

  const smoothed = curved ? smoothMercatorPath(mercRaw, 12) : mercRaw;
  const totalLen = polylineLength(smoothed);
  if (totalLen < MIN_PATH_METERS) return null;

  const sampleCount = Math.min(80, Math.max(16, Math.round(smoothed.length * 1.2)));
  const dense = resamplePolyline(smoothed, sampleCount);
  const sideSign = flipSide ? -1 : 1;
  const safeScale = Number.isFinite(widthScale)
    ? Math.max(0.5, Math.min(2.2, widthScale))
    : 1;
  const tickLen = Math.min(totalLen * 0.032 * safeScale, totalLen * 0.14, 65_000 * safeScale);

  const ticks = buildFrontlineTicks(smoothed, totalLen, style, sideSign, tickLen);

  let shadeRibbon: LngLat[][] | null = null;
  if (style !== 'dashed') {
    const ribbonDepth = tickLen * 0.95;
    const offsetSide: Point2D[] = [];
    for (let i = 0; i < dense.length; i++) {
      const tan = getUnitTangent(dense, i);
      if (!tan) continue;
      const norm: Point2D = [-tan[1] * sideSign, tan[0] * sideSign];
      offsetSide.push([dense[i][0] + norm[0] * ribbonDepth, dense[i][1] + norm[1] * ribbonDepth]);
    }
    if (offsetSide.length >= 2) {
      const ribbonMerc = [...dense, ...offsetSide.toReversed(), dense[0]];
      shadeRibbon = [ribbonMerc.map(mercatorToLngLat)];
    }
  }

  return {
    line: dense.map(mercatorToLngLat),
    ticks,
    shadeRibbon,
    labelPoint: mercatorToLngLat(dense[Math.floor(dense.length / 2)]),
  };
}

/**
 * Area-weighted polygon centroid computed in Web Mercator meters (Shoelace formula),
 * falling back to vertex mean for degenerate zero-area polygons.
 */
export function getPolygonCentroid(points: LngLat[]): LngLat {
  const unwrapped = unwrapLongitudes(points);
  if (unwrapped.length === 0) return [0, 0];
  if (unwrapped.length < 3) {
    const sum = unwrapped.reduce<Point2D>(
      (acc, [lng, lat]) => [acc[0] + lng, acc[1] + lat],
      [0, 0]
    );
    return [sum[0] / unwrapped.length, sum[1] / unwrapped.length];
  }

  const merc = unwrapped.map(lngLatToMercator);
  let area2 = 0;
  let cx = 0;
  let cy = 0;

  for (let i = 0; i < merc.length; i++) {
    const [x0, y0] = merc[i];
    const [x1, y1] = merc[(i + 1) % merc.length];
    const cross = x0 * y1 - x1 * y0;
    area2 += cross;
    cx += (x0 + x1) * cross;
    cy += (y0 + y1) * cross;
  }

  if (Math.abs(area2) < EPSILON) {
    const mean = merc.reduce<Point2D>((acc, [x, y]) => [acc[0] + x, acc[1] + y], [0, 0]);
    return mercatorToLngLat([mean[0] / merc.length, mean[1] / merc.length]);
  }

  return mercatorToLngLat([cx / (3 * area2), cy / (3 * area2)]);
}
