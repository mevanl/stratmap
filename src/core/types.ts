export type LngLat = [number, number];

export type BasemapId = 'strategic' | 'topo' | 'osm' | 'satellite';

/**
 * Era identifier for future historical border & map layers.
 * MVP ships with 'modern'; additional eras (e.g. '1939', '1914', '1815')
 * can register in src/core/basemaps.ts without changing saved map schemas.
 */
export type EraId = 'modern' | (string & {});

export type ToolId = 'select' | 'unit' | 'arrow' | 'frontline' | 'zone' | 'text';

export type SymbolSystem = 'nato' | 'generic';

export type UnitTypeId =
  | 'infantry'
  | 'mechanized'
  | 'armor'
  | 'artillery'
  | 'antitank'
  | 'recon'
  | 'airborne'
  | 'marines'
  | 'hq'
  | 'naval'
  | 'air'
  | 'garrison';

export type EchelonId =
  | 'none'
  | 'squad'
  | 'platoon'
  | 'company'
  | 'battalion'
  | 'regiment'
  | 'brigade'
  | 'division'
  | 'corps'
  | 'army'
  | 'armyGroup';

export type Affiliation = 'friend' | 'hostile' | 'neutral' | 'unknown';

export type ArrowStyle = 'assault' | 'planned' | 'supply' | 'naval' | 'airborne';

export type FrontlineStyle = 'standard' | 'fortified' | 'dashed';

export type ZoneFillStyle = 'solid' | 'hatched';

export interface Faction {
  id: string;
  name: string;
  color: string;
  affiliation: Affiliation;
}

export interface BaseEntity {
  id: string;
  factionId: string;
  label: string;
  visible: boolean;
  createdAt: number;
}

export interface UnitEntity extends BaseEntity {
  kind: 'unit';
  position: LngLat;
  symbolSystem: SymbolSystem;
  unitType: UnitTypeId;
  echelon: EchelonId;
  scale: number;
  rotation: number;
}

export interface ArrowEntity extends BaseEntity {
  kind: 'arrow';
  points: LngLat[];
  style: ArrowStyle;
  width: number;
  curved: boolean;
}

export interface FrontlineEntity extends BaseEntity {
  kind: 'frontline';
  points: LngLat[];
  style: FrontlineStyle;
  flipSide: boolean;
  curved: boolean;
  width: number;
}

export interface ZoneEntity extends BaseEntity {
  kind: 'zone';
  points: LngLat[];
  fillStyle: ZoneFillStyle;
  opacity: number;
  borderWidth: number;
}

export interface TextEntity extends BaseEntity {
  kind: 'text';
  position: LngLat;
  fontSize: number;
  bold: boolean;
  halo: boolean;
}

export type BattleEntity =
  | UnitEntity
  | ArrowEntity
  | FrontlineEntity
  | ZoneEntity
  | TextEntity;

export interface MapConfig {
  basemapId: BasemapId;
  eraId: EraId;
  showModernRoads: boolean;
  showModernLabels: boolean;
}

export interface CameraState {
  center: LngLat;
  zoom: number;
  bearing: number;
  pitch: number;
}

/**
 * Phases prepare the data model for future multi-stage battle animations.
 * In MVP, maps operate on phases[0] with zero UI overhead.
 */
export interface BattlePhase {
  id: string;
  name: string;
  order: number;
  entities: Record<string, BattleEntity>;
}

export interface StratMapDocument {
  schemaVersion: 1;
  id: string;
  title: string;
  updatedAt: number;
  camera: CameraState;
  mapConfig: MapConfig;
  factions: Faction[];
  activePhaseId: string;
  phases: BattlePhase[];
}

export interface ToolPresets {
  unit: {
    symbolSystem: SymbolSystem;
    unitType: UnitTypeId;
    echelon: EchelonId;
    scale: number;
    label: string;
  };
  arrow: {
    style: ArrowStyle;
    width: number;
    curved: boolean;
  };
  frontline: {
    style: FrontlineStyle;
    flipSide: boolean;
    curved: boolean;
    width: number;
  };
  zone: {
    fillStyle: ZoneFillStyle;
    opacity: number;
    borderWidth: number;
  };
  text: {
    fontSize: number;
    bold: boolean;
    halo: boolean;
  };
}
