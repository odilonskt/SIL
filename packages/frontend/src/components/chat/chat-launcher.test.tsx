import { screen } from "@testing-library/react";

import { renderWithIntl } from "@/test-utils/intl";

import { ChatLauncher } from "./chat-launcher";

afterEach(() => {
  delete process.env.NEXT_PUBLIC_CHATBOT_ENABLED;
});

describe("ChatLauncher", () => {
  it("fica oculto com o chat desligado", () => {
    renderWithIntl(<ChatLauncher />);
    expect(screen.queryByRole("button", { name: "Abrir o assistente" })).toBeNull();
  });

  it("aparece com NEXT_PUBLIC_CHATBOT_ENABLED=true", () => {
    process.env.NEXT_PUBLIC_CHATBOT_ENABLED = "true";
    renderWithIntl(<ChatLauncher />);
    expect(screen.getByRole("button", { name: "Abrir o assistente" })).toBeInTheDocument();
  });
});
