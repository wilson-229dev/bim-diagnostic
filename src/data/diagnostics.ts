import type { DiagnosticRecord } from "@/types/diagnostic";

export const diagnostics: DiagnosticRecord[] = [
  {
    guid: "39o18jvmj2$Bulpb6B9NgN",
    title: "Diagnostic gravite - dalle selectionnee",
    objectName: "Sol:STR_DALLE SOL:529329",
    category: "IfcSlab",
    location: "A-FLOR",
    structuralState: "A verifier",
    pathology: "Controle gravitaire",
    diagnosis:
      "Element repere dans BIMcollab Zoom pour constituer le premier point de diagnostic local.",
    observations:
      "La dalle est selectionnee dans le modele IFC. Les donnees de pathologie doivent etre completees apres inspection technique.",
    engineeringNotes:
      "GUID extrait depuis les proprietes BIMcollab Zoom. Ce registre sert de source locale tant que les issues BCF ne sont pas disponibles.",
    recommendation:
      "Completer l'observation terrain, verifier les charges appliquees et documenter les non-conformites eventuelles.",
    reinforcementProposal:
      "A definir apres confirmation du diagnostic structurel.",
    priority: "medium",
    linkedIssueId: "LOCAL-DIAG-001",
    responsibleDiscipline: "Structure",
    validationStatus: "draft",
  },
];

export const diagnosticsByGuid = new Map(
  diagnostics.map((diagnostic) => [diagnostic.guid, diagnostic]),
);

export function getDiagnosticByGuid(guid: string): DiagnosticRecord | undefined {
  return diagnosticsByGuid.get(guid);
}

export function getDiagnosticsForGuids(guids: Iterable<string>): DiagnosticRecord[] {
  const matches: DiagnosticRecord[] = [];

  for (const guid of guids) {
    const diagnostic = getDiagnosticByGuid(guid);

    if (diagnostic) {
      matches.push(diagnostic);
    }
  }

  return matches;
}
