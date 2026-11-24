import { fireEvent, screen, waitFor } from "@testing-library/react";

import api from "@/lib/api";
import { renderWithIntl } from "@/test-utils/intl";

import { TemplatesSection } from "./templates-section";
import type { ContentTemplate } from "./types";

jest.mock("@/lib/api", () => ({
  __esModule: true,
  default: { delete: jest.fn(), post: jest.fn() },
}));
jest.mock("./template-form-dialog", () => ({
  TemplateFormDialog: ({ open, template }: { open: boolean; template: ContentTemplate | null }) =>
    open ? <p>Formulário: {template?.name}</p> : null,
}));

// jsdom não tem estes recursos, usados pelo DropdownMenu do Radix.
global.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};
const elementProto = Element.prototype as unknown as Record<string, unknown>;
elementProto.hasPointerCapture ??= () => false;
elementProto.releasePointerCapture ??= () => undefined;
elementProto.scrollIntoView ??= () => undefined;

const mockedDelete = (api as unknown as { delete: jest.Mock }).delete;
const mockedPost = (api as unknown as { post: jest.Mock }).post;
const sampleTemplate: ContentTemplate = {
  id: "t1",
  name: "Oferta",
  body: "Corpo",
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
};

function openMenu() {
  const onChanged = jest.fn();
  renderWithIntl(
    <TemplatesSection
      templates={[sampleTemplate]}
      previewProduct={undefined}
      onChanged={onChanged}
    />
  );
  fireEvent.keyDown(screen.getByRole("button", { name: "Ações de Oferta" }), { key: "Enter" });
  return { onChanged };
}

describe("TemplatesSection menu de ações", () => {
  beforeEach(() => jest.clearAllMocks());

  it("Duplicar cria um template novo com o mesmo texto e não altera o original", async () => {
    mockedPost.mockResolvedValue({ data: {} });
    const { onChanged } = openMenu();

    fireEvent.click(await screen.findByRole("menuitem", { name: "Duplicar" }));

    await waitFor(() =>
      expect(mockedPost).toHaveBeenCalledWith("/content-templates", {
        name: "Cópia de Oferta",
        body: "Corpo",
      })
    );
    expect(mockedDelete).not.toHaveBeenCalled();
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
  });

  it("Duplicar mostra o erro quando a API falha", async () => {
    mockedPost.mockRejectedValue(new Error("falhou"));
    const { onChanged } = openMenu();

    fireEvent.click(await screen.findByRole("menuitem", { name: "Duplicar" }));

    expect(await screen.findByText("Erro ao duplicar o template")).toBeInTheDocument();
    expect(onChanged).not.toHaveBeenCalled();
  });

  it("Editar abre o formulário com o template", async () => {
    openMenu();

    fireEvent.click(await screen.findByRole("menuitem", { name: "Editar" }));

    expect(await screen.findByText("Formulário: Oferta")).toBeInTheDocument();
  });

  it("Excluir abre a confirmação e só apaga depois de confirmar", async () => {
    mockedDelete.mockResolvedValue({ data: {} });
    const { onChanged } = openMenu();

    fireEvent.click(await screen.findByRole("menuitem", { name: "Excluir" }));
    expect(mockedDelete).not.toHaveBeenCalled();
    await screen.findByRole("dialog");
    fireEvent.click(screen.getByRole("button", { name: "Excluir" }));

    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(mockedDelete).toHaveBeenCalledWith("/content-templates/t1");
  });
});
