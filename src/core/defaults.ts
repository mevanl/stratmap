import type {
  Affiliation,
  ArrowStyle,
  EchelonId,
  Faction,
  FrontlineStyle,
  StratMapDocument,
  ToolPresets,
  UnitTypeId,
} from './types';

export interface UnitTypeMeta {
  id: UnitTypeId;
  name: string;
  shortName: string;
  /** NATO 2525C 6-char function code (positions 5..10 of 15-char SIDC) */
  natoFunction: string;
  /** NATO battle dimension: G=Ground, S=Sea Surface, A=Air */
  natoDimension: 'G' | 'S' | 'A';
}

export const UNIT_TYPES: UnitTypeMeta[] = [
  { id: 'infantry', name: 'Infantry', shortName: 'INF', natoFunction: 'UCI---', natoDimension: 'G' },
  { id: 'mechanized', name: 'Mechanized', shortName: 'MECH', natoFunction: 'UCIZ--', natoDimension: 'G' },
  { id: 'armor', name: 'Armor', shortName: 'ARM', natoFunction: 'UCA---', natoDimension: 'G' },
  { id: 'artillery', name: 'Artillery', shortName: 'ARTY', natoFunction: 'UCF---', natoDimension: 'G' },
  { id: 'antitank', name: 'Anti-Tank', shortName: 'AT', natoFunction: 'UCAA--', natoDimension: 'G' },
  { id: 'recon', name: 'Recon / Cav', shortName: 'RECON', natoFunction: 'UCR---', natoDimension: 'G' },
  { id: 'airborne', name: 'Airborne', shortName: 'ABN', natoFunction: 'UCIA--', natoDimension: 'G' },
  { id: 'marines', name: 'Marines / Amph', shortName: 'MAR', natoFunction: 'UCIN--', natoDimension: 'G' },
  { id: 'hq', name: 'Headquarters', shortName: 'HQ', natoFunction: 'U-----', natoDimension: 'G' },
  { id: 'garrison', name: 'Fort / Garrison', shortName: 'FORT', natoFunction: 'UCII--', natoDimension: 'G' },
  { id: 'naval', name: 'Naval Group', shortName: 'NAV', natoFunction: 'CL----', natoDimension: 'S' },
  { id: 'air', name: 'Air Wing', shortName: 'AIR', natoFunction: 'MFF---', natoDimension: 'A' },
];

export interface EchelonMeta {
  id: EchelonId;
  name: string;
  marker: string;
  /** Position 12 in 15-char 2525C SIDC */
  natoModifier: string;
}

export const ECHELONS: EchelonMeta[] = [
  { id: 'none', name: 'None', marker: '—', natoModifier: '-' },
  { id: 'squad', name: 'Squad', marker: '•', natoModifier: 'B' },
  { id: 'platoon', name: 'Platoon', marker: '•••', natoModifier: 'D' },
  { id: 'company', name: 'Company', marker: '|', natoModifier: 'E' },
  { id: 'battalion', name: 'Battalion', marker: '||', natoModifier: 'F' },
  { id: 'regiment', name: 'Regiment', marker: '|||', natoModifier: 'G' },
  { id: 'brigade', name: 'Brigade', marker: 'X', natoModifier: 'H' },
  { id: 'division', name: 'Division', marker: 'XX', natoModifier: 'I' },
  { id: 'corps', name: 'Corps', marker: 'XXX', natoModifier: 'J' },
  { id: 'army', name: 'Army', marker: 'XXXX', natoModifier: 'K' },
  { id: 'armyGroup', name: 'Army Group', marker: 'XXXXX', natoModifier: 'L' },
];

export const ARROW_STYLES: { id: ArrowStyle; label: string; description: string }[] = [
  { id: 'assault', label: 'Assault', description: 'Solid tapered offensive thrust' },
  { id: 'planned', label: 'Planned / Feint', description: 'Dashed maneuver plan' },
  { id: 'supply', label: 'Supply Line', description: 'Thin dashed logistics corridor' },
  { id: 'naval', label: 'Naval Invasion', description: 'Amphibious maritime arrow' },
  { id: 'airborne', label: 'Airborne Drop', description: 'Air assault corridor' },
];

