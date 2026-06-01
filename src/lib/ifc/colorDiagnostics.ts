import * as THREE from "three";
import type { FragmentsModel } from "@thatopen/fragments";

import elementsPathologiques from "../../../elements_pathologiques_cncb.json";

export type DiagnosticColoringResult = {
  total: number;
  expected: number;
  matched: number;
  unmatched: number;
  critical: number;
  high: number;
  medium: number;
  low: number;
  unknown: number;
};

type CncbPathologicalElement = {
  ifcGuid: string;
  graviteRappel?: {
    niveau?: number;
    libelle?: string;
  };
};

const diagnosticColors = {
  critical: new THREE.Color("#7f1d1d"),
  high: new THREE.Color("#d92d20"),
  medium: new THREE.Color("#f59e0b"),
  low: new THREE.Color("#16a34a"),
  unknown: new THREE.Color("#7c3aed"),
};

type SeverityBucket = keyof typeof diagnosticColors;

export async function colorIfcDiagnosticZones(model: FragmentsModel): Promise<DiagnosticColoringResult> {
  const buckets: Record<SeverityBucket, number[]> = {
    critical: [],
    high: [],
    medium: [],
    low: [],
    unknown: [],
  };
  const elements = getCncbPathologicalElements();
  const guids = elements.map((element) => element.ifcGuid);
  const localIds = await model.getLocalIdsByGuids(guids);
  let unmatched = 0;

  await model.resetColor(undefined);

  localIds.forEach((localId, index) => {
    if (localId === null) {
      unmatched += 1;
      return;
    }

    const bucket = getSeverityBucket(elements[index]);
    buckets[bucket].push(localId);
  });

  await Promise.all(
    (Object.entries(diagnosticColors) as Array<[SeverityBucket, THREE.Color]>)
      .filter(([bucket]) => buckets[bucket].length > 0)
      .map(([bucket, color]) => model.setColor(buckets[bucket], color)),
  );

  const matched = buckets.critical.length + buckets.high.length + buckets.medium.length + buckets.low.length + buckets.unknown.length;

  return {
    total: matched,
    expected: elements.length,
    matched,
    unmatched,
    critical: buckets.critical.length,
    high: buckets.high.length,
    medium: buckets.medium.length,
    low: buckets.low.length,
    unknown: buckets.unknown.length,
  };
}

function getCncbPathologicalElements(): CncbPathologicalElement[] {
  const elements = (elementsPathologiques as { elements?: CncbPathologicalElement[] }).elements ?? [];
  const uniqueElements = new Map<string, CncbPathologicalElement>();

  for (const element of elements) {
    if (!element.ifcGuid) {
      continue;
    }

    uniqueElements.set(element.ifcGuid, element);
  }

  return [...uniqueElements.values()];
}

function getSeverityBucket(element: CncbPathologicalElement): SeverityBucket {
  const level = element.graviteRappel?.niveau;
  const severity = element.graviteRappel?.libelle?.toLowerCase() ?? "";

  if (level === 4 || severity.includes("critique")) {
    return "critical";
  }

  if (level === 3 || severity.includes("eleve") || severity.includes("élev")) {
    return "high";
  }

  if (level === 2 || severity.includes("moyen") || severity.includes("modere") || severity.includes("modér")) {
    return "medium";
  }

  if (level === 1 || severity.includes("faible") || severity.includes("bas")) {
    return "low";
  }

  return "unknown";
}
