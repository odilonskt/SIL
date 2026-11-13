"use client";

import { useCallback, useEffect, useState } from "react";

import type { ContentTemplate, SocialConnection } from "@/components/automations/types";
import api, { listChannelLists, type ChannelList } from "@/lib/api";

export type ComposerDataStatus = "loading" | "error" | "ready";

/** Carrega, em paralelo, canais, modelos de texto e listas de canais do próprio usuário. */
export function useComposerData() {
  const [status, setStatus] = useState<ComposerDataStatus>("loading");
  const [connections, setConnections] = useState<SocialConnection[]>([]);
  const [templates, setTemplates] = useState<ContentTemplate[]>([]);
  const [lists, setLists] = useState<ChannelList[]>([]);

  const load = useCallback(async () => {
    setStatus("loading");
    try {
      const [connectionsResponse, templatesResponse, channelLists] = await Promise.all([
        api.get<SocialConnection[]>("/automation/connections"),
        api.get<ContentTemplate[]>("/content-templates"),
        listChannelLists(),
      ]);
      setConnections(connectionsResponse.data);
      setTemplates(templatesResponse.data);
      setLists(channelLists);
      setStatus("ready");
    } catch {
      setStatus("error");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return { status, connections, templates, lists, setLists, reload: load };
}
