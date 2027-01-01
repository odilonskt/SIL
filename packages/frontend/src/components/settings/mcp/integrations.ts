import type { IconType } from "react-icons";
import {
  SiClaude,
  SiCursor,
  SiDiscord,
  SiModelcontextprotocol,
  SiTelegram,
  SiWhatsapp,
} from "react-icons/si";

import { API_BASE_URL } from "@/lib/api";

import type { ApiKey } from "../types";

interface Base {
  readonly id: string;
  readonly name: string;
  readonly icon: IconType;
  /** Cor oficial da marca, sempre sobre chapa branca. */
  readonly color: string;
}

/** Assistente que fala MCP: o estado vem do uso da chave de API com o nome `keyName`. */
export interface Assistant extends Base {
  readonly kind: "assistant";
  readonly keyName: string;
  readonly configFile: string;
  readonly config: string;
}

/** Canal de publicação do SIL: não se conecta pelo MCP, só aponta para a própria tela. */
export interface Channel extends Base {
  readonly kind: "channel";
  readonly href: string;
}

export type Integration = Assistant | Channel;

const SERVER_PATH = "/caminho/absoluto/para/packages/mcp/dist/index.js";
// No Windows `localhost` pode resolver para IPv6 e o MCP não conecta (packages/mcp/README.md).
const API_URL = `${API_BASE_URL.replace("//localhost", "//127.0.0.1")}/api/v1`;

export const BUILD_COMMANDS = "yarn install\nyarn --cwd packages/mcp build";

const JSON_CONFIG = JSON.stringify(
  {
    mcpServers: {
      affiliate: {
        command: "node",
        args: [SERVER_PATH],
        env: { AFFILIATE_API_KEY: "<sua-chave>", AFFILIATE_API_URL: API_URL },
      },
    },
  },
  null,
  2
);

// A chave entra por `read -s` (não aparece na tela nem no histórico do terminal) e vai para o comando pela variável.
const CLAUDE_CODE_CONFIG = `read -rs AFFILIATE_API_KEY  # cole a chave e tecle Enter
claude mcp add affiliate \\
  --env AFFILIATE_API_KEY="$AFFILIATE_API_KEY" \\
  --env AFFILIATE_API_URL=${API_URL} \\
  -- node ${SERVER_PATH}`;

export const INTEGRATIONS: readonly Integration[] = [
  {
    kind: "assistant",
    id: "claude-desktop",
    name: "Claude Desktop",
    icon: SiClaude,
    color: "#D97757",
    keyName: "Claude Desktop",
    configFile: "claude_desktop_config.json",
    config: JSON_CONFIG,
  },
  {
    kind: "assistant",
    id: "claude-code",
    name: "Claude Code",
    icon: SiClaude,
    color: "#D97757",
    keyName: "Claude Code",
    configFile: "Terminal",
    config: CLAUDE_CODE_CONFIG,
  },
  {
    kind: "assistant",
    id: "cursor",
    name: "Cursor",
    icon: SiCursor,
    color: "#000000",
    keyName: "Cursor",
    configFile: "~/.cursor/mcp.json",
    config: JSON_CONFIG,
  },
  {
    kind: "assistant",
    id: "other",
    name: "MCP",
    icon: SiModelcontextprotocol,
    color: "#000000",
    keyName: "MCP",
    configFile: "stdio",
    config: JSON_CONFIG,
  },
  {
    kind: "channel",
    id: "whatsapp",
    name: "WhatsApp",
    icon: SiWhatsapp,
    color: "#25D366",
    href: "/bots/whatsapp",
  },
  {
    kind: "channel",
    id: "telegram",
    name: "Telegram",
    icon: SiTelegram,
    color: "#26A5E4",
    href: "/bots/telegram",
  },
  {
    kind: "channel",
    id: "discord",
    name: "Discord",
    icon: SiDiscord,
    color: "#5865F2",
    href: "/bots/discord",
  },
];

/** Chaves ativas (nem revogadas nem vencidas) com o nome esperado, a usada mais recentemente primeiro. */
export function activeKeys(keys: readonly ApiKey[], keyName: string): ApiKey[] {
  const wanted = keyName.toLowerCase();
  return keys
    .filter(
      (k) =>
        k.name.trim().toLowerCase() === wanted &&
        !k.revokedAt &&
        (!k.expiresAt || new Date(k.expiresAt) > new Date())
    )
    .sort((a, b) => (b.lastUsedAt ?? "").localeCompare(a.lastUsedAt ?? ""));
}
