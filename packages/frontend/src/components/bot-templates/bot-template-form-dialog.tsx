"use client";

import { useEffect, useState } from "react";

import { zodResolver } from "@hookform/resolvers/zod";
import { Controller, useForm } from "react-hook-form";

import { PLATFORM_LABEL, type SocialPlatform } from "@/components/automations/types";
import { PLAN_TIER_LABEL } from "@/components/settings/types";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { getApiErrorMessage } from "@/lib/errors";

import {
  APPROVAL_MODES,
  botTemplateSchema,
  TIERS,
  type BotTemplateFormData,
} from "./bot-template-schema";
import {
  adminBotTemplatesApi,
  type AdminBotTemplate,
  type BotCategory,
  type BotOwnerCandidate,
  type BotTemplateInput,
} from "./bot-templates-api";

const APPROVAL_LABEL: Record<(typeof APPROVAL_MODES)[number], string> = {
  AUTOMATIC: "Automático",
  SEMI_AUTOMATIC: "Semi-automático (requer aprovação)",
  MANUAL: "Manual",
};

/** Produto fictício da prévia; variáveis do backend (`content/utils/render-template.ts`). */
const EXAMPLE_FACTS: Record<string, string> = {
  nome: "Fone Bluetooth Exemplo",
  preco: "R$ 129,90",
  preco_original: "R$ 179,90",
  desconto: "28%",
  link: "https://exemplo.com/r/abc123",
  cupom: "EXEMPLO10",
  validade: "31/12",
  marketplace: "Marketplace",
};

export function renderExample(body: string): string {
  return body.replace(/\{(\w+)\}/g, (match, key: string) => EXAMPLE_FACTS[key] ?? match);
}

const EMPTY: BotTemplateFormData = {
  name: "",
  description: "",
  body: "",
  categoryIds: [],
  platforms: [],
  minTier: "FREE",
  ownerUserId: "",
  intervalMinutes: "60",
  approvalMode: "AUTOMATIC",
  minPrice: "",
  maxPrice: "",
  minDiscountPercent: "",
  minRating: "",
  repeatCooldownHours: "24",
  isActive: true,
};

function toForm(t: AdminBotTemplate): BotTemplateFormData {
  const text = (n: number | null) => (n === null ? "" : String(n));
  return {
    name: t.name,
    description: t.description,
    body: t.body,
    categoryIds: t.categoryIds,
    platforms: t.platforms,
    minTier: t.minTier as BotTemplateFormData["minTier"],
    ownerUserId: t.ownerUserId ?? "",
    intervalMinutes: String(t.intervalMinutes),
    approvalMode: t.approvalMode as BotTemplateFormData["approvalMode"],
    minPrice: text(t.minPrice),
    maxPrice: text(t.maxPrice),
    minDiscountPercent: text(t.minDiscountPercent),
    minRating: text(t.minRating),
    repeatCooldownHours: String(t.repeatCooldownHours),
    isActive: t.isActive,
  };
}

function toInput(d: BotTemplateFormData): BotTemplateInput {
  const num = (v: string) => (v.trim() === "" ? undefined : Number(v));
  return {
    name: d.name,
    description: d.description,
    body: d.body,
    categoryIds: d.categoryIds,
    platforms: d.platforms as SocialPlatform[],
    minTier: d.minTier,
    ownerUserId: d.ownerUserId || undefined,
    intervalMinutes: Number(d.intervalMinutes),
    approvalMode: d.approvalMode,
    minPrice: num(d.minPrice),
    maxPrice: num(d.maxPrice),
    minDiscountPercent: num(d.minDiscountPercent),
    minRating: num(d.minRating),
    repeatCooldownHours: Number(d.repeatCooldownHours),
    isActive: d.isActive,
  };
}

interface Props {
  readonly open: boolean;
  /** Modelo em edição; `null` = criar. */
  readonly editing: AdminBotTemplate | null;
  readonly onOpenChange: (open: boolean) => void;
  readonly onSaved: (saved: AdminBotTemplate) => void;
}

