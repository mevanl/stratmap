import { describe, expect, it } from 'vitest';
import schemaJson from '../../../public/schemas/stratmap.v1.schema.json';
import { buildAiPromptTemplate, STRATMAP_SCHEMA_URL } from '../aiSpec';
import { BASEMAP_OPTIONS } from '../basemaps';
import {
  ARROW_STYLES,
  createEmptyDocument,
  ECHELONS,
  FRONTLINE_STYLES,
  UNIT_TYPES,
  VALID_AFFILIATIONS,
} from '../defaults';
import {
  computePhaseBounds,
  extractJsonFromText,
  formatImportSummary,
  parseImportText,
  serializeDocument,
} from '../persistence';
import { createStratMapStore, getActivePhase } from '../store';

interface SchemaShape {
  $id: string;
  properties: {
    mapConfig: { properties: { basemapId: { enum: string[] } } };
  };
  $defs: {
    faction: { properties: { affiliation: { enum: string[] } } };
    unitEntity: { allOf: Array<{ properties?: Record<string, { enum?: string[] }> }> };
    arrowEntity: { allOf: Array<{ properties?: Record<string, { enum?: string[] }> }> };
    frontlineEntity: { allOf: Array<{ properties?: Record<string, { enum?: string[] }> }> };
    zoneEntity: { allOf: Array<{ properties?: Record<string, { enum?: string[] }> }> };
  };
}

describe('AI-friendly save spec & public JSON Schema sync', () => {
  it('keeps public/schemas/stratmap.v1.schema.json enums strictly synced with core defaults', () => {
    const schema = schemaJson as unknown as SchemaShape;

    expect(schema.$id).toBe(STRATMAP_SCHEMA_URL);
    expect(schema.properties.mapConfig.properties.basemapId.enum).toEqual(
      BASEMAP_OPTIONS.map((b) => b.id)
    );
    expect(schema.$defs.faction.properties.affiliation.enum).toEqual([...VALID_AFFILIATIONS]);

    const unitProps = schema.$defs.unitEntity.allOf[1].properties ?? {};
    expect(unitProps.unitType?.enum).toEqual(UNIT_TYPES.map((u) => u.id));
    expect(unitProps.echelon?.enum).toEqual(ECHELONS.map((e) => e.id));

    const arrowProps = schema.$defs.arrowEntity.allOf[1].properties ?? {};
    expect(arrowProps.style?.enum).toEqual(ARROW_STYLES.map((s) => s.id));

    const frontProps = schema.$defs.frontlineEntity.allOf[1].properties ?? {};
    expect(frontProps.style?.enum).toEqual(FRONTLINE_STYLES.map((s) => s.id));

    const zoneProps = schema.$defs.zoneEntity.allOf[1].properties ?? {};
    expect(zoneProps.fillStyle?.enum).toEqual(['solid', 'hatched']);
  });

  it('generates an AI prompt whose embedded example parses cleanly with all 5 entity kinds', () => {
    const prompt = buildAiPromptTemplate('Battle of Cannae (216 BC)');
    expect(prompt).toContain('[longitude, latitude]');
    expect(prompt).toContain('Battle of Cannae (216 BC)');
    for (const unit of UNIT_TYPES) {
      expect(prompt).toContain(unit.id);
    }

    const result = parseImportText(prompt);
    expect(result.skippedCount).toBe(0);
    expect(result.warnings).toEqual([]);
    expect(result.loadedCount).toBe(5);
    expect(result.shouldFitCamera).toBe(true);

    const kinds = new Set(Object.values(getActivePhase(result.doc).entities).map((e) => e.kind));
    expect(kinds).toEqual(new Set(['unit', 'arrow', 'frontline', 'zone', 'text']));
  });

  it('includes $schema in canonical serialized saves and round-trips through parseImportText', () => {
    const doc = createEmptyDocument('Export Test');
    const serialized = serializeDocument(doc);
    const parsedRaw = JSON.parse(serialized) as { $schema?: string };
    expect(parsedRaw.$schema).toBe(STRATMAP_SCHEMA_URL);

    const imported = parseImportText(serialized);
    expect(imported.doc.title).toBe('Export Test');
    expect(imported.shouldFitCamera).toBe(false);
  });
});

