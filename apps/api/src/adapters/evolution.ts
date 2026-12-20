export interface EvolutionInboundMessage {
  phone: string;
  customerName: string;
  text: string;
  mediaType: "text" | "audio" | "image";
  audioBase64?: string;
  channel: "whatsapp" | "instagram" | "web";
  rawEvent?: string;
}

export interface EvolutionConfig {
  baseUrl?: string;
  apiKey?: string;
  instanceName?: string;
}

/**
 * Normalizes both real Evolution API v2 webhook payloads (`messages.upsert`)
 * and simplified local simulator payloads (`{ phone, customerName, message }`).
 */
export function parseEvolutionWebhook(payload: Record<string, unknown>): EvolutionInboundMessage | null {
  // 1. Simplified simulator payload
  if (typeof payload.phone === "string" && typeof payload.message === "string") {
    const channel =
      payload.channel === "instagram" || payload.channel === "web" ? payload.channel : "whatsapp";
    const mediaType =
      payload.mediaType === "audio" || payload.mediaType === "image" ? payload.mediaType : "text";
    return {
      phone: payload.phone.trim(),
      customerName:
        typeof payload.customerName === "string" && payload.customerName.trim()
          ? payload.customerName.trim()
          : "Cliente WhatsApp",
      text: payload.message.trim(),
      mediaType,
      channel,
      rawEvent: "simulator.message",
    };
  }

  // 2. Evolution API v2 native payload
  const data = (payload.data ?? {}) as Record<string, unknown>;
  const key = (data.key ?? {}) as Record<string, unknown>;
  if (key.fromMe === true) return null; // Never reply to our own outbound messages

  const remoteJid = typeof key.remoteJid === "string" ? key.remoteJid : "";
  if (!remoteJid) return null;
  const phone = `+${remoteJid.replace(/@.*/, "").replace(/[^\d]/g, "")}`;
  const customerName =
    typeof data.pushName === "string" && data.pushName.trim() ? data.pushName.trim() : "Cliente WhatsApp";

  const messageObj = (data.message ?? {}) as Record<string, unknown>;
  const extended = (messageObj.extendedTextMessage ?? {}) as Record<string, unknown>;

  if (typeof messageObj.conversation === "string") {
    return {
      phone,
      customerName,
      text: messageObj.conversation.trim(),
      mediaType: "text",
      channel: "whatsapp",
      rawEvent: String(payload.event ?? "messages.upsert"),
    };
  }

  if (typeof extended.text === "string") {
    return {
      phone,
      customerName,
      text: extended.text.trim(),
      mediaType: "text",
      channel: "whatsapp",
      rawEvent: String(payload.event ?? "messages.upsert"),
    };
  }

  if (messageObj.audioMessage) {
    return {
      phone,
      customerName,
      text: "[Audio entrante de WhatsApp]",
      mediaType: "audio",
      channel: "whatsapp",
      rawEvent: String(payload.event ?? "messages.upsert"),
    };
  }

  return null;
}

export async function sendEvolutionWhatsAppText(
  config: EvolutionConfig,
  params: { phone: string; text: string }
): Promise<{ delivered: boolean; mode: "evolution_live" | "mock" }> {
  if (!config.baseUrl || !config.apiKey || !config.instanceName) {
    return { delivered: true, mode: "mock" };
  }

  const cleanNumber = params.phone.replace(/[^\d]/g, "");
  const url = `${config.baseUrl.replace(/\/$/, "")}/message/sendText/${encodeURIComponent(config.instanceName)}`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      apikey: config.apiKey,
    },
    body: JSON.stringify({
      number: cleanNumber,
      text: params.text,
    }),
  });

  return { delivered: res.ok, mode: "evolution_live" };
}
