import { screen } from "@testing-library/react";

import { renderWithIntl } from "@/test-utils/intl";

import { ChatLauncher } from "./chat-launcher";

// As duas flags ligam o botão: o teste não depende do que o ambiente (ou um .env) já trouxe.
const saved = {
  enabled: process.env.NEXT_PUBLIC_CHATBOT_ENABLED,
  mode: process.env.NEXT_PUBLIC_CHAT_MODE,
};

beforeEach(() => {
  delete process.env.NEXT_PUBLIC_CHATBOT_ENABLED;
  delete process.env.NEXT_PUBLIC_CHAT_MODE;
});

afterAll(() => {
  if (saved.enabled === undefined) {
    delete process.env.NEXT_PUBLIC_CHATBOT_ENABLED;
  } else {
    process.env.NEXT_PUBLIC_CHATBOT_ENABLED = saved.enabled;
  }
  if (saved.mode === undefined) {
    delete process.env.NEXT_PUBLIC_CHAT_MODE;
  } else {
    process.env.NEXT_PUBLIC_CHAT_MODE = saved.mode;
  }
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
