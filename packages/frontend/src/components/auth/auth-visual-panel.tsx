const ACTIVITY_BARS = [30, 55, 40, 70, 50, 85, 65, 45];

/**
 * Painel decorativo do lado direito das telas de autenticação (split-screen,
 * como no mockup). O gráfico de barras é só ilustração de UI — nunca um
 * número real — e por isso não tem nenhum valor/percentual escrito em cima,
 * pra não passar a impressão de estatística de verdade nem de depoimento de
 * cliente inventado.
 */
export function AuthVisualPanel() {
  return (
    <div className="relative hidden flex-1 items-center justify-center border-l border-border bg-muted/30 p-16 lg:flex">
      <div className="flex max-w-md flex-col gap-8">
        <div
          className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-7 shadow-sm"
          aria-hidden="true"
        >
          <span className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
            Atividade da conta
          </span>
          <div className="flex h-24 items-end gap-2">
            {ACTIVITY_BARS.map((height, index) => (
              <div
                key={index}
                className="flex-1 rounded-t-sm bg-primary/25"
                style={{ height: `${height}%` }}
              />
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <h2 className="text-2xl font-semibold tracking-tight text-foreground">
            Gere links, automatize publicações
          </h2>
          <p className="text-muted-foreground">
            Conecte seus marketplaces e canais, gere links de afiliado e deixe as automações
            publicarem por você — tudo em um só painel.
          </p>
        </div>
      </div>
    </div>
  );
}
