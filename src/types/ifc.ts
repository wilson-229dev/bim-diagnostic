import type * as OBC from "@thatopen/components";
import type { FragmentsModel } from "@thatopen/fragments";

export type IfcLoadStatus = "idle" | "initializing" | "ready" | "loading" | "loaded" | "error";

export type IfcViewerContext = {
  components: OBC.Components;
  world: OBC.SimpleWorld<OBC.SimpleScene, OBC.SimpleCamera, OBC.SimpleRenderer>;
  fragments: OBC.FragmentsManager;
  ifcLoader: OBC.IfcLoader;
  dispose: () => void;
};

export type LoadedIfcModel = {
  model: FragmentsModel;
  modelId: string;
  name: string;
  localIds: number;
  categories: string[];
  guids: string[];
};
