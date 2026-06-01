export type BcpPriority = "low" | "medium" | "high" | "unknown";

export type BcpIfcReference = {
  ifcProjectId?: string;
  ifcSpatialStructureElement?: string;
  filename?: string;
  reference?: string;
};

export type BcpViewpoint = {
  guid?: string;
  index?: number;
  name?: string;
  snapshot?: string;
  viewpointFile?: string;
  selectedIfcGuids: string[];
  visibleIfcGuids: string[];
};

export type BcpTopic = {
  guid: string;
  title: string;
  type?: string;
  status?: string;
  priority: BcpPriority;
  creationDate?: string;
  modifiedDate?: string;
  assignedTo?: string;
  description?: string;
  ifcReferences: BcpIfcReference[];
  viewpoints: BcpViewpoint[];
  relatedIfcGuids: string[];
};

export type ParsedBcpProject = {
  sourceName: string;
  parsedAt: string;
  topics: BcpTopic[];
  ifcReferences: BcpIfcReference[];
  ifcGuids: string[];
  xmlFiles: string[];
  warnings: string[];
};
