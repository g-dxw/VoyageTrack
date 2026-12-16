import { PUBLIC_MAP_MAX_POLYLINES } from "$app/env/public";

export const MAP_MAX_POLYLINES = Number(PUBLIC_MAP_MAX_POLYLINES || 100);

export const DEFAULT_MAP_CENTER: [number, number] = [104.1954, 35.8617];
export const DEFAULT_MAP_ZOOM = 4;
