import maplibregl, { type GeoJSONSource, type MapMouseEvent, type MapTouchEvent } from 'maplibre-gl';
import { applyStrategicLayerVisibility, getBasemapStyle } from './basemaps';
import { createId, slugifyFilename } from './defaults';
import {
  buildDraftFeatureCollections,
  buildEntityFeatureCollections,
  type FeatureCollection,
} from './mapGeoJson';
import { MapImageCache } from './mapImageCache';
import {
  ensureTacticalLayers,
  INTERACTIVE_LAYERS,
  LAYER_IDS,
  SOURCE_IDS,
  updateTacticalThemePaint,
} from './mapLayers';
import { computePhaseBounds, triggerFileDownload } from './persistence';
import { getActivePhase, getEntityById, stratMapStore, type StratMapState } from './store';
import { getResolvedTheme, subscribeTheme } from './theme';
import type {
  ArrowEntity,
  BasemapId,
  FrontlineEntity,
  LngLat,
  TextEntity,
  UnitEntity,
  ZoneEntity,
} from './types';

const DRAG_THRESHOLD_PX = 4;

type DragSession =
  | {
      kind: 'entity-point';
      entityId: string;
      startScreen: { x: number; y: number };
      moved: boolean;
    }
  | {
      kind: 'vertex';
      entityId: string;
      vertexIndex: number;
      startScreen: { x: number; y: number };
      moved: boolean;
    }
  | {
      kind: 'entity-shape';
      entityId: string;
      startScreen: { x: number; y: number };
      startLngLat: LngLat;
      initialPoints: LngLat[];
      moved: boolean;
    };

export class MapController {
  private readonly map: maplibregl.Map;
  private readonly imageCache: MapImageCache;
  private isDarkUi: boolean;
  private currentBasemap: BasemapId;
  private styleReady = false;
  private destroyed = false;
  private exporting = false;

  private dragSession: DragSession | null = null;
  private didDrag = false;
  private lastCameraSyncNonce: number;
  private lastFitBoundsNonce: number;
  private cameraSaveTimer: ReturnType<typeof setTimeout> | null = null;
  private hoverRafId: number | null = null;
  private pendingHoverPoint: maplibregl.Point | null = null;

  private readonly unsubscribeStore: () => void;
  private readonly unsubscribeTheme: () => void;

  constructor(container: HTMLElement) {
    const state = stratMapStore.getState();
    this.isDarkUi = getResolvedTheme() === 'dark';
    this.currentBasemap = state.doc.mapConfig.basemapId;
    this.lastCameraSyncNonce = state.cameraSyncNonce;
    this.lastFitBoundsNonce = state.fitBoundsNonce;

    this.map = new maplibregl.Map({
      container,
      style: getBasemapStyle(this.currentBasemap, this.isDarkUi).style,
      center: state.doc.camera.center,
      zoom: state.doc.camera.zoom,
      bearing: state.doc.camera.bearing,
      pitch: state.doc.camera.pitch,
      attributionControl: { compact: true },
    });

    this.imageCache = new MapImageCache(this.map, () => this.syncEntities());

    this.map.addControl(
      new maplibregl.NavigationControl({ showCompass: true, showZoom: true }),
      'bottom-right'
    );

    this.map.on('style.load', this.handleStyleLoad);
    this.map.on('styleimagemissing', this.handleStyleImageMissing);
    this.map.on('click', this.handleMapClick);
    this.map.on('dblclick', this.handleMapDblClick);
    this.map.on('mousedown', this.handleMouseDown);
    this.map.on('mousemove', this.handleMouseMove);
    this.map.on('mouseup', this.handlePointerEnd);
    this.map.on('touchstart', this.handleTouchStart);
    this.map.on('touchmove', this.handleTouchMove);
    this.map.on('touchend', this.handlePointerEnd);
    this.map.on('moveend', this.handleMoveEnd);

    globalThis.addEventListener('mouseup', this.handlePointerEnd);
    globalThis.addEventListener('blur', this.cancelDragSession);
    globalThis.addEventListener('contextmenu', this.cancelDragSession);

    this.unsubscribeStore = stratMapStore.subscribe((next, prev) => {
      this.handleStoreChange(next, prev);
    });

    this.unsubscribeTheme = subscribeTheme((resolved) => {
      const nextDark = resolved === 'dark';
      if (nextDark === this.isDarkUi) return;
      this.isDarkUi = nextDark;
      if (this.currentBasemap === 'strategic') {
        this.reloadBasemapStyle();
      } else if (this.styleReady) {
        updateTacticalThemePaint(this.map, this.isDarkUi);
      }
    });
  }

