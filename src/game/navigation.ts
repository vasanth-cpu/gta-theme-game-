import type { RoutePoint } from './types';
import { CITY_ROADS } from './world';

interface GraphNode {
  x: number;
  z: number;
  neighbors: { idx: number; dist: number }[];
}

export interface GpsResult {
  points: RoutePoint[];
  totalDistance: number;
  instruction: string;
}

const EPS = 0.01;

// Build road intersection graph once from CITY_ROADS
const NS_ROADS = CITY_ROADS.filter((r) => r.axis === 'z');
const EW_ROADS = CITY_ROADS.filter((r) => r.axis === 'x');

const BASE_NODES: { x: number; z: number }[] = [];
for (const ns of NS_ROADS) {
  for (const ew of EW_ROADS) {
    const ix = ns.coord;
    const iz = ew.coord;
    if (iz >= ns.min - EPS && iz <= ns.max + EPS && ix >= ew.min - EPS && ix <= ew.max + EPS) {
      BASE_NODES.push({ x: ix, z: iz });
    }
  }
}

function buildStaticAdj(): GraphNode[] {
  const nodes: GraphNode[] = BASE_NODES.map((n) => ({ x: n.x, z: n.z, neighbors: [] }));
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      const a = nodes[i];
      const b = nodes[j];
      if (Math.abs(a.x - b.x) < EPS) {
        const road = NS_ROADS.find((r) => Math.abs(r.coord - a.x) < EPS);
        if (
          road &&
          Math.min(a.z, b.z) >= road.min - EPS &&
          Math.max(a.z, b.z) <= road.max + EPS
        ) {
          const minZ = Math.min(a.z, b.z);
          const maxZ = Math.max(a.z, b.z);
          const blockedByBetween = nodes.some(
            (m, k) =>
              k !== i &&
              k !== j &&
              Math.abs(m.x - a.x) < EPS &&
              m.z > minZ + EPS &&
              m.z < maxZ - EPS
          );
          if (!blockedByBetween) {
            const d = Math.abs(a.z - b.z);
            a.neighbors.push({ idx: j, dist: d });
            b.neighbors.push({ idx: i, dist: d });
          }
        }
      } else if (Math.abs(a.z - b.z) < EPS) {
        const road = EW_ROADS.find((r) => Math.abs(r.coord - a.z) < EPS);
        if (
          road &&
          Math.min(a.x, b.x) >= road.min - EPS &&
          Math.max(a.x, b.x) <= road.max + EPS
        ) {
          const minX = Math.min(a.x, b.x);
          const maxX = Math.max(a.x, b.x);
          const blockedByBetween = nodes.some(
            (m, k) =>
              k !== i &&
              k !== j &&
              Math.abs(m.z - a.z) < EPS &&
              m.x > minX + EPS &&
              m.x < maxX - EPS
          );
          if (!blockedByBetween) {
            const d = Math.abs(a.x - b.x);
            a.neighbors.push({ idx: j, dist: d });
            b.neighbors.push({ idx: i, dist: d });
          }
        }
      }
    }
  }
  return nodes;
}

const STATIC_NODES = buildStaticAdj();

function snapToRoadNetwork(wx: number, wz: number): {
  rx: number;
  rz: number;
  axis: 'x' | 'z';
  coord: number;
} {
  let bestDist = Infinity;
  let bestX = -64;
  let bestZ = 0;
  let bestAxis: 'x' | 'z' = 'z';
  let bestCoord = -64;

  for (const r of CITY_ROADS) {
    let px: number;
    let pz: number;
    if (r.axis === 'z') {
      px = r.coord;
      pz = Math.max(r.min, Math.min(r.max, wz));
    } else {
      px = Math.max(r.min, Math.min(r.max, wx));
      pz = r.coord;
    }
    const d = Math.hypot(wx - px, wz - pz);
    if (d < bestDist) {
      bestDist = d;
      bestX = px;
      bestZ = pz;
      bestAxis = r.axis;
      bestCoord = r.coord;
    }
  }
  return { rx: bestX, rz: bestZ, axis: bestAxis, coord: bestCoord };
}

