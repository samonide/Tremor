const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

export interface SpherePoint {
  x: number; // [-1..1] right positive
  y: number; // [-1..1] north positive
  z: number; // [-1..1] front hemisphere > 0
  visible: boolean;
}

export function wrapLon(lon: number): number {
  let l = ((lon + 180) % 360 + 360) % 360 - 180;
  if (l === -180 && lon > 0) l = 180;
  return l;
}

/**
 * Orthographic 3D sphere projection for (lon, lat) viewed from camera centered at (centerLon, centerLat).
 */
export function projectSphere(
  lonDeg: number,
  latDeg: number,
  centerLonDeg: number,
  centerLatDeg: number
): SpherePoint {
  const phi = latDeg * DEG_TO_RAD;
  const phi0 = centerLatDeg * DEG_TO_RAD;
  const dLambda = (lonDeg - centerLonDeg) * DEG_TO_RAD;

  const sinPhi = Math.sin(phi);
  const cosPhi = Math.cos(phi);
  const sinPhi0 = Math.sin(phi0);
  const cosPhi0 = Math.cos(phi0);
  const cosDL = Math.cos(dLambda);
  const sinDL = Math.sin(dLambda);

  const z = sinPhi0 * sinPhi + cosPhi0 * cosPhi * cosDL;
  const x = cosPhi * sinDL;
  const y = cosPhi0 * sinPhi - sinPhi0 * cosPhi * cosDL;

  return {
    x,
    y,
    z,
    visible: z >= -0.005,
  };
}

/**
 * Inverse orthographic 3D sphere unprojection from normalized disk coordinates (nx, ny)
 * where nx = (screenX - cx) / radius and ny = (cy - screenY) / radius.
 * Returns null if cursor is outside the globe limb.
 */
export function unprojectSphere(
  nx: number,
  ny: number,
  centerLonDeg: number,
  centerLatDeg: number
): { lon: number; lat: number } | null {
  const rho = Math.hypot(nx, ny);
  if (rho > 1) return null;
  if (rho < 1e-8) {
    return { lon: wrapLon(centerLonDeg), lat: centerLatDeg };
  }

  const c = Math.asin(Math.min(1, rho));
  const sinC = Math.sin(c);
  const cosC = Math.cos(c);
  const phi0 = centerLatDeg * DEG_TO_RAD;
  const lambda0 = centerLonDeg * DEG_TO_RAD;
  const sinPhi0 = Math.sin(phi0);
  const cosPhi0 = Math.cos(phi0);

  const sinPhi = Math.max(-1, Math.min(1, cosC * sinPhi0 + (ny * sinC * cosPhi0) / rho));
  const phi = Math.asin(sinPhi);
  const lambda =
    lambda0 +
    Math.atan2(nx * sinC, rho * cosPhi0 * cosC - ny * sinPhi0 * sinC);

  return {
    lon: wrapLon(lambda * RAD_TO_DEG),
    lat: phi * RAD_TO_DEG,
  };
}

/**
 * Computes true geodesic great-circle ring points around (lonDeg, latDeg) at angular radius deltaRad
 * so 3D earthquake shockwaves naturally bend along the Earth's curvature.
 */
export function computeGreatCircleRing(
  lonDeg: number,
  latDeg: number,
  deltaRad: number,
  segments = 24
): Array<[number, number]> {
  const phi1 = latDeg * DEG_TO_RAD;
  const lam1 = lonDeg * DEG_TO_RAD;
  const sinPhi1 = Math.sin(phi1);
  const cosPhi1 = Math.cos(phi1);
  const sinD = Math.sin(deltaRad);
  const cosD = Math.cos(deltaRad);

  const pts: Array<[number, number]> = [];
  for (let i = 0; i <= segments; i++) {
    const bearing = (i / segments) * Math.PI * 2;
    const sinPhi2 = Math.max(
      -1,
      Math.min(1, sinPhi1 * cosD + cosPhi1 * sinD * Math.cos(bearing))
    );
    const phi2 = Math.asin(sinPhi2);
    const lam2 =
      lam1 +
      Math.atan2(
        Math.sin(bearing) * sinD * cosPhi1,
        cosD - sinPhi1 * sinPhi2
      );
    pts.push([wrapLon(lam2 * RAD_TO_DEG), phi2 * RAD_TO_DEG]);
  }
  return pts;
}

/**
 * Shortest angular delta in degrees between two longitudes [-180, 180].
 */
export function shortestLonDelta(fromLon: number, toLon: number): number {
  let d = ((toLon - fromLon + 540) % 360) - 180;
  if (d < -180) d += 360;
  return d;
}

/**
 * Computes the real-time subsolar (lon, lat) point from UTC milliseconds for authentic Earth day/night lighting.
 */
export function computeSubsolarPoint(utcMs: number = Date.now()): { lon: number; lat: number } {
  const date = new Date(utcMs);
  const startOfYear = Date.UTC(date.getUTCFullYear(), 0, 1);
  const dayOfYear = (utcMs - startOfYear) / 86_400_000;
  const decl = -23.44 * Math.cos(((2 * Math.PI) / 365.25) * (dayOfYear + 10));
  const utcHours =
    date.getUTCHours() +
    date.getUTCMinutes() / 60 +
    date.getUTCSeconds() / 3600;
  const sunLon = wrapLon((12 - utcHours) * 15);
  return { lon: sunLon, lat: decl };
}
