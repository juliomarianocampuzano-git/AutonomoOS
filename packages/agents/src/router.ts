export interface RouterConfig {
  mockMode?: boolean;
  groqApiKey?: string;
  groqModel?: string;
  geminiApiKey?: string;
  geminiModel?: string;
  timeoutMs?: number;
}

export interface LlmCallRequest {
  taskType: "fast_chat" | "multimodal_vision" | "deep_reasoning";
  systemPrompt: string;
  userPrompt: string;
  jsonMode?: boolean;
  imageBase64?: string;
  mimeType?: string;
  fallback: () => string;
}

export interface LlmCallResponse {
  text: string;
  provider: "groq" | "gemini" | "mock";
  model: string;
  latencyMs: number;
}

/**
 * Router híbrido de IA 100% Free Tier:
 * - fast_chat -> Groq (Llama 3.3 70B sub-segundo) -> fallback Gemini -> fallback determinístico
 * - multimodal_vision / deep_reasoning -> Gemini API Free Tier -> fallback Groq -> fallback determinístico
 */
export class HybridLlmRouter {
  private readonly mockMode: boolean;
  private readonly groqApiKey?: string;
  private readonly groqModel: string;
  private readonly geminiApiKey?: string;
  private readonly geminiModel: string;
  private readonly timeoutMs: number;

  constructor(config: RouterConfig = {}) {
    this.mockMode = config.mockMode ?? (!config.groqApiKey && !config.geminiApiKey);
    this.groqApiKey = config.groqApiKey?.trim() || undefined;
    this.groqModel = config.groqModel?.trim() || "llama-3.3-70b-versatile";
    this.geminiApiKey = config.geminiApiKey?.trim() || undefined;
    this.geminiModel = config.geminiModel?.trim() || "gemini-2.5-flash";
    this.timeoutMs = config.timeoutMs ?? 12_000;
  }

  async complete(req: LlmCallRequest): Promise<LlmCallResponse> {
    const startedAt = Date.now();

    if (!this.mockMode) {
      const order: Array<"groq" | "gemini"> =
        req.taskType === "fast_chat" && !req.imageBase64
          ? ["groq", "gemini"]
          : ["gemini", "groq"];

      for (const provider of order) {
        if (provider === "groq" && this.groqApiKey && !req.imageBase64) {
          const text = await this.tryGroq(req);
          if (text) {
            return {
              text,
              provider: "groq",
              model: this.groqModel,
              latencyMs: Date.now() - startedAt,
            };
          }
        }
        if (provider === "gemini" && this.geminiApiKey) {
          const text = await this.tryGemini(req);
          if (text) {
            return {
              text,
              provider: "gemini",
              model: this.geminiModel,
              latencyMs: Date.now() - startedAt,
            };
          }
        }
      }
    }

    const fallbackText = req.fallback();
    return {
      text: fallbackText,
      provider: "mock",
      model: "deterministic-commerce-core-v1",
      latencyMs: Math.max(8, Date.now() - startedAt),
    };
  }

  private async tryGroq(req: LlmCallRequest): Promise<string | null> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        signal: controller.signal as RequestInit["signal"],
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${this.groqApiKey}`,
        },
        body: JSON.stringify({
          model: this.groqModel,
          temperature: 0.2,
          ...(req.jsonMode ? { response_format: { type: "json_object" } } : {}),
          messages: [
            { role: "system", content: req.systemPrompt },
            { role: "user", content: req.userPrompt },
          ],
        }),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      return data.choices?.[0]?.message?.content?.trim() || null;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  private async tryGemini(req: LlmCallRequest): Promise<string | null> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(this.geminiModel)}:generateContent?key=${encodeURIComponent(this.geminiApiKey!)}`;
      const parts: Array<Record<string, unknown>> = [
        { text: `${req.systemPrompt}\n\n${req.userPrompt}` },
      ];
      if (req.imageBase64) {
        parts.push({
          inline_data: {
            mime_type: req.mimeType ?? "image/jpeg",
            data: req.imageBase64,
          },
        });
      }

      const res = await fetch(endpoint, {
        method: "POST",
        signal: controller.signal as RequestInit["signal"],
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts }],
          generationConfig: {
            temperature: 0.2,
            ...(req.jsonMode ? { responseMimeType: "application/json" } : {}),
          },
        }),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      return data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || null;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
}