  public destroy(): void {
    this.destroyed = true;
    if (this.cameraSaveTimer) clearTimeout(this.cameraSaveTimer);
    if (this.hoverRafId !== null) cancelAnimationFrame(this.hoverRafId);
    globalThis.removeEventListener('mouseup', this.handlePointerEnd);
    globalThis.removeEventListener('blur', this.cancelDragSession);
    globalThis.removeEventListener('contextmenu', this.cancelDragSession);
    this.imageCache.destroy();
    this.unsubscribeStore();
    this.unsubscribeTheme();
    this.map.remove();
  }

  public finishActiveDraft(): boolean {
    const state = stratMapStore.getState();
    const { activeTool, draftPoints, activeFactionId, toolPresets } = state;

    if (activeTool === 'arrow' && draftPoints.length >= 2) {
      const entity: ArrowEntity = {
        id: createId('arrow'),
        kind: 'arrow',
        factionId: activeFactionId,
        label: '',
        visible: true,
        createdAt: Date.now(),
        points: [...draftPoints],
        style: toolPresets.arrow.style,
        width: toolPresets.arrow.width,
        curved: toolPresets.arrow.curved,
      };
      state.completeDraftEntity(entity, 'Created attack arrow');
      return true;
    }

    if (activeTool === 'frontline' && draftPoints.length >= 2) {
      const entity: FrontlineEntity = {
        id: createId('front'),
        kind: 'frontline',
        factionId: activeFactionId,
        label: '',
        visible: true,
        createdAt: Date.now(),
        points: [...draftPoints],
        style: toolPresets.frontline.style,
        flipSide: toolPresets.frontline.flipSide,
        curved: toolPresets.frontline.curved,
        width: toolPresets.frontline.width,
      };
      state.completeDraftEntity(entity, 'Created frontline');
      return true;
    }

    if (activeTool === 'zone' && draftPoints.length >= 3) {
      const entity: ZoneEntity = {
        id: createId('zone'),
        kind: 'zone',
        factionId: activeFactionId,
        label: '',
        visible: true,
        createdAt: Date.now(),
        points: [...draftPoints],
        fillStyle: toolPresets.zone.fillStyle,
        opacity: toolPresets.zone.opacity,
        borderWidth: toolPresets.zone.borderWidth,
      };
      state.completeDraftEntity(entity, 'Created control zone');
      return true;
    }

    return false;
  }

  public fitToAllEntities(): void {
    const phase = getActivePhase(stratMapStore.getState().doc);
    const bounds = computePhaseBounds(phase.entities);
    if (!bounds) return;

    const [sw, ne] = bounds;
    const span = Math.max(Math.abs(ne[0] - sw[0]), Math.abs(ne[1] - sw[1]));
    if (span < 0.001) {
      this.map.easeTo({ center: sw, zoom: 9, duration: 500 });
      return;
    }

    this.map.fitBounds([sw, ne], { padding: 110, maxZoom: 14, duration: 550 });
  }

