import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

interface LoadErrorProps {
  /** Texto já filtrado (fixo do componente ou de getApiErrorMessage), nunca um Error. */
  readonly message: string;
  readonly onRetry: () => void;
  readonly isRetrying?: boolean;
}

export function LoadError({ message, onRetry, isRetrying = false }: LoadErrorProps) {
  return (
    <Alert variant="destructive" className="flex items-center justify-between gap-4">
      <AlertDescription>{message}</AlertDescription>
      <Button type="button" variant="outline" size="sm" onClick={onRetry} disabled={isRetrying}>
        Tentar novamente
      </Button>
    </Alert>
  );
}