function ToggleList({
  legend,
  options,
  value,
  onChange,
  error,
}: Readonly<{
  legend: string;
  options: { id: string; label: string }[];
  value: string[];
  onChange: (next: string[]) => void;
  error?: string;
}>) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium">{legend}</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {options.map((o) => (
          <div key={o.id} className="flex items-center gap-2">
            <Checkbox
              id={`${legend}-${o.id}`}
              checked={value.includes(o.id)}
              onCheckedChange={(on) => {
                onChange(on === true ? [...value, o.id] : value.filter((v) => v !== o.id));
              }}
            />
            <Label htmlFor={`${legend}-${o.id}`} className="text-sm font-normal">
              {o.label}
            </Label>
          </div>
        ))}
      </div>
      {error && <p className="mt-1 text-sm text-destructive">{error}</p>}
    </fieldset>
  );
}

/** Dono do bot: busca pelo `GET /users?search=` (ADMIN); sem escolha = bot genérico do SIL. */
function OwnerPicker({
  value,
  initialName,
  onChange,
}: Readonly<{ value: string; initialName?: string; onChange: (id: string) => void }>) {
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<BotOwnerCandidate[]>([]);
  const [owner, setOwner] = useState<BotOwnerCandidate | null>(null);
  const [message, setMessage] = useState("");

  const run = async () => {
    setMessage("");
    try {
      const users = await adminBotTemplatesApi.searchUsers(search);
      setResults(users);
      if (users.length === 0) {
        setMessage("Nenhum usuário encontrado");
      }
    } catch (err) {
      setMessage(getApiErrorMessage(err, "Erro ao buscar usuários"));
    }
  };

  let current = "Genérico do SIL (vale para todos)";
  if (value) {
    // Só o nome: o e-mail aparece apenas nos resultados da busca.
    current = owner?.id === value ? owner.name : (initialName ?? `Cliente ${value}`);
  }

  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium">Dono do bot</legend>
      <p className="mb-2 text-sm text-muted-foreground">{current}</p>
      <div className="flex gap-2">
        <Input
          aria-label="Buscar cliente por nome ou e-mail"
          placeholder="Buscar cliente por nome ou e-mail"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void run();
            }
          }}
        />
        <Button type="button" variant="outline" onClick={() => void run()}>
          Buscar
        </Button>
        {value && (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setOwner(null);
              onChange("");
            }}
          >
            Tornar genérico
          </Button>
        )}
      </div>
      {message && <p className="mt-1 text-sm text-muted-foreground">{message}</p>}
      <ul className="mt-2 space-y-1">
        {results.map((u) => (
          <li key={u.id}>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setOwner(u);
                onChange(u.id);
                setResults([]);
              }}
            >
              {u.name} ({u.email})
            </Button>
          </li>
        ))}
      </ul>
    </fieldset>
  );
}

