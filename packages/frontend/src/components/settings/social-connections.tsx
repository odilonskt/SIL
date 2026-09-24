"use client";

import { useState } from "react";
import { Trash2, Plus, CheckCircle2, AlertCircle, ExternalLink } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import api from "@/lib/api";

interface SocialConnection {
  id: string;
  platform: "TELEGRAM" | "DISCORD";
  label: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

/**
 * Componente para gerenciar conexões sociais (Telegram, Discord)
 */
export function SocialConnections() {
  const [connections, setConnections] = useState<SocialConnection[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [showAddDialog, setShowAddDialog] = useState(false);
  const [selectedPlatform, setSelectedPlatform] = useState<"telegram" | "discord">("telegram");
  const [isAdding, setIsAdding] = useState(false);

  // Form states
  const [botToken, setBotToken] = useState("");
  const [chatId, setChatId] = useState("");
  const [webhookUrl, setWebhookUrl] = useState("");

  const handleAddConnection = async () => {
    setIsAdding(true);
    try {
      const credential =
        selectedPlatform === "telegram"
          ? { botToken, chatId }
          : { webhookUrl };

      await api.post("/social-connections", {
        provider: selectedPlatform,
        credential,
      });

      // Refresh connections
      const res = await api.get<SocialConnection[]>("/social-connections");
      setConnections(res.data);

      setShowAddDialog(false);
      // Reset form
      setBotToken("");
      setChatId("");
      setWebhookUrl("");
    } catch (error) {
      console.error("Erro ao adicionar conexão:", error);
    } finally {
      setIsAdding(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Tem certeza que deseja remover esta conexão?")) return;

    try {
      await api.delete(`/social-connections/${id}`);
      setConnections(connections.filter((c) => c.id !== id));
    } catch (error) {
      console.error("Erro ao remover conexão:", error);
    }
  };

  const platformIcons: Record<string, string> = {
    TELEGRAM: "📱",
    DISCORD: "💬",
  };

  const platformNames: Record<string, string> = {
    TELEGRAM: "Telegram",
    DISCORD: "Discord",
  };

  const platformColors: Record<string, string> = {
    TELEGRAM: "from-blue-500 to-cyan-500",
    DISCORD: "from-indigo-500 to-purple-500",
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>Conexões Sociais</CardTitle>
              <CardDescription>
                Conecte Telegram e Discord para publicação automática
              </CardDescription>
            </div>
            <Button onClick={() => setShowAddDialog(true)} size="sm">
              <Plus className="mr-2 h-4 w-4" />
              Adicionar
            </Button>
          </div>
        </CardHeader>

        <CardContent>
          {connections.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12">
              <AlertCircle className="h-12 w-12 text-muted-foreground mb-4" />
              <p className="text-muted-foreground text-center">
                Nenhuma conexão configurada. Clique em "Adicionar" para conectar um canal.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {connections.map((conn) => (
                <div
                  key={conn.id}
                  className="flex items-center justify-between p-4 border rounded-lg hover:bg-muted/50 transition-colors"
                >
                  <div className="flex items-center gap-3 flex-1">
                    <div className={`bg-gradient-to-br ${platformColors[conn.platform]} p-2 rounded-lg text-white`}>
                      <span className="text-lg">{platformIcons[conn.platform]}</span>
                    </div>

                    <div className="flex-1">
                      <h4 className="font-medium">{platformNames[conn.platform]}</h4>
                      <p className="text-sm text-muted-foreground">{conn.label}</p>
                    </div>

                    {conn.isActive && (
                      <Badge variant="outline" className="flex items-center gap-1">
                        <CheckCircle2 className="h-3 w-3 text-green-500" />
                        Conectado
                      </Badge>
                    )}
                  </div>

                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleDelete(conn.id)}
                    className="text-red-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Add Connection Dialog */}
      <Dialog open={showAddDialog} onOpenChange={setShowAddDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Adicionar Conexão Social</DialogTitle>
            <DialogDescription>
              Configure um bot ou webhook para publicação automática
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            {/* Platform Tabs */}
            <div className="flex gap-2">
              <Button
                variant={selectedPlatform === "telegram" ? "default" : "outline"}
                onClick={() => setSelectedPlatform("telegram")}
                className="flex-1"
              >
                📱 Telegram
              </Button>
              <Button
                variant={selectedPlatform === "discord" ? "default" : "outline"}
                onClick={() => setSelectedPlatform("discord")}
                className="flex-1"
              >
                💬 Discord
              </Button>
            </div>

            {/* Telegram Form */}
            {selectedPlatform === "telegram" && (
              <div className="space-y-3">
                <div>
                  <Label htmlFor="botToken">Bot Token</Label>
                  <Input
                    id="botToken"
                    placeholder="123456:ABC-DEF..."
                    value={botToken}
                    onChange={(e) => setBotToken(e.target.value)}
                    type="password"
                  />
                  <p className="text-xs text-muted-foreground mt-1">
                    Crie um bot no @BotFather
                  </p>
                </div>

                <div>
                  <Label htmlFor="chatId">Chat ID</Label>
                  <Input
                    id="chatId"
                    placeholder="-100123456789"
                    value={chatId}
                    onChange={(e) => setChatId(e.target.value)}
                  />
                  <p className="text-xs text-muted-foreground mt-1">
                    ID do grupo ou canal Telegram
                  </p>
                </div>
              </div>
            )}

            {/* Discord Form */}
            {selectedPlatform === "discord" && (
              <div className="space-y-3">
                <div>
                  <Label htmlFor="webhookUrl">Webhook URL</Label>
                  <Input
                    id="webhookUrl"
                    placeholder="https://discord.com/api/webhooks/..."
                    value={webhookUrl}
                    onChange={(e) => setWebhookUrl(e.target.value)}
                    type="password"
                  />
                  <p className="text-xs text-muted-foreground mt-1">
                    URL do webhook Discord
                  </p>
                </div>
              </div>
            )}

            {/* Links de Ajuda */}
            <div className="bg-blue-50 dark:bg-blue-950 p-3 rounded-lg">
              <p className="text-sm font-medium mb-2">🔗 Saiba como configurar:</p>
              <div className="space-y-1">
                {selectedPlatform === "telegram" ? (
                  <>
                    <a
                      href="/docs/telegram-setup"
                      className="text-sm text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1"
                    >
                      Guia Telegram <ExternalLink className="h-3 w-3" />
                    </a>
                  </>
                ) : (
                  <>
                    <a
                      href="/docs/discord-setup"
                      className="text-sm text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1"
                    >
                      Guia Discord <ExternalLink className="h-3 w-3" />
                    </a>
                  </>
                )}
              </div>
            </div>

            {/* Actions */}
            <div className="flex gap-2 pt-4">
              <Button variant="outline" onClick={() => setShowAddDialog(false)} className="flex-1">
                Cancelar
              </Button>
              <Button
                onClick={handleAddConnection}
                disabled={
                  isAdding ||
                  (selectedPlatform === "telegram" && (!botToken || !chatId)) ||
                  (selectedPlatform === "discord" && !webhookUrl)
                }
                className="flex-1"
              >
                {isAdding ? "Conectando..." : "Conectar"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