function attachTempNode(
  nodes: GraphNode[],
  snap: { rx: number; rz: number; axis: 'x' | 'z'; coord: number }
): number {
  const existing = nodes.findIndex(
    (n) => Math.hypot(n.x - snap.rx, n.z - snap.rz) < 0.8
  );
  if (existing >= 0) return existing;

  const newIdx = nodes.length;
  const newNode: GraphNode = { x: snap.rx, z: snap.rz, neighbors: [] };
  nodes.push(newNode);

  // Connect along the snapped road segment to the nearest existing nodes on either side
  if (snap.axis === 'z') {
    let belowIdx = -1;
    let belowDist = Infinity;
    let aboveIdx = -1;
    let aboveDist = Infinity;
    for (let i = 0; i < newIdx; i++) {
      const m = nodes[i];
      if (Math.abs(m.x - snap.coord) < EPS) {
        const diff = m.z - snap.rz;
        if (diff < -EPS && -diff < belowDist) {
          belowDist = -diff;
          belowIdx = i;
        } else if (diff > EPS && diff < aboveDist) {
          aboveDist = diff;
          aboveIdx = i;
        }
      }
    }
    if (belowIdx >= 0) {
      newNode.neighbors.push({ idx: belowIdx, dist: belowDist });
      nodes[belowIdx].neighbors.push({ idx: newIdx, dist: belowDist });
    }
    if (aboveIdx >= 0) {
      newNode.neighbors.push({ idx: aboveIdx, dist: aboveDist });
      nodes[aboveIdx].neighbors.push({ idx: newIdx, dist: aboveDist });
    }
  } else {
    let leftIdx = -1;
    let leftDist = Infinity;
    let rightIdx = -1;
    let rightDist = Infinity;
    for (let i = 0; i < newIdx; i++) {
      const m = nodes[i];
      if (Math.abs(m.z - snap.coord) < EPS) {
        const diff = m.x - snap.rx;
        if (diff < -EPS && -diff < leftDist) {
          leftDist = -diff;
          leftIdx = i;
        } else if (diff > EPS && diff < rightDist) {
          rightDist = diff;
          rightIdx = i;
        }
      }
    }
    if (leftIdx >= 0) {
      newNode.neighbors.push({ idx: leftIdx, dist: leftDist });
      nodes[leftIdx].neighbors.push({ idx: newIdx, dist: leftDist });
    }
    if (rightIdx >= 0) {
      newNode.neighbors.push({ idx: rightIdx, dist: rightDist });
      nodes[rightIdx].neighbors.push({ idx: newIdx, dist: rightDist });
    }
  }

  return newIdx;
}

function compassLabel(dx: number, dz: number): string {
  if (Math.abs(dx) >= Math.abs(dz)) {
    return dx > 0 ? 'East' : 'West';
  }
  return dz > 0 ? 'South' : 'North';
}

export function getStreetLabel(x: number, z: number): string {
  if (x < -74 && Math.abs(z - 36) < 8) return 'Marina Pier';
  if (x < -74) return 'Pacific Beach';
  const roads = [
    { name: 'Oceanfront Blvd', axis: 'z' as const, coord: -64 },
    { name: 'Downtown Ave', axis: 'z' as const, coord: -12 },
    { name: 'Sunset Strip', axis: 'z' as const, coord: 34 },
    { name: 'Hillside Ave', axis: 'z' as const, coord: 84 },
    { name: 'Vista Ridge Rd', axis: 'z' as const, coord: 142 },
    { name: 'Harbor Bridge Way', axis: 'x' as const, coord: -120 },
    { name: 'North Coast Pkwy', axis: 'x' as const, coord: -64 },
    { name: 'Central Ave', axis: 'x' as const, coord: 0 },
    { name: 'Parkside St', axis: 'x' as const, coord: 68 },
    { name: 'Tunnel Approach', axis: 'x' as const, coord: 146 },
    { name: 'Dockyard Rd', axis: 'x' as const, coord: 200 },
  ];
  let bestName = 'City Street';
  let bestD = Infinity;
  for (const r of roads) {
    const d = r.axis === 'z' ? Math.abs(x - r.coord) : Math.abs(z - r.coord);
    if (d < bestD) {
      bestD = d;
      bestName = r.name;
    }
  }
  return bestName;
}

