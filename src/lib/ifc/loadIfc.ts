import * as OBC from "@thatopen/components";
import * as THREE from "three";

import type { IfcViewerContext, LoadedIfcModel } from "@/types/ifc";

const FRAGMENTS_WORKER_URL = "/workers/thatopen-fragments-worker.mjs";
const WEB_IFC_WASM_PATH = "/wasm/";

export async function createIfcViewer(container: HTMLElement): Promise<IfcViewerContext> {
  const components = new OBC.Components();
  const worlds = components.get(OBC.Worlds);
  const world = worlds.create<OBC.SimpleScene, OBC.SimpleCamera, OBC.SimpleRenderer>();

  world.scene = new OBC.SimpleScene(components);
  world.renderer = new OBC.SimpleRenderer(components, container, {
    alpha: false,
    antialias: true,
  });
  world.camera = new OBC.SimpleCamera(components);

  world.renderer.showLogo = false;
  world.scene.setup({
    backgroundColor: new THREE.Color("#eef2ee"),
    ambientLight: {
      color: new THREE.Color("#ffffff"),
      intensity: 0.85,
    },
    directionalLight: {
      color: new THREE.Color("#ffffff"),
      intensity: 1.35,
      position: new THREE.Vector3(8, 12, 10),
    },
  });
  world.camera.controls.setLookAt(12, 10, 12, 0, 0, 0);

  const fragments = components.get(OBC.FragmentsManager);
  fragments.init(FRAGMENTS_WORKER_URL);

  const ifcLoader = components.get(OBC.IfcLoader);

  await ifcLoader.setup({
    autoSetWasm: false,
    wasm: {
      path: WEB_IFC_WASM_PATH,
      absolute: true,
    },
  });

  components.init();

  return {
    components,
    world,
    fragments,
    ifcLoader,
    dispose: () => components.dispose(),
  };
}

export async function loadIfcModel(
  context: IfcViewerContext,
  file: File,
): Promise<LoadedIfcModel> {
  const data = new Uint8Array(await file.arrayBuffer());
  const modelName = normalizeModelName(file.name);
  const model = await context.ifcLoader.load(data, true, modelName);

  model.useCamera(context.world.camera.three);
  context.world.scene.three.add(model.object);

  await context.world.camera.fitToItems();
  await context.fragments.core.update(true);

  const [localIds, categories, guids] = await Promise.all([
    model.getLocalIds(),
    model.getCategories(),
    model.getGuids(),
  ]);

  return {
    model,
    modelId: model.modelId,
    name: modelName,
    localIds: localIds.length,
    categories,
    guids,
  };
}

export async function disposeLoadedIfcModel(model: LoadedIfcModel | null): Promise<void> {
  if (!model) {
    return;
  }

  await model.model.dispose();
}

function normalizeModelName(fileName: string): string {
  const trimmed = fileName.trim();

  if (!trimmed) {
    return "ifc-model";
  }

  return trimmed.replace(/\.ifc$/i, "");
}
