"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import Link from "next/link";
import { useTranslations } from "next-intl";

import { useAuth } from "@/components/auth/auth-provider";
import { SessionRequired } from "@/components/auth/session-required";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LiveRegion } from "@/components/ui/live-region";
import { LoadError } from "@/components/ui/load-error";
import { Skeleton } from "@/components/ui/skeleton";
import { getCanvasDesign, updateCanvasDesign } from "@/lib/canvas/api";
import {
  canvasDocumentSchema,
  CANVAS_MAX_LAYERS,
  type CanvasDocument,
  type CanvasLayer,
} from "@/lib/canvas/document";
import { getCanvasErrorKind, type CanvasErrorKind } from "@/lib/canvas/errors";
import {
  createCanvasExport,
  getCanvasExport,
  safeExportUrl,
  uploadCanvasImage,
} from "@/lib/canvas/media";

import { CanvasPreview } from "./canvas-preview";
import { LayerForm } from "./layer-form";

const EXPORT_POLL_MS = 2000;
const EXPORT_MAX_POLLS = 30;

type Failure = CanvasErrorKind | "load";

const newLayerId = () => `l${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const nextZ = (doc: CanvasDocument) =>
  Math.min(999, Math.max(-1, ...doc.layers.map((l) => l.zIndex)) + 1);

export function CanvasEditorPage({ designId }: Readonly<{ designId: string }>) {
  const t = useTranslations("Canvas");
  const { user, isLoading: isAuthLoading } = useAuth();
  const [name, setName] = useState("");
  const [doc, setDoc] = useState<CanvasDocument | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [invalidDoc, setInvalidDoc] = useState(false);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [rights, setRights] = useState(false);
  const [exportUrl, setExportUrl] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const alive = useRef(true);
  const pendingJob = useRef<string | null>(null);
  const layersHeading = useRef<HTMLHeadingElement>(null);
  // Quem recebe o foco depois de a lista de camadas mudar: id da camada ou null (o título).
  const focusLayer = useRef<{ id: string | null } | null>(null);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const load = useCallback(async () => {
    setFailure(null);
    try {
      const design = await getCanvasDesign(designId);
      setName(design.name);
      setDoc(design.document);
      setSelectedId(design.document.layers[0]?.id ?? null);
    } catch (error) {
      setFailure(getCanvasErrorKind(error) === "not_found" ? "not_found" : "load");
    }
  }, [designId]);

  useEffect(() => {
    if (user) {
      void load();
    }
  }, [user, load]);

  useEffect(() => {
    const target = focusLayer.current;
    if (!target) {
      return;
    }
    focusLayer.current = null;
    const button = target.id ? document.getElementById(`canvas-layer-${target.id}`) : null;
    (button ?? layersHeading.current)?.focus();
  }, [doc]);

  // Aviso do navegador ao sair com mudanças não salvas (nunca perder o que foi digitado).
  useEffect(() => {
    if (!dirty) {
      return;
    }
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const edit = (next: CanvasDocument) => {
    setDoc(next);
    setDirty(true);
    setExportUrl(null);
  };

  const changeLayer = (layer: CanvasLayer) =>
    doc && edit({ ...doc, layers: doc.layers.map((l) => (l.id === layer.id ? layer : l)) });

  const removeLayer = (id: string) => {
    if (!doc) {
      return;
    }
    const layers = doc.layers.filter((l) => l.id !== id);
    edit({ ...doc, layers });
    setSelectedId(layers[0]?.id ?? null);
    focusLayer.current = { id: layers[0]?.id ?? null };
    setStatus(t("layerRemoved"));
  };

  const addLayer = (layer: CanvasLayer) => {
    if (!doc) {
      return;
    }
    if (doc.layers.length >= CANVAS_MAX_LAYERS) {
      setStatus(t("maxLayers", { max: CANVAS_MAX_LAYERS }));
      return;
    }
    edit({ ...doc, layers: [...doc.layers, layer] });
    setSelectedId(layer.id);
    focusLayer.current = { id: layer.id };
    setStatus(t("layerAdded"));
  };

  const addText = () =>
    doc &&
    addLayer({
      id: newLayerId(),
      type: "text",
      x: 60,
      y: 60,
      width: doc.width - 120,
      height: 160,
      rotation: 0,
      opacity: 1,
      zIndex: nextZ(doc),
      aiGenerated: false,
      text: t("newText"),
      fontFamily: "Inter",
      fontSize: 64,
      color: "#111111",
      align: "left",
    });

  const requestSave = () => {
    if (dirty) {
      void save();
    } else {
      setStatus(t("nothingToSave"));
    }
  };

  const goBack = (e: React.MouseEvent) => {
    if (dirty && !window.confirm(t("confirmLeave"))) {
      e.preventDefault();
    }
  };

  async function onFile(file: File | undefined) {
    if (!file || !doc) {
      return;
    }
    setBusy(true);
    setFailure(null);
    try {
      const upload = await uploadCanvasImage(file);
      // Cabe na largura do documento, mantendo a proporção da imagem.
      const width = Math.min(doc.width, upload.width);
      addLayer({
        id: newLayerId(),
        type: "image",
        x: 0,
        y: 0,
        width,
        height: Math.max(1, Math.round((width * upload.height) / upload.width)),
        rotation: 0,
        opacity: 1,
        zIndex: nextZ(doc),
        aiGenerated: false,
        uploadId: upload.id,
      });
    } catch (error) {
      setFailure(getCanvasErrorKind(error));
    } finally {
      setBusy(false);
    }
  }

  /** Valida a forma, salva e devolve se deu certo. O servidor continua sendo quem decide o que é válido. */
  async function save(): Promise<boolean> {
    if (!doc) {
      return false;
    }
    setFailure(null);
    setInvalidDoc(false);
    if (!canvasDocumentSchema.safeParse(doc).success || name.trim() === "") {
      setInvalidDoc(true);
      return false;
    }
    setStatus(t("saving"));
    try {
      await updateCanvasDesign(designId, { name: name.trim(), document: doc });
      setDirty(false);
      setStatus(t("saved"));
      return true;
    } catch (error) {
      setStatus("");
      setFailure(getCanvasErrorKind(error));
      return false;
    }
  }

  async function exportPng() {
    setBusy(true);
    setExportUrl(null);
    setExportError(null);
    try {
      if (dirty && !(await save())) {
        return;
      }
      setStatus(t("exporting"));
      // Depois do aviso de demora, o botão retoma o mesmo trabalho em vez de criar outro.
      let job = pendingJob.current
        ? await getCanvasExport(pendingJob.current)
        : await createCanvasExport(designId);
      for (let i = 0; i < EXPORT_MAX_POLLS && alive.current; i++) {
        pendingJob.current = null;
        if (job.status === "done") {
          const url = job.url ? safeExportUrl(job.url) : null;
          setExportUrl(url);
          setExportError(url ? null : "invalid_url");
          setStatus(url ? t("exported") : "");
          return;
        }
        if (job.status === "failed" || job.status === "expired") {
          setStatus("");
          setExportError(job.status);
          return;
        }
        pendingJob.current = job.id;
        await new Promise((r) => setTimeout(r, EXPORT_POLL_MS));
        if (!alive.current) {
          return;
        }
        job = await getCanvasExport(job.id);
      }
      if (alive.current) {
        setStatus(t("exportSlow"));
      }
    } catch (error) {
      if (alive.current) {
        setStatus("");
        setFailure(getCanvasErrorKind(error));
      }
    } finally {
      if (alive.current) {
        setBusy(false);
      }
    }
  }

  if (isAuthLoading) {
    return <Skeleton className="h-96 rounded-lg" />;
  }
  if (!user) {
    return <SessionRequired message={t("sessionRequired")} />;
  }
  if (failure === "load" || failure === "not_found") {
    return (
      <div className="space-y-4">
        <LoadError
          message={t(failure === "not_found" ? "errors.not_found" : "errorLoad")}
          onRetry={() => void load()}
          retryLabel={t("retry")}
        />
        <Link href="/canvas" className="text-sm underline">
          {t("backToList")}
        </Link>
      </div>
    );
  }
  if (!doc) {
    return <Skeleton className="h-96 rounded-lg" />;
  }

  const selected = doc.layers.find((l) => l.id === selectedId) ?? null;

  return (
    <div className="space-y-4">
      <Link href="/canvas" className="text-sm underline" onClick={goBack}>
        {t("backToList")}
      </Link>
      {exportError && (
        <Alert variant="destructive">
          <AlertDescription>{t(`exportErrors.${exportError}`)}</AlertDescription>
        </Alert>
      )}
      {failure && (
        <Alert variant="destructive">
          <AlertDescription>{t(`errors.${failure}`)}</AlertDescription>
        </Alert>
      )}
      {invalidDoc && (
        <Alert variant="destructive">
          <AlertDescription>{t("errors.invalid_local")}</AlertDescription>
        </Alert>
      )}
      <LiveRegion message={status} />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
        <CanvasPreview document={doc} selectedId={selectedId} />
        <div className="space-y-4">
          <div className="space-y-1">
            <Label htmlFor="canvas-name">{t("name")}</Label>
            <Input
              id="canvas-name"
              value={name}
              maxLength={120}
              onChange={(e) => {
                setName(e.target.value);
                setDirty(true);
              }}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              aria-disabled={busy || !dirty}
              className="aria-disabled:opacity-50"
              onClick={() => !busy && requestSave()}
            >
              {t("save")}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => void exportPng()}
            >
              {t("export")}
            </Button>
            {exportUrl && (
              <a
                href={exportUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="self-center text-sm underline"
              >
                {t("download")}
              </a>
            )}
          </div>
          {dirty && <p className="text-xs text-muted-foreground">{t("unsaved")}</p>}

          <section aria-labelledby="canvas-layers" className="space-y-2">
            <h2
              id="canvas-layers"
              ref={layersHeading}
              tabIndex={-1}
              className="text-base font-semibold outline-none"
            >
              {t("layers")}
            </h2>
            <ul className="space-y-1">
              {doc.layers.map((layer) => (
                <li key={layer.id}>
                  <Button
                    type="button"
                    size="sm"
                    variant={layer.id === selectedId ? "default" : "outline"}
                    id={`canvas-layer-${layer.id}`}
                    aria-pressed={layer.id === selectedId}
                    className="w-full justify-start"
                    onClick={() => setSelectedId(layer.id)}
                  >
                    {t(`layerTypes.${layer.type}`)}
                    {"text" in layer ? `: ${layer.text.slice(0, 24)}` : ""}
                  </Button>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="outline" onClick={addText}>
                {t("addText")}
              </Button>
            </div>
            <div className="space-y-2 rounded-lg border p-3">
              <div className="flex items-start gap-2">
                <input
                  id="canvas-rights"
                  type="checkbox"
                  className="mt-1 size-4 pointer-coarse:size-6"
                  checked={rights}
                  onChange={(e) => setRights(e.target.checked)}
                />
                <Label htmlFor="canvas-rights" className="font-normal pointer-coarse:min-h-11">
                  {t("rights")}
                </Label>
              </div>
              <Label htmlFor="canvas-upload">{t("addImage")}</Label>
              <Input
                id="canvas-upload"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                disabled={!rights || busy}
                onChange={(e) => {
                  void onFile(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </div>
          </section>

          {selected && (
            <section aria-labelledby="canvas-layer-edit" className="space-y-2">
              <h2 id="canvas-layer-edit" className="text-base font-semibold">
                {t("editLayer", { type: t(`layerTypes.${selected.type}`) })}
              </h2>
              <LayerForm
                key={selected.id}
                layer={selected}
                onChange={changeLayer}
                onRemove={() => removeLayer(selected.id)}
              />
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
