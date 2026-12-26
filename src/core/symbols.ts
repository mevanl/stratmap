import ms from 'milsymbol';
import { ECHELONS, sanitizeHexColor, UNIT_TYPES } from './defaults';
import type { Affiliation, EchelonId, SymbolSystem, UnitTypeId } from './types';

export interface UnitSymbolSpec {
  symbolSystem: SymbolSystem;
  unitType: UnitTypeId;
  echelon: EchelonId;
  affiliation: Affiliation;
  color: string;
}

export interface MapLibreImageBitmapData {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

const DEFAULT_RGB: [number, number, number] = [37, 99, 235];

function parseHex(hex: string): [number, number, number] {
  const safe = sanitizeHexColor(hex, '');
  if (!safe) return DEFAULT_RGB;
  const body = safe.slice(1);
  return [
    Number.parseInt(body.slice(0, 2), 16),
    Number.parseInt(body.slice(2, 4), 16),
    Number.parseInt(body.slice(4, 6), 16),
  ];
}

export function mixHex(hexA: string, hexB: string, ratioB: number): string {
  const t = Number.isFinite(ratioB) ? Math.max(0, Math.min(1, ratioB)) : 0;
  const [r1, g1, b1] = parseHex(hexA);
  const [r2, g2, b2] = parseHex(hexB);
  const r = Math.round(r1 + (r2 - r1) * t);
  const g = Math.round(g1 + (g2 - g1) * t);
  const b = Math.round(b1 + (b2 - b1) * t);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function getAffiliationCode(affiliation: Affiliation): string {
  switch (affiliation) {
    case 'friend':
      return 'F';
    case 'hostile':
      return 'H';
    case 'neutral':
      return 'N';
    case 'unknown':
      return 'U';
    default:
      return 'F';
  }
}

export function buildNatoSidc(spec: UnitSymbolSpec): string {
  const unitMeta = UNIT_TYPES.find((u) => u.id === spec.unitType) ?? UNIT_TYPES[0];
  const echelonMeta = ECHELONS.find((e) => e.id === spec.echelon) ?? ECHELONS[0];
  const aff = getAffiliationCode(spec.affiliation);
  const dim = unitMeta.natoDimension;

  // Naval & air units don't carry ground echelon modifiers in 2525C
  const mod1 = spec.unitType === 'hq' ? 'A' : '-';
  const mod2 = dim === 'G' ? echelonMeta.natoModifier : '-';

  return `S${aff}${dim}P${unitMeta.natoFunction}${mod1}${mod2}---`;
}

export function getUnitSymbolCacheKey(spec: UnitSymbolSpec): string {
  const safeColor = sanitizeHexColor(spec.color);
  return `unit:${spec.symbolSystem}:${spec.unitType}:${spec.echelon}:${spec.affiliation}:${safeColor}`;
}

function createNatoSymbol(spec: UnitSymbolSpec, size = 34): ms.Symbol {
  const sidc = buildNatoSidc(spec);
  const safeColor = sanitizeHexColor(spec.color);
  // Lighten faction color so black NATO inner glyphs stay crisp against any color
  const fillTint = mixHex(safeColor, '#ffffff', 0.48);
  const colorMode = ms.ColorMode(fillTint, fillTint, fillTint, fillTint, fillTint);

  return new ms.Symbol(sidc, {
    size,
    colorMode,
    strokeWidth: 4.5,
    outlineColor: '#ffffff',
    outlineWidth: 3.5,
    padding: 4,
  });
}

function getGenericIconMarkup(unitType: UnitTypeId): string {
  switch (unitType) {
    case 'infantry':
      return `
        <path d="M21 34c0-7.5 4.9-12 11-12s11 4.5 11 12H21z" fill="#ffffff"/>
        <rect x="19" y="33.5" width="26" height="3.2" rx="1.6" fill="#ffffff"/>
        <path d="M25 27.5c2-2 5-3 7-3" stroke="rgba(15,23,42,0.32)" stroke-width="2" stroke-linecap="round" fill="none"/>
      `;
    case 'mechanized':
      return `
        <path d="M18 32l3-8h15l5 5h5v5H18z" fill="#ffffff"/>
        <circle cx="23" cy="36" r="2.7" fill="#ffffff"/>
        <circle cx="31" cy="36" r="2.7" fill="#ffffff"/>
        <circle cx="39" cy="36" r="2.7" fill="#ffffff"/>
        <rect x="25" y="21" width="6" height="3" rx="1" fill="#ffffff"/>
      `;
    case 'armor':
      return `
        <path d="M24 23h12l2 4H22z" fill="#ffffff"/>
        <rect x="36" y="24" width="13" height="2.4" rx="1" fill="#ffffff"/>
        <path d="M16 29h29l3 5H14z" fill="#ffffff"/>
        <rect x="16" y="35" width="29" height="4.2" rx="2.1" fill="#ffffff"/>
      `;
    case 'artillery':
      return `
        <path d="M19 35l19-12 2.2 3.1-16 10.4" fill="#ffffff"/>
        <circle cx="28" cy="35.5" r="4.5" fill="none" stroke="#ffffff" stroke-width="3"/>
        <path d="M16 38.5h10" stroke="#ffffff" stroke-width="3" stroke-linecap="round"/>
      `;
    case 'antitank':
      return `
        <path d="M20 38L32 19l12 19h-5.2L32 27.2 25.2 38z" fill="#ffffff"/>
        <path d="M28 36h8" stroke="#ffffff" stroke-width="2.8" stroke-linecap="round"/>
      `;
    case 'recon':
      return `
        <path d="M32 18l3.5 9.5L45 31l-9.5 3.5L32 44l-3.5-9.5L19 31l9.5-3.5z" fill="#ffffff"/>
        <circle cx="32" cy="31" r="2.6" fill="rgba(15,23,42,0.45)"/>
      `;
    case 'airborne':
      return `
        <path d="M19 28c0-6.8 5.8-11 13-11s13 4.2 13 11c-3-1.6-6-1.6-8.7 0-2.7-1.6-5.9-1.6-8.6 0-2.7-1.6-5.7-1.6-8.7 0z" fill="#ffffff"/>
        <path d="M21 28l11 10 11-10M32 27v11" stroke="#ffffff" stroke-width="2" stroke-linecap="round" fill="none"/>
        <circle cx="32" cy="39.5" r="2.2" fill="#ffffff"/>
      `;
    case 'marines':
      return `
        <circle cx="32" cy="21" r="2.6" fill="none" stroke="#ffffff" stroke-width="2.4"/>
        <path d="M32 23.8v14.8M26 27h12" stroke="#ffffff" stroke-width="2.6" stroke-linecap="round"/>
        <path d="M21.5 33.5c1.5 4.2 5.4 6.5 10.5 6.5s9-2.3 10.5-6.5" fill="none" stroke="#ffffff" stroke-width="2.6" stroke-linecap="round"/>
      `;
    case 'hq':
      return `
        <path d="M32 18l3.8 7.8 8.6 1.2-6.2 6 1.5 8.5L32 37.4l-7.7 4.1 1.5-8.5-6.2-6 8.6-1.2z" fill="#ffffff"/>
      `;
    case 'garrison':
      return `
        <path d="M20 39V22h4.5v4h4.5v-4h6v4h4.5v-4H44v17H20z" fill="#ffffff"/>
        <rect x="29.5" y="31" width="5" height="8" rx="1" fill="rgba(15,23,42,0.45)"/>
      `;
    case 'naval':
      return `
        <path d="M24 25h11v4h4v3H21v-3h3z" fill="#ffffff"/>
        <rect x="28" y="20" width="2.4" height="5" fill="#ffffff"/>
        <path d="M14 32h36l-4.5 6.5h-27z" fill="#ffffff"/>
      `;
    case 'air':
      return `
        <path d="M32 17l3 9.5 11.5 5.5v3l-11.5-2.2-1 5.4 4 2.8v2.2L32 41.5l-6 1.7V41l4-2.8-1-5.4L17.5 35v-3L29 26.5z" fill="#ffffff"/>
      `;
  }
}

function createGenericCounterSvg(spec: UnitSymbolSpec): string {
  const safeColor = sanitizeHexColor(spec.color);
  const echelonMeta = ECHELONS.find((e) => e.id === spec.echelon);
  const rawEchelon =
    spec.echelon === 'none' || spec.unitType === 'naval' || spec.unitType === 'air'
      ? ''
      : (echelonMeta?.marker ?? '');
  const echelonText = escapeXml(rawEchelon);
  const darkShade = mixHex(safeColor, '#000000', 0.34);
  const topHighlight = mixHex(safeColor, '#ffffff', 0.22);
  const icon = getGenericIconMarkup(spec.unitType);

  // Zero SVG <filter id="..."> elements so previews never collide on DOM IDs
  return `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="54" viewBox="0 0 64 54">
    <rect x="6" y="13" width="52" height="36" rx="6" fill="rgba(2,6,23,0.34)"/>
    ${
      echelonText
        ? `<rect x="19" y="1.5" width="26" height="11" rx="3" fill="#0f172a" stroke="#ffffff" stroke-width="1.3"/>
           <text x="32" y="9.8" text-anchor="middle" font-family="Inter,system-ui,sans-serif" font-size="8.2" font-weight="800" fill="#ffffff" letter-spacing="0.4">${echelonText}</text>`
        : ''
    }
    <rect x="6" y="11" width="52" height="36" rx="6" fill="${safeColor}" stroke="#ffffff" stroke-width="2.6"/>
    <rect x="7.5" y="12.5" width="49" height="33" rx="4.5" fill="none" stroke="${darkShade}" stroke-width="1.6"/>
    <path d="M10 14h44" stroke="${topHighlight}" stroke-width="2" stroke-linecap="round" opacity="0.7"/>
    ${icon}
  </svg>`;
}

export function renderUnitSymbolSvg(spec: UnitSymbolSpec, natoSize = 32): string {
  if (spec.symbolSystem === 'nato') {
    return createNatoSymbol(spec, natoSize).asSVG();
  }
  return createGenericCounterSvg(spec);
}

export function renderUnitSymbolDataUrl(spec: UnitSymbolSpec, natoSize = 32): string {
  const svg = renderUnitSymbolSvg(spec, natoSize);
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export async function renderUnitSymbolImageData(
  spec: UnitSymbolSpec
): Promise<MapLibreImageBitmapData> {
  if (spec.symbolSystem === 'nato') {
    const symbol = createNatoSymbol(spec, 34);
    const canvas = symbol.asCanvas(2);
    const ctx = canvas.getContext('2d');
    if (!ctx || canvas.width === 0 || canvas.height === 0) {
      throw new Error('Failed to rasterize NATO symbol canvas.');
    }
    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    return {
      width: canvas.width,
      height: canvas.height,
      data: imgData.data,
    };
  }

  const svg = createGenericCounterSvg(spec);
  const width = 128;
  const height = 108;
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to decode generic unit SVG image.'));
      el.src = url;
    });

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas context unavailable.');
    ctx.drawImage(img, 0, 0, width, height);
    const imgData = ctx.getImageData(0, 0, width, height);
    return { width, height, data: imgData.data };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Generates a tileable diagonal hatch pattern image for Control Zones in MapLibre.
 */
export function createHatchPatternImageData(color: string): MapLibreImageBitmapData {
  const size = 24;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { width: size, height: size, data: new Uint8ClampedArray(size * size * 4) };
  }

  const [r, g, b] = parseHex(color);
  ctx.fillStyle = `rgba(${r}, ${g}, ${b}, 0.16)`;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, 0.72)`;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-size, size);
  ctx.lineTo(size, -size);
  ctx.moveTo(0, size);
  ctx.lineTo(size, 0);
  ctx.moveTo(0, size * 2);
  ctx.lineTo(size * 2, 0);
  ctx.stroke();

  const imgData = ctx.getImageData(0, 0, size, size);
  return { width: size, height: size, data: imgData.data };
}