describe('LLM-forgiving JSON extraction & import normalization', () => {
  it('extracts JSON from markdown fences and surrounding conversational prose', () => {
    const llmReply = [
      'Sure! Here is your StratMap battle plan:',
      '',
      '```json',
      '{ "title": "Battle of Waterloo", "factions": [{ "name": "Coalition", "color": "#2563eb" }], "entities": [] }',
      '```',
      '',
      'Paste this directly into StratMap!',
    ].join('\n');

    expect(extractJsonFromText(llmReply).startsWith('{')).toBe(true);
    const result = parseImportText(llmReply);
    expect(result.doc.title).toBe('Battle of Waterloo');

    const bareWithProse = 'Here you go: {"title":"Gettysburg","factions":[],"entities":[]} Enjoy!';
    expect(parseImportText(bareWithProse).doc.title).toBe('Gettysburg');
  });

  it('supports top-level entities array shorthand, omitted IDs, and faction name matching', () => {
    const aiPayload = JSON.stringify({
      title: 'Battle of Kursk (1943)',
      factions: [
        { name: 'Red Army', color: '#dc2626', affiliation: 'friend' },
        { name: 'Wehrmacht', color: '#475569', affiliation: 'hostile' },
      ],
      entities: [
        {
          kind: 'unit',
          faction: 'red army',
          label: '1st Tank Army',
          position: [36.19, 51.73],
          unitType: 'armor',
          echelon: 'army',
        },
        {
          kind: 'unit',
          factionId: 'Wehrmacht',
          label: '4th Panzer Army',
          position: [36.35, 50.85],
          unitType: 'armor',
          echelon: 'army',
        },
        {
          kind: 'arrow',
          factionId: 'Wehrmacht',
          label: 'Southern Pincer',
          points: [
            [36.35, 50.85],
            [36.28, 51.25],
          ],
          style: 'assault',
        },
      ],
    });

    const result = parseImportText(aiPayload);
    expect(result.loadedCount).toBe(3);
    expect(result.skippedCount).toBe(0);
    expect(result.shouldFitCamera).toBe(true);

    const entities = Object.values(getActivePhase(result.doc).entities);
    expect(entities).toHaveLength(3);
    expect(entities[0].factionId).toBe('red-army');
    expect(entities[1].factionId).toBe('wehrmacht');
    expect(entities[2].factionId).toBe('wehrmacht');

    // Camera center should automatically sit at the midpoint of the Kursk entities
    expect(result.doc.camera.center[0]).toBeCloseTo(36.27, 2);
    expect(result.doc.camera.center[1]).toBeCloseTo(51.29, 2);

    const bounds = computePhaseBounds(getActivePhase(result.doc).entities);
    expect(bounds).toEqual([
      [36.19, 50.85],
      [36.35, 51.73],
    ]);
  });

  it('deduplicates colliding entity IDs, reports skipped entities, warns on swapped [lat, lng], and blocks XSS', () => {
    const messyAiJson = JSON.stringify({
      title: 'Messy AI Output',
      factions: [
        {
          id: 'blue',
          name: 'Blue',
          color: '#2563eb"/><script>alert(1)</script>',
          affiliation: 'friend',
        },
      ],
      entities: [
        { id: 'dup', kind: 'unit', factionId: 'blue', label: 'First', position: [10, 50] },
        { id: 'dup', kind: 'unit', factionId: 'blue', label: 'Second', position: [11, 51] },
        { kind: 'arrow', factionId: 'blue', label: 'Broken Arrow', points: [[10, 50]] },
        { kind: 'circle', factionId: 'blue', label: 'Unsupported' },
        { kind: 'text', factionId: 'blue', label: 'Swapped', position: [35, 139] },
      ],
    });

    const result = parseImportText(messyAiJson);
    expect(result.doc.factions[0].color).toBe('#2563eb');
    expect(result.loadedCount).toBe(3); // 2 units (deduplicated IDs) + 1 clamped text
    expect(result.skippedCount).toBe(2); // 1-point arrow + unknown kind
    expect(Object.keys(getActivePhase(result.doc).entities)).toHaveLength(3);

    expect(result.warnings.some((w) => w.includes('Broken Arrow'))).toBe(true);
    expect(result.warnings.some((w) => w.includes('unknown entity kind "circle"'))).toBe(true);
    expect(result.warnings.some((w) => w.includes('[longitude, latitude]'))).toBe(true);

    const summary = formatImportSummary(result);
    expect(summary).toContain('Loaded "Messy AI Output" (3 elements); skipped 2 invalid');
  });

  it('throws clear errors on empty or invalid JSON and unsupported schemaVersion', () => {
    expect(() => parseImportText('   ')).toThrow(/Paste a StratMap JSON/i);
    expect(() => parseImportText('{ bad json')).toThrow(/Could not parse JSON/i);
    expect(() => parseImportText('{"schemaVersion": 2, "title": "Future"}')).toThrow(
      /Unsupported StratMap schema version/i
    );
  });

  it('triggers fitBoundsNonce in store when loading with fitToEntities: true', () => {
    const store = createStratMapStore({ enablePersistence: false });
    const result = parseImportText(buildAiPromptTemplate());
    const prevCameraNonce = store.getState().cameraSyncNonce;
    const prevFitNonce = store.getState().fitBoundsNonce;

    store.getState().loadDocument(result.doc, formatImportSummary(result), {
      fitToEntities: result.shouldFitCamera,
    });

    expect(store.getState().cameraSyncNonce).toBe(prevCameraNonce);
    expect(store.getState().fitBoundsNonce).toBe(prevFitNonce + 1);
  });
});
