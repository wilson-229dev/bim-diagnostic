"use client";

import {
  AlertCircle,
  Box,
  CheckCircle2,
  ClipboardList,
  FileArchive,
  FileUp,
  FileText,
  MousePointer2,
  Loader2,
  RotateCcw,
} from "lucide-react";
import type { ReactNode } from "react";
import { useCallback, useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { getCncbDiagnosticByGuid } from "@/data/cncbDiagnostics";
import { diagnostics, getDiagnosticsForGuids } from "@/data/diagnostics";
import { parseBcp } from "@/lib/bcp/parseBcp";
import { colorIfcDiagnosticZones, type DiagnosticColoringResult } from "@/lib/ifc/colorDiagnostics";
import {
  createIfcViewer,
  disposeLoadedIfcModel,
  loadIfcModel,
} from "@/lib/ifc/loadIfc";
import {
  clearIfcSelection,
  selectIfcObjectAtPoint,
  type SelectedIfcObject,
} from "@/lib/ifc/select";
import { useViewerStore } from "@/store/viewerStore";
import type { CncbDiagnosticDetail } from "@/types/cncb";
import type { DiagnosticRecord } from "@/types/diagnostic";
import type { IfcViewerContext, LoadedIfcModel } from "@/types/ifc";

export function BimViewer() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const contextRef = useRef<IfcViewerContext | null>(null);
  const modelRef = useRef<LoadedIfcModel | null>(null);
  const ifcInputRef = useRef<HTMLInputElement | null>(null);
  const bcpInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [matchedDiagnostics, setMatchedDiagnostics] = useState<DiagnosticRecord[]>([]);
  const [selectedObject, setSelectedObject] = useState<SelectedIfcObject | null>(null);
  const [diagnosticColoring, setDiagnosticColoring] = useState<DiagnosticColoringResult | null>(null);
  const [selectionMessage, setSelectionMessage] = useState("Cliquez un objet du modele pour extraire son GUID IFC.");

  const {
    ifcStatus,
    ifcFileName,
    ifcEntityCount,
    ifcCategoryCount,
    ifcGuidCount,
    bcpStatus,
    bcpFileName,
    bcpProject,
    error,
    bcpError,
    setIfcStatus,
    setIfcLoaded,
    setIfcError,
    setBcpStatus,
    setBcpLoaded,
    setBcpError,
    resetIfc,
    resetBcp,
  } = useViewerStore();

  useEffect(() => {
    let cancelled = false;

    async function initializeViewer() {
      if (!containerRef.current) {
        return;
      }

      try {
        setIfcStatus("initializing");
        const context = await createIfcViewer(containerRef.current);

        if (cancelled) {
          context.dispose();
          return;
        }

        contextRef.current = context;
        setIfcStatus("ready");
      } catch (viewerError) {
        setIfcError(readErrorMessage(viewerError));
      }
    }

    void initializeViewer();

    return () => {
      cancelled = true;
      void disposeLoadedIfcModel(modelRef.current);
      modelRef.current = null;
      contextRef.current?.dispose();
      contextRef.current = null;
      resetIfc();
      resetBcp();
      setMatchedDiagnostics([]);
      setSelectedObject(null);
      setDiagnosticColoring(null);
      setSelectionMessage("Cliquez un objet du modele pour extraire son GUID IFC.");
    };
  }, [resetBcp, resetIfc, setIfcError, setIfcStatus]);

  const handleIfcFile = useCallback(
    async (file: File) => {
      const context = contextRef.current;

      if (!context) {
        setIfcError("Le viewer IFC n'est pas encore initialise.");
        return;
      }

      if (!file.name.toLowerCase().endsWith(".ifc")) {
        setIfcError("Selectionnez un fichier au format .ifc.");
        return;
      }

      try {
        setIfcStatus("loading");
        await disposeLoadedIfcModel(modelRef.current);
        modelRef.current = null;
        setSelectedObject(null);
        setDiagnosticColoring(null);
        setSelectionMessage("Cliquez un objet du modele pour extraire son GUID IFC.");

        const loadedModel = await loadIfcModel(context, file);
        modelRef.current = loadedModel;
        setMatchedDiagnostics(getDiagnosticsForGuids(loadedModel.guids));
        setSelectionMessage("Coloration des zones a pathologies...");
        const coloring = await colorIfcDiagnosticZones(loadedModel.model);
        setDiagnosticColoring(coloring);
        setSelectionMessage("Cliquez un objet du modele pour extraire son GUID IFC.");

        setIfcLoaded({
          fileName: file.name,
          modelId: loadedModel.modelId,
          entityCount: loadedModel.localIds,
          categoryCount: loadedModel.categories.length,
          guidCount: loadedModel.guids.length,
        });
      } catch (loadError) {
        setMatchedDiagnostics([]);
        setSelectedObject(null);
        setDiagnosticColoring(null);
        setSelectionMessage("Cliquez un objet du modele pour extraire son GUID IFC.");
        setIfcError(readErrorMessage(loadError));
      }
    },
    [setIfcError, setIfcLoaded, setIfcStatus],
  );

  const handleBcpFile = useCallback(
    async (file: File) => {
      if (!file.name.toLowerCase().endsWith(".bcp")) {
        setBcpError("Selectionnez un fichier au format .bcp.");
        return;
      }

      try {
        setBcpStatus("loading");
        const parsedProject = await parseBcp(file, file.name);
        setBcpLoaded({
          fileName: file.name,
          project: parsedProject,
        });
      } catch (parseError) {
        setBcpError(readErrorMessage(parseError));
      }
    },
    [setBcpError, setBcpLoaded, setBcpStatus],
  );

  const handleDroppedFile = useCallback(
    (file: File) => {
      const lowerName = file.name.toLowerCase();

      if (lowerName.endsWith(".ifc")) {
        void handleIfcFile(file);
        return;
      }

      if (lowerName.endsWith(".bcp")) {
        void handleBcpFile(file);
        return;
      }

      setIfcError("Deposez un fichier .ifc ou .bcp.");
    },
    [handleBcpFile, handleIfcFile, setIfcError],
  );

  const resetCamera = useCallback(() => {
    const camera = contextRef.current?.world.camera;

    if (!camera) {
      return;
    }

    void camera.controls.setLookAt(12, 10, 12, 0, 0, 0, true);
  }, []);

  const restoreDiagnosticColors = useCallback(async () => {
    const model = modelRef.current?.model;

    if (!model || !diagnosticColoring) {
      return;
    }

    await colorIfcDiagnosticZones(model);
  }, [diagnosticColoring]);

  const selectFromPoint = useCallback(
    async (point: { x: number; y: number }) => {
      const context = contextRef.current;

      if (!context || ifcStatus !== "loaded") {
        return;
      }

      try {
        setSelectionMessage("Recherche de l'objet IFC...");
        const selection = await selectIfcObjectAtPoint(context, point, restoreDiagnosticColors);
        setSelectedObject(selection);

        if (!selection) {
          setSelectionMessage("Aucun objet IFC detecte a cet emplacement.");
          return;
        }

        setSelectionMessage("Objet IFC selectionne.");
      } catch (selectionError) {
        setSelectionMessage("Erreur pendant la selection IFC.");
        setIfcError(readErrorMessage(selectionError));
      }
    },
    [ifcStatus, restoreDiagnosticColors, setIfcError],
  );

  useEffect(() => {
    const canvas = contextRef.current?.world.renderer?.three.domElement;

    if (!canvas || ifcStatus !== "loaded") {
      return;
    }

    const handleCanvasPointerDown = (event: PointerEvent) => {
      if (event.button !== 0) {
        return;
      }

      void selectFromPoint({ x: event.clientX, y: event.clientY });
    };

    canvas.addEventListener("pointerdown", handleCanvasPointerDown);

    return () => {
      canvas.removeEventListener("pointerdown", handleCanvasPointerDown);
    };
  }, [ifcStatus, selectFromPoint]);

  const clearSelection = useCallback(() => {
    const context = contextRef.current;

    setSelectedObject(null);
    setSelectionMessage("Cliquez un objet du modele pour extraire son GUID IFC.");

    if (context) {
      void clearIfcSelection(context, restoreDiagnosticColors);
    }
  }, [restoreDiagnosticColors]);

  return (
    <main className="h-screen overflow-hidden bg-[#eff2ee] text-[#15201b]">
      <header className="absolute left-0 right-0 top-0 z-10 flex h-16 items-center justify-between border-b border-[#20362d]/15 bg-[#f7f8f3]/90 px-4 backdrop-blur md:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-md bg-[#263d35] text-[#f3f5ef]">
            <Box className="size-5" aria-hidden />
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold leading-tight">Gloria BIM Diagnostic Viewer</p>
            <p className="truncate text-xs text-[#607067]">
              {ifcFileName ?? "Aucun modele IFC charge"}
              {bcpFileName ? ` / ${bcpFileName}` : ""}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <StatusPill status={ifcStatus} error={error} />
          <StatusPill status={bcpStatus} error={bcpError} kind="BCP" />
          <input
            ref={ifcInputRef}
            className="hidden"
            type="file"
            accept=".ifc"
            onChange={(event) => {
              const file = event.target.files?.[0];

              if (file) {
                void handleIfcFile(file);
              }

              event.target.value = "";
            }}
          />
          <input
            ref={bcpInputRef}
            className="hidden"
            type="file"
            accept=".bcp"
            onChange={(event) => {
              const file = event.target.files?.[0];

              if (file) {
                void handleBcpFile(file);
              }

              event.target.value = "";
            }}
          />
          <Button
            className="h-9 gap-2 rounded-md bg-[#263d35] px-3 text-[#f3f5ef] hover:bg-[#1b2d27]"
            disabled={ifcStatus === "initializing" || ifcStatus === "loading"}
            onClick={() => ifcInputRef.current?.click()}
            type="button"
          >
            <FileUp className="size-4" aria-hidden />
            <span className="hidden sm:inline">Charger IFC</span>
          </Button>
          <Button
            className="h-9 gap-2 rounded-md border-[#20362d]/20 bg-[#f7f8f3] px-3 text-[#263d35] hover:bg-[#e7ece5]"
            disabled={bcpStatus === "loading"}
            onClick={() => bcpInputRef.current?.click()}
            type="button"
            variant="outline"
          >
            <FileArchive className="size-4" aria-hidden />
            <span className="hidden sm:inline">Charger BCP</span>
          </Button>
          <Button
            className="size-9 rounded-md border-[#20362d]/20 bg-[#f7f8f3] text-[#263d35] hover:bg-[#e7ece5]"
            disabled={ifcStatus !== "loaded"}
            onClick={resetCamera}
            size="icon"
            type="button"
            variant="outline"
            aria-label="Reinitialiser la camera"
          >
            <RotateCcw className="size-4" aria-hidden />
          </Button>
        </div>
      </header>

      <section
        className="relative h-full pt-16"
        onDragEnter={(event) => {
          event.preventDefault();
          setIsDragging(true);
        }}
        onDragOver={(event) => event.preventDefault()}
        onDragLeave={(event) => {
          if (event.currentTarget === event.target) {
            setIsDragging(false);
          }
        }}
        onDrop={(event) => {
          event.preventDefault();
          setIsDragging(false);

          const file = event.dataTransfer.files?.[0];

          if (file) {
            handleDroppedFile(file);
          }
        }}
      >
        <div ref={containerRef} className="h-full w-full" />

        {ifcStatus !== "loaded" ? (
          <div className="pointer-events-none absolute inset-x-4 top-24 mx-auto max-w-xl border border-[#20362d]/15 bg-[#f7f8f3]/95 p-5 shadow-sm backdrop-blur md:top-28">
            <p className="text-sm font-semibold text-[#263d35]">
              {ifcStatus === "loading"
                ? "Conversion du modele IFC en cours"
                : bcpProject
                  ? "Le BCP reference un modele IFC"
                  : "Chargez un fichier IFC"}
            </p>
            <p className="mt-2 text-sm leading-6 text-[#607067]">
              {bcpProject
                ? "Un fichier BCP ne contient pas la geometrie du batiment. Chargez le fichier IFC reference pour afficher le modele 3D."
                : "Vous pouvez aussi charger un fichier BCP pour extraire les topics, viewpoints et GUIDs IFC lies au diagnostic."}
            </p>
          </div>
        ) : null}

        {isDragging ? (
          <div className="pointer-events-none absolute inset-0 grid place-items-center bg-[#263d35]/20 backdrop-blur-sm">
            <div className="border border-[#20362d]/20 bg-[#f7f8f3] px-6 py-4 text-sm font-semibold text-[#263d35] shadow-sm">
              Deposez le fichier IFC ou BCP
            </div>
          </div>
        ) : null}
      </section>

      <footer className="absolute bottom-4 left-4 right-4 z-10 grid gap-2 md:left-6 md:right-auto md:w-[460px]">
        <div className="grid grid-cols-3 border border-[#20362d]/15 bg-[#f7f8f3]/90 text-xs shadow-sm backdrop-blur">
          <Metric label="Entites" value={ifcEntityCount} />
          <Metric label="Categories" value={ifcCategoryCount} />
          <Metric label="GUIDs IFC" value={ifcGuidCount} />
        </div>
        <DiagnosticRegistrySummary matchedDiagnostics={matchedDiagnostics} />
        {diagnosticColoring ? <DiagnosticColorLegend coloring={diagnosticColoring} /> : null}
        {bcpProject ? <BcpSummary project={bcpProject} /> : null}
        {ifcStatus === "loaded" ? (
          <SelectionSummary
            selectedObject={selectedObject}
            message={selectionMessage}
            onClear={clearSelection}
          />
        ) : null}
        {error ? (
          <div className="flex items-start gap-2 border border-red-900/25 bg-red-50 px-3 py-2 text-xs text-red-900 shadow-sm">
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>{error}</span>
          </div>
        ) : null}
        {bcpError ? (
          <div className="flex items-start gap-2 border border-amber-900/25 bg-amber-50 px-3 py-2 text-xs text-amber-950 shadow-sm">
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>{bcpError}</span>
          </div>
        ) : null}
      </footer>
    </main>
  );
}

