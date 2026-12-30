"use client";

import { useEffect, useState } from "react";

import { Trash2 } from "lucide-react";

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
import { Skeleton } from "@/components/ui/skeleton";
import api from "@/lib/api";
import { getApiErrorMessage } from "@/lib/errors";

interface CategoryWithCount {
  id: string;
  name: string;
  _count: { products: number };
}

interface CategoriesManagerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChanged: () => void;
}

export function CategoriesManagerDialog({
  open,
  onOpenChange,
  onChanged,
}: Readonly<CategoriesManagerDialogProps>) {
  const [categories, setCategories] = useState<CategoryWithCount[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [newName, setNewName] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [removing, setRemoving] = useState<CategoryWithCount | null>(null);
  const [isRemoving, setIsRemoving] = useState(false);

  const load = async () => {
    setIsLoading(true);
    try {
      const response = await api.get<CategoryWithCount[]>("/categories");
      setCategories(response.data);
    } catch (err) {
      setError(getApiErrorMessage(err, "Erro ao carregar categorias"));
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (open) {
      setError("");
      void load();
    }
  }, [open]);

  const handleCreate = async (): Promise<void> => {
    if (!newName.trim()) {
      return;
    }
    setIsSaving(true);
    setError("");
    try {
      await api.post("/categories", { name: newName.trim() });
      setNewName("");
      await load();
      onChanged();
    } catch (err) {
      setError(getApiErrorMessage(err, "Erro ao criar a categoria"));
    } finally {
      setIsSaving(false);
    }
  };

  const handleRemove = async (category: CategoryWithCount): Promise<void> => {
    setIsRemoving(true);
    setError("");
    try {
      await api.delete(`/categories/${category.id}`);
      await load();
      onChanged();
    } catch (err) {
      setError(getApiErrorMessage(err, "Erro ao excluir a categoria"));
    } finally {
      setIsRemoving(false);
      setRemoving(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Gerenciar categorias</DialogTitle>
          <DialogDescription className="sr-only">
            Crie novas categorias de produtos ou exclua as existentes.
          </DialogDescription>
        </DialogHeader>

        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <div className="flex items-end gap-2">
          <div className="flex-1">
            <Label htmlFor="newCategoryName" className="mb-2 block text-sm font-medium">
              Nova categoria
            </Label>
            <Input
              id="newCategoryName"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              disabled={isSaving}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void handleCreate();
                }
              }}
            />
          </div>
          <Button
            onClick={() => {
              void handleCreate();
            }}
            disabled={isSaving || !newName.trim()}
          >
            {isSaving ? "Criando..." : "Criar"}
          </Button>
        </div>

        {renderCategoriesList()}

        <ConfirmDialog
          open={removing !== null}
          title="Excluir categoria"
          description={`Excluir a categoria "${removing?.name ?? ""}"?`}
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
      </DialogContent>
    </Dialog>
  );

  function renderCategoriesList(): React.JSX.Element {
    if (isLoading) {
      return <Skeleton className="h-32 rounded-lg" />;
    }
    if (categories.length === 0) {
      return <p className="text-sm text-muted-foreground">Nenhuma categoria criada ainda.</p>;
    }
    return (
      <ul className="max-h-72 space-y-2 overflow-y-auto">
        {categories.map((category) => (
          <li
            key={category.id}
            className="flex items-center justify-between rounded-lg border border-border px-3 py-2 text-sm"
          >
            <span>
              {category.name}{" "}
              <span className="text-muted-foreground">
                ({category._count.products} produto{category._count.products === 1 ? "" : "s"})
              </span>
            </span>
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-destructive hover:text-destructive"
              aria-label={`Excluir categoria ${category.name}`}
              onClick={() => setRemoving(category)}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </li>
        ))}
      </ul>
    );
  }
}
