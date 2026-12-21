import { describe, expect, it } from "vitest";

import { projectRoute, routeToPath, simplifyPolyline } from "./route";

describe("route geometry", () => {
  it("fits a route inside the SVG box and keeps the aspect ratio", () => {
    const points = [
      { lat: 31.23, lon: 121.47 },
      { lat: 31.24, lon: 121.49 },
      { lat: 31.235, lon: 121.5 },
    ];
    const projected = projectRoute(points, 360, 260, 20);
    expect(projected).toHaveLength(points.length);
    for (const point of projected) {
      expect(point.x).toBeGreaterThanOrEqual(19.99);
      expect(point.x).toBeLessThanOrEqual(340.01);
      expect(point.y).toBeGreaterThanOrEqual(19.99);
      expect(point.y).toBeLessThanOrEqual(240.01);
    }
    const top = projected[1];
    const bottom = projected[0];
    expect(top.y).toBeLessThan(bottom.y);
  });

  it("handles a stationary route without dividing by zero", () => {
    const projected = projectRoute(
      [
        { lat: 31.23, lon: 121.47 },
        { lat: 31.23, lon: 121.47 },
      ],
      360,
      260,
    );
    expect(projected[0]).toEqual({ x: 180, y: 130 });
    expect(projected[1]).toEqual({ x: 180, y: 130 });
  });

  it("keeps endpoints and removes collinear points", () => {
    const points = Array.from({ length: 21 }, (_, index) => ({
      x: index * 10,
      y: 20,
    }));
    const simplified = simplifyPolyline(points, 0.5);
    expect(simplified).toHaveLength(2);
    expect(simplified[0]).toEqual(points[0]);
    expect(simplified[1]).toEqual(points[points.length - 1]);
    expect(routeToPath(simplified)).toBe("M0 20 L200 20");
  });

  it("keeps a meaningful detour when simplifying", () => {
    const simplified = simplifyPolyline(
      [
        { x: 0, y: 0 },
        { x: 5, y: 10 },
        { x: 10, y: 0 },
      ],
      0.5,
    );
    expect(simplified).toEqual([
      { x: 0, y: 0 },
      { x: 5, y: 10 },
      { x: 10, y: 0 },
    ]);
  });
});
