import { create } from "zustand";

import type { ParsedBcpProject } from "@/types/bcp";
import type { IfcLoadStatus } from "@/types/ifc";

type BcpLoadStatus = "idle" | "loading" | "loaded" | "error";

type ViewerState = {
  ifcStatus: IfcLoadStatus;
  ifcFileName?: string;
  ifcModelId?: string;
  ifcEntityCount: number;
  ifcCategoryCount: number;
  ifcGuidCount: number;
  bcpStatus: BcpLoadStatus;
  bcpFileName?: string;
  bcpProject?: ParsedBcpProject;
  error?: string;
  bcpError?: string;
  setIfcStatus: (status: IfcLoadStatus) => void;
  setIfcLoaded: (payload: {
    fileName: string;
    modelId: string;
    entityCount: number;
    categoryCount: number;
    guidCount: number;
  }) => void;
  setIfcError: (message: string) => void;
  setBcpStatus: (status: BcpLoadStatus) => void;
  setBcpLoaded: (payload: { fileName: string; project: ParsedBcpProject }) => void;
  setBcpError: (message: string) => void;
  resetIfc: () => void;
  resetBcp: () => void;
};

export const useViewerStore = create<ViewerState>((set) => ({
  ifcStatus: "idle",
  ifcEntityCount: 0,
  ifcCategoryCount: 0,
  ifcGuidCount: 0,
  bcpStatus: "idle",
  setIfcStatus: (ifcStatus) => set({ ifcStatus, error: undefined }),
  setIfcLoaded: ({ fileName, modelId, entityCount, categoryCount, guidCount }) =>
    set({
      ifcStatus: "loaded",
      ifcFileName: fileName,
      ifcModelId: modelId,
      ifcEntityCount: entityCount,
      ifcCategoryCount: categoryCount,
      ifcGuidCount: guidCount,
      error: undefined,
    }),
  setIfcError: (error) => set({ ifcStatus: "error", error }),
  setBcpStatus: (bcpStatus) => set({ bcpStatus, bcpError: undefined }),
  setBcpLoaded: ({ fileName, project }) =>
    set({
      bcpStatus: "loaded",
      bcpFileName: fileName,
      bcpProject: project,
      bcpError: undefined,
    }),
  setBcpError: (bcpError) => set({ bcpStatus: "error", bcpError }),
  resetIfc: () =>
    set({
      ifcStatus: "idle",
      ifcFileName: undefined,
      ifcModelId: undefined,
      ifcEntityCount: 0,
      ifcCategoryCount: 0,
      ifcGuidCount: 0,
      error: undefined,
    }),
  resetBcp: () =>
    set({
      bcpStatus: "idle",
      bcpFileName: undefined,
      bcpProject: undefined,
      bcpError: undefined,
    }),
}));
