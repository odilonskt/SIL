import { Button } from "@/components/ui/button";

import type { ProductsListResponse } from "./types";

interface ProductsPaginationProps {
  page: number;
  meta: ProductsListResponse["meta"];
  onPageChange: (update: (page: number) => number) => void;
}

export function ProductsPagination({
  page,
  meta,
  onPageChange,
}: Readonly<ProductsPaginationProps>): React.JSX.Element {
  if (meta.totalPages <= 1) {
    return <></>;
  }
  return (
    <div className="mt-6 flex items-center justify-center gap-3">
      <Button
        variant="outline"
        size="sm"
        disabled={page <= 1}
        onClick={() => onPageChange((p) => Math.max(1, p - 1))}
      >
        Anterior
      </Button>
      <span className="text-sm text-muted-foreground">
        Página {meta.page} de {meta.totalPages}
      </span>
      <Button
        variant="outline"
        size="sm"
        disabled={page >= meta.totalPages}
        onClick={() => onPageChange((p) => Math.min(meta.totalPages, p + 1))}
      >
        Próxima
      </Button>
    </div>
  );
}