function StatusPill({ status, error, kind = "IFC" }: { status: string; error?: string; kind?: "IFC" | "BCP" }) {
  const isBusy = status === "initializing" || status === "loading";
  const isReady = status === "ready" || status === "loaded";

  return (
    <div className="flex h-9 items-center gap-2 border border-[#20362d]/15 bg-[#f7f8f3] px-3 text-xs font-medium text-[#263d35]">
      {isBusy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
      {isReady ? <CheckCircle2 className="size-4 text-[#2f7a4f]" aria-hidden /> : null}
      {status === "error" ? <AlertCircle className="size-4 text-red-700" aria-hidden /> : null}
      <span className="hidden sm:inline">{statusLabel(status, error, kind)}</span>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: number }) {
  return (
    <div className="border-r border-[#20362d]/10 px-3 py-2 last:border-r-0">
      <p className="text-[11px] uppercase text-[#607067]">{label}</p>
      <p className="mt-1 font-mono text-lg text-[#263d35]">{value.toLocaleString("fr-FR")}</p>
    </div>
  );
}

function DiagnosticRegistrySummary({
  matchedDiagnostics,
}: {
  matchedDiagnostics: DiagnosticRecord[];
}) {
  const visibleDiagnostics = matchedDiagnostics.slice(0, 2);

  return (
    <div className="border border-[#20362d]/15 bg-[#f7f8f3]/90 p-3 text-xs shadow-sm backdrop-blur">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <FileText className="size-4 shrink-0 text-[#263d35]" aria-hidden />
          <p className="truncate font-semibold text-[#263d35]">Registre diagnostics local</p>
        </div>
        <p className="shrink-0 text-[#607067]">{diagnostics.length} fiche(s)</p>
      </div>
      <div className="mt-3 grid grid-cols-2 border border-[#20362d]/10">
        <Metric label="Compatibles IFC" value={matchedDiagnostics.length} />
        <Metric label="A renseigner" value={Math.max(diagnostics.length - matchedDiagnostics.length, 0)} />
      </div>
      {visibleDiagnostics.length > 0 ? (
        <div className="mt-3 grid gap-1.5">
          {visibleDiagnostics.map((diagnostic) => (
            <div key={diagnostic.guid} className="grid gap-0.5">
              <p className="truncate font-medium text-[#263d35]">{diagnostic.title}</p>
              <p className="truncate font-mono text-[11px] text-[#607067]">{diagnostic.guid}</p>
            </div>
          ))}
        </div>
      ) : (
        <p className="mt-3 leading-5 text-[#607067]">
          Chargez l&apos;IFC pour verifier si ses GUIDs correspondent au registre local.
        </p>
      )}
    </div>
  );
}

function DiagnosticColorLegend({ coloring }: { coloring: DiagnosticColoringResult }) {
  return (
    <div className="border border-[#20362d]/15 bg-[#f7f8f3]/90 p-3 text-xs shadow-sm backdrop-blur">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <AlertCircle className="size-4 shrink-0 text-[#263d35]" aria-hidden />
          <p className="truncate font-semibold text-[#263d35]">Zones a pathologies</p>
        </div>
        <p className="shrink-0 text-[#607067]">
          {coloring.matched.toLocaleString("fr-FR")} / {coloring.expected.toLocaleString("fr-FR")}
        </p>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <LegendItem color="#7f1d1d" label="Critique" value={coloring.critical} />
        <LegendItem color="#d92d20" label="Elevee" value={coloring.high} />
        <LegendItem color="#f59e0b" label="Moyenne" value={coloring.medium} />
        <LegendItem color="#16a34a" label="Faible" value={coloring.low} />
        <LegendItem color="#7c3aed" label="Non classee" value={coloring.unknown} />
      </div>
      {coloring.unmatched > 0 ? (
        <p className="mt-2 text-[#8a5a1f]">
          {coloring.unmatched.toLocaleString("fr-FR")} GUID(s) du JSON non retrouves dans le modele charge.
        </p>
      ) : null}
    </div>
  );
}

function LegendItem({ color, label, value }: { color: string; label: string; value: number }) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      <span className="size-3 shrink-0 rounded-sm border border-[#20362d]/20" style={{ backgroundColor: color }} />
      <span className="truncate text-[#607067]">{label}</span>
      <span className="ml-auto font-mono text-[#263d35]">{value.toLocaleString("fr-FR")}</span>
    </div>
  );
}

