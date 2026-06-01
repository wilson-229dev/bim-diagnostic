import * as FRAGS from "@thatopen/fragments";
import * as OBC from "@thatopen/components";
import * as THREE from "three";

import { getDiagnosticByGuid } from "@/data/diagnostics";
import type { DiagnosticRecord } from "@/types/diagnostic";
import type { IfcViewerContext } from "@/types/ifc";

export type SelectedIfcObject = {
  modelId: string;
  localId: number;
  guid?: string;
  name?: string;
  category?: string;
  diagnostic?: DiagnosticRecord;
  ifcDiagnostic?: IfcDiagnosticProperties;
};

export type IfcDiagnosticProperties = {
  pathology?: string;
  severity?: string;
  sheet?: string;
};

type PickedIfcObject = {
  modelId: string;
  localId: number;
  model: FRAGS.FragmentsModel;
};

const selectionMaterial = {
  color: new THREE.Color("#12c7bd"),
  opacity: 0.55,
  renderedFaces: FRAGS.RenderedFaces.TWO,
  transparent: true,
};

export async function selectIfcObjectAtPoint(
  context: IfcViewerContext,
  point: { x: number; y: number },
  restoreBaseColors?: () => Promise<void>,
): Promise<SelectedIfcObject | null> {
  const renderer = context.world.renderer;

  if (!renderer) {
    throw new Error("Le renderer IFC n'est pas initialise.");
  }

  const canvas = renderer.three.domElement;

  await context.fragments.core.update(true);

  const picked = await pickIfcObject(context, canvas, point);

  await resetSelectionLayer(context, restoreBaseColors);

  if (!picked) {
    return null;
  }

  const { model, modelId, localId } = picked;
  const modelIdMap = { [modelId]: new Set([localId]) };

  await context.fragments.highlight(selectionMaterial, modelIdMap);

  const [rawGuid] = await model.getGuidsByLocalIds([localId]);
  const guid = rawGuid ?? undefined;
  const [itemData] = await model.getItemsData([localId], {
    attributesDefault: true,
    relations: {
      IsDefinedBy: { attributes: true, relations: true },
      DefinesOccurrence: { attributes: true, relations: true },
      HasProperties: { attributes: true, relations: true },
    },
  });
  const name = readItemAttribute(itemData, "Name");
  const category = readItemAttribute(itemData, "type") ?? readItemAttribute(itemData, "category");
  const ifcDiagnostic = extractIfcDiagnosticProperties(itemData);

  return {
    modelId,
    localId,
    guid,
    name,
    category,
    diagnostic: guid ? getDiagnosticByGuid(guid) : undefined,
    ifcDiagnostic,
  };
}

export async function clearIfcSelection(
  context: IfcViewerContext,
  restoreBaseColors?: () => Promise<void>,
): Promise<void> {
  await resetSelectionLayer(context, restoreBaseColors);
}

async function resetSelectionLayer(
  context: IfcViewerContext,
  restoreBaseColors?: () => Promise<void>,
) {
  await context.fragments.resetHighlight();

  if (restoreBaseColors) {
    await restoreBaseColors();
  }
}

function readItemAttribute(itemData: unknown, key: string): string | undefined {
  if (!itemData || typeof itemData !== "object") {
    return undefined;
  }

  const value = (itemData as Record<string, unknown>)[key];

  if (!value || typeof value !== "object" || !("value" in value)) {
    return undefined;
  }

  const attributeValue = (value as { value: unknown }).value;

  if (typeof attributeValue === "string") {
    return attributeValue;
  }

  if (typeof attributeValue === "number" || typeof attributeValue === "boolean") {
    return String(attributeValue);
  }

  return undefined;
}

async function pickIfcObject(
  context: IfcViewerContext,
  canvas: HTMLCanvasElement,
  point: { x: number; y: number },
): Promise<PickedIfcObject | null> {
  const raycastResult = await context.fragments.raycast({
    camera: context.world.camera.three,
    dom: canvas,
    mouse: new THREE.Vector2(point.x, point.y),
  });

  if (raycastResult) {
    return {
      modelId: raycastResult.fragments.modelId,
      localId: raycastResult.localId,
      model: raycastResult.fragments,
    };
  }

  const fastPickers = context.components.get(OBC.FastModelPickers);
  const picker = fastPickers.get(context.world);
  const item = await picker.getItemAt(clientPointToNdc(canvas, point));

  if (!item) {
    return null;
  }

  const model = context.fragments.list.get(item.modelId);

  if (!model) {
    return null;
  }

  return {
    modelId: item.modelId,
    localId: item.localId,
    model,
  };
}

function clientPointToNdc(canvas: HTMLCanvasElement, point: { x: number; y: number }) {
  const bounds = canvas.getBoundingClientRect();
  const x = ((point.x - bounds.left) / bounds.width) * 2 - 1;
  const y = -(((point.y - bounds.top) / bounds.height) * 2 - 1);

  return new THREE.Vector2(x, y);
}

export function extractIfcDiagnosticProperties(itemData: unknown): IfcDiagnosticProperties | undefined {
  const diagnostic: IfcDiagnosticProperties = {};
  const visited = new WeakSet<object>();

  visitIfcData(itemData, visited, diagnostic);

  if (!diagnostic.pathology && !diagnostic.severity && !diagnostic.sheet) {
    return undefined;
  }

  return diagnostic;
}

function visitIfcData(item: unknown, visited: WeakSet<object>, diagnostic: IfcDiagnosticProperties) {
  if (!item || typeof item !== "object") {
    return;
  }

  if (visited.has(item)) {
    return;
  }

  visited.add(item);

  if (Array.isArray(item)) {
    for (const entry of item) {
      visitIfcData(entry, visited, diagnostic);
    }
    return;
  }

  const record = item as Record<string, unknown>;
  const propertyName = readAttributeValue(record.Name);
  const propertyValue =
    readAttributeValue(record.NominalValue) ??
    readAttributeValue(record.Value) ??
    readAttributeValue(record.Description);

  if (propertyName && propertyValue) {
    assignDiagnosticProperty(diagnostic, propertyName, propertyValue);
  }

  for (const value of Object.values(record)) {
    visitIfcData(value, visited, diagnostic);
  }
}

function assignDiagnosticProperty(diagnostic: IfcDiagnosticProperties, key: string, value: string) {
  const normalizedKey = key.trim().toLowerCase();
  const normalizedValue = decodeIfcText(value.trim());

  if (normalizedKey === "diag_pathologie") {
    diagnostic.pathology = normalizedValue;
    return;
  }

  if (normalizedKey === "diag_niveau_gravite") {
    diagnostic.severity = normalizedValue;
    return;
  }

  if (normalizedKey === "diag_fiche_pathologie") {
    diagnostic.sheet = normalizedValue;
  }
}

function readAttributeValue(attribute: unknown): string | undefined {
  if (!attribute || typeof attribute !== "object" || !("value" in attribute)) {
    return undefined;
  }

  const value = (attribute as { value: unknown }).value;

  if (typeof value === "string") {
    return value;
  }

  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }

  return undefined;
}

function decodeIfcText(value: string): string {
  return value.replace(/\\X\\([0-9a-fA-F]{2})/g, (_, hex: string) =>
    String.fromCharCode(Number.parseInt(hex, 16)),
  );
}
