/** Anuncia `message` a leitores de tela sem mover o foco (visualmente oculta). */
export function LiveRegion({ message }: { readonly message: string }) {
  return (
    <div role="status" aria-live="polite" className="sr-only">
      {message}
    </div>
  );
}