function SelectionSummary({
  selectedObject,
  message,
  onClear,
}: {
  selectedObject: SelectedIfcObject | null;
  message: string;
  onClear: () => void;
}) {
  const [detailOpen, setDetailOpen] = useState(false);
  const cncbDiagnostic = selectedObject?.guid ? getCncbDiagnosticByGuid(selectedObject.guid) : undefined;

  return (
    <div className="border border-[#20362d]/15 bg-[#f7f8f3]/90 p-3 text-xs shadow-sm backdrop-blur">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <MousePointer2 className="size-4 shrink-0 text-[#263d35]" aria-hidden />
          <p className="truncate font-semibold text-[#263d35]">Selection IFC</p>
        </div>
        {selectedObject ? (
          <button className="shrink-0 text-[#607067] hover:text-[#263d35]" onClick={onClear} type="button">
            Effacer
          </button>
        ) : null}
      </div>
      {selectedObject ? (
        <div className="mt-3 grid gap-2">
          <Field label="GUID" value={selectedObject.guid ?? "Non disponible"} mono />
          <Field label="Nom" value={selectedObject.name ?? "Non renseigne"} />
          <Field label="Categorie" value={selectedObject.category ?? "Non renseignee"} />
          {cncbDiagnostic ? (
            <div className="border-t border-[#20362d]/10 pt-2">
              <p className="font-semibold text-[#263d35]">{cncbDiagnostic.pathology.ficheRef}</p>
              <p className="mt-1 leading-5 text-[#607067]">{cncbDiagnostic.pathology.typePathologie}</p>
              <Button
                className="mt-2 h-8 w-full rounded-md border-[#20362d]/20 bg-[#f7f8f3] text-[#263d35] hover:bg-[#e7ece5]"
                onClick={() => setDetailOpen(true)}
                type="button"
                variant="outline"
              >
                <FileText className="size-4" aria-hidden />
                Voir detail
              </Button>
              <PathologyDetailDialog
                detail={cncbDiagnostic}
                open={detailOpen}
                onOpenChange={setDetailOpen}
              />
            </div>
          ) : null}
          {selectedObject.ifcDiagnostic ? (
            <div className="border-t border-[#20362d]/10 pt-2">
              <p className="font-semibold text-[#263d35]">Diagnostic IFC</p>
              {selectedObject.ifcDiagnostic.pathology ? (
                <p className="mt-1 leading-5 text-[#607067]">{selectedObject.ifcDiagnostic.pathology}</p>
              ) : null}
              {selectedObject.ifcDiagnostic.severity ? (
                <Field label="Gravite" value={selectedObject.ifcDiagnostic.severity} />
              ) : null}
              {selectedObject.ifcDiagnostic.sheet ? (
                <Field label="Fiche" value={selectedObject.ifcDiagnostic.sheet} />
              ) : null}
            </div>
          ) : null}
          {selectedObject.diagnostic ? (
            <div className="border-t border-[#20362d]/10 pt-2">
              <p className="font-semibold text-[#263d35]">Registre local - {selectedObject.diagnostic.title}</p>
              <p className="mt-1 leading-5 text-[#607067]">{selectedObject.diagnostic.pathology}</p>
            </div>
          ) : (
            <p className="border-t border-[#20362d]/10 pt-2 leading-5 text-[#607067]">
              Aucun diagnostic local n&apos;est encore associe a ce GUID.
            </p>
          )}
        </div>
      ) : (
        <p className="mt-3 leading-5 text-[#607067]">{message}</p>
      )}
    </div>
  );
}