  public flyToEntity(entityId: string): void {
    const phase = getActivePhase(stratMapStore.getState().doc);
    const ent = getEntityById(phase, entityId);
    if (!ent) return;

    if (ent.kind === 'unit' || ent.kind === 'text') {
      this.map.easeTo({
        center: ent.position,
        zoom: Math.max(this.map.getZoom(), 6),
        duration: 450,
      });
      return;
    }

    if (ent.points.length === 0) return;
    const bounds = new maplibregl.LngLatBounds();
    for (const pt of ent.points) bounds.extend(pt);
    this.map.fitBounds(bounds, { padding: 120, maxZoom: 11, duration: 500 });
  }

  public async exportPng(title: string): Promise<void> {
    if (this.destroyed || this.exporting) return;
    this.exporting = true;

    const slug = slugifyFilename(title);
    const prevSelected = stratMapStore.getState().selectedEntityId;

    try {
      if (prevSelected) {
        stratMapStore.getState().selectEntity(null);
        // Wait for MapLibre's worker to finish clearing selection handles/rings
        await new Promise<void>((resolve) => {
          const onIdle = () => {
            clearTimeout(timeout);
            this.map.off('idle', onIdle);
            resolve();
          };
          const timeout = setTimeout(() => {
            this.map.off('idle', onIdle);
            resolve();
          }, 600);
          this.map.on('idle', onIdle);
        });
      }

      if (this.destroyed) return;

      // Capture synchronously inside the render callback (avoids permanent preserveDrawingBuffer overhead)
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const onRender = () => {
          clearTimeout(timeout);
          this.map.off('render', onRender);
          if (this.destroyed) {
            reject(new Error('Map was closed before export completed.'));
            return;
          }
          try {
            resolve(this.map.getCanvas().toDataURL('image/png'));
          } catch (err) {
            reject(err instanceof Error ? err : new Error(String(err)));
          }
        };
        const timeout = setTimeout(() => {
          this.map.off('render', onRender);
          reject(new Error('Map render timed out while exporting PNG.'));
        }, 2500);

        this.map.on('render', onRender);
        this.map.triggerRepaint();
      });

