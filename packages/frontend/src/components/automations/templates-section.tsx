"use client";

import { useState } from "react";

import { FileText, MoreHorizontal, Plus } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { EmptyState } from "@/components/ui/empty-state";
import api from "@/lib/api";
import { getApiErrorMessage } from "@/lib/errors";

import { TemplateFormDialog } from "./template-form-dialog";
import type { ContentTemplate, ProductOption } from "./types";

interface TemplatesSectionProps {
  templates: ContentTemplate[];
  previewProduct: ProductOption | undefined;
  /** Preset a aplicar ao abrir o formulário já na chegada (ex.: "cupom"). */
  initialPresetId?: string | null;
  onChanged: () => void;
}

export function TemplatesSection({
  templates,
  previewProduct,
  initialPresetId,
  onChanged,
}: Readonly<TemplatesSectionProps>) {
  const [isFormOpen, setIsFormOpen] = useState(!!initialPresetId);
  const [presetId, setPresetId] = useState(initialPresetId ?? null);
  const [editingTemplate, setEditingTemplate] = useState<ContentTemplate | null>(null);
  const [error, setError] = useState("");
  const [removing, setRemoving] = useState<ContentTemplate | null>(null);
  const [isRemoving, setIsRemoving] = useState(false);

  // Duplicar cria um template do usuário a partir do texto atual; o original não muda.
  const handleDuplicate = async (template: ContentTemplate) => {
    setError("");
    try {
      await api.post("/content-templates", {
        name: `Cópia de ${template.name}`.slice(0, 100),
        body: template.body,
      });
      onChanged();
    } catch (err) {
      setError(getApiErrorMessage(err, "Erro ao duplicar o template"));
    }
  };

  const handleRemove = async (template: ContentTemplate) => {
    setIsRemoving(true);
    setError("");
    try {
      await api.delete(`/content-templates/${template.id}`);
      onChanged();
    } catch (err) {
      setError(getApiErrorMessage(err, "Erro ao excluir o template"));
    } finally {
      setIsRemoving(false);
      setRemoving(null);
    }
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0">
        <CardTitle className="text-lg">Templates de conteúdo</CardTitle>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            setEditingTemplate(null);
            setIsFormOpen(true);
          }}
        >
          <Plus className="me-2 h-4 w-4" aria-hidden="true" />
          Novo template
        </Button>
      </CardHeader>
      <CardContent className="space-y-3">
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {templates.length === 0 ? (
          <EmptyState
            icon={FileText}
            title="Nenhum template criado ainda."
            description="O template define o texto que acompanha cada oferta publicada."
            as="h3"
            className="border-0"
          />
        ) : (
          <ul className="divide-y divide-border rounded-md border">
            {templates.map((template) => (
              <li
                key={template.id}
                className="flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-start sm:justify-between"
              >
                <div className="min-w-0 flex-1">
                  <span className="font-medium">{template.name}</span>
                  <p className="line-clamp-2 text-sm text-muted-foreground">{template.body}</p>
                </div>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="outline" size="sm" aria-label={`Ações de ${template.name}`}>
                      Ações
                      <MoreHorizontal className="ms-2 h-4 w-4" aria-hidden="true" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem
                      onClick={() => {
                        setEditingTemplate(template);
                        setIsFormOpen(true);
                      }}
                    >
                      Editar
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => void handleDuplicate(template)}>
                      Duplicar
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      className="text-destructive focus:text-destructive"
                      onClick={() => setRemoving(template)}
                    >
                      Excluir
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </li>
            ))}
          </ul>
        )}
      </CardContent>

      <TemplateFormDialog
        open={isFormOpen}
        onOpenChange={(open) => {
          setIsFormOpen(open);
          if (!open) {
            setPresetId(null);
          }
        }}
        initialPresetId={presetId}
        previewProduct={previewProduct}
        template={editingTemplate}
        onCreated={() => onChanged()}
      />

      <ConfirmDialog
        open={removing !== null}
        title="Excluir template"
        description={`Excluir o template "${removing?.name ?? ""}"? Campanhas que usam esse template vão parar de funcionar.`}
        confirmLabel="Excluir"
        destructive
        isPending={isRemoving}
        onConfirm={() => {
          if (removing) {
            void handleRemove(removing);
          }
        }}
        onCancel={() => setRemoving(null)}
      />
    </Card>
  );
}