function PathologyDetailDialog({
  detail,
  open,
  onOpenChange,
}: {
  detail: CncbDiagnosticDetail;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { element, pathology } = detail;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{pathology.titreFiche}</DialogTitle>
          <DialogDescription>
            {element.typeElement} - {element.niveau} - {element.ifcGuid}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 overflow-y-auto p-4 text-xs">
          <div className="grid gap-2 md:grid-cols-3">
            <DetailMetric label="Fiche" value={pathology.ficheRef} />
            <DetailMetric label="Gravite" value={`${pathology.gravite.niveau} - ${pathology.gravite.libelle}`} />
            <DetailMetric label="Categorie IFC" value={pathology.categorieIfc} />
          </div>

          <DetailSection title="Pathologie">
            <p>{pathology.typePathologie}</p>
            <p className="mt-2 text-[#607067]">{pathology.description}</p>
          </DetailSection>

          <DetailSection title="Localisation">
            <p>{pathology.localisationGenerale}</p>
          </DetailSection>

          <DetailList title="Causes probables" items={pathology.causesProbables} />
          <DetailList title="Mesures curatives" items={pathology.mesuresCuratives} />
          <DetailList title="Mesures preventives" items={pathology.mesuresPreventives} />
        </div>
      </DialogContent>
    </Dialog>
  );
}

function DetailMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="border border-[#20362d]/10 p-2">
      <p className="text-[11px] uppercase text-[#607067]">{label}</p>
      <p className="mt-1 font-medium text-[#263d35]">{value}</p>
    </div>
  );
}

function DetailSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t border-[#20362d]/10 pt-3">
      <h3 className="font-semibold text-[#263d35]">{title}</h3>
      <div className="mt-2 leading-5 text-[#607067]">{children}</div>
    </section>
  );
}

function DetailList({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) {
    return null;
  }

  return (
    <DetailSection title={title}>
      <ul className="grid gap-1.5">
        {items.map((item) => (
          <li key={item} className="flex gap-2">
            <span className="mt-2 size-1 shrink-0 rounded-full bg-[#607067]" />
            <span>{item}</span>
          </li>
        ))}
      </ul>
    </DetailSection>
  );
}

function Field({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="grid gap-0.5">
      <p className="text-[11px] uppercase text-[#607067]">{label}</p>
      <p className={`truncate text-[#263d35] ${mono ? "font-mono text-[11px]" : "font-medium"}`}>{value}</p>
    </div>
  );
}

function BcpSummary({ project }: { project: NonNullable<ReturnType<typeof useViewerStore.getState>["bcpProject"]> }) {
  const visibleTopics = project.topics.slice(0, 3);
  const visibleIfcReferences = project.ifcReferences.slice(0, 2);
  const hasDiagnosticContent = project.topics.length > 0 || project.ifcGuids.length > 0;

  return (
    <div className="border border-[#20362d]/15 bg-[#f7f8f3]/90 p-3 text-xs shadow-sm backdrop-blur">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <ClipboardList className="size-4 shrink-0 text-[#263d35]" aria-hidden />
          <p className="truncate font-semibold text-[#263d35]">{project.sourceName}</p>
        </div>
        <p className="shrink-0 text-[#607067]">{project.xmlFiles.length} XML</p>
      </div>
      <div className="mt-3 grid grid-cols-3 border border-[#20362d]/10">
        <Metric label="Topics" value={project.topics.length} />
        <Metric label="Refs IFC" value={project.ifcReferences.length} />
        <Metric label="GUIDs BCP" value={project.ifcGuids.length} />
      </div>
      {visibleTopics.length > 0 ? (
        <div className="mt-3 grid gap-1.5">
          {visibleTopics.map((topic) => (
            <div key={topic.guid} className="flex items-center justify-between gap-3 text-[#263d35]">
              <span className="truncate">{topic.title}</span>
              <span className="shrink-0 text-[#607067]">{topic.relatedIfcGuids.length} GUIDs</span>
            </div>
          ))}
        </div>
      ) : null}
      {visibleIfcReferences.length > 0 ? (
        <div className="mt-3 grid gap-1.5 border-t border-[#20362d]/10 pt-3">
          {visibleIfcReferences.map((reference, index) => (
            <div key={`${reference.reference ?? reference.filename ?? "ifc"}-${index}`} className="grid gap-0.5">
              <p className="truncate font-medium text-[#263d35]">
                {reference.filename ?? "Modele IFC reference"}
              </p>
              {reference.reference ? (
                <p className="truncate font-mono text-[11px] text-[#607067]">{reference.reference}</p>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}
      {!hasDiagnosticContent ? (
        <p className="mt-3 border-t border-[#20362d]/10 pt-3 leading-5 text-[#607067]">
          Ce BCP contient une reference de projet, mais aucun topic, viewpoint ou GUID de diagnostic.
        </p>
      ) : null}
      {project.warnings.length > 0 ? (
        <p className="mt-2 text-[#8a5a1f]">{project.warnings.length} avertissement(s) de parsing</p>
      ) : null}
    </div>
  );
}

function statusLabel(status: string, error?: string, kind: "IFC" | "BCP" = "IFC") {
  if (kind === "BCP") {
    if (status === "loading") {
      return "BCP lecture";
    }

    if (status === "loaded") {
      return "BCP charge";
    }

    if (status === "error") {
      return error ? "BCP erreur" : "BCP indispo";
    }

    return "BCP attente";
  }

  if (status === "initializing") {
    return "Viewer";
  }

  if (status === "ready") {
    return "IFC pret";
  }

  if (status === "loading") {
    return "Chargement";
  }

  if (status === "loaded") {
    return "IFC charge";
  }

  if (status === "error") {
    return error ? "Erreur" : "Indisponible";
  }

  return "IFC attente";
}

function readErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }

  return "Une erreur inconnue est survenue.";
}