export function computeGpsRoute(
  fromX: number,
  fromZ: number,
  toX: number,
  toZ: number
): GpsResult {
  const directDist = Math.hypot(toX - fromX, toZ - fromZ);
  if (directDist < 18) {
    const dir = compassLabel(toX - fromX, toZ - fromZ);
    return {
      points: [
        { x: fromX, z: fromZ },
        { x: toX, z: toZ },
      ],
      totalDistance: directDist,
      instruction: `Destination ${Math.round(directDist)}m ${dir}`,
    };
  }

  // Clone lightweight adjacency list so temporary entry/exit nodes stay isolated
  const nodes: GraphNode[] = STATIC_NODES.map((n) => ({
    x: n.x,
    z: n.z,
    neighbors: n.neighbors.slice(),
  }));

  // If player or target is west of the coast road (e.g. Marina Pier / Beach), anchor to Oceanfront Blvd
  const anchorFromX = fromX < -72 ? -64 : fromX;
  const anchorToX = toX < -72 ? -64 : toX;

  const snapStart = snapToRoadNetwork(anchorFromX, fromZ);
  const snapEnd = snapToRoadNetwork(anchorToX, toZ);

  const startIdx = attachTempNode(nodes, snapStart);
  const endIdx = attachTempNode(nodes, snapEnd);

  // Dijkstra
  const n = nodes.length;
  const dist = new Float64Array(n).fill(Infinity);
  const prev = new Int32Array(n).fill(-1);
  const visited = new Uint8Array(n);
  dist[startIdx] = 0;

  for (let step = 0; step < n; step++) {
    let u = -1;
    let best = Infinity;
    for (let i = 0; i < n; i++) {
      if (!visited[i] && dist[i] < best) {
        best = dist[i];
        u = i;
      }
    }
    if (u < 0 || u === endIdx) break;
    visited[u] = 1;
    for (const edge of nodes[u].neighbors) {
      const alt = dist[u] + edge.dist;
      if (alt < dist[edge.idx]) {
        dist[edge.idx] = alt;
        prev[edge.idx] = u;
      }
    }
  }

  const rawPoints: RoutePoint[] = [{ x: fromX, z: fromZ }];
  const roadChain: RoutePoint[] = [];
  let cur = endIdx;
  while (cur !== -1) {
    roadChain.push({ x: nodes[cur].x, z: nodes[cur].z });
    cur = prev[cur];
  }
  roadChain.reverse();

  // If both snaps sit on the exact same straight road segment, add direct segment
  if (
    roadChain.length <= 1 &&
    (Math.abs(snapStart.rx - snapEnd.rx) < EPS || Math.abs(snapStart.rz - snapEnd.rz) < EPS)
  ) {
    rawPoints.push({ x: snapStart.rx, z: snapStart.rz }, { x: snapEnd.rx, z: snapEnd.rz });
  } else {
    for (const pt of roadChain) rawPoints.push(pt);
  }
  rawPoints.push({ x: toX, z: toZ });

  // Deduplicate adjacent near-identical points & remove trivial collinear middle points
  const cleaned: RoutePoint[] = [];
  for (const pt of rawPoints) {
    const last = cleaned[cleaned.length - 1];
    if (!last || Math.hypot(pt.x - last.x, pt.z - last.z) > 1.8) {
      cleaned.push(pt);
    }
  }
  if (cleaned.length >= 2) {
    cleaned[cleaned.length - 1] = { x: toX, z: toZ };
  }

  let totalDistance = 0;
  for (let i = 1; i < cleaned.length; i++) {
    totalDistance += Math.hypot(cleaned[i].x - cleaned[i - 1].x, cleaned[i].z - cleaned[i - 1].z);
  }

  // Generate human-friendly GPS instruction for next leg
  let instruction = 'Follow gold route';
  if (cleaned.length >= 2) {
    const leg1Dx = cleaned[1].x - cleaned[0].x;
    const leg1Dz = cleaned[1].z - cleaned[0].z;
    const leg1Len = Math.hypot(leg1Dx, leg1Dz);
    const dir1 = compassLabel(leg1Dx, leg1Dz);

    if (toX < -78 && Math.abs(toZ - 36) < 8 && Math.abs(fromZ - 36) < 12 && fromX > -100) {
      instruction = 'Walk west up the wooden ramp onto Marina Pier';
    } else if (cleaned.length >= 3 && leg1Len < 120) {
      const leg2Dx = cleaned[2].x - cleaned[1].x;
      const leg2Dz = cleaned[2].z - cleaned[1].z;
      const dir2 = compassLabel(leg2Dx, leg2Dz);
      const street2 = getStreetLabel(
        (cleaned[1].x + cleaned[2].x) * 0.5,
        (cleaned[1].z + cleaned[2].z) * 0.5
      );
      if (dir1 !== dir2) {
        instruction = `Go ${dir1} ${Math.round(leg1Len)}m, then head ${dir2} onto ${street2}`;
      } else {
        instruction = `Head ${dir1} along ${getStreetLabel(cleaned[1].x, cleaned[1].z)} (${Math.round(totalDistance)}m)`;
      }
    } else {
      instruction = `Follow gold route ${dir1} along ${getStreetLabel(cleaned[1].x, cleaned[1].z)} (${Math.round(totalDistance)}m)`;
    }
  }

  return { points: cleaned, totalDistance, instruction };
}
