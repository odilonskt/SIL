"use client";

import { useState } from "react";

import Link from "next/link";
import { useTranslations } from "next-intl";

import { PLATFORM_LABEL, type SocialConnection } from "@/components/automations/types";
import { ChannelLogo } from "@/components/brand/platform-logo";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LiveRegion } from "@/components/ui/live-region";
import {
  addChannelListItem,
  createChannelList,
  deleteChannelList,
  removeChannelListItem,
  renameChannelList,
  type ChannelList,
} from "@/lib/api";
import { getApiErrorMessage, getApiErrorStatus } from "@/lib/errors";

const SELECT_CLASS =
  "h-9 min-w-0 flex-1 rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-11";
const LINK_CLASS = "font-medium text-foreground underline underline-offset-4 hover:no-underline";

interface ChannelListsManagerProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly lists: readonly ChannelList[];
  readonly connections: readonly SocialConnection[];
  readonly onListsChange: (lists: ChannelList[]) => void;
}

type Problem =
  | { readonly kind: "duplicate" }
  | { readonly kind: "plan"; readonly message: string }
  | { readonly kind: "generic" };

function connectionLabel(connection: SocialConnection): string {
  return `${connection.label} (${PLATFORM_LABEL[connection.platform] ?? connection.platform})`;
}

