export type DiagnosticPriority = "low" | "medium" | "high";

export type DiagnosticValidationStatus = "draft" | "to_review" | "validated";

export type DiagnosticRecord = {
  guid: string;
  title: string;
  objectName: string;
  category: string;
  location: string;
  structuralState: string;
  pathology: string;
  diagnosis: string;
  observations: string;
  engineeringNotes: string;
  recommendation: string;
  reinforcementProposal: string;
  priority: DiagnosticPriority;
  linkedIssueId: string;
  responsibleDiscipline: string;
  validationStatus: DiagnosticValidationStatus;
};
