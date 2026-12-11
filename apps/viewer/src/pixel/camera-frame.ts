export type PixelSize = { width: number; height: number };

export type PixelRect = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type FrameCameraInput = {
  mapPixels: PixelSize;
  viewportPixels: PixelSize;
  themeScale: number;
  actorBounds: PixelRect;
  tileSize: number;
};

export type CameraFrameMode = "whole-map" | "actors";

export type FrameCameraResult = {
  mode: CameraFrameMode;
  scale: number;
  bounds: PixelRect;
};

function mapFitsViewport(
  mapPixels: PixelSize,
  viewportPixels: PixelSize,
  scale: number,
): boolean {
  return (
    mapPixels.width * scale <= viewportPixels.width &&
    mapPixels.height * scale <= viewportPixels.height
  );
}

function wholeMapBounds(mapPixels: PixelSize): PixelRect {
  return { x: 0, y: 0, width: mapPixels.width, height: mapPixels.height };
}

function actorFrameBounds(actorBounds: PixelRect, tileSize: number): PixelRect {
  return {
    x: actorBounds.x - tileSize,
    y: actorBounds.y - tileSize,
    width: actorBounds.width + 2 * tileSize,
    height: actorBounds.height + 2 * tileSize,
  };
}

export function frameCamera({
  mapPixels,
  viewportPixels,
  themeScale,
  actorBounds,
  tileSize,
}: FrameCameraInput): FrameCameraResult {
  const maxScale = Math.max(1, Math.floor(themeScale));

  for (let scale = maxScale; scale >= 1; scale -= 1) {
    if (mapFitsViewport(mapPixels, viewportPixels, scale)) {
      return {
        mode: "whole-map",
        scale,
        bounds: wholeMapBounds(mapPixels),
      };
    }
  }

  return {
    mode: "actors",
    scale: 1,
    bounds: actorFrameBounds(actorBounds, tileSize),
  };
}