export function BotTemplateFormDialog({ open, editing, onOpenChange, onSaved }: Props) {
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const [categories, setCategories] = useState<BotCategory[]>([]);

  const {
    register,
    control,
    handleSubmit,
    reset,
    watch,
    formState: { errors },
  } = useForm<BotTemplateFormData>({
    resolver: zodResolver(botTemplateSchema),
    defaultValues: EMPTY,
  });

  useEffect(() => {
    if (!open) {
      return;
    }
    reset(editing ? toForm(editing) : EMPTY);
    setError("");
    adminBotTemplatesApi
      .categories()
      .then(setCategories)
      .catch((err: unknown) => {
        setError(getApiErrorMessage(err, "Erro ao carregar as categorias"));
      });
  }, [open, editing, reset]);

  const onSubmit = async (data: BotTemplateFormData) => {
    setIsSaving(true);
    setError("");
    try {
      const input = toInput(data);
      const saved = editing
        ? await adminBotTemplatesApi.update(editing.id, input)
        : await adminBotTemplatesApi.create(input);
      onSaved(saved);
      onOpenChange(false);
    } catch (err) {
      setError(getApiErrorMessage(err, "Erro ao salvar o bot"));
    } finally {
      setIsSaving(false);
    }
  };

  const fieldError = (msg?: string) =>
    msg ? <p className="mt-1 text-sm text-destructive">{msg}</p> : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{editing ? "Editar bot pronto" : "Novo bot pronto"}</DialogTitle>
          <DialogDescription>
            Modelo que o cliente ativa na galeria de bots prontos. Sem dono, o bot vale para todos
            os clientes do plano.
          </DialogDescription>
        </DialogHeader>

        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <form onSubmit={(e) => void handleSubmit(onSubmit)(e)} className="space-y-4" noValidate>
          <div>
            <Label htmlFor="bt-name" className="mb-2 block text-sm font-medium">
              Nome
            </Label>
            <Input id="bt-name" {...register("name")} disabled={isSaving} />
            {fieldError(errors.name?.message)}
          </div>
          <div>
            <Label htmlFor="bt-description" className="mb-2 block text-sm font-medium">
              Descrição
            </Label>
            <Input id="bt-description" {...register("description")} disabled={isSaving} />
            {fieldError(errors.description?.message)}
          </div>
          <div>
            <Label htmlFor="bt-body" className="mb-2 block text-sm font-medium">
              Texto (variáveis:{" "}
              {Object.keys(EXAMPLE_FACTS)
                .map((k) => `{${k}}`)
                .join(" ")}
              )
            </Label>
            <textarea
              id="bt-body"
              rows={4}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              {...register("body")}
              disabled={isSaving}
            />
            {fieldError(errors.body?.message)}
            <p className="mt-2 text-xs font-medium text-muted-foreground">
              Exemplo (produto fictício)
            </p>
            <p
              data-testid="bt-preview"
              className="whitespace-pre-wrap rounded-md border border-dashed border-border p-2 text-sm"
            >
              {renderExample(watch("body"))}
            </p>
          </div>

          <Controller
            name="categoryIds"
            control={control}
            render={({ field }) => (
              <ToggleList
                legend="Categorias"
                options={categories.map((c) => ({ id: c.id, label: c.name }))}
                value={field.value}
                onChange={field.onChange}
                error={errors.categoryIds?.message}
              />
            )}
          />
          <Controller
            name="platforms"
            control={control}
            render={({ field }) => (
              <ToggleList
                legend="Plataformas"
                options={(Object.keys(PLATFORM_LABEL) as SocialPlatform[]).map((p) => ({
                  id: p,
                  label: PLATFORM_LABEL[p],
                }))}
                value={field.value}
                onChange={field.onChange}
                error={errors.platforms?.message}
              />
            )}
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label className="mb-2 block text-sm font-medium">Plano mínimo</Label>
              <Controller
                name="minTier"
                control={control}
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange} disabled={isSaving}>
                    <SelectTrigger aria-label="Plano mínimo">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {TIERS.map((t) => (
                        <SelectItem key={t} value={t}>
                          {PLAN_TIER_LABEL[t]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </div>
            <div>
              <Label className="mb-2 block text-sm font-medium">Aprovação</Label>
              <Controller
                name="approvalMode"
                control={control}
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange} disabled={isSaving}>
                    <SelectTrigger aria-label="Aprovação">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {APPROVAL_MODES.map((m) => (
                        <SelectItem key={m} value={m}>
                          {APPROVAL_LABEL[m]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </div>
          </div>

          <Controller
            name="ownerUserId"
            control={control}
            render={({ field }) => (
              <OwnerPicker
                value={field.value}
                initialName={editing?.owner?.id === field.value ? editing.owner.name : undefined}
                onChange={field.onChange}
              />
            )}
          />

          <div className="grid gap-4 sm:grid-cols-2">
            {(
              [
                ["intervalMinutes", "Intervalo (minutos, mínimo 5)"],
                ["repeatCooldownHours", "Não repetir produto por (horas)"],
                ["minPrice", "Preço mínimo (opcional)"],
                ["maxPrice", "Preço máximo (opcional)"],
                ["minDiscountPercent", "Desconto mínimo % (opcional)"],
                ["minRating", "Nota mínima 0 a 5 (opcional)"],
              ] as const
            ).map(([name, label]) => (
              <div key={name}>
                <Label htmlFor={`bt-${name}`} className="mb-2 block text-sm font-medium">
                  {label}
                </Label>
                <Input
                  id={`bt-${name}`}
                  inputMode="decimal"
                  {...register(name)}
                  disabled={isSaving}
                />
                {fieldError(errors[name]?.message)}
              </div>
            ))}
          </div>

          <Controller
            name="isActive"
            control={control}
            render={({ field }) => (
              <div className="flex items-center gap-2">
                <Checkbox
                  id="bt-active"
                  checked={field.value}
                  onCheckedChange={(on) => {
                    field.onChange(on === true);
                  }}
                />
                <Label htmlFor="bt-active" className="text-sm font-normal">
                  Ativo (aparece na galeria dos clientes)
                </Label>
              </div>
            )}
          />

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                onOpenChange(false);
              }}
              disabled={isSaving}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={isSaving}>
              {isSaving ? "Salvando..." : "Salvar"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
