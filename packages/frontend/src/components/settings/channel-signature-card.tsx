"use client";

import { useCallback, useEffect, useId, useState } from "react";

import { useTranslations } from "next-intl";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LiveRegion } from "@/components/ui/live-region";
import { LoadError } from "@/components/ui/load-error";
import { Skeleton } from "@/components/ui/skeleton";
import api from "@/lib/api";
import { getApiErrorMessage } from "@/lib/errors";

import {
  BRAND_LINK_MAX,
  BRAND_NAME_MAX,
  FOOTER_MAX,
  buildSignaturePreview,
  validateSignature,
  type SignatureFields,
} from "./channel-signature-rules";

const PLATFORMS = ["TELEGRAM", "WHATSAPP", "DISCORD"] as const;
type Platform = (typeof PLATFORMS)[number];

interface ChannelSignature {
  id: string;
  connectionId: string | null;
  platform: string | null;
  body: string;
  brandName: string | null;
  brandLink: string | null;
}

export function ChannelSignatureCard() {
  const t = useTranslations("ChannelSignature");
  const uid = useId();
  const [status, setStatus] = useState<"loading" | "error" | "ready">("loading");
  const [signatures, setSignatures] = useState<ChannelSignature[]>([]);
  const [platform, setPlatform] = useState<Platform>("TELEGRAM");

  const load = useCallback(async () => {
    setStatus("loading");
    try {
      const res = await api.get<ChannelSignature[]>("/channel-signatures");
      setSignatures(res.data);
      setStatus("ready");
    } catch {
      setStatus("error");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // A marca por plataforma é a que não está presa a uma conexão específica.
  const current = signatures.find((s) => s.platform === platform && !s.connectionId);

  const onSaved = (saved: ChannelSignature) =>
    setSignatures((prev) =>
      prev.some((s) => s.id === saved.id)
        ? prev.map((s) => (s.id === saved.id ? saved : s))
        : [...prev, saved]
    );

  return (
    <Card className="mt-6">
      <CardHeader>
        <CardTitle className="text-lg">{t("title")}</CardTitle>
        <p className="text-sm text-muted-foreground">{t("description")}</p>
      </CardHeader>
      <CardContent className="space-y-4">
        {status === "loading" && <Skeleton className="h-40" />}
        {status === "error" && (
          <LoadError message={t("loadError")} onRetry={() => void load()} retryLabel={t("retry")} />
        )}
        {status === "ready" && (
          <>
            <div className="space-y-1.5">
              <Label htmlFor={`${uid}-platform`}>{t("platform")}</Label>
              <select
                id={`${uid}-platform`}
                className="h-9 w-full rounded-md border bg-background px-2 text-sm"
                value={platform}
                onChange={(e) => setPlatform(e.target.value as Platform)}
              >
                {PLATFORMS.map((p) => (
                  <option key={p} value={p}>
                    {t(`platforms.${p}`)}
                  </option>
                ))}
              </select>
            </div>
            {/* key por canal: trocar de canal remonta o formulário com a marca daquele canal */}
            <SignatureForm key={platform} platform={platform} current={current} onSaved={onSaved} />
          </>
        )}
      </CardContent>
    </Card>
  );
}

function SignatureForm({
  platform,
  current,
  onSaved,
}: Readonly<{
  platform: Platform;
  current: ChannelSignature | undefined;
  onSaved: (signature: ChannelSignature) => void;
}>) {
  const t = useTranslations("ChannelSignature");
  const uid = useId();
  const [fields, setFields] = useState<SignatureFields>({
    brandName: current?.brandName ?? "",
    brandLink: current?.brandLink ?? "",
    body: current?.body ?? "",
  });
  const [showErrors, setShowErrors] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState("");

  const errors = validateSignature(fields);
  const preview = buildSignaturePreview(fields);

  const setField = (key: keyof SignatureFields, value: string) => {
    setSaved(false);
    setFields((prev) => ({ ...prev, [key]: value }));
  };

  const save = async () => {
    setShowErrors(true);
    setSaved(false);
    setSaveError("");
    if (Object.keys(errors).length > 0) {
      return;
    }

    const body = fields.body.trim();
    const name = fields.brandName.trim();
    const link = fields.brandLink.trim();
    setIsSaving(true);
    try {
      const res = current
        ? await api.put<ChannelSignature>(`/channel-signatures/${current.id}`, {
            body,
            brandName: name || null,
            brandLink: link || null,
          })
        : await api.post<ChannelSignature>("/channel-signatures", {
            platform,
            body,
            ...(name && { brandName: name }),
            ...(link && { brandLink: link }),
          });
      onSaved(res.data);
      setSaved(true);
    } catch (err) {
      setSaveError(getApiErrorMessage(err, t("saveError")));
    } finally {
      setIsSaving(false);
    }
  };

  const renderField = (
    key: keyof SignatureFields,
    label: string,
    hint: string,
    max: number,
    multiline = false
  ) => {
    const id = `${uid}-${key}`;
    const code = showErrors ? errors[key] : undefined;
    const common = {
      id,
      value: fields[key],
      "aria-invalid": code ? true : undefined,
      "aria-describedby": code ? `${id}-hint ${id}-error` : `${id}-hint`,
      onChange: (e: { target: { value: string } }) => setField(key, e.target.value),
    };
    return (
      <div className="space-y-1.5">
        <Label htmlFor={id}>{label}</Label>
        {multiline ? (
          <textarea
            {...common}
            rows={3}
            className="flex min-h-20 w-full rounded-md border border-input bg-transparent px-3 py-2 text-base shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-invalid:border-destructive md:text-sm"
          />
        ) : (
          <Input {...common} type={key === "brandLink" ? "url" : "text"} />
        )}
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint} · {t("counter", { count: fields[key].length, max })}
        </p>
        {code && (
          <p id={`${id}-error`} className="text-sm text-destructive">
            {t(`errors.${code}`)}
          </p>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {renderField(
        "brandName",
        t("brandName"),
        t("brandNameHint", { max: BRAND_NAME_MAX }),
        BRAND_NAME_MAX
      )}
      {renderField(
        "brandLink",
        t("brandLink"),
        t("brandLinkHint", { max: BRAND_LINK_MAX }),
        BRAND_LINK_MAX
      )}
      {renderField("body", t("footer"), t("footerHint", { max: FOOTER_MAX }), FOOTER_MAX, true)}

      <div className="space-y-1.5">
        <p className="text-sm font-medium">{t("previewTitle")}</p>
        <LiveRegion
          visible
          data-testid="signature-preview"
          className="rounded-md border bg-muted/40 p-3 text-sm"
        >
          {preview ? (
            <span className="whitespace-pre-wrap break-words">{preview}</span>
          ) : (
            <span className="text-muted-foreground">{t("previewEmpty")}</span>
          )}
        </LiveRegion>
      </div>

      {saveError && (
        <Alert variant="destructive">
          <AlertDescription>{saveError}</AlertDescription>
        </Alert>
      )}
      <LiveRegion visible={saved} className="text-sm text-muted-foreground">
        {saved ? t("saved") : ""}
      </LiveRegion>

      <Button type="button" onClick={() => void save()} disabled={isSaving}>
        {isSaving ? t("saving") : t("save")}
      </Button>
    </div>
  );
}
