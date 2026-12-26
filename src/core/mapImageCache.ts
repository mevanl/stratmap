import type { Map as MapLibreMap } from 'maplibre-gl';
import {
  createHatchPatternImageData,
  getUnitSymbolCacheKey,
  renderUnitSymbolImageData,
  type UnitSymbolSpec,
} from './symbols';

const MAX_RETAINED_UNUSED = 24;

/**
 * Manages MapLibre sprite images (unit icons & hatch patterns) across style reloads:
 * - Guards async icon loads with a monotonic `styleEpoch`
 * - Batches icon-ready refreshes into a single animation frame
 * - Evicts stale unused textures to prevent unbounded WebGL atlas growth
 */
export class MapImageCache {
  private readonly map: MapLibreMap;
  private readonly onFlushNeeded: () => void;
  private styleEpoch = 0;
  private readonly pendingKeys = new Set<string>();
  private readonly registeredKeys = new Set<string>();
  private flushScheduled = false;
  private destroyed = false;

  constructor(map: MapLibreMap, onFlushNeeded: () => void) {
    this.map = map;
    this.onFlushNeeded = onFlushNeeded;
  }

  public resetForStyleReload(): number {
    this.styleEpoch += 1;
    this.pendingKeys.clear();
    this.registeredKeys.clear();
    return this.styleEpoch;
  }

  public getEpoch(): number {
    return this.styleEpoch;
  }

  public destroy(): void {
    this.destroyed = true;
    this.pendingKeys.clear();
    this.registeredKeys.clear();
  }

  public resolveHatchPattern(color: string): string {
    const key = `hatch:${color.toLowerCase()}`;
    if (!this.map.hasImage(key)) {
      const img = createHatchPatternImageData(color);
      this.map.addImage(key, img, { pixelRatio: 1 });
    }
    this.registeredKeys.add(key);
    return key;
  }

  public resolveUnitIcon(spec: UnitSymbolSpec): { key: string; ready: boolean } {
    const key = getUnitSymbolCacheKey(spec);
    if (this.map.hasImage(key)) {
      this.registeredKeys.add(key);
      return { key, ready: true };
    }
    if (this.pendingKeys.has(key)) {
      return { key, ready: false };
    }

    const epochAtRequest = this.styleEpoch;
    this.pendingKeys.add(key);

    renderUnitSymbolImageData(spec)
      .then((imgData) => {
        this.pendingKeys.delete(key);
        if (this.destroyed || this.styleEpoch !== epochAtRequest) return;
        if (!this.map.hasImage(key)) {
          this.map.addImage(key, imgData, { pixelRatio: 2 });
        }
        this.registeredKeys.add(key);
        this.scheduleFlush();
      })
      .catch((err) => {
        this.pendingKeys.delete(key);
        console.error('[StratMap] Failed to load unit image:', key, err);
      });

    return { key, ready: false };
  }

  /**
   * Prunes unused images once cached textures exceed a modest threshold
   * (e.g. after dragging a faction color picker through many hex values).
   */
  public pruneUnused(activeKeys: Set<string>): void {
    if (this.registeredKeys.size <= activeKeys.size + MAX_RETAINED_UNUSED) return;

    for (const key of this.registeredKeys) {
      if (activeKeys.has(key)) continue;
      if (this.map.hasImage(key)) {
        this.map.removeImage(key);
      }
      this.registeredKeys.delete(key);
    }
  }

  private scheduleFlush(): void {
    if (this.flushScheduled || this.destroyed) return;
    this.flushScheduled = true;
    requestAnimationFrame(() => {
      this.flushScheduled = false;
      if (!this.destroyed) {
        this.onFlushNeeded();
      }
    });
  }
}
