export type CncbSeverity = {
  niveau: number;
  libelle: string;
  description?: string;
};

export type CncbPathologicalElement = {
  id: string;
  ifcGuid: string;
  niveau: string;
  typeElement: string;
  pathologieId: string;
  ficheNumero: number;
  ficheRef: string;
  pathologieLibelleCourt: string;
  graviteRappel: CncbSeverity;
  source: string;
};

export type CncbPathology = {
  id: string;
  ficheNumero: number;
  ficheRef: string;
  titreFiche: string;
  typePathologie: string;
  localisationGenerale: string;
  codeBim: string;
  categorieIfc: string;
  guidIfcDansFiche: string | null;
  gravite: CncbSeverity;
  codeCouleur: string;
  description: string;
  causesProbables: string[];
  mesuresCuratives: string[];
  mesuresPreventives: string[];
  documentationPhotographique?: {
    legende?: string;
    imageIncluseDansDocx?: boolean;
  };
  imagePath?: string;
  source: string;
  elementsAffectes: {
    nombre: number;
    ifcGuids: string[];
    note: string | null;
  };
};

export type CncbDiagnosticDetail = {
  element: CncbPathologicalElement;
  pathology: CncbPathology;
};
