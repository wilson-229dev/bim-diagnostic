import { XMLParser } from "fast-xml-parser";
import JSZip from "jszip";

import type {
  BcpIfcReference,
  BcpPriority,
  BcpTopic,
  BcpViewpoint,
  ParsedBcpProject,
} from "@/types/bcp";

type BcpInput = ArrayBuffer | Blob | Uint8Array;
type XmlRecord = Record<string, unknown>;

const xmlParser = new XMLParser({
  attributeNamePrefix: "",
  ignoreAttributes: false,
  parseAttributeValue: false,
  parseTagValue: false,
  trimValues: true,
});

export async function parseBcp(
  input: BcpInput,
  sourceName = "project.bcp",
): Promise<ParsedBcpProject> {
  try {
    return await parseBcpArchive(input, sourceName);
  } catch (error) {
    if (!isZipReadError(error)) {
      throw error;
    }

    return parseBimcollabProjectXml(input, sourceName, readErrorMessage(error));
  }
}

async function parseBcpArchive(
  input: BcpInput,
  sourceName: string,
): Promise<ParsedBcpProject> {
  const zip = await JSZip.loadAsync(input);
  const warnings: string[] = [];
  const xmlFiles = Object.keys(zip.files)
    .filter((path) => path.toLowerCase().endsWith(".xml") || path.toLowerCase().endsWith(".bcfv"))
    .sort();

  const parsedXml = new Map<string, XmlRecord>();

  await Promise.all(
    xmlFiles.map(async (path) => {
      const file = zip.file(path);

      if (!file) {
        warnings.push(`XML file not found in archive: ${path}`);
        return;
      }

      try {
        const content = await file.async("text");
        parsedXml.set(path, xmlParser.parse(content) as XmlRecord);
      } catch {
        warnings.push(`Unable to parse XML file: ${path}`);
      }
    }),
  );

  const viewpointByPath = buildViewpointIndex(parsedXml, warnings);
  const topics = buildTopics(parsedXml, viewpointByPath, warnings);
  const ifcReferences = uniqueIfcReferences(topics.flatMap((topic) => topic.ifcReferences));
  const ifcGuids = uniqueStrings(topics.flatMap((topic) => topic.relatedIfcGuids));

  if (topics.length === 0) {
    warnings.push("No BCF/BCP topics were found in the archive.");
  }

  return {
    sourceName,
    parsedAt: new Date().toISOString(),
    topics,
    ifcReferences,
    ifcGuids,
    xmlFiles,
    warnings,
  };
}

async function parseBimcollabProjectXml(
  input: BcpInput,
  sourceName: string,
  archiveWarning: string,
): Promise<ParsedBcpProject> {
  const content = await readTextInput(input);
  const xml = xmlParser.parse(wrapXmlFragment(content)) as XmlRecord;
  const root = getObject(xml.BimcollabProject);
  const project = getObject(root?.project);
  const models = asArray(project?.model).map(getObject).filter(Boolean);
  const ifcReferences = uniqueIfcReferences(
    models.map((model) => ({
      filename: readString(model?.originalfilename) ?? basename(readString(model?.filepath)),
      reference: readString(model?.filepath),
      ifcProjectId: readString(model?.fileschema),
    })),
  );

  const warnings = [
    `Archive BCP/BCF non detectee (${archiveWarning}). Lecture du format XML BIMcollab Project File.`,
  ];

  if (ifcReferences.length === 0) {
    warnings.push("Aucune reference IFC n'a ete trouvee dans le fichier BCP XML.");
  }

  return {
    sourceName,
    parsedAt: new Date().toISOString(),
    topics: [],
    ifcReferences,
    ifcGuids: [],
    xmlFiles: [sourceName],
    warnings,
  };
}

function buildTopics(
  parsedXml: Map<string, XmlRecord>,
  viewpointByPath: Map<string, BcpViewpoint>,
  warnings: string[],
): BcpTopic[] {
  const topics: BcpTopic[] = [];

  for (const [path, xml] of parsedXml.entries()) {
    const markup = getObject(xml.Markup);

    if (!markup) {
      continue;
    }

    const topicNode = getObject(markup.Topic);

    if (!topicNode) {
      continue;
    }

    const topicGuid = readString(topicNode.Guid) ?? readString(topicNode.guid);

    if (!topicGuid) {
      warnings.push(`Markup file has a topic without Guid: ${path}`);
      continue;
    }

    const ifcReferences = readIfcReferences(markup.Header);
    const viewpoints = readMarkupViewpoints(markup.Viewpoints, path, viewpointByPath);
    const relatedIfcGuids = uniqueStrings(viewpoints.flatMap((viewpoint) => viewpoint.selectedIfcGuids));

    topics.push({
      guid: topicGuid,
      title: readString(topicNode.Title) ?? "Untitled BCP topic",
      type: readString(topicNode.TopicType),
      status: readString(topicNode.TopicStatus),
      priority: normalizePriority(readString(topicNode.Priority)),
      creationDate: readString(topicNode.CreationDate),
      modifiedDate: readString(topicNode.ModifiedDate),
      assignedTo: readString(topicNode.AssignedTo),
      description: readString(topicNode.Description),
      ifcReferences,
      viewpoints,
      relatedIfcGuids,
    });
  }

  return topics;
}

