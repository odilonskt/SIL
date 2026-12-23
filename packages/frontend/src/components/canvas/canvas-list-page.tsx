"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { Image } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

import { useAuth } from "@/components/auth/auth-provider";
import { SessionRequired } from "@/components/auth/session-required";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { LiveRegion } from "@/components/ui/live-region";
import { LoadError } from "@/components/ui/load-error";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import {
  createCanvasDesign,
  deleteCanvasDesign,
  duplicateCanvasDesign,
  listCanvasDesigns,
  type CanvasDesignSummary,
} from "@/lib/canvas/api";
import { blankCanvasDocument } from "@/lib/canvas/blank";
import { CANVAS_FORMAT_NAMES, CANVAS_FORMATS, type CanvasFormat } from "@/lib/canvas/document";
import { getCanvasErrorKind } from "@/lib/canvas/errors";

export function CanvasListPage() {
  const t = useTranslations("Canvas");
  const tState = useTranslations("ScreenStates");
  const router = useRouter();
  const { user, isLoading: isAuthLoading } = useAuth();
  const [designs, setDesigns] = useState<CanvasDesignSummary[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [toDelete, setToDelete] = useState<CanvasDesignSummary | null>(null);
  const mineHeading = useRef<HTMLHeadingElement>(null);

  const load = useCallback(async () => {
    setLoadFailed(false);
    try {
      setDesigns((await listCanvasDesigns({ pageSize: 50 })).items);
    } catch {
      setDesigns([]);
      setLoadFailed(true);
    }
  }, []);

  useEffect(() => {
    if (user) {
      void load();
    }
  }, [user, load]);

  /** Roda uma ação do usuário e traduz o erro do contrato (limite do plano, 429...) numa frase pt-BR. */
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setActionError(null);
    try {
      await action();
    } catch (error) {
      setActionError(t(`errors.${getCanvasErrorKind(error)}`));
    } finally {
      setBusy(false);
    }
  }

  const create = (format: CanvasFormat) =>
    run(async () => {
      const design = await createCanvasDesign({
        name: t("newName", { format: t(`formats.${format}`) }),
        document: blankCanvasDocument(format),
      });
      router.push(`/canvas/${design.id}`);
    });

  const duplicate = (design: CanvasDesignSummary) =>
    run(async () => {
      await duplicateCanvasDesign(design.id);
      await load();
      setStatus(t("duplicated", { name: design.name }));
    });

  const confirmDelete = () =>
    run(async () => {
      if (!toDelete) {
        return;
      }
      await deleteCanvasDesign(toDelete.id);
      setStatus(t("deleted", { name: toDelete.name }));
      setToDelete(null);
      await load();
      mineHeading.current?.focus();
    });

  if (isAuthLoading) {
    return <Skeleton className="h-64 rounded-lg" />;
  }
  if (!user) {
    return <SessionRequired message={t("sessionRequired")} />;
  }

  let list;
  if (loadFailed) {
    list = (
      <LoadError message={t("errorLoad")} onRetry={() => void load()} retryLabel={t("retry")} />
    );
  } else if (designs === null) {
    list = (
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <Skeleton key={i} className="h-32 rounded-lg" />
        ))}
      </div>
    );
  } else if (designs.length === 0) {
    list = (
      <EmptyState icon={Image} title={tState("canvasTitle")} description={t("empty")} as="h3" />
    );
  } else {
    list = (
      <ul className="stagger-in grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {designs.map((design) => (
          <li key={design.id}>
            <Card>
              <CardContent className="space-y-3 p-4">
                <div>
                  <h3 className="break-words font-medium">{design.name}</h3>
                  <p className="text-sm text-muted-foreground">
                    {t(`formats.${design.format}`)} · {CANVAS_FORMATS[design.format].width}x
                    {CANVAS_FORMATS[design.format].height}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Link
                    href={`/canvas/${encodeURIComponent(design.id)}`}
                    className={buttonVariants({ size: "sm" })}
                    aria-label={t("openNamed", { name: design.name })}
                  >
                    {t("open")}
                  </Link>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    aria-label={t("duplicateNamed", { name: design.name })}
                    onClick={() => void duplicate(design)}
                  >
                    {t("duplicate")}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    aria-label={t("deleteNamed", { name: design.name })}
                    onClick={() => setToDelete(design)}
                  >
                    {t("delete")}
                  </Button>
                </div>
              </CardContent>
            </Card>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader description={t("intro")} />
      <section aria-labelledby="canvas-new" className="space-y-2">
        <h2 id="canvas-new" className="text-base font-semibold">
          {t("newTitle")}
        </h2>
        <div className="flex flex-wrap gap-2">
          {CANVAS_FORMAT_NAMES.map((format) => (
            <Button
              key={format}
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => void create(format)}
            >
              {t(`formats.${format}`)} ({CANVAS_FORMATS[format].width}x
              {CANVAS_FORMATS[format].height})
            </Button>
          ))}
        </div>
      </section>
      {actionError && !toDelete && (
        <Alert variant="destructive">
          <AlertDescription>
            {actionError}{" "}
            {actionError === t("errors.plan_limit") && (
              <Link href="/precos" className="underline">
                {t("seePlans")}
              </Link>
            )}
          </AlertDescription>
        </Alert>
      )}
      <LiveRegion message={status} />
      <section aria-labelledby="canvas-mine" className="space-y-3">
        <h2
          id="canvas-mine"
          ref={mineHeading}
          tabIndex={-1}
          className="text-base font-semibold outline-none"
        >
          {t("mineTitle")}
        </h2>
        {list}
      </section>
      <ConfirmDialog
        open={toDelete !== null}
        title={t("deleteTitle")}
        description={
          <>
            {t("deleteBody", { name: toDelete?.name ?? "" })}
            {actionError && (
              <span role="alert" className="mt-2 block font-medium text-destructive">
                {actionError}
              </span>
            )}
          </>
        }
        confirmLabel={t("delete")}
        destructive
        isPending={busy}
        onConfirm={() => void confirmDelete()}
        onCancel={() => {
          setToDelete(null);
          setActionError(null);
        }}
      />
    </div>
  );
}