/** Gerencia as listas de canais (contrato do PR #376) sem sair da tela de composição. */
export function ChannelListsManager({
  open,
  onOpenChange,
  lists,
  connections,
  onListsChange,
}: ChannelListsManagerProps) {
  const t = useTranslations("Composer");
  const [newName, setNewName] = useState("");
  const [nameError, setNameError] = useState("");
  const [problem, setProblem] = useState<Problem | null>(null);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [renameError, setRenameError] = useState("");
  const [toDelete, setToDelete] = useState<ChannelList | null>(null);
  const [toAdd, setToAdd] = useState<Record<string, string>>({});

  const replaceList = (updated: ChannelList) =>
    onListsChange(lists.map((list) => (list.id === updated.id ? updated : list)));

  /** Executa uma chamada da API e traduz 403 (teto do plano) e 409 (nome repetido) em estados da tela. */
  const run = async (
    action: () => Promise<void>,
    successMessage: string,
    onDuplicate?: () => void
  ): Promise<boolean> => {
    setBusy(true);
    setProblem(null);
    setStatus("");
    try {
      await action();
      setStatus(successMessage);
      return true;
    } catch (error) {
      const code = getApiErrorStatus(error);
      if (code === 409 && onDuplicate) {
        onDuplicate();
        setProblem({ kind: "duplicate" });
      } else if (code === 403) {
        setProblem({ kind: "plan", message: getApiErrorMessage(error, t("lists.failed")) });
      } else {
        setProblem({ kind: "generic" });
      }
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    const name = newName.trim();
    if (!name) {
      setNameError(t("lists.nameRequired"));
      return;
    }
    setNameError("");
    let created: ChannelList | undefined;
    const ok = await run(
      async () => {
        created = await createChannelList(name);
      },
      t("lists.created"),
      () => setNameError(t("lists.duplicate"))
    );
    if (ok && created) {
      onListsChange([...lists, created]);
      setNewName("");
    }
  };

  const handleRename = async (event: React.FormEvent, list: ChannelList) => {
    event.preventDefault();
    const name = renameValue.trim();
    if (!name) {
      setRenameError(t("lists.nameRequired"));
      return;
    }
    setRenameError("");
    let updated: ChannelList | undefined;
    const ok = await run(
      async () => {
        updated = await renameChannelList(list.id, name);
      },
      t("lists.renamed"),
      () => setRenameError(t("lists.duplicate"))
    );
    if (ok && updated) {
      replaceList(updated);
      setRenamingId(null);
    }
  };

  const handleDelete = async () => {
    const target = toDelete;
    if (!target) {
      return;
    }
    const ok = await run(() => deleteChannelList(target.id), t("lists.deleted"));
    setToDelete(null);
    if (ok) {
      onListsChange(lists.filter((list) => list.id !== target.id));
    }
  };

  const handleAddItem = async (list: ChannelList) => {
    const connectionId = toAdd[list.id];
    if (!connectionId) {
      return;
    }
    let updated: ChannelList | undefined;
    const ok = await run(async () => {
      updated = await addChannelListItem(list.id, connectionId);
    }, t("lists.itemAdded"));
    if (ok && updated) {
      replaceList(updated);
      setToAdd((current) => ({ ...current, [list.id]: "" }));
    }
  };

  const handleRemoveItem = async (list: ChannelList, connectionId: string) => {
    let updated: ChannelList | undefined;
    const ok = await run(async () => {
      updated = await removeChannelListItem(list.id, connectionId);
    }, t("lists.itemRemoved"));
    if (ok && updated) {
      replaceList(updated);
    }
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{t("lists.title")}</DialogTitle>
            <DialogDescription>{t("lists.description")}</DialogDescription>
          </DialogHeader>

          <LiveRegion>{status}</LiveRegion>

          {problem && (
            <Alert variant="destructive">
              <AlertDescription>
                {problem.kind === "duplicate" && t("lists.duplicate")}
                {problem.kind === "generic" && t("lists.failed")}
                {problem.kind === "plan" && (
                  <>
                    {problem.message}{" "}
                    <Link href="/precos" className={LINK_CLASS}>
                      {t("errors.plans")}
                    </Link>
                  </>
                )}
              </AlertDescription>
            </Alert>
          )}

          <form onSubmit={(event) => void handleCreate(event)} className="space-y-2" noValidate>
            <Label htmlFor="channel-list-new-name">{t("lists.newName")}</Label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                id="channel-list-new-name"
                value={newName}
                maxLength={60}
                onChange={(event) => setNewName(event.target.value)}
                aria-invalid={nameError ? true : undefined}
                aria-describedby={nameError ? "channel-list-new-name-error" : undefined}
              />
              <Button type="submit" disabled={busy}>
                {busy ? t("lists.creating") : t("lists.create")}
              </Button>
            </div>
            {nameError && (
              <p id="channel-list-new-name-error" role="alert" className="text-sm text-destructive">
                {nameError}
              </p>
            )}
          </form>

          {lists.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("lists.empty")}</p>
          ) : (
            <ul className="space-y-4">
              {lists.map((list) => {
                const inList = new Set(list.items.map((item) => item.socialConnection.id));
                const available = connections.filter((connection) => !inList.has(connection.id));
                const hasInactive = list.items.some((item) => !item.socialConnection.isActive);
                const selectId = `channel-list-add-${list.id}`;
                return (
                  <li key={list.id} className="space-y-3 rounded-lg border border-border p-4">
                    {renamingId === list.id ? (
                      <form
                        onSubmit={(event) => void handleRename(event, list)}
                        className="space-y-2"
                        noValidate
                      >
                        <Label htmlFor={`channel-list-rename-${list.id}`}>
                          {t("lists.renameLabel", { name: list.name })}
                        </Label>
                        <div className="flex flex-col gap-2 sm:flex-row">
                          <Input
                            id={`channel-list-rename-${list.id}`}
                            value={renameValue}
                            maxLength={60}
                            autoFocus
                            onChange={(event) => setRenameValue(event.target.value)}
                            aria-invalid={renameError ? true : undefined}
                            aria-describedby={
                              renameError ? `channel-list-rename-error-${list.id}` : undefined
                            }
                          />
                          <Button type="submit" disabled={busy}>
                            {t("lists.save")}
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => {
                              setRenamingId(null);
                              setRenameError("");
                            }}
                          >
                            {t("lists.cancel")}
                          </Button>
                        </div>
                        {renameError && (
                          <p
                            id={`channel-list-rename-error-${list.id}`}
                            role="alert"
                            className="text-sm text-destructive"
                          >
                            {renameError}
                          </p>
                        )}
                      </form>
                    ) : (
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="break-words font-medium text-foreground">{list.name}</h3>
                          <p className="text-xs text-muted-foreground">
                            {t("lists.itemsCount", { count: list.items.length })}
                          </p>
                        </div>
                        <div className="flex gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            aria-label={`${t("lists.rename")}: ${list.name}`}
                            onClick={() => {
                              setRenamingId(list.id);
                              setRenameValue(list.name);
                              setRenameError("");
                            }}
                          >
                            {t("lists.rename")}
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            aria-label={`${t("lists.delete")}: ${list.name}`}
                            onClick={() => setToDelete(list)}
                          >
                            {t("lists.delete")}
                          </Button>
                        </div>
                      </div>
                    )}

                    {list.items.length === 0 ? (
                      <p className="text-sm text-muted-foreground">{t("lists.noItems")}</p>
                    ) : (
                      <ul className="space-y-1">
                        {list.items.map(({ socialConnection }) => (
                          <li
                            key={socialConnection.id}
                            className="flex items-center justify-between gap-2 text-sm"
                          >
                            <span className="flex min-w-0 items-center gap-2 break-words text-foreground">
                              <ChannelLogo
                                platform={socialConnection.platform}
                                size={16}
                                decorative
                                muted={!socialConnection.isActive}
                              />
                              <span className="min-w-0">
                                {socialConnection.label}{" "}
                                <span className="text-muted-foreground">
                                  {PLATFORM_LABEL[
                                    socialConnection.platform as keyof typeof PLATFORM_LABEL
                                  ] ?? socialConnection.platform}
                                  {!socialConnection.isActive && ` - ${t("lists.inactive")}`}
                                </span>
                              </span>
                            </span>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              disabled={busy}
                              aria-label={t("lists.removeChannel", {
                                label: socialConnection.label,
                              })}
                              onClick={() => void handleRemoveItem(list, socialConnection.id)}
                            >
                              {t("lists.delete")}
                            </Button>
                          </li>
                        ))}
                      </ul>
                    )}
                    {hasInactive && (
                      <p className="text-xs text-muted-foreground">{t("lists.inactiveHelp")}</p>
                    )}

                    {available.length === 0 ? (
                      <p className="text-sm text-muted-foreground">{t("lists.noChannelsToAdd")}</p>
                    ) : (
                      <div className="space-y-1">
                        <Label htmlFor={selectId} className="sr-only">
                          {t("lists.addChannelLabel", { name: list.name })}
                        </Label>
                        <div className="flex gap-2">
                          <select
                            id={selectId}
                            className={SELECT_CLASS}
                            value={toAdd[list.id] ?? ""}
                            onChange={(event) =>
                              setToAdd((current) => ({ ...current, [list.id]: event.target.value }))
                            }
                          >
                            <option value="">
                              {t("lists.addChannelLabel", { name: list.name })}
                            </option>
                            {available.map((connection) => (
                              <option key={connection.id} value={connection.id}>
                                {connectionLabel(connection)}
                                {connection.isActive ? "" : ` - ${t("lists.inactive")}`}
                              </option>
                            ))}
                          </select>
                          <Button
                            type="button"
                            variant="outline"
                            disabled={busy || !toAdd[list.id]}
                            onClick={() => void handleAddItem(list)}
                          >
                            {t("lists.addChannel")}
                          </Button>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={toDelete !== null}
        title={t("lists.deleteTitle")}
        description={t("lists.deleteDescription", { name: toDelete?.name ?? "" })}
        confirmLabel={t("lists.delete")}
        destructive
        isPending={busy}
        onConfirm={() => void handleDelete()}
        onCancel={() => setToDelete(null)}
      />
    </>
  );
}
