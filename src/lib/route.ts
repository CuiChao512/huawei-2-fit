export interface GeoPoint {
  lat: number;
  lon: number;
}

export interface XYPoint {
  x: number;
  y: number;
}

/**
 * Projects a geographic path into a fitted SVG box. Longitude is scaled by the
 * cosine of the mean latitude so the track keeps its real-world proportions.
 */
export function projectRoute(
  points: GeoPoint[],
  width = 360,
  height = 260,
  padding = 22,
): XYPoint[] {
  if (points.length === 0) return [];
  const meanLatitude =
    points.reduce((sum, point) => sum + point.lat, 0) / points.length;
  const longitudeScale = Math.max(0.2, Math.cos((meanLatitude * Math.PI) / 180));

  let previousLongitude = points[0].lon;
  const projectedSource = points.map((point) => {
    let longitude = point.lon;
    while (longitude - previousLongitude > 180) longitude -= 360;
    while (longitude - previousLongitude < -180) longitude += 360;
    previousLongitude = longitude;
    return { x: longitude * longitudeScale, y: point.lat };
  });

  const xs = projectedSource.map((point) => point.x);
  const ys = projectedSource.map((point) => point.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const dx = maxX - minX;
  const dy = maxY - minY;
  const availableWidth = Math.max(1, width - padding * 2);
  const availableHeight = Math.max(1, height - padding * 2);

  if (dx < 1e-10 && dy < 1e-10) {
    return projectedSource.map(() => ({ x: width / 2, y: height / 2 }));
  }

  const scale = Math.min(
    dx > 1e-10 ? availableWidth / dx : Number.POSITIVE_INFINITY,
    dy > 1e-10 ? availableHeight / dy : Number.POSITIVE_INFINITY,
  );
  const drawnWidth = dx * scale;
  const drawnHeight = dy * scale;
  const offsetX = (width - drawnWidth) / 2;
  const offsetY = (height - drawnHeight) / 2;

  return projectedSource.map((point) => ({
    x: offsetX + (point.x - minX) * scale,
    y: height - offsetY - (point.y - minY) * scale,
  }));
}

function squaredDistanceToSegment(
  point: XYPoint,
  start: XYPoint,
  end: XYPoint,
): number {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  if (dx === 0 && dy === 0) {
    return (point.x - start.x) ** 2 + (point.y - start.y) ** 2;
  }
  const t = Math.max(
    0,
    Math.min(
      1,
      ((point.x - start.x) * dx + (point.y - start.y) * dy) / (dx * dx + dy * dy),
    ),
  );
  const projectedX = start.x + t * dx;
  const projectedY = start.y + t * dy;
  return (point.x - projectedX) ** 2 + (point.y - projectedY) ** 2;
}

/** Ramer-Douglas-Peucker simplification, implemented iteratively. */
export function simplifyPolyline(points: XYPoint[], tolerance: number): XYPoint[] {
  if (points.length <= 2 || tolerance <= 0) return points.slice();
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const stack: Array<[number, number]> = [[0, points.length - 1]];
  const threshold = tolerance * tolerance;

  while (stack.length > 0) {
    const [first, last] = stack.pop()!;
    let farthest = -1;
    let farthestDistance = threshold;
    for (let i = first + 1; i < last; i += 1) {
      const distance = squaredDistanceToSegment(
        points[i],
        points[first],
        points[last],
      );
      if (distance > farthestDistance) {
        farthest = i;
        farthestDistance = distance;
      }
    }
    if (farthest !== -1) {
      keep[farthest] = 1;
      stack.push([first, farthest], [farthest, last]);
    }
  }

  return points.filter((_, index) => keep[index] === 1);
}

export function routeToPath(points: XYPoint[], digits = 1): string {
  if (points.length === 0) return "";
  const round = (value: number) => Number(value.toFixed(digits));
  return points
    .map(
      (point, index) =>
        `${index === 0 ? "M" : "L"}${round(point.x)} ${round(point.y)}`,
    )
    .join(" ");
}
