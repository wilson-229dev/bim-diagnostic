"use client";

import {
  AlertCircle,
  Box,
  FileText,
  FileUp,
  Loader2,
  MousePointer2,
  RotateCcw,
  Scissors,
} from "lucide-react";
import type { ReactNode } from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { getCncbDiagnosticByGuid } from "@/data/cncbDiagnostics";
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
import type { IfcViewerContext, LoadedIfcModel } from "@/types/ifc";

export function BimViewer() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const contextRef = useRef<IfcViewerContext | null>(null);
  const modelRef = useRef<LoadedIfcModel | null>(null);
  const ifcInputRef = useRef<HTMLInputElement | null>(null);
  const sectionPlaneRef = useRef<THREE.Plane | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [selectedObject, setSelectedObject] = useState<SelectedIfcObject | null>(null);
  const [diagnosticColoring, setDiagnosticColoring] = useState<DiagnosticColoringResult | null>(null);
  const [selectionMessage, setSelectionMessage] = useState("Cliquez un élément de la maquette pour lire son IfcGUID et son diagnostic.");
  const [sectionRange, setSectionRange] = useState<{ min: number; max: number } | null>(null);
  const [sectionEnabled, setSectionEnabled] = useState(false);
  const [sectionHeight, setSectionHeight] = useState(0);

  const {
    ifcStatus,
    ifcFileName,
    ifcEntityCount,
    ifcCategoryCount,
    ifcGuidCount,
    error,
    setIfcStatus,
    setIfcLoaded,
    setIfcError,
    resetIfc,
  } = useViewerStore();

  const applySection = useCallback((enabled: boolean, height: number) => {
    const renderer = contextRef.current?.world.renderer?.three;

    if (!renderer) {
      return;
    }

    if (!enabled) {
      renderer.clippingPlanes = [];
      return;
    }

    if (!sectionPlaneRef.current) {
      sectionPlaneRef.current = new THREE.Plane(new THREE.Vector3(0, -1, 0), height);
    } else {
      sectionPlaneRef.current.normal.set(0, -1, 0);
      sectionPlaneRef.current.constant = height;
    }

    renderer.clippingPlanes = [sectionPlaneRef.current];
  }, []);

  const resetSection = useCallback(() => {
    setSectionEnabled(false);
    setSectionRange(null);
    sectionPlaneRef.current = null;
    applySection(false, 0);
  }, [applySection]);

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
      setSelectedObject(null);
      setDiagnosticColoring(null);
      setSelectionMessage("Cliquez un élément de la maquette pour lire son IfcGUID et son diagnostic.");
    };
  }, [resetIfc, setIfcError, setIfcStatus]);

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
        resetSection();
        setSelectionMessage("Cliquez un élément de la maquette pour lire son IfcGUID et son diagnostic.");

        const loadedModel = await loadIfcModel(context, file);
        modelRef.current = loadedModel;
        const coloring = await colorIfcDiagnosticZones(loadedModel.model);
        setDiagnosticColoring(coloring);

        const box = loadedModel.model.box;
        if (box && Number.isFinite(box.min.y) && Number.isFinite(box.max.y)) {
          setSectionRange({ min: box.min.y, max: box.max.y });
          setSectionHeight(box.max.y);
        }

        setIfcLoaded({
          fileName: file.name,
          modelId: loadedModel.modelId,
          entityCount: loadedModel.localIds,
          categoryCount: loadedModel.categories.length,
          guidCount: loadedModel.guids.length,
        });
      } catch (loadError) {
        setSelectedObject(null);
        setDiagnosticColoring(null);
        resetSection();
        setSelectionMessage("Cliquez un élément de la maquette pour lire son IfcGUID et son diagnostic.");
        setIfcError(readErrorMessage(loadError));
      }
    },
    [resetSection, setIfcError, setIfcLoaded, setIfcStatus],
  );

  const toggleSection = useCallback(() => {
    setSectionEnabled((prev) => {
      const next = !prev;
      applySection(next, sectionHeight);
      return next;
    });
  }, [applySection, sectionHeight]);

  const handleSectionHeightChange = useCallback(
    (value: number) => {
      setSectionHeight(value);
      applySection(sectionEnabled, value);
    },
    [applySection, sectionEnabled],
  );

  const openIfcPicker = useCallback(() => {
    ifcInputRef.current?.click();
  }, []);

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
        setSelectionMessage("Lecture de l'élément IFC…");
        const selection = await selectIfcObjectAtPoint(context, point, restoreDiagnosticColors);
        setSelectedObject(selection);

        if (!selection) {
          setSelectionMessage("Aucun élément IFC détecté à cet emplacement.");
          return;
        }

        setSelectionMessage("Élément IFC sélectionné.");
      } catch (selectionError) {
        setSelectionMessage("Erreur lors de la sélection IFC.");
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
    setSelectionMessage("Cliquez un élément de la maquette pour lire son IfcGUID et son diagnostic.");

    if (context) {
      void clearIfcSelection(context, restoreDiagnosticColors);
    }
  }, [restoreDiagnosticColors]);

  const isLoaded = ifcStatus === "loaded";

  return (
    <main className="relative h-screen overflow-hidden bg-[#eff2ee] text-[#15201b]">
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

      {/* Header visible uniquement quand un modele est charge */}
      {isLoaded ? (
        <header className="absolute left-0 right-0 top-0 z-10 flex h-16 items-center justify-between border-b border-[#20362d]/15 bg-[#f7f8f3]/90 px-4 backdrop-blur md:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-md bg-[#263d35] text-[#f3f5ef]">
              <Box className="size-5" aria-hidden />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold leading-tight">Visualiseur de Diagnostic BIM</p>
              <p className="truncate text-xs text-[#607067]">{ifcFileName ?? "Maquette IFC"}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button
              className={`h-9 gap-2 rounded-md border px-3 ${
                sectionEnabled
                  ? "border-[#263d35] bg-[#263d35] text-[#f3f5ef] hover:bg-[#1b2d27]"
                  : "border-[#20362d]/20 bg-[#f7f8f3] text-[#263d35] hover:bg-[#e7ece5]"
              }`}
              disabled={!sectionRange}
              onClick={toggleSection}
              type="button"
              variant="outline"
              aria-pressed={sectionEnabled}
            >
              <Scissors className="size-4" aria-hidden />
              <span className="hidden sm:inline">Plan de coupe</span>
            </Button>
            <Button
              className="h-9 gap-2 rounded-md border-[#20362d]/20 bg-[#f7f8f3] px-3 text-[#263d35] hover:bg-[#e7ece5]"
              onClick={openIfcPicker}
              type="button"
              variant="outline"
            >
              <FileUp className="size-4" aria-hidden />
              <span className="hidden sm:inline">Charger une autre maquette</span>
            </Button>
            <Button
              className="size-9 rounded-md border-[#20362d]/20 bg-[#f7f8f3] text-[#263d35] hover:bg-[#e7ece5]"
              onClick={resetCamera}
              size="icon"
              type="button"
              variant="outline"
              aria-label="Réinitialiser la vue caméra"
            >
              <RotateCcw className="size-4" aria-hidden />
            </Button>
          </div>
        </header>
      ) : null}

      {/* Panneau de coupe : curseur pour abaisser le plan et voir l'interieur */}
      {isLoaded && sectionEnabled && sectionRange ? (
        <div className="absolute right-4 top-20 z-10 w-72 rounded-md border border-[#20362d]/15 bg-[#f7f8f3]/95 p-3 text-xs shadow-sm backdrop-blur md:right-6">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <Scissors className="size-4 shrink-0 text-[#263d35]" aria-hidden />
              <p className="truncate font-semibold text-[#263d35]">Plan de coupe horizontal</p>
            </div>
            <span className="shrink-0 font-mono text-[#607067]">Z = {sectionHeight.toFixed(2)} m</span>
          </div>
          <input
            className="mt-3 w-full accent-[#263d35]"
            type="range"
            min={sectionRange.min}
            max={sectionRange.max}
            step={(sectionRange.max - sectionRange.min) / 200 || 0.01}
            value={sectionHeight}
            onChange={(event) => handleSectionHeightChange(Number(event.target.value))}
          />
          <p className="mt-2 leading-5 text-[#607067]">
            Abaissez le plan de coupe pour masquer les niveaux supérieurs et inspecter l&apos;intérieur.
          </p>
        </div>
      ) : null}

      <section
        className={`relative h-full ${isLoaded ? "pt-16" : ""}`}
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
            void handleIfcFile(file);
          }
        }}
      >
        <div ref={containerRef} className="h-full w-full" />

        {/* Ecran d'accueil epure : un seul bouton IFC au centre + spinner */}
        {!isLoaded ? (
          <div className="absolute inset-0 grid place-items-center p-6">
            <UploadPanel
              status={ifcStatus}
              error={error}
              isDragging={isDragging}
              onPick={openIfcPicker}
            />
          </div>
        ) : null}

        {isDragging && !isLoaded ? (
          <div className="pointer-events-none absolute inset-0 z-20 grid place-items-center bg-[#263d35]/15 backdrop-blur-sm">
            <div className="rounded-xl border-2 border-dashed border-[#263d35]/40 bg-[#f7f8f3] px-8 py-6 text-sm font-semibold text-[#263d35] shadow-sm">
              Déposez la maquette IFC
            </div>
          </div>
        ) : null}
      </section>

      {/* Panneaux discrets uniquement quand le modele est charge */}
      {isLoaded ? (
        <footer className="absolute bottom-4 left-4 right-4 z-10 grid gap-2 md:left-6 md:right-auto md:w-[420px]">
          <div className="grid grid-cols-3 overflow-hidden rounded-md border border-[#20362d]/15 bg-[#f7f8f3]/90 text-xs shadow-sm backdrop-blur">
            <Metric label="Éléments" value={ifcEntityCount} />
            <Metric label="Catégories IFC" value={ifcCategoryCount} />
            <Metric label="IfcGUID" value={ifcGuidCount} />
          </div>
          {diagnosticColoring ? <DiagnosticColorLegend coloring={diagnosticColoring} /> : null}
          <SelectionSummary
            selectedObject={selectedObject}
            message={selectionMessage}
            onClear={clearSelection}
          />
          {error ? (
            <div className="flex items-start gap-2 rounded-md border border-red-900/25 bg-red-50 px-3 py-2 text-xs text-red-900 shadow-sm">
              <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span>{error}</span>
            </div>
          ) : null}
        </footer>
      ) : null}
    </main>
  );
}

