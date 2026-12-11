"use client";

const EMBED_HINTS = ["embed", "nomic-embed", "bge-", "mxbai-embed", "all-minilm"];

export function getBrowserOllamaUrl(): string {
  if (typeof window === "undefined") return "http://127.0.0.1:11434";
  return (
    window.localStorage.getItem("netaudit_ollama_url") ||
    "http://127.0.0.1:11434"
  )
    .trim()
    .replace(/\/$/, "");
}

export function setBrowserOllamaUrl(url: string): void {
  if (typeof window === "undefined") return;
  const clean = url.trim().replace(/\/$/, "");
  if (!clean) {
    window.localStorage.removeItem("netaudit_ollama_url");
  } else {
    window.localStorage.setItem("netaudit_ollama_url", clean);
  }
}

export function getBrowserOllamaModel(): string {
  if (typeof window === "undefined") return "";
  return window.localStorage.getItem("netaudit_ollama_model") || "";
}

export function setBrowserOllamaModel(model: string): void {
  if (typeof window === "undefined") return;
  if (!model) {
    window.localStorage.removeItem("netaudit_ollama_model");
  } else {
    window.localStorage.setItem("netaudit_ollama_model", model);
  }
}

export interface BrowserOllamaStatus {
  ok: boolean;
  url: string;
  models: string[];
  llmModels: string[];
  activeModel: string;
  error?: string;
}

export async function probeBrowserOllama(
  customUrl?: string
): Promise<BrowserOllamaStatus> {
  const url = (customUrl || getBrowserOllamaUrl()).replace(/\/$/, "");
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    const res = await fetch(`${url}/api/tags`, {
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) {
      return {
        ok: false,
        url,
        models: [],
        llmModels: [],
        activeModel: "",
        error: `HTTP ${res.status}`,
      };
    }
    const data = await res.json();
    const models: string[] = (data.models || [])
      .map((m: any) => m.name)
      .filter(Boolean);
    const llmModels = models.filter(
      (m) => !EMBED_HINTS.some((h) => m.toLowerCase().includes(h))
    );
    const saved = getBrowserOllamaModel();
    const activeModel =
      saved && llmModels.includes(saved)
        ? saved
        : llmModels.find((m) => m.startsWith("qwen2.5-coder")) ||
          llmModels[0] ||
          models[0] ||
          "";
    return { ok: true, url, models, llmModels, activeModel };
  } catch (err: any) {
    return {
      ok: false,
      url,
      models: [],
      llmModels: [],
      activeModel: "",
      error: err?.message || "Sem resposta (CORS ou Ollama offline)",
    };
  }
}

export async function chatBrowserOllama(
  model: string,
  systemPrompt: string,
  userPrompt: string,
  customUrl?: string
): Promise<string | null> {
  if (!model) return null;
  const url = (customUrl || getBrowserOllamaUrl()).replace(/\/$/, "");
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 25000);
    const res = await fetch(`${url}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        stream: false,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
      }),
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = await res.json();
    return data?.message?.content?.trim() || null;
  } catch {
    return null;
  }
}
