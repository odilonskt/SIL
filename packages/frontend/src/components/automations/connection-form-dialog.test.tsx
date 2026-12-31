import { fireEvent, screen, waitFor } from "@testing-library/react";

import api from "@/lib/api";
import { renderWithIntl } from "@/test-utils/intl";

import { ConnectionFormDialog } from "./connection-form-dialog";
import { PLATFORM_LABEL, type SocialPlatform } from "./types";

jest.mock("@/lib/api", () => ({
  __esModule: true,
  default: { post: jest.fn() },
}));

// As etapas têm testes próprios; aqui só importa que o diálogo abre a certa.
jest.mock("@/components/zapi/zapi-whatsapp-page", () => ({
  ZapiWhatsappPage: () => <p>etapa do QR Code</p>,
}));
jest.mock("@/components/bots/sil-bot-connect-dialog", () => ({
  SilBotConnectDialog: ({ platform, onClose }: { platform: string; onClose: () => void }) => (
    <button type="button" onClick={onClose}>
      etapa do bot {platform}
    </button>
  ),
}));

// jsdom não tem estes recursos, usados pelo Select do Radix.
global.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};
const elementProto = Element.prototype as unknown as Record<string, unknown>;
elementProto.hasPointerCapture ??= () => false;
elementProto.releasePointerCapture ??= () => undefined;
elementProto.scrollIntoView ??= () => undefined;

const mockedPost = (api as unknown as { post: jest.Mock }).post;
const onCreated = jest.fn();
const onOpenChange = jest.fn();
const onStepClosed = jest.fn();

interface PlatformCase {
  platform: SocialPlatform;
  /** Campos obrigatórios (rótulo -> valor), na ordem do formulário. */
  required: Record<string, string>;
  /** Credencial esperada quando só os obrigatórios são preenchidos. */
  credential: Record<string, unknown>;
  error: string;
}

const CASES: PlatformCase[] = [
  {
    platform: "INSTAGRAM",
    required: { "ID da conta do Instagram": "ig-1", "Access Token": "ig-token" },
    credential: { igUserId: "ig-1", accessToken: "ig-token" },
    error: "Informe o ID da conta do Instagram e o Access Token",
  },
  {
    platform: "X",
    required: {
      "Consumer Key (API Key)": "ck",
      "Consumer Secret (API Key Secret)": "cs",
      "Access Token": "at",
      "Access Token Secret": "ats",
    },
    credential: {
      consumerKey: "ck",
      consumerSecret: "cs",
      accessToken: "at",
      accessTokenSecret: "ats",
    },
    error: "Informe a Consumer Key, o Consumer Secret, o Access Token e o Access Token Secret",
  },
  {
    platform: "POSTIZ",
    required: {
      "API Key": "pk",
      "Integration ID (canal conectado no Postiz)": "int-1",
      "Tipo da rede no Postiz (__type)": "x",
    },
    credential: { apiKey: "pk", integrationId: "int-1", type: "x" },
    error: "Informe a API Key, o Integration ID e o tipo da rede (__type) do Postiz",
  },
  {
    platform: "WECHAT",
    required: {
      AppID: "wx1",
      AppSecret: "secret",
      "media_id da imagem de capa (permanente)": "media-1",
    },
    credential: { appId: "wx1", appSecret: "secret", thumbMediaId: "media-1" },
    error: "Informe o AppID, o AppSecret e o media_id da imagem de capa",
  },
  {
    platform: "WEIBO",
    required: { "Access Token": "wb-token" },
    credential: { accessToken: "wb-token" },
    error: "Informe o Access Token do Weibo",
  },
  {
    platform: "VK",
    required: { "Access Token": "vk-token" },
    credential: { accessToken: "vk-token" },
    error: "Informe o Access Token do VK",
  },
  {
    platform: "LINE",
    required: { "Channel Access Token": "line-token" },
    credential: { channelAccessToken: "line-token" },
    error: "Informe o Channel Access Token do LINE",
  },
  {
    platform: "NOTION",
    required: { "Token de integração interna": "secret_x", "ID da página-pai": "page-1" },
    credential: { token: "secret_x", parentPageId: "page-1" },
    error: "Informe o token de integração e o ID da página-pai do Notion",
  },
];

