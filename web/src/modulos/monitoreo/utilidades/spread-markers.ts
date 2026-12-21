/**
 * Separación visual de marcadores (patrón «spiderfy»): los vehículos con posiciones
 * casi iguales se dibujan alrededor de su centro para que no se tapen. Solo cambia
 * dónde se dibujan; sus coordenadas reales no se tocan.
 */

export interface LngLat { lng: number; lat: number }
/** Posición dibujada y tamaño del grupo al que pertenece. */
/** `group`: cuántos se separaron juntos; `leader`: id que identifica a ese grupo. */
export interface SpreadPosition extends LngLat { group: number; leader: string }
interface Pixel { x: number; y: number }

const TILE = 256;

/** Proyección Web Mercator a píxeles del mundo en un zoom dado. */
export function project({ lng, lat }: LngLat, zoom: number): Pixel {
  const scale = TILE * 2 ** zoom;
  const sin = Math.min(Math.max(Math.sin((lat * Math.PI) / 180), -0.9999), 0.9999);
  return {
    x: ((lng + 180) / 360) * scale,
    y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * scale,
  };
}

export function unproject({ x, y }: Pixel, zoom: number): LngLat {
  const scale = TILE * 2 ** zoom;
  const n = Math.PI - (2 * Math.PI * y) / scale;
  return { lng: (x / scale) * 360 - 180, lat: (180 / Math.PI) * Math.atan(Math.sinh(n)) };
}

/** Posiciones (en píxeles, relativas al centro) para n marcadores: círculo si son pocos, espiral si son muchos. */
export function spreadOffsets(count: number, spacing = 30): Pixel[] {
  if (count <= 1) return [{ x: 0, y: 0 }];
  if (count <= 8) {
    const radius = Math.max(spacing, (count * spacing) / (2 * Math.PI));
    return Array.from({ length: count }, (_, index) => {
      const angle = (2 * Math.PI * index) / count - Math.PI / 2;
      return { x: radius * Math.cos(angle), y: radius * Math.sin(angle) };
    });
  }
  // Espiral de Arquímedes con separación casi constante entre vecinos
  const offsets: Pixel[] = [];
  let angle = 0;
  for (let index = 0; index < count; index += 1) {
    const radius = spacing * 0.9 + (spacing / (2 * Math.PI)) * angle;
    offsets.push({ x: radius * Math.cos(angle), y: radius * Math.sin(angle) });
    angle += spacing / radius;
  }
  return offsets;
}

export interface NearbyGroup<T> { ids: T[]; center: LngLat }

/** Agrupa los puntos que en pantalla quedan a menos de `minPx` píxeles (vecinos de vecinos incluidos). */
export function groupNearby<T>(
  points: Array<{ id: T; position: LngLat }>,
  zoom: number,
  minPx: number,
): Array<NearbyGroup<T>> {
  const projected = points.map((point) => ({ id: point.id, px: project(point.position, zoom) }));
  const seen = new Set<number>();
  const groups: Array<NearbyGroup<T>> = [];
  projected.forEach((_, start) => {
    if (seen.has(start)) return;
    const group = [projected[start]];
    seen.add(start);
    for (let cursor = 0; cursor < group.length; cursor += 1) {
      projected.forEach((candidate, index) => {
        if (seen.has(index)) return;
        if (Math.hypot(candidate.px.x - group[cursor].px.x, candidate.px.y - group[cursor].px.y) < minPx) {
          seen.add(index);
          group.push(candidate);
        }
      });
    }
    const center = {
      x: group.reduce((sum, item) => sum + item.px.x, 0) / group.length,
      y: group.reduce((sum, item) => sum + item.px.y, 0) / group.length,
    };
    groups.push({ ids: group.map((item) => item.id), center: unproject(center, zoom) });
  });
  return groups;
}

/**
 * Agrupa los puntos que quedan a menos de `minPx` píxeles entre sí y los reparte
 * alrededor del centro del grupo. Devuelve solo los que se movieron.
 */
export function spreadOverlapping<T extends string>(
  points: Array<{ id: T; position: LngLat }>,
  zoom: number,
  minPx = 26,
  spacing = 30,
): Map<T, SpreadPosition> {
  const projected = points.map((point) => ({ id: point.id, px: project(point.position, zoom) }));
  const groups: Array<typeof projected> = [];
  const seen = new Set<number>();
  projected.forEach((_, start) => {
    if (seen.has(start)) return;
    const group = [projected[start]];
    seen.add(start);
    // Vecinos de vecinos: un grupo continuo se separa como uno solo
    for (let cursor = 0; cursor < group.length; cursor += 1) {
      projected.forEach((candidate, index) => {
        if (seen.has(index)) return;
        if (Math.hypot(candidate.px.x - group[cursor].px.x, candidate.px.y - group[cursor].px.y) < minPx) {
          seen.add(index);
          group.push(candidate);
        }
      });
    }
    if (group.length > 1) groups.push(group);
  });

  const result = new Map<T, SpreadPosition>();
  for (const group of groups) {
    const center = {
      x: group.reduce((sum, item) => sum + item.px.x, 0) / group.length,
      y: group.reduce((sum, item) => sum + item.px.y, 0) / group.length,
    };
    // Orden estable (por id) para que un camión no salte de lugar en cada actualización
    const ordered = [...group].sort((a, b) => a.id.localeCompare(b.id));
    spreadOffsets(ordered.length, spacing).forEach((offset, index) => {
      result.set(ordered[index].id, {
        ...unproject({ x: center.x + offset.x, y: center.y + offset.y }, zoom), group: ordered.length, leader: ordered[0].id,
      });
    });
  }
  return result;
}
