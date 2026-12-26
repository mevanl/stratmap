import { describe, expect, it } from 'vitest';
import ms from 'milsymbol';
import { ECHELONS, sanitizeHexColor, UNIT_TYPES } from '../defaults';
import {
  buildNatoSidc,
  mixHex,
  renderUnitSymbolDataUrl,
  renderUnitSymbolSvg,
} from '../symbols';
import type { Affiliation } from '../types';

describe('symbols & NATO SIDC generation', () => {
  it('generates valid 15-character NATO SIDC codes for all unit types and affiliations', () => {
    const affiliations: Affiliation[] = ['friend', 'hostile', 'neutral', 'unknown'];

    for (const unit of UNIT_TYPES) {
      for (const affiliation of affiliations) {
        const sidc = buildNatoSidc({
          symbolSystem: 'nato',
          unitType: unit.id,
          echelon: 'division',
          affiliation,
          color: '#2563eb',
        });
        expect(sidc).toHaveLength(15);
        // Naval and air units should omit ground echelon modifier
        if (unit.natoDimension === 'G') {
          expect(sidc[11]).toBe('I');
        } else {
          expect(sidc[11]).toBe('-');
        }
        const symbol = new ms.Symbol(sidc);
        expect(symbol.isValid()).toBe(true);
      }
    }
  });

  it('sanitizes XSS color payloads in generic SVG output and avoids duplicate filter IDs', () => {
    const payload = '#dc2626"/><script>alert(1)</script><rect fill="#000';
    const svg = renderUnitSymbolSvg({
      symbolSystem: 'generic',
      unitType: 'armor',
      echelon: 'corps',
      affiliation: 'hostile',
      color: payload,
    });

    expect(svg).not.toContain('<script>');
    expect(svg).not.toContain('onerror');
    expect(svg).not.toContain('<filter');
    expect(svg).toContain('fill="#2563eb"');

    const dataUrl = renderUnitSymbolDataUrl({
      symbolSystem: 'generic',
      unitType: 'infantry',
      echelon: ECHELONS[5].id,
      affiliation: 'friend',
      color: '#16a34a',
    });
    expect(dataUrl.startsWith('data:image/svg+xml;charset=utf-8,')).toBe(true);
  });

  it('clamps mixHex ratios and handles invalid hex colors consistently', () => {
    expect(sanitizeHexColor('#abc')).toBe('#aabbcc');
    expect(sanitizeHexColor('javascript:alert(1)')).toBe('#2563eb');
    expect(mixHex('#000000', '#ffffff', -5)).toBe('#000000');
    expect(mixHex('#000000', '#ffffff', 5)).toBe('#ffffff');
    expect(mixHex('#000000', '#ffffff', 0.5)).toBe('#808080');
  });
});
