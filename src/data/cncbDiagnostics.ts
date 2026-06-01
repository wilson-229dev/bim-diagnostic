import elementsPathologiques from "../../elements_pathologiques_cncb.json";
import pathologiesCncb from "../../pathologies_cncb.json";

import type { CncbDiagnosticDetail, CncbPathologicalElement, CncbPathology } from "@/types/cncb";

const elements = ((elementsPathologiques as { elements?: CncbPathologicalElement[] }).elements ?? []).filter(
  (element) => element.ifcGuid && element.pathologieId,
);

const pathologies = (pathologiesCncb as { pathologies?: CncbPathology[] }).pathologies ?? [];

const pathologiesById = new Map(pathologies.map((pathology) => [pathology.id, pathology]));

const diagnosticsByGuid = new Map<string, CncbDiagnosticDetail>();

for (const element of elements) {
  const pathology = pathologiesById.get(element.pathologieId);

  if (!pathology) {
    continue;
  }

  diagnosticsByGuid.set(element.ifcGuid, {
    element,
    pathology,
  });
}

export function getCncbDiagnosticByGuid(guid: string): CncbDiagnosticDetail | undefined {
  return diagnosticsByGuid.get(guid);
}