function fill(label: string, value: string): void {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

async function choosePlatform(platform: SocialPlatform): Promise<void> {
  fireEvent.keyDown(screen.getByRole("combobox"), { key: "Enter" });
  fireEvent.keyDown(await screen.findByRole("option", { name: PLATFORM_LABEL[platform] }), {
    key: "Enter",
  });
  await waitFor(() =>
    expect(screen.getByRole("combobox")).toHaveTextContent(PLATFORM_LABEL[platform])
  );
}

function fillFields(fields: Record<string, string>): void {
  Object.entries(fields).forEach(([label, value]) => fill(label, value));
}

function submit(): void {
  fireEvent.click(screen.getByRole("button", { name: "Conectar" }));
}

function postedBody(): { platform: string; label: string; credential: string } {
  return (
    mockedPost.mock.calls as [string, { platform: string; label: string; credential: string }][]
  )[0][1];
}

describe("ConnectionFormDialog", () => {
  beforeEach(() => {
    mockedPost.mockResolvedValue({ data: { id: "conn-1" } });
    renderWithIntl(
      <ConnectionFormDialog
        open
        onOpenChange={onOpenChange}
        onCreated={onCreated}
        onStepClosed={onStepClosed}
      />
    );
  });

  afterEach(() => {
    jest.resetAllMocks();
  });

  it("abre no envio assistido e com os controles localizáveis por nome acessível", () => {
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Conectar canal" })).toBeInTheDocument();
    expect(screen.getByRole("combobox")).toHaveTextContent(PLATFORM_LABEL.WHATSAPP_ASSISTED);
    expect(screen.getByLabelText("Nome da conexão")).toBeInTheDocument();
    expect(screen.queryByLabelText("Phone Number ID")).toBeNull();
    // Nada preenchido: o botão fica desabilitado e o motivo está ligado a ele.
    expect(screen.getByRole("button", { name: "Conectar" })).toBeDisabled();
  });

  it("o seletor de plataforma tem nome acessível (não é só um combobox sem rótulo)", () => {
    expect(screen.getByRole("combobox", { name: "Plataforma" })).toHaveTextContent("WhatsApp");
  });

  it("não oferece a API oficial do WhatsApp: abre a etapa do número por QR Code", async () => {
    fireEvent.keyDown(screen.getByRole("combobox"), { key: "Enter" });
    await screen.findByRole("option", { name: PLATFORM_LABEL.NOTION });
    expect(screen.queryByRole("option", { name: PLATFORM_LABEL.WHATSAPP })).toBeNull();
    fireEvent.keyDown(screen.getByRole("listbox"), { key: "Escape" });

    fireEvent.click(screen.getByRole("button", { name: "Conectar WhatsApp (QR Code)" }));
    expect(screen.getByText("etapa do QR Code")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    expect(screen.queryByText("etapa do QR Code")).toBeNull();
    expect(onStepClosed).toHaveBeenCalledTimes(1);
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it.each(["TELEGRAM", "DISCORD"] as const)(
    "%s não pede token: abre a etapa do bot do SIL",
    (platform) => {
      fireEvent.click(screen.getByRole("button", { name: `Conectar ${PLATFORM_LABEL[platform]}` }));
      fireEvent.click(screen.getByRole("button", { name: `etapa do bot ${platform}` }));
      expect(onStepClosed).toHaveBeenCalledTimes(1);
      expect(mockedPost).not.toHaveBeenCalled();
    }
  );

  it("exige o nome da conexão: botão desabilitado com o motivo escrito", () => {
    submit();

    const button = screen.getByRole("button", { name: "Conectar" });
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription("Dê um nome pra essa conexão");
    expect(mockedPost).not.toHaveBeenCalled();
  });

  it("campos de chave são de senha, sem preenchimento automático, e o botão alterna a visibilidade", async () => {
    await choosePlatform("INSTAGRAM");
    const token = screen.getByLabelText("Access Token");
    expect(token).toHaveAttribute("type", "password");
    expect(token).toHaveAttribute("autocomplete", "new-password");
    const toggle = screen.getByRole("button", { name: "Mostrar Access Token" });
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    expect(token).toHaveAttribute("type", "text");
  });

  describe.each(CASES)("$platform", ({ platform, required, credential, error }) => {
    it("envia POST /automation/connections com a credencial em JSON", async () => {
      await choosePlatform(platform);
      fill("Nome da conexão", "Canal de ofertas");
      fillFields(required);
      submit();

      await waitFor(() => expect(mockedPost).toHaveBeenCalledTimes(1));
      expect(mockedPost).toHaveBeenCalledWith("/automation/connections", expect.anything());
      const body = postedBody();
      expect(body.platform).toBe(platform);
      expect(body.label).toBe("Canal de ofertas");
      expect(typeof body.credential).toBe("string");
      expect(JSON.parse(body.credential)).toEqual(credential);
      await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
      expect(onCreated).toHaveBeenCalledWith({ id: "conn-1" });
    });

    it("recusa campos obrigatórios ausentes com a mensagem da plataforma", async () => {
      await choosePlatform(platform);
      fill("Nome da conexão", "Canal de ofertas");
      submit();

      expect(screen.getByRole("button", { name: "Conectar" })).toHaveAccessibleDescription(error);
      expect(mockedPost).not.toHaveBeenCalled();
      expect(onCreated).not.toHaveBeenCalled();
    });

    // Com um único campo obrigatório o caso acima já cobre "falta o último".
    if (Object.keys(required).length > 1) {
      it("recusa quando falta apenas o último campo obrigatório", async () => {
        await choosePlatform(platform);
        fill("Nome da conexão", "Canal de ofertas");
        const labels = Object.keys(required);
        fillFields(
          Object.fromEntries(labels.slice(0, -1).map((label) => [label, required[label]]))
        );
        submit();

        expect(screen.getByRole("button", { name: "Conectar" })).toHaveAccessibleDescription(error);
        expect(mockedPost).not.toHaveBeenCalled();
      });
    }
  });

  describe("campos opcionais", () => {
    it("Postiz inclui baseUrl e settings quando preenchidos", async () => {
      await choosePlatform("POSTIZ");
      fill("Nome da conexão", "Postiz");
      fillFields(CASES.find((c) => c.platform === "POSTIZ")!.required);
      fill("URL da instância (deixe em branco para usar o Postiz Cloud)", "https://p.exemplo.com");
      fill("Configurações extras (JSON, opcional)", '{"who_can_reply_post":"everyone"}');
      submit();

      await waitFor(() => expect(mockedPost).toHaveBeenCalledTimes(1));
      expect(JSON.parse(postedBody().credential)).toEqual({
        apiKey: "pk",
        integrationId: "int-1",
        type: "x",
        baseUrl: "https://p.exemplo.com",
        settings: { who_can_reply_post: "everyone" },
      });
    });

    it.each(["{nao-e-json", "[1,2]", "42", "null"])(
      "Postiz recusa configurações extras inválidas (%s)",
      async (settings) => {
        await choosePlatform("POSTIZ");
        fill("Nome da conexão", "Postiz");
        fillFields(CASES.find((c) => c.platform === "POSTIZ")!.required);
        fill("Configurações extras (JSON, opcional)", settings);
        submit();

        expect(
          await screen.findByText(
            "As configurações extras do Postiz precisam ser um JSON válido (objeto)"
          )
        ).toBeInTheDocument();
        expect(mockedPost).not.toHaveBeenCalled();
      }
    );

    it("WeChat inclui o autor quando preenchido", async () => {
      await choosePlatform("WECHAT");
      fill("Nome da conexão", "WeChat");
      fillFields(CASES.find((c) => c.platform === "WECHAT")!.required);
      fill("Autor (opcional)", "Ana");
      submit();

      await waitFor(() => expect(mockedPost).toHaveBeenCalledTimes(1));
      expect(JSON.parse(postedBody().credential)).toEqual({
        appId: "wx1",
        appSecret: "secret",
        thumbMediaId: "media-1",
        author: "Ana",
      });
    });

    it("VK inclui o ownerId quando preenchido", async () => {
      await choosePlatform("VK");
      fill("Nome da conexão", "VK");
      fill("Access Token", "vk-token");
      fill("Owner ID (opcional; padrão é o dono do token)", "-123");
      submit();

      await waitFor(() => expect(mockedPost).toHaveBeenCalledTimes(1));
      expect(JSON.parse(postedBody().credential)).toEqual({
        accessToken: "vk-token",
        ownerId: "-123",
      });
    });
  });

  it("mostra o erro e não fecha o diálogo quando o POST falha", async () => {
    mockedPost.mockRejectedValue(new Error("falhou"));
    fill("Nome da conexão", "Canal");
    submit();

    expect(await screen.findByText("Erro ao conectar o canal")).toBeInTheDocument();
    expect(onCreated).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Conectar" })).toBeEnabled();
  });
});
