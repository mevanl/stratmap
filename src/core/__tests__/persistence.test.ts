import { describe, expect, it } from 'vitest';
import { createEmptyDocument } from '../defaults';
import { parseAndValidateDocument, serializeDocument } from '../persistence';

describe('persistence schema validation', () => {
  it('round-trips a valid StratMap v1 document cleanly', () => {
    const doc = createEmptyDocument('Operation Market Garden');
    doc.phases[0].entities['unit-1'] = {
      id: 'unit-1',
      kind: 'unit',
      factionId: 'faction-blue',
      label: '1st Airborne',
      visible: true,
      createdAt: 1700000000000,
      position: [5.91, 51.98],
      symbolSystem: 'nato',
      unitType: 'airborne',
      echelon: 'division',
      scale: 1.1,
      rotation: 15,
    };

    const parsed = parseAndValidateDocument(JSON.parse(serializeDocument(doc)));
    expect(parsed.title).toBe('Operation Market Garden');
    expect(parsed.phases[0].entities['unit-1']).toMatchObject({
      kind: 'unit',
      unitType: 'airborne',
      echelon: 'division',
      position: [5.91, 51.98],
    });
  });

  it('rejects non-object inputs and unsupported schema versions', () => {
    expect(() => parseAndValidateDocument(null)).toThrow(/JSON object/i);
    expect(() => parseAndValidateDocument([])).toThrow(/JSON object/i);
    expect(() => parseAndValidateDocument({ schemaVersion: 99 })).toThrow(/Unsupported/i);
  });

  it('sanitizes XSS payloads in faction.color and invalid affiliations', () => {
    const malicious = {
      schemaVersion: 1,
      factions: [
        {
          id: 'evil',
          name: 'Crafted Force',
          color: '#2563eb"/><img src=x onerror=alert(1)><rect fill="#000',
          affiliation: 'malicious_value',
        },
        {
          id: 'short-hex',
          name: 'Short Hex',
          color: '#F0A',
          affiliation: 'hostile',
        },
      ],
      phases: [],
    };

    const parsed = parseAndValidateDocument(malicious);
    expect(parsed.factions[0].color).toBe('#2563eb');
    expect(parsed.factions[0].affiliation).toBe('neutral');
    expect(parsed.factions[1].color).toBe('#ff00aa');
    expect(parsed.factions[1].affiliation).toBe('hostile');
  });

  it('drops malformed entities, null phases, array entities, and prototype pollution keys', () => {
    const raw: unknown = JSON.parse(`{
      "schemaVersion": 1,
      "camera": { "center": [999, -999], "zoom": 99, "bearing": 0, "pitch": 120 },
      "phases": [
        null,
        {
          "id": "p1",
          "name": "Phase 1",
          "entities": {
            "__proto__": { "kind": "text", "position": [0, 0], "label": "bad" },
            "constructor": { "kind": "text", "position": [0, 0], "label": "bad" },
            "bad-unit": { "kind": "unit", "position": [null, 10] },
            "short-zone": { "kind": "zone", "points": [[0, 0], [1, 1]] },
            "good-arrow": {
              "id": "good-arrow",
              "kind": "arrow",
              "factionId": "missing-faction",
              "points": [[10, 50], [12, 51]],
              "style": "invalid-style",
              "width": 999
            }
          }
        },
        {
          "id": "p2",
          "entities": ["not", "a", "record"]
        }
      ]
    }`);

    const parsed = parseAndValidateDocument(raw);
    expect(parsed.camera.center).toEqual([180, -85]);
    expect(parsed.camera.zoom).toBe(22);
    expect(parsed.camera.pitch).toBe(85);

    const p1Entities = parsed.phases[0].entities;
    expect(Object.keys(p1Entities)).toEqual(['good-arrow']);
    expect(p1Entities['good-arrow']).toMatchObject({
      kind: 'arrow',
      factionId: parsed.factions[0].id,
      style: 'assault',
      width: 2.5,
    });
    expect(Object.keys(parsed.phases[1].entities)).toEqual([]);
  });
});
