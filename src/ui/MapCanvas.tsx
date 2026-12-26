import { useEffect, useRef } from 'react';
import { MapController } from '../core/mapController';

interface MapCanvasProps {
  onControllerReady: (controller: MapController | null) => void;
}

export function MapCanvas({ onControllerReady }: Readonly<MapCanvasProps>) {
  const containerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const controller = new MapController(el);
    onControllerReady(controller);

    return () => {
      onControllerReady(null);
      controller.destroy();
    };
  }, [onControllerReady]);

  return (
    <section
      id="stratmap-canvas"
      ref={containerRef}
      aria-label="Interactive battle map canvas"
      className="fixed inset-0 h-full w-full"
    />
  );
}
