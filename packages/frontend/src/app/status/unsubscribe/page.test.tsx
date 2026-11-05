import { fireEvent, render, screen } from "@testing-library/react";

import api from "@/lib/api";

import Page from "./page";

jest.mock("@/lib/api", () => ({ __esModule: true, default: { post: jest.fn() } }));
jest.mock("next-intl", () => ({
  useTranslations: (namespace: string) => (key: string) => `${namespace}.${key}`,
}));
const mockParams = jest.fn<URLSearchParams, []>();
jest.mock("next/navigation", () => ({ useSearchParams: () => mockParams() }));

const post = (api as unknown as { post: jest.Mock }).post;
const button = () => screen.getByRole("button", { name: "Status.unsubscribe.button" });

describe("status/unsubscribe page", () => {
  beforeEach(() => mockParams.mockReturnValue(new URLSearchParams("token=abc")));
  afterEach(() => jest.resetAllMocks());

  it("não chama a API ao renderizar", () => {
    render(<Page />);
    expect(post).not.toHaveBeenCalled();
  });

  it("clique envia { token } e mostra sucesso", async () => {
    post.mockResolvedValue({ data: {} });
    render(<Page />);
    fireEvent.click(button());
    expect(await screen.findByText("Status.unsubscribe.success")).toBeInTheDocument();
    expect(post).toHaveBeenCalledWith("/status/unsubscribe", { token: "abc" });
  });

  it("mostra erro quando a API falha", async () => {
    post.mockRejectedValue(new Error("400"));
    render(<Page />);
    fireEvent.click(button());
    const msg = await screen.findByText("Status.unsubscribe.error");
    expect(msg.closest('[role="alert"]')).toBeInTheDocument();
  });

  it("sem token mostra erro e não oferece o botão", () => {
    mockParams.mockReturnValue(new URLSearchParams(""));
    render(<Page />);
    expect(screen.getByText("Status.unsubscribe.missingToken")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();
  });
});
