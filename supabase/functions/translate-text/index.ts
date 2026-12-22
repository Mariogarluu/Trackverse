import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const MAX_TEXT_LENGTH = 4000;
const TRANSLATE_TIMEOUT_MS = 7000;
const GOOGLE_CHUNK_MAX_CHARS = 1500;
const MYMEMORY_CHUNK_MAX_CHARS = 450;
const DEFAULT_TARGET_LANG = "es";
const LANG_TAG_REGEX = /^[a-z]{2,3}(?:-[a-z0-9]{2,4})?$/i;

interface TextPiece {
  content: string;
  trailing: string;
}

interface TranslationResult {
  translated_text: string;
  source_lang: string | null;
  provider: "google_gtx" | "mymemory";
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function truncateTextSafely(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  let end = maxChars;
  const code = text.charCodeAt(end - 1);
  if (code >= 0xd800 && code <= 0xdbff) {
    end -= 1;
  }
  return text.slice(0, end).trim();
}

async function computeSourceHash(
  targetLang: string,
  text: string,
): Promise<string> {
  const encoded = new TextEncoder().encode(`${targetLang}::${text}`);
  const digest = await crypto.subtle.digest("SHA-256", encoded);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = TRANSLATE_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function splitTextPieces(text: string, maxChars: number): TextPiece[] {
  if (text.length <= maxChars) {
    return [{ content: text, trailing: "" }];
  }

  const pieces: TextPiece[] = [];
  let remaining = text;

  while (remaining.length > maxChars) {
    const windowText = remaining.slice(0, maxChars);

    let splitAt = windowText.lastIndexOf("\n\n");
    let sepLen = 2;

    if (splitAt < Math.floor(maxChars * 0.4)) {
      splitAt = windowText.lastIndexOf("\n");
      sepLen = 1;
    }

    if (splitAt < Math.floor(maxChars * 0.4)) {
      const sentenceMatch = Math.max(
        windowText.lastIndexOf(". "),
        windowText.lastIndexOf("! "),
        windowText.lastIndexOf("? "),
      );
      if (sentenceMatch >= Math.floor(maxChars * 0.4)) {
        splitAt = sentenceMatch + 1;
        sepLen = 1;
      } else {
        const spaceIdx = windowText.lastIndexOf(" ");
        if (spaceIdx >= Math.floor(maxChars * 0.3)) {
          splitAt = spaceIdx;
          sepLen = 1;
        } else {
          splitAt = maxChars;
          sepLen = 0;
          const lastCode = remaining.charCodeAt(splitAt - 1);
          if (lastCode >= 0xd800 && lastCode <= 0xdbff) {
            splitAt -= 1;
          }
        }
      }
    }

    pieces.push({
      content: remaining.slice(0, splitAt),
      trailing: remaining.slice(splitAt, splitAt + sepLen),
    });
    remaining = remaining.slice(splitAt + sepLen);
  }

  if (remaining.length > 0) {
    pieces.push({ content: remaining, trailing: "" });
  }

  return pieces;
}

async function translateWithGoogleGtx(
  text: string,
  targetLang: string,
): Promise<TranslationResult> {
  const pieces = splitTextPieces(text, GOOGLE_CHUNK_MAX_CHARS);
  const translatedParts: string[] = [];
  let detectedLang: string | null = null;

  for (const piece of pieces) {
    if (!piece.content.trim()) {
      translatedParts.push(piece.content + piece.trailing);
      continue;
    }

    const url =
      `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(targetLang)}&dt=t&q=${encodeURIComponent(piece.content)}`;
    const res = await fetchWithTimeout(url, {
      method: "GET",
      headers: { Accept: "application/json" },
    });

    if (!res.ok) {
      throw new Error(`Google GTX HTTP ${res.status}`);
    }

    const data = await res.json();
    const segments = Array.isArray(data?.[0]) ? data[0] : null;
    if (!segments) {
      throw new Error("Google GTX invalid response shape");
    }

    let chunkText = "";
    for (const seg of segments) {
      if (Array.isArray(seg) && typeof seg[0] === "string") {
        chunkText += seg[0];
      }
    }

    if (!chunkText.trim()) {
      throw new Error("Google GTX returned empty translation");
    }

    if (!detectedLang && typeof data?.[2] === "string" && data[2].trim()) {
      detectedLang = data[2].trim().toLowerCase();
    }

    translatedParts.push(chunkText + piece.trailing);
  }

  const fullTranslation = translatedParts.join("").trim();
  if (!fullTranslation) {
    throw new Error("Google GTX produced empty output");
  }

  return {
    translated_text: fullTranslation,
    source_lang: detectedLang,
    provider: "google_gtx",
  };
}

async function translateWithMyMemory(
  text: string,
  targetLang: string,
): Promise<TranslationResult> {
  const pieces = splitTextPieces(text, MYMEMORY_CHUNK_MAX_CHARS);
  const translatedParts: string[] = [];
  let detectedLang: string | null = null;

  for (const piece of pieces) {
    if (!piece.content.trim()) {
      translatedParts.push(piece.content + piece.trailing);
      continue;
    }

    const url =
      `https://api.mymemory.translated.net/get?q=${encodeURIComponent(piece.content)}&langpair=en|${encodeURIComponent(targetLang)}`;
    const res = await fetchWithTimeout(url, {
      method: "GET",
      headers: { Accept: "application/json" },
    });

    if (!res.ok) {
      throw new Error(`MyMemory HTTP ${res.status}`);
    }

    const data = await res.json();
    const status = Number(data?.responseStatus);
    const translatedText = data?.responseData?.translatedText;

    if (
      status !== 200 ||
      data?.quotaFinished === true ||
      typeof translatedText !== "string" ||
      !translatedText.trim() ||
      /^MYMEMORY WARNING:/i.test(translatedText.trim())
    ) {
      throw new Error(
        `MyMemory invalid response (status=${String(data?.responseStatus)})`,
      );
    }

    if (!detectedLang) {
      const respLang = data?.responseData?.detectedLanguage;
      if (typeof respLang === "string" && respLang.trim()) {
        detectedLang = respLang.trim().toLowerCase();
      }
    }

    translatedParts.push(translatedText + piece.trailing);
  }

  const fullTranslation = translatedParts.join("").trim();
  if (!fullTranslation) {
    throw new Error("MyMemory produced empty output");
  }

  return {
    translated_text: fullTranslation,
    source_lang: detectedLang ?? "en",
    provider: "mymemory",
  };
}

async function translateText(
  text: string,
  targetLang: string,
): Promise<TranslationResult> {
  try {
    return await translateWithGoogleGtx(text, targetLang);
  } catch (gtxErr: unknown) {
    console.warn("translate-text Google GTX failed, trying MyMemory:", gtxErr);
  }

  try {
    return await translateWithMyMemory(text, targetLang);
  } catch (mmErr: unknown) {
    console.warn("translate-text MyMemory failed:", mmErr);
    throw mmErr;
  }
}

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { status: 200, headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonResponse({ error: "Método no permitido" }, 405);
  }

  try {
    let body: Record<string, unknown>;
    try {
      const rawBody = await req.text();
      body = rawBody.trim() ? JSON.parse(rawBody) : {};
    } catch {
      return jsonResponse({ error: "JSON inválido" }, 400);
    }

    const trimmedText = String(body?.text ?? "").trim();
    if (!trimmedText) {
      return jsonResponse({ error: "El texto es obligatorio" }, 400);
    }

    const text = truncateTextSafely(trimmedText, MAX_TEXT_LENGTH);
    if (!text) {
      return jsonResponse({ error: "El texto es obligatorio" }, 400);
    }

    const rawTargetLang = typeof body?.target_lang === "string"
      ? body.target_lang.trim()
      : "";
    if (
      body?.target_lang !== undefined &&
      body?.target_lang !== null &&
      rawTargetLang &&
      !LANG_TAG_REGEX.test(rawTargetLang)
    ) {
      return jsonResponse({ error: "Parámetro target_lang inválido" }, 400);
    }
    const targetLang = rawTargetLang
      ? rawTargetLang.toLowerCase()
      : DEFAULT_TARGET_LANG;

    const sourceHash = await computeSourceHash(targetLang, text);

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !supabaseKey) {
      console.error("translate-text missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
      return jsonResponse({ error: "Configuración de Supabase incompleta" }, 500);
    }

    const supabase = createClient(supabaseUrl, supabaseKey, {
      db: { schema: "trackverse" },
    });

    const { data: cachedRow, error: cacheReadError } = await supabase
      .from("translations")
      .select("translated_text, source_lang, target_lang, provider")
      .eq("source_hash", sourceHash)
      .maybeSingle();

    if (cacheReadError) {
      console.warn("translate-text cache lookup error:", cacheReadError);
    } else if (cachedRow?.translated_text) {
      return jsonResponse({
        translated_text: cachedRow.translated_text,
        source_lang: cachedRow.source_lang ?? null,
        target_lang: cachedRow.target_lang ?? targetLang,
        provider: cachedRow.provider ?? null,
        cached: true,
      });
    }

    let result: TranslationResult;
    try {
      result = await translateText(text, targetLang);
    } catch {
      return jsonResponse({ error: "No se pudo traducir el texto" }, 502);
    }

    const { error: upsertError } = await supabase
      .from("translations")
      .upsert(
        {
          source_hash: sourceHash,
          source_lang: result.source_lang,
          target_lang: targetLang,
          translated_text: result.translated_text,
          provider: result.provider,
        },
        { onConflict: "source_hash" },
      );

    if (upsertError) {
      console.error("translate-text cache upsert error:", upsertError);
    }

    return jsonResponse({
      translated_text: result.translated_text,
      source_lang: result.source_lang,
      target_lang: targetLang,
      provider: result.provider,
      cached: false,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Error desconocido";
    console.error("translate-text fatal error:", err);
    return jsonResponse({ error: message }, 500);
  }
});
