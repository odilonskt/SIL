import axe from "axe-core";

// color-contrast fica de fora: jsdom não calcula layout nem estilos; scripts/a11y-audit.js cobre no navegador.
export async function expectNoA11yViolations(container: HTMLElement): Promise<void> {
  const { violations } = await axe.run(container, {
    rules: { "color-contrast": { enabled: false } },
  });
  expect(
    violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)
  ).toEqual([]);
}
