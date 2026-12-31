import type { Integration } from "./integrations";

/** Contêiner de tamanho fixo (40px) para qualquer logotipo; o nome vem sempre escrito ao lado. */
export function IntegrationLogo({
  integration: { icon: Icon, color },
}: Readonly<{ integration: Pick<Integration, "icon" | "color"> }>) {
  return (
    <span
      aria-hidden="true"
      className="grid size-10 shrink-0 place-items-center rounded-lg border border-border bg-white"
    >
      <Icon className="size-6" style={{ color }} />
    </span>
  );
}