export const FRONTLINE_STYLES: { id: FrontlineStyle; label: string; shortLabel: string }[] = [
  { id: 'standard', label: 'Standard Line', shortLabel: 'Standard' },
  { id: 'fortified', label: 'Fortified Line', shortLabel: 'Fortified' },
  { id: 'dashed', label: 'Contested / Skirmish', shortLabel: 'Contested' },
];

export const VALID_AFFILIATIONS: readonly Affiliation[] = [
  'friend',
  'hostile',
  'neutral',
  'unknown',
];

export const FACTION_PALETTE = [
  '#2563eb',
  '#dc2626',
  '#16a34a',
  '#d97706',
  '#9333ea',
  '#0891b2',
  '#e11d48',
  '#475569',
];

const HEX_3_OR_6 = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

/**
 * Strictly validates and normalizes a CSS hex color to lowercase `#rrggbb`.
 * Rejects arbitrary strings so untrusted files can never inject SVG/CSS markup.
 */
export function sanitizeHexColor(raw: unknown, fallback = '#2563eb'): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!HEX_3_OR_6.test(trimmed)) return fallback;
  const body = trimmed.slice(1).toLowerCase();
  if (body.length === 3) {
    return `#${body[0]}${body[0]}${body[1]}${body[1]}${body[2]}${body[2]}`;
  }
  return `#${body}`;
}

export function isAffiliation(value: unknown): value is Affiliation {
  return (
    value === 'friend' ||
    value === 'hostile' ||
    value === 'neutral' ||
    value === 'unknown'
  );
}

export function slugifyFilename(title: string, fallback = 'stratmap'): string {
  const slug = title
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, '-')
    .replaceAll(/^-|-$/g, '');
  return slug || fallback;
}

export function createDefaultFactions(): Faction[] {
  return [
    { id: 'faction-blue', name: 'Blue Force', color: '#2563eb', affiliation: 'friend' },
    { id: 'faction-red', name: 'Red Force', color: '#dc2626', affiliation: 'hostile' },
    { id: 'faction-neutral', name: 'Neutral', color: '#16a34a', affiliation: 'neutral' },
  ];
}

export function createDefaultToolPresets(): ToolPresets {
  return {
    unit: {
      symbolSystem: 'nato',
      unitType: 'infantry',
      echelon: 'division',
      scale: 1,
      label: '',
    },
    arrow: {
      style: 'assault',
      width: 1,
      curved: true,
    },
    frontline: {
      style: 'standard',
      flipSide: false,
      curved: true,
      width: 1,
    },
    zone: {
      fillStyle: 'solid',
      opacity: 0.28,
      borderWidth: 2,
    },
    text: {
      fontSize: 15,
      bold: true,
      halo: true,
    },
  };
}

let fallbackCounter = 0;

export function createId(prefix: string): string {
  if (typeof crypto !== 'undefined') {
    if (typeof crypto.randomUUID === 'function') {
      return `${prefix}-${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`;
    }
    if (typeof crypto.getRandomValues === 'function') {
      const bytes = new Uint8Array(6);
      crypto.getRandomValues(bytes);
      const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
      return `${prefix}-${hex}`;
    }
  }
  fallbackCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${fallbackCounter.toString(36)}`;
}

export function createEmptyDocument(title = 'Untitled Battle Plan'): StratMapDocument {
  const phaseId = 'phase-1';
  return {
    schemaVersion: 1,
    id: createId('map'),
    title,
    updatedAt: Date.now(),
    camera: {
      center: [12.5, 49.5],
      zoom: 4.5,
      bearing: 0,
      pitch: 0,
    },
    mapConfig: {
      basemapId: 'strategic',
      eraId: 'modern',
      showModernRoads: false,
      showModernLabels: true,
    },
    factions: createDefaultFactions(),
    activePhaseId: phaseId,
    phases: [
      {
        id: phaseId,
        name: 'Phase 1',
        order: 0,
        entities: {},
      },
    ],
  };
}
