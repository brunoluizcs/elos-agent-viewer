export type OverflowOffset = { x: number; y: number };

export type SlotAssignment = {
  pointName: string;
  overflowSteps: number;
  offset: OverflowOffset;
};

export type ResolveStationResult = { station: string | null };

export type SlotActor = { station: string };

const THINK_STATION = "think";

function stationSuffixIndex(pointName: string, station: string): number | null {
  if (pointName === station) {
    return 1;
  }
  const prefix = `${station}_`;
  if (!pointName.startsWith(prefix)) {
    return null;
  }
  const suffix = pointName.slice(prefix.length);
  if (!/^\d+$/.test(suffix)) {
    return null;
  }
  const index = Number(suffix);
  return index >= 2 ? index : null;
}

export function stationPointsFor(
  station: string,
  pointNames: readonly string[],
): string[] {
  const matches: { index: number; name: string }[] = [];
  for (const name of pointNames) {
    const index = stationSuffixIndex(name, station);
    if (index !== null) {
      matches.push({ index, name });
    }
  }
  matches.sort((a, b) => a.index - b.index);
  return matches.map((m) => m.name);
}

function hasStationPoints(
  station: string,
  pointNames: readonly string[],
): boolean {
  return stationPointsFor(station, pointNames).length > 0;
}

export function resolveStation(
  station: string,
  pointNames: readonly string[],
): ResolveStationResult {
  if (hasStationPoints(station, pointNames)) {
    return { station };
  }
  if (hasStationPoints(THINK_STATION, pointNames)) {
    return { station: THINK_STATION };
  }
  return { station: null };
}

function scaleOffset(
  steps: number,
  overflowOffset: OverflowOffset,
): OverflowOffset {
  return {
    x: steps * overflowOffset.x,
    y: steps * overflowOffset.y,
  };
}

export function assignSlots(
  actors: readonly SlotActor[],
  pointNames: readonly string[],
  overflowOffset: OverflowOffset,
): SlotAssignment[] {
  const occupancy = new Map<string, number>();
  const results: SlotAssignment[] = [];

  for (const actor of actors) {
    const resolved = resolveStation(actor.station, pointNames);
    if (resolved.station === null) {
      results.push({
        pointName: "",
        overflowSteps: 0,
        offset: { x: 0, y: 0 },
      });
      continue;
    }

    const slots = stationPointsFor(resolved.station, pointNames);
    if (slots.length === 0) {
      results.push({
        pointName: "",
        overflowSteps: 0,
        offset: { x: 0, y: 0 },
      });
      continue;
    }

    let chosen = slots[0];
    let chosenOccupancy = occupancy.get(chosen) ?? 0;
    for (let i = 1; i < slots.length; i += 1) {
      const candidate = slots[i];
      const candidateOccupancy = occupancy.get(candidate) ?? 0;
      if (candidateOccupancy < chosenOccupancy) {
        chosen = candidate;
        chosenOccupancy = candidateOccupancy;
      }
    }

    const overflowSteps = chosenOccupancy;
    occupancy.set(chosen, chosenOccupancy + 1);

    results.push({
      pointName: chosen,
      overflowSteps,
      offset: scaleOffset(overflowSteps, overflowOffset),
    });
  }

  return results;
}