function UploadPanel({
  status,
  error,
  isDragging,
  onPick,
}: {
  status: string;
  error?: string;
  isDragging: boolean;
  onPick: () => void;
}) {
  const isInitializing = status === "idle" || status === "initializing";
  const isLoading = status === "loading";
  const isError = status === "error";
  const canPick = status === "ready" || status === "error";

  return (
    <div
      className={`w-full max-w-md rounded-2xl border bg-[#f7f8f3]/95 p-8 text-center shadow-sm backdrop-blur transition-colors ${
        isDragging ? "border-[#263d35]/50 ring-2 ring-[#263d35]/20" : "border-[#20362d]/15"
      }`}
    >
      <div className="mx-auto flex size-14 items-center justify-center rounded-xl bg-[#263d35] text-[#f3f5ef]">
        {isLoading || isInitializing ? (
          <Loader2 className="size-7 animate-spin" aria-hidden />
        ) : (
          <Box className="size-7" aria-hidden />
        )}
      </div>

      <h1 className="mt-5 text-lg font-semibold text-[#1b2d27]">Visualiseur de Diagnostic BIM</h1>
      <p className="mt-1 text-xs font-medium uppercase tracking-wide text-[#90a097]">
        Maquette IFC — Ex-CNCB
      </p>

      <p className="mt-3 text-sm leading-6 text-[#607067]">
        {isLoading
          ? "Conversion de la maquette IFC en cours, veuillez patienter…"
          : isInitializing
            ? "Initialisation du moteur de rendu IFC…"
            : "Chargez la maquette IFC pour visualiser le bâtiment et ses pathologies par niveau de gravité."}
      </p>

      <Button
        className="mt-6 h-11 w-full gap-2 rounded-lg bg-[#263d35] px-4 text-sm font-medium text-[#f3f5ef] hover:bg-[#1b2d27]"
        disabled={!canPick}
        onClick={onPick}
        type="button"
      >
        {isLoading ? (
          <Loader2 className="size-4 animate-spin" aria-hidden />
        ) : (
          <FileUp className="size-4" aria-hidden />
        )}
        {isLoading ? "Chargement…" : isError ? "Charger une autre maquette IFC" : "Charger la maquette IFC"}
      </Button>

      {!isLoading ? (
        <p className="mt-3 text-xs text-[#90a097]">
          Format IFC (.ifc) &mdash; glisser-déposer accepté
        </p>
      ) : null}

      {isError && error ? (
        <div className="mt-4 flex items-start gap-2 rounded-md border border-red-900/25 bg-red-50 px-3 py-2 text-left text-xs text-red-900">
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>{error}</span>
        </div>
      ) : null}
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

function DiagnosticColorLegend({ coloring }: { coloring: DiagnosticColoringResult }) {
  return (
    <div className="rounded-md border border-[#20362d]/15 bg-[#f7f8f3]/90 p-3 text-xs shadow-sm backdrop-blur">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <AlertCircle className="size-4 shrink-0 text-[#263d35]" aria-hidden />
          <p className="truncate font-semibold text-[#263d35]">Pathologies par niveau de gravité</p>
        </div>
        <p className="shrink-0 text-[#607067]">
          {coloring.matched.toLocaleString("fr-FR")} / {coloring.expected.toLocaleString("fr-FR")} localisés
        </p>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <LegendItem color="#f50a0a" label="4 · Critique" value={coloring.critical} />
        <LegendItem color="#f7ba0a" label="3 · Élevé" value={coloring.high} />
        <LegendItem color="#fffe95" label="2 · Moyen" value={coloring.medium} />
        <LegendItem color="#16a34a" label="1 · Faible" value={coloring.low} />
        <LegendItem color="#7c3aed" label="Non classé" value={coloring.unknown} />
      </div>
      {coloring.unmatched > 0 ? (
        <p className="mt-2 text-[#8a5a1f]">
          {coloring.unmatched.toLocaleString("fr-FR")} élément(s) du registre non localisé(s) dans la maquette chargée.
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
    <div className="rounded-md border border-[#20362d]/15 bg-[#f7f8f3]/90 p-3 text-xs shadow-sm backdrop-blur">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <MousePointer2 className="size-4 shrink-0 text-[#263d35]" aria-hidden />
          <p className="truncate font-semibold text-[#263d35]">Élément sélectionné</p>
        </div>
        {selectedObject ? (
          <button className="shrink-0 text-[#607067] hover:text-[#263d35]" onClick={onClear} type="button">
            Effacer
          </button>
        ) : null}
      </div>
      {selectedObject ? (
        <div className="mt-3 grid gap-2">
          <Field label="IfcGUID" value={selectedObject.guid ?? "Non disponible"} mono />
          <Field label="Désignation" value={selectedObject.name ?? "Non renseignée"} />
          <Field label="Catégorie IFC" value={selectedObject.category ?? "Non renseignée"} />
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
                Voir la fiche de diagnostic
              </Button>
              <PathologyDetailDialog
                detail={cncbDiagnostic}
                open={detailOpen}
                onOpenChange={setDetailOpen}
              />
            </div>
          ) : (
            <p className="border-t border-[#20362d]/10 pt-2 leading-5 text-[#607067]">
              Aucune pathologie enregistrée pour cet élément (hors Pset_DiagnosticCNCB).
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
  const imagePath = getPathologyImagePath(pathology);
  const [imageStatus, setImageStatus] = useState<"loading" | "loaded" | "error">("loading");

  useEffect(() => {
    if (open) {
      setImageStatus("loading");
    }
  }, [imagePath, open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{pathology.titreFiche}</DialogTitle>
          <DialogDescription>
            {element.typeElement} · Niveau {element.niveau} · IfcGUID {element.ifcGuid}
          </DialogDescription>
        </DialogHeader>
        <div className="max-h-[calc(86vh-5rem)] space-y-4 overflow-y-auto p-4 text-xs">
          <figure className="overflow-hidden rounded-md border border-[#20362d]/10 bg-[#eef0ea]">
            {imageStatus === "error" ? (
              <div className="flex h-64 flex-col items-center justify-center gap-1 px-4 text-center text-[#8a5a1f]">
                <AlertCircle className="size-6" aria-hidden />
                <span>Image indisponible</span>
                <span className="font-mono text-[10px] text-[#607067]">{imagePath}</span>
              </div>
            ) : (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                alt={pathology.documentationPhotographique?.legende ?? pathology.typePathologie}
                className="block h-64 w-full bg-white object-contain"
                onError={() => setImageStatus("error")}
                onLoad={() => setImageStatus("loaded")}
                src={imagePath}
              />
            )}
            {pathology.documentationPhotographique?.legende ? (
              <figcaption className="border-t border-[#20362d]/10 bg-[#f7f8f3] px-3 py-2 text-[11px] text-[#607067]">
                {pathology.documentationPhotographique.legende}
              </figcaption>
            ) : null}
          </figure>

          <div className="grid gap-2 md:grid-cols-3">
            <DetailMetric label="Fiche de diagnostic" value={pathology.ficheRef} />
            <DetailMetric label="Niveau de gravité" value={`${pathology.gravite.niveau} · ${pathology.gravite.libelle}`} />
            <DetailMetric label="Catégorie IFC" value={pathology.categorieIfc} />
          </div>

          <DetailSection title="Type de pathologie">
            <p>{pathology.typePathologie}</p>
            <p className="mt-2 text-[#607067]">{pathology.description}</p>
          </DetailSection>

          <DetailSection title="Localisation">
            <p>{pathology.localisationGenerale}</p>
          </DetailSection>

          <DetailList title="Causes probables" items={pathology.causesProbables} />
          <DetailList title="Mesures curatives" items={pathology.mesuresCuratives} />
          <DetailList title="Mesures préventives" items={pathology.mesuresPreventives} />
        </div>
      </DialogContent>
    </Dialog>
  );
}

function getPathologyImagePath(pathology: CncbDiagnosticDetail["pathology"]): string {
  if (pathology.imagePath) {
    return normalizePathologyImagePath(pathology.imagePath);
  }

  return pathology.ficheNumero === 5
    ? "/images/images5.png"
    : `/images/images${pathology.ficheNumero}.jpg`;
}

function normalizePathologyImagePath(path: string): string {
  return path.replace(/\/images\/images\s+(\d+)\.(jpg|jpeg|png|webp)$/i, "/images/images$1.$2");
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

function readErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }

  return "Une erreur inconnue est survenue.";
}