      triggerFileDownload(dataUrl, `${slug}.png`);
      stratMapStore.getState().announce('Exported PNG image');
    } catch (err) {
      console.error('[StratMap] PNG export failed:', err);
      throw new Error(
        'Could not export PNG from this basemap due to tile server CORS rules. Try switching to Strategic or Satellite basemap.',
        { cause: err }
      );
    } finally {
      this.exporting = false;
      if (!this.destroyed && prevSelected) {
        const phase = getActivePhase(stratMapStore.getState().doc);
        if (getEntityById(phase, prevSelected)) {
          stratMapStore.getState().selectEntity(prevSelected);
        }
      }
    }
  }

  private reloadBasemapStyle(): void {
    this.styleReady = false;
    this.imageCache.resetForStyleReload();
    this.map.setStyle(getBasemapStyle(this.currentBasemap, this.isDarkUi).style, { diff: false });
  }

  private readonly handleStyleLoad = (): void => {
    if (this.destroyed) return;
    const expectedEpoch = this.imageCache.getEpoch();
    this.styleReady = true;
    const { mapConfig } = stratMapStore.getState().doc;

    applyStrategicLayerVisibility(this.map, {
      basemapId: mapConfig.basemapId,
      eraId: mapConfig.eraId,
      showModernRoads: mapConfig.showModernRoads,
      showModernLabels: mapConfig.showModernLabels,
      isDarkUi: this.isDarkUi,
    });

    if (this.imageCache.getEpoch() !== expectedEpoch) return;
    ensureTacticalLayers(this.map, this.isDarkUi);
    this.syncEntities();
    this.syncDraftOnly();
  };

  private readonly handleStyleImageMissing = (e: { id: string }): void => {
    if (this.destroyed || !e.id.startsWith('hatch:')) return;
    const color = e.id.slice('hatch:'.length);
    this.imageCache.resolveHatchPattern(color);
  };

  private shouldCancelDragOnStoreChange(next: StratMapState, prev: StratMapState): boolean {
    if (!this.dragSession) return false;
    const mutatedBeforeMove = next.doc !== prev.doc && !this.dragSession.moved;
    const historyShifted = next.past !== prev.past && next.future !== prev.future;
    return mutatedBeforeMove || historyShifted;
  }

  private syncActiveToolInteraction(activeTool: StratMapState['activeTool']): void {
    const isDrawingShape =
      activeTool === 'arrow' || activeTool === 'frontline' || activeTool === 'zone';
    if (isDrawingShape) this.map.doubleClickZoom.disable();
    else this.map.doubleClickZoom.enable();
    this.map.getCanvas().style.cursor = activeTool === 'select' ? '' : 'crosshair';
  }

  private handleStoreChange(next: StratMapState, prev: StratMapState): void {
    if (this.destroyed) return;

    if (this.shouldCancelDragOnStoreChange(next, prev)) {
      this.cancelDragSession();
    }

    if (next.cameraSyncNonce !== this.lastCameraSyncNonce) {
      this.lastCameraSyncNonce = next.cameraSyncNonce;
      this.map.jumpTo({
        center: next.doc.camera.center,
        zoom: next.doc.camera.zoom,
        bearing: next.doc.camera.bearing,
        pitch: next.doc.camera.pitch,
      });
    }

    if (next.fitBoundsNonce !== this.lastFitBoundsNonce) {
      this.lastFitBoundsNonce = next.fitBoundsNonce;
      this.fitToAllEntities();
    }

    if (next.activeTool !== prev.activeTool) {
      this.syncActiveToolInteraction(next.activeTool);
    }

    if (next.doc.mapConfig.basemapId !== this.currentBasemap) {
      this.currentBasemap = next.doc.mapConfig.basemapId;
      this.reloadBasemapStyle();
      return;
    }

    const visibilityChanged =
      next.doc.mapConfig.showModernRoads !== prev.doc.mapConfig.showModernRoads ||
      next.doc.mapConfig.showModernLabels !== prev.doc.mapConfig.showModernLabels ||
      next.doc.mapConfig.eraId !== prev.doc.mapConfig.eraId;

    if (this.styleReady && visibilityChanged) {
      applyStrategicLayerVisibility(this.map, {
        basemapId: next.doc.mapConfig.basemapId,
        eraId: next.doc.mapConfig.eraId,
        showModernRoads: next.doc.mapConfig.showModernRoads,
        showModernLabels: next.doc.mapConfig.showModernLabels,
        isDarkUi: this.isDarkUi,
      });
    }

    // Fast path: only rebuild draft preview when cursor/draft moves, avoiding full entity re-sync
    const entitiesChanged =
      next.doc !== prev.doc || next.selectedEntityId !== prev.selectedEntityId;
    const draftChanged =
      next.draftPoints !== prev.draftPoints ||
      next.cursorPoint !== prev.cursorPoint ||
      next.activeTool !== prev.activeTool ||
      next.activeFactionId !== prev.activeFactionId ||
      next.toolPresets !== prev.toolPresets;

    if (entitiesChanged) this.syncEntities();
    if (draftChanged || entitiesChanged) this.syncDraftOnly();
  }

  private setSourceData(id: string, data: FeatureCollection): void {
    const src = this.map.getSource<GeoJSONSource>(id);
    if (src) src.setData(data);
  }

  private syncEntities(): void {
    if (!this.styleReady || this.destroyed) return;
    const { doc, selectedEntityId } = stratMapStore.getState();

    const bundle = buildEntityFeatureCollections(doc, selectedEntityId, {
      resolveUnitIcon: (spec) => this.imageCache.resolveUnitIcon(spec),
      resolveHatchPattern: (color) => this.imageCache.resolveHatchPattern(color),
    });

    this.setSourceData(SOURCE_IDS.zonesSolid, bundle.zonesSolid);
    this.setSourceData(SOURCE_IDS.zonesHatched, bundle.zonesHatched);
    this.setSourceData(SOURCE_IDS.zonesOutline, bundle.zonesOutline);
    this.setSourceData(SOURCE_IDS.frontlineRibbons, bundle.frontlineRibbons);
    this.setSourceData(SOURCE_IDS.frontlines, bundle.frontlines);
    this.setSourceData(SOURCE_IDS.frontlineTicks, bundle.frontlineTicks);
    this.setSourceData(SOURCE_IDS.arrowsShaft, bundle.arrowShafts);
    this.setSourceData(SOURCE_IDS.arrowsPoly, bundle.arrowPolys);
    this.setSourceData(SOURCE_IDS.units, bundle.units);
    this.setSourceData(SOURCE_IDS.labels, bundle.labels);
    this.setSourceData(SOURCE_IDS.handles, bundle.handles);

    this.imageCache.pruneUnused(bundle.usedImageKeys);
  }

  private syncDraftOnly(): void {
    if (!this.styleReady || this.destroyed) return;
    const state = stratMapStore.getState();
    const faction =
      state.doc.factions.find((f) => f.id === state.activeFactionId) ?? state.doc.factions[0];
    const draft = buildDraftFeatureCollections(
      state.activeTool,
      state.draftPoints,
      state.cursorPoint,
      state.toolPresets,
      faction?.color ?? '#2563eb'
    );
    this.setSourceData(SOURCE_IDS.draftPoly, draft.draftPolys);
    this.setSourceData(SOURCE_IDS.draftLine, draft.draftLines);
    this.setSourceData(SOURCE_IDS.draftPts, draft.draftPts);
  }

  private queryHit(point: maplibregl.Point): maplibregl.MapGeoJSONFeature | null {
    const existingLayers = INTERACTIVE_LAYERS.filter((id) => Boolean(this.map.getLayer(id)));
    if (existingLayers.length === 0) return null;
    const bbox: [maplibregl.PointLike, maplibregl.PointLike] = [
      [point.x - 6, point.y - 6],
      [point.x + 6, point.y + 6],
    ];
    const hits = this.map.queryRenderedFeatures(bbox, { layers: existingLayers });
    return hits[0] ?? null;
  }

  private readonly handleMapClick = (e: MapMouseEvent): void => {
    if (this.dragSession) return;
    if (this.didDrag) {
      this.didDrag = false;
      return;
    }

    const state = stratMapStore.getState();
    const lngLat: LngLat = [e.lngLat.lng, e.lngLat.lat];

    if (state.activeTool === 'select') {
      const hit = this.queryHit(e.point);
      const entityId = hit?.properties?.entityId as string | undefined;
      state.selectEntity(entityId ?? null);
      return;
    }

    if (state.activeTool === 'unit') {
      const preset = state.toolPresets.unit;
      const entity: UnitEntity = {
        id: createId('unit'),
        kind: 'unit',
        factionId: state.activeFactionId,
        label: preset.label,
        visible: true,
        createdAt: Date.now(),
        position: lngLat,
        symbolSystem: preset.symbolSystem,
        unitType: preset.unitType,
        echelon: preset.echelon,
        scale: preset.scale,
        rotation: 0,
      };
      state.addEntity(entity, false);
      state.announce('Placed unit on map');
      return;
    }

    if (state.activeTool === 'text') {
      const preset = state.toolPresets.text;
      const entity: TextEntity = {
        id: createId('text'),
        kind: 'text',
        factionId: state.activeFactionId,
        label: 'Operation Label',
        visible: true,
        createdAt: Date.now(),
        position: lngLat,
        fontSize: preset.fontSize,
        bold: preset.bold,
        halo: preset.halo,
      };
      state.completeDraftEntity(entity, 'Placed text label');
      return;
    }

    const last = state.draftPoints.at(-1);
    if (last) {
      const lastPx = this.map.project(last);
      if (Math.hypot(lastPx.x - e.point.x, lastPx.y - e.point.y) < 5) {
        return;
      }
    }
    state.addDraftPoint(lngLat);
  };

  private readonly handleMapDblClick = (e: MapMouseEvent): void => {
    const { activeTool } = stratMapStore.getState();
    if (activeTool === 'arrow' || activeTool === 'frontline' || activeTool === 'zone') {
      e.preventDefault();
      this.finishActiveDraft();
    }
  };

  private tryBeginDrag(
    point: maplibregl.Point,
    lngLat: LngLat,
    preventDefault: () => void
  ): void {
    const state = stratMapStore.getState();
    if (state.activeTool !== 'select') return;

    const hit = this.queryHit(point);
    const entityId = hit?.properties?.entityId as string | undefined;
    if (!hit || !entityId) return;

    const entity = getEntityById(getActivePhase(state.doc), entityId);
    if (!entity) return;

    const startScreen = { x: point.x, y: point.y };

    if (hit.layer.id === LAYER_IDS.handles) {
      const vertexIndex = Number(hit.properties?.vertexIndex);
      if (Number.isInteger(vertexIndex)) {
        preventDefault();
        this.map.dragPan.disable();
        this.dragSession = { kind: 'vertex', entityId, vertexIndex, startScreen, moved: false };
        this.map.getCanvas().style.cursor = 'grabbing';
        return;
      }
    }

    if (
      (hit.layer.id === LAYER_IDS.units && entity.kind === 'unit') ||
      (hit.layer.id === LAYER_IDS.labels && entity.kind === 'text')
    ) {
      preventDefault();
      state.selectEntity(entityId);
      this.map.dragPan.disable();
      this.dragSession = { kind: 'entity-point', entityId, startScreen, moved: false };
      this.map.getCanvas().style.cursor = 'grabbing';
      return;
    }

    if (
      entityId === state.selectedEntityId &&
      (entity.kind === 'arrow' || entity.kind === 'frontline' || entity.kind === 'zone')
    ) {
      preventDefault();
      this.map.dragPan.disable();
      this.dragSession = {
        kind: 'entity-shape',
        entityId,
        startScreen,
        startLngLat: lngLat,
        initialPoints: entity.points.map(([x, y]) => [x, y]),
        moved: false,
      };
      this.map.getCanvas().style.cursor = 'grabbing';
    }
  }

  private applyDragMove(point: maplibregl.Point, lngLat: LngLat): void {
    const session = this.dragSession;
    if (!session) return;

    if (!session.moved) {
      const deltaPx = Math.hypot(
        point.x - session.startScreen.x,
        point.y - session.startScreen.y
      );
      if (deltaPx < DRAG_THRESHOLD_PX) return;
      // Record ONE undo snapshot only after pointer exceeds the drag dead-zone
      session.moved = true;
      this.didDrag = true;
      stratMapStore.getState().beginDragHistory();
    }

    const state = stratMapStore.getState();
    const ent = getEntityById(getActivePhase(state.doc), session.entityId);
    if (!ent) {
      this.cancelDragSession();
      return;
    }

    if (session.kind === 'entity-point' && (ent.kind === 'unit' || ent.kind === 'text')) {
      state.updateEntity(ent.id, { position: lngLat }, false);
      return;
    }

    if (
      session.kind === 'vertex' &&
      (ent.kind === 'arrow' || ent.kind === 'frontline' || ent.kind === 'zone')
    ) {
      if (session.vertexIndex < 0 || session.vertexIndex >= ent.points.length) {
        this.cancelDragSession();
        return;
      }
      const nextPts: LngLat[] = ent.points.map(([x, y]) => [x, y]);
      nextPts[session.vertexIndex] = lngLat;
      state.updateEntity(ent.id, { points: nextPts }, false);
      return;
    }

    if (
      session.kind === 'entity-shape' &&
      (ent.kind === 'arrow' || ent.kind === 'frontline' || ent.kind === 'zone')
    ) {
      const dLng = lngLat[0] - session.startLngLat[0];
      const rawDLat = lngLat[1] - session.startLngLat[1];
      // Rigid clamp keeps shape geometry intact near polar boundaries
      const minLat = Math.min(...session.initialPoints.map((p) => p[1]));
      const maxLat = Math.max(...session.initialPoints.map((p) => p[1]));
      const clampedDLat = Math.max(-84 - minLat, Math.min(84 - maxLat, rawDLat));

      const shifted: LngLat[] = session.initialPoints.map(([x, y]) => [
        x + dLng,
        y + clampedDLat,
      ]);
      state.updateEntity(ent.id, { points: shifted }, false);
    }
  }

  private readonly handleMouseDown = (e: MapMouseEvent): void => {
    if (e.originalEvent.button !== 0) return;
    this.tryBeginDrag(e.point, [e.lngLat.lng, e.lngLat.lat], () => e.preventDefault());
  };

  private readonly handleTouchStart = (e: MapTouchEvent): void => {
    if (e.points.length !== 1) return;
    this.tryBeginDrag(e.point, [e.lngLat.lng, e.lngLat.lat], () => e.preventDefault());
  };

  private readonly handleTouchMove = (e: MapTouchEvent): void => {
    if (!this.dragSession || e.points.length !== 1) return;
    e.preventDefault();
    this.applyDragMove(e.point, [e.lngLat.lng, e.lngLat.lat]);
  };

  private readonly handleMouseMove = (e: MapMouseEvent): void => {
    if (this.dragSession) {
      this.applyDragMove(e.point, [e.lngLat.lng, e.lngLat.lat]);
      return;
    }

    const state = stratMapStore.getState();
    const isDrawingShape =
      state.activeTool === 'arrow' ||
      state.activeTool === 'frontline' ||
      state.activeTool === 'zone';

    if (state.draftPoints.length > 0 && isDrawingShape) {
      state.setCursorPoint([e.lngLat.lng, e.lngLat.lat]);
      return;
    }

    if (state.activeTool === 'select') {
      this.scheduleHoverCursorUpdate(e.point);
    }
  };

  private scheduleHoverCursorUpdate(point: maplibregl.Point): void {
    this.pendingHoverPoint = point;
    if (this.hoverRafId !== null) return;
    this.hoverRafId = requestAnimationFrame(() => {
      this.hoverRafId = null;
      if (this.destroyed || this.dragSession || !this.pendingHoverPoint) return;
      const hit = this.queryHit(this.pendingHoverPoint);
      let cursor = '';
      if (hit) {
        cursor = hit.layer.id === LAYER_IDS.handles ? 'grab' : 'pointer';
      }
      this.map.getCanvas().style.cursor = cursor;
    });
  }

  private readonly handlePointerEnd = (): void => {
    if (!this.dragSession) return;
    this.dragSession = null;
    this.map.dragPan.enable();
    this.map.getCanvas().style.cursor = '';
  };

  private readonly cancelDragSession = (): void => {
    if (!this.dragSession) return;
    this.dragSession = null;
    this.didDrag = false;
    this.map.dragPan.enable();
    this.map.getCanvas().style.cursor = '';
  };

  private readonly handleMoveEnd = (): void => {
    if (this.cameraSaveTimer) clearTimeout(this.cameraSaveTimer);
    this.cameraSaveTimer = setTimeout(() => {
      if (this.destroyed) return;
      const center = this.map.getCenter();
      stratMapStore.getState().setCamera({
        center: [center.lng, center.lat],
        zoom: this.map.getZoom(),
        bearing: this.map.getBearing(),
        pitch: this.map.getPitch(),
      });
    }, 350);
  };
}
