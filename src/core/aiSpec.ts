import {
  ARROW_STYLES,
  ECHELONS,
  FRONTLINE_STYLES,
  UNIT_TYPES,
  VALID_AFFILIATIONS,
} from './defaults';

export const STRATMAP_SCHEMA_URL =
  'https://mevanl.github.io/stratmap/schemas/stratmap.v1.schema.json';

export const STRATMAP_SCHEMA_RELATIVE_PATH = 'schemas/stratmap.v1.schema.json';

/**
 * Generates a self-contained, copy-paste-ready prompt for any LLM (ChatGPT, Claude, Gemini)
 * to author a valid `.stratmap.json` v1 file that imports cleanly into StratMap.
 */
export function buildAiPromptTemplate(battleDescription?: string): string {
  const unitTypes = UNIT_TYPES.map((u) => u.id).join(' | ');
  const echelons = ECHELONS.map((e) => e.id).join(' | ');
  const arrowStyles = ARROW_STYLES.map((s) => s.id).join(' | ');
  const frontlineStyles = FRONTLINE_STYLES.map((s) => s.id).join(' | ');
  const affiliations = VALID_AFFILIATIONS.join(' | ');

  const sampleJson = JSON.stringify(
    {
      schemaVersion: 1,
      title: 'Battle of Normandy (June 1944)',
      mapConfig: {
        basemapId: 'strategic',
        showModernRoads: false,
        showModernLabels: true,
      },
      factions: [
        { id: 'allies', name: 'Allied Forces', color: '#2563eb', affiliation: 'friend' },
        { id: 'axis', name: 'German Forces', color: '#dc2626', affiliation: 'hostile' },
      ],
      phases: [
        {
          id: 'phase-1',
          name: 'Phase 1',
          entities: [
            {
              kind: 'unit',
              factionId: 'allies',
              label: 'US 1st Inf Div',
              position: [-0.88, 49.37],
              symbolSystem: 'nato',
              unitType: 'infantry',
              echelon: 'division',
            },
            {
              kind: 'arrow',
              factionId: 'allies',
              label: 'Omaha Landing',
              points: [
                [-0.85, 49.55],
                [-0.88, 49.37],
                [-0.95, 49.26],
              ],
              style: 'naval',
              curved: true,
            },
            {
              kind: 'frontline',
              factionId: 'axis',
              label: 'Atlantic Wall',
              points: [
                [-1.18, 49.42],
                [-0.75, 49.35],
                [-0.25, 49.29],
              ],
              style: 'fortified',
              flipSide: false,
            },
            {
              kind: 'zone',
              factionId: 'allies',
              label: 'Beachhead',
              points: [
                [-1.05, 49.39],
                [-0.45, 49.34],
                [-0.5, 49.22],
                [-1.02, 49.25],
              ],
              fillStyle: 'hatched',
              opacity: 0.28,
            },
            {
              kind: 'text',
              factionId: 'allies',
              label: 'Operation Overlord',
              position: [-0.7, 49.62],
              fontSize: 16,
            },
          ],
        },
      ],
    },
    null,
    2
  );

  const promptTarget = battleDescription?.trim()
    ? battleDescription.trim()
    : '<describe the battle, date, forces, frontlines, and key attacks here>';

  return [
    'Generate a valid StratMap v1 JSON save file for the battle described at the bottom.',
    'Output ONLY a single valid JSON object (you may wrap it in a ```json code block).',
    '',
    'CRITICAL RULES:',
    '1. ALL coordinates MUST be [longitude, latitude] in decimal degrees (e.g. Paris is [2.3522, 48.8566], NOT [48.8566, 2.3522]).',
    '2. Every faction needs a valid 6-digit hex color (e.g. "#2563eb", "#dc2626", "#16a34a").',
    '3. Omit "camera" (StratMap automatically fits the map to your entities) and omit "id"/"createdAt" on entities unless needed.',
    '4. Use accurate real-world geographic coordinates for units, arrows (2+ points), frontlines (2+ points), and zones (3+ points).',
    '',
    'ALLOWED ENUM VALUES:',
    `- basemapId: strategic | topo | osm | satellite`,
    `- affiliation: ${affiliations}`,
    `- symbolSystem: nato | generic`,
    `- unitType: ${unitTypes}`,
    `- echelon: ${echelons}`,
    `- arrow.style: ${arrowStyles}`,
    `- frontline.style: ${frontlineStyles}`,
    `- zone.fillStyle: solid | hatched`,
    '',
    `JSON Schema URL: ${STRATMAP_SCHEMA_URL}`,
    '',
    'MINIMAL EXAMPLE:',
    '```json',
    sampleJson,
    '```',
    '',
    `BATTLE TO VISUALIZE: ${promptTarget}`,
  ].join('\n');
}
