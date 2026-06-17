import elementsPathologiques from "../../elements_pathologiques_cncb.json";
import pathologiesCncb from "../../pathologies_cncb.json";

import type { CncbDiagnosticDetail, CncbPathologicalElement, CncbPathology } from "@/types/cncb";

const rawElements = ((elementsPathologiques as { elements?: CncbPathologicalElement[] }).elements ?? []).filter(
  (element) => element.ifcGuid && element.pathologieId,
);

const pathologies = (pathologiesCncb as { pathologies?: CncbPathology[] }).pathologies ?? [];

const pathologiesById = new Map(pathologies.map((pathology) => [pathology.id, pathology]));

const diagnosticsByGuid = new Map<string, CncbDiagnosticDetail>();

// 1) Source principale : elements_pathologiques_cncb.json (metadonnees riches par element).
for (const element of rawElements) {
  const pathology = pathologiesById.get(element.pathologieId);

  if (!pathology) {
    continue;
  }

  diagnosticsByGuid.set(element.ifcGuid, { element, pathology });
}

// 2) Complement : GUIDs cites dans pathologies_cncb.json (elementsAffectes) mais absents ci-dessus.
//    Evite qu'un element reference dans une fiche soit ni colorie ni diagnostique.
for (const pathology of pathologies) {
  for (const guid of pathology.elementsAffectes?.ifcGuids ?? []) {
    if (!guid || diagnosticsByGuid.has(guid)) {
      continue;
    }

    const element: CncbPathologicalElement = {
      id: `AFFECTED-${guid}`,
      ifcGuid: guid,
      niveau: "—",
      typeElement: pathology.categorieIfc || "Element affecte",
      pathologieId: pathology.id,
      ficheNumero: pathology.ficheNumero,
      ficheRef: pathology.ficheRef,
      pathologieLibelleCourt: pathology.typePathologie,
      graviteRappel: pathology.gravite,
      source: "pathologies_cncb.json (elementsAffectes)",
    };

    diagnosticsByGuid.set(guid, { element, pathology });
  }
}

export function getCncbDiagnosticByGuid(guid: string): CncbDiagnosticDetail | undefined {
  return diagnosticsByGuid.get(guid);
}

export type CncbColoringEntry = {
  ifcGuid: string;
  niveau?: number;
  libelle?: string;
};

// Source unique pour la coloration : l'union des deux fichiers, dedupliquee par GUID.
export const cncbColoringEntries: CncbColoringEntry[] = [...diagnosticsByGuid.values()].map((detail) => ({
  ifcGuid: detail.element.ifcGuid,
  niveau: detail.element.graviteRappel?.niveau,
  libelle: detail.element.graviteRappel?.libelle,
}));