function buildViewpointIndex(
  parsedXml: Map<string, XmlRecord>,
  warnings: string[],
): Map<string, BcpViewpoint> {
  const viewpoints = new Map<string, BcpViewpoint>();

  for (const [path, xml] of parsedXml.entries()) {
    const visualizationInfo = getObject(xml.VisualizationInfo);

    if (!visualizationInfo) {
      continue;
    }

    const components = getObject(visualizationInfo.Components);
    const selectedIfcGuids = readComponentGuids(getObject(components?.Selection));
    const visibleIfcGuids = readComponentGuids(getObject(components?.Visibility));

    if (selectedIfcGuids.length === 0 && visibleIfcGuids.length === 0) {
      warnings.push(`Viewpoint has no component GUIDs: ${path}`);
    }

    viewpoints.set(normalizePath(path), {
      viewpointFile: path,
      selectedIfcGuids,
      visibleIfcGuids,
    });
  }

  return viewpoints;
}

function readMarkupViewpoints(
  viewpointsNode: unknown,
  markupPath: string,
  viewpointByPath: Map<string, BcpViewpoint>,
): BcpViewpoint[] {
  const markupDir = markupPath.includes("/")
    ? markupPath.slice(0, markupPath.lastIndexOf("/") + 1)
    : "";

  return asArray(getObject(viewpointsNode)?.ViewPoint).map((node, index) => {
    const viewpointFile = readString(getObject(node)?.Viewpoint);
    const viewpointPath = viewpointFile ? normalizePath(`${markupDir}${viewpointFile}`) : undefined;
    const parsedViewpoint = viewpointPath ? viewpointByPath.get(viewpointPath) : undefined;

    return {
      guid: readString(getObject(node)?.Guid),
      index: readNumber(getObject(node)?.Index) ?? index,
      name: readString(getObject(node)?.Name),
      snapshot: readString(getObject(node)?.Snapshot),
      viewpointFile,
      selectedIfcGuids: parsedViewpoint?.selectedIfcGuids ?? [],
      visibleIfcGuids: parsedViewpoint?.visibleIfcGuids ?? [],
    };
  });
}

function readIfcReferences(headerNode: unknown): BcpIfcReference[] {
  const files = asArray(getObject(headerNode)?.File);

  return uniqueIfcReferences(
    files.map((fileNode) => {
      const file = getObject(fileNode);

      return {
        ifcProjectId: readString(file?.IfcProject),
        ifcSpatialStructureElement: readString(file?.IfcSpatialStructureElement),
        filename: readString(file?.Filename),
        reference: readString(file?.Reference),
      };
    }),
  );
}

function readComponentGuids(componentsNode: XmlRecord | undefined): string[] {
  if (!componentsNode) {
    return [];
  }

  const directComponents = asArray(componentsNode.Component);
  const exceptionComponents = asArray(getObject(componentsNode.Exceptions)?.Component);

  return uniqueStrings([...directComponents, ...exceptionComponents].flatMap(readIfcGuid));
}

function readIfcGuid(node: unknown): string[] {
  const record = getObject(node);
  const guid = readString(record?.IfcGuid) ?? readString(record?.ifcGuid);

  return guid ? [guid] : [];
}

function normalizePriority(priority: string | undefined): BcpPriority {
  const normalized = priority?.toLowerCase();

  if (normalized === "low" || normalized === "medium" || normalized === "high") {
    return normalized;
  }

  return "unknown";
}

function uniqueIfcReferences(references: BcpIfcReference[]): BcpIfcReference[] {
  const seen = new Set<string>();
  const unique: BcpIfcReference[] = [];

  for (const reference of references) {
    const key = [
      reference.ifcProjectId,
      reference.ifcSpatialStructureElement,
      reference.filename,
      reference.reference,
    ].join("|");

    if (seen.has(key)) {
      continue;
    }

    seen.add(key);
    unique.push(reference);
  }

  return unique;
}

function uniqueStrings(values: string[]): string[] {
  return Array.from(new Set(values.filter(Boolean))).sort();
}

function getObject(value: unknown): XmlRecord | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return undefined;
  }

  return value as XmlRecord;
}

function asArray(value: unknown): unknown[] {
  if (value === undefined || value === null) {
    return [];
  }

  return Array.isArray(value) ? value : [value];
}

function readString(value: unknown): string | undefined {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }

  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }

  return undefined;
}

function readNumber(value: unknown): number | undefined {
  const stringValue = readString(value);

  if (!stringValue) {
    return undefined;
  }

  const numberValue = Number(stringValue);

  return Number.isFinite(numberValue) ? numberValue : undefined;
}

function normalizePath(path: string): string {
  return path.replaceAll("\\", "/");
}

async function readTextInput(input: BcpInput): Promise<string> {
  if (input instanceof Blob) {
    return input.text();
  }

  const data = input instanceof Uint8Array ? input : new Uint8Array(input);
  return new TextDecoder().decode(data);
}

function wrapXmlFragment(content: string): string {
  return `<BimcollabProject>${content.replace(/<\?xml[^>]*>/i, "")}</BimcollabProject>`;
}

function basename(path: string | undefined): string | undefined {
  if (!path) {
    return undefined;
  }

  const normalized = normalizePath(path);
  const value = normalized.slice(normalized.lastIndexOf("/") + 1);

  return value || undefined;
}

function isZipReadError(error: unknown): boolean {
  return readErrorMessage(error).toLowerCase().includes("zip");
}

function readErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }

  return String(error);
}
