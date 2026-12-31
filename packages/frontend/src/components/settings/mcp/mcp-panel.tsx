"use client";

import { useState, type RefObject } from "react";

import { ArrowLeftRight } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { SiModelcontextprotocol } from "react-icons/si";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { LiveRegion } from "@/components/ui/live-region";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import api from "@/lib/api";
import { getApiErrorMessage } from "@/lib/errors";

import type { ApiKey } from "../types";

import { IntegrationLogo } from "./integration-logo";
import { activeKeys, BUILD_COMMANDS, type Assistant, type Integration } from "./integrations";

const TOOLS = [
  "products",
  "product",
  "links",
  "overview",
  "marketplaces",
  "topProducts",
  "linkPerformance",
  "channels",
  "draft",
  "publish",
] as const;

const MCP_LOGO = { icon: SiModelcontextprotocol, color: "#000000" };

function CodeBlock({ title, code }: Readonly<{ title: string; code: string }>) {
  const t = useTranslations("Mcp");
  return (
    <div className="overflow-hidden rounded-lg border border-border bg-muted">
      <div className="flex items-center justify-between gap-2 border-b border-border py-1 pe-1 ps-3">
        <span className="truncate text-xs text-muted-foreground">{title}</span>
        <CopyButton
          value={code}
          label={t("copy")}
          copiedText={t("copied")}
          failedText={t("copyFailed")}
          showCopied
        />
      </div>
      <pre tabIndex={0} dir="ltr" className="overflow-x-auto p-3 text-xs leading-5">
        <code>{code}</code>
      </pre>
    </div>
  );
}

/** Relê as chaves no servidor e diz, com a data real, se a desta conexão já foi usada. */
function ConnectionTest({
  assistant,
  onKeys,
}: Readonly<{ assistant: Assistant; onKeys: (keys: ApiKey[]) => void }>) {
  const t = useTranslations("Mcp");
  const locale = useLocale();
  const [result, setResult] = useState("");
  const [isTesting, setIsTesting] = useState(false);
  const name = assistant.keyName;

  const test = async () => {
    setIsTesting(true);
    setResult("");
    try {
      const { data } = await api.get<ApiKey[]>("/api-keys");
      onKeys(data);
      const [key] = activeKeys(data, name);
      if (!key) {
        setResult(t("testNoKey", { name }));
      } else if (!key.lastUsedAt) {
        setResult(t("testUnused", { name }));
      } else {
        const date = new Date(key.lastUsedAt).toLocaleString(locale);
        setResult(t("testUsed", { name, date }));
      }
    } catch (err) {
      setResult(getApiErrorMessage(err, t("testError")));
    } finally {
      setIsTesting(false);
    }
  };

  return (
    <div className="space-y-3">
      <Button type="button" onClick={() => void test()} disabled={isTesting}>
        {isTesting ? t("testing") : t("test")}
      </Button>
      {result && (
        <Alert>
          <AlertDescription>{result}</AlertDescription>
        </Alert>
      )}
      <LiveRegion message={result} />
    </div>
  );
}

function AssistantSteps({
  assistant,
  onKeys,
}: Readonly<{ assistant: Assistant; onKeys: (keys: ApiKey[]) => void }>) {
  const t = useTranslations("Mcp");
  const steps = [
    {
      title: t("stepKey"),
      body: (
        <>
          <p>{t("stepKeyBody", { name: assistant.keyName })}</p>
          <Link
            href="/settings/credentials"
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            {t("openCredentials")}
          </Link>
        </>
      ),
    },
    { title: t("stepBuild"), body: <CodeBlock title={t("atRoot")} code={BUILD_COMMANDS} /> },
    {
      title: t("stepRegister"),
      body: (
        <>
          <CodeBlock title={assistant.configFile} code={assistant.config} />
          <p className="text-muted-foreground">{t("plainTextWarning")}</p>
        </>
      ),
    },
    {
      title: t("stepTest"),
      body: (
        <>
          <p>{t("stepTestBody")}</p>
          <ConnectionTest assistant={assistant} onKeys={onKeys} />
        </>
      ),
    },
  ];

  return (
    <>
      <p className="text-sm text-muted-foreground">{t("requirements")}</p>
      <ol className="space-y-6 text-sm">
        {steps.map((step, index) => (
          <li key={step.title} className="min-w-0 space-y-2">
            <h3 className="font-semibold">
              {index + 1}. {step.title}
            </h3>
            {step.body}
          </li>
        ))}
      </ol>
      <details className="text-sm">
        <summary className="min-h-11 cursor-pointer py-3 font-medium">{t("toolsTitle")}</summary>
        <ul className="list-disc space-y-1 ps-5">
          {TOOLS.map((tool) => (
            <li key={tool}>{t(`tools.${tool}`)}</li>
          ))}
        </ul>
      </details>
      <Link href="/docs/mcp" className="text-sm underline underline-offset-4">
        {t("fullDocs")}
      </Link>
    </>
  );
}

export function McpPanel({
  integration,
  onClose,
  onKeys,
  returnFocusTo,
}: Readonly<{
  integration: Integration | null;
  /** Sem DialogTrigger o Radix não sabe para onde devolver o foco ao fechar. */
  returnFocusTo: RefObject<HTMLElement | null>;
  onClose: () => void;
  onKeys: (keys: ApiKey[]) => void;
}>) {
  const t = useTranslations("Mcp");

  return (
    <Sheet open={integration !== null} onOpenChange={(open) => !open && onClose()}>
      {integration && (
        <SheetContent
          side="right"
          closeLabel={t("close")}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            returnFocusTo.current?.focus();
          }}
          className="flex w-full flex-col overflow-y-auto sm:max-w-xl"
        >
          <SheetHeader>
            <div className="flex items-center justify-center gap-2 sm:justify-start">
              <IntegrationLogo integration={integration} />
              {integration.kind === "assistant" && (
                <>
                  <ArrowLeftRight className="size-4 text-muted-foreground" aria-hidden="true" />
                  <IntegrationLogo integration={MCP_LOGO} />
                </>
              )}
            </div>
            <SheetTitle>{integration.name}</SheetTitle>
            <SheetDescription>
              {integration.kind === "assistant"
                ? t("assistantHint")
                : t("channelHint", { name: integration.name })}
            </SheetDescription>
          </SheetHeader>
          {integration.kind === "assistant" ? (
            <AssistantSteps key={integration.id} assistant={integration} onKeys={onKeys} />
          ) : (
            <Link href={integration.href} className={buttonVariants()}>
              {t("openChannel", { name: integration.name })}
            </Link>
          )}
        </SheetContent>
      )}
    </Sheet>
  );
}
