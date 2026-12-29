import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json; charset=utf-8",
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

function getPublishableKey(): string | null {
  const direct = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  if (direct) return direct;
  const raw = Deno.env.get("SUPABASE_PUBLISHABLE_KEYS");
  if (!raw) return null;
  try {
    const keys = JSON.parse(raw);
    if (typeof keys?.default === "string") return keys.default;
    const first = Object.values(keys).find((value) => typeof value === "string");
    return typeof first === "string" ? first : null;
  } catch {
    return null;
  }
}

function getServiceKey(): string | null {
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legacy) return legacy;
  const raw = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (!raw) return null;
  try {
    const keys = JSON.parse(raw);
    if (typeof keys?.default === "string") return keys.default;
    const first = Object.values(keys).find((value) => typeof value === "string");
    return typeof first === "string" ? first : null;
  } catch {
    return null;
  }
}

function httpsUrl(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" ? parsed.href : null;
  } catch {
    return null;
  }
}


function cleanMetadata(value: unknown, maxLength = 300): string {
  if (typeof value !== "string") return "";
  return value.replace(/<[^>]*>/g, " ").replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&").replace(/&quot;/gi, '"')
    .replace(/&#39;|&#039;/gi, "'").replace(/\s+/g, " ").trim().slice(0, maxLength);
}
function commercialLicenseAllowed(label: string): boolean {
  const license = label.trim().toLowerCase();
  if (!license || /non.?commercial|\b(nc|nd)\b|all rights reserved|fair use/.test(license)) return false;
  return license === "cc0" || license.includes("public domain")
    || /^cc by(?:-sa)?(?:\s|$)/.test(license)
    || /^attribution(?:-sharealike)?(?:\s|$)/.test(license);
}
async function searchWikimediaCommons(query: string): Promise<Record<string, unknown>[]> {
  const url = new URL("https://commons.wikimedia.org/w/api.php");
  url.searchParams.set("action", "query");
  url.searchParams.set("generator", "search");
  url.searchParams.set("gsrsearch", query + " filetype:bitmap");
  url.searchParams.set("gsrnamespace", "6");
  url.searchParams.set("gsrlimit", "18");
  url.searchParams.set("prop", "imageinfo");
  url.searchParams.set("iiprop", "url|extmetadata");
  url.searchParams.set("iiurlwidth", "700");
  url.searchParams.set("format", "json");
  url.searchParams.set("formatversion", "2");
  const response = await fetch(url, {
    headers: {
      "User-Agent": "PrecoCerto/1.2 (https://github.com/Ademir-123/preco-certo-atual)",
      "Api-User-Agent": "PrecoCerto/1.2 (https://github.com/Ademir-123/preco-certo-atual)",
      Accept: "application/json",
    },
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw new Error("WIKIMEDIA_HTTP_" + response.status);
  const body = await response.json().catch(() => null);
  const pages = Array.isArray(body?.query?.pages) ? body.query.pages : [];
  return pages.flatMap((page: Record<string, unknown>) => {
    const info = Array.isArray(page.imageinfo) ? page.imageinfo[0] as Record<string, unknown> : null;
    if (!info) return [];
    const meta = info.extmetadata && typeof info.extmetadata === "object"
      ? info.extmetadata as Record<string, { value?: unknown }> : {};
    const license = cleanMetadata(meta.LicenseShortName?.value, 100);
    if (!commercialLicenseAllowed(license)) return [];
    const imageUrl = httpsUrl(info.thumburl) || httpsUrl(info.url);
    if (!imageUrl) return [];
    return [{
      image_url: imageUrl,
      thumbnail: imageUrl,
      title: cleanMetadata(meta.ObjectName?.value || page.title, 180) || "Imagem no Wikimedia Commons",
      source: "Wikimedia Commons",
      source_url: httpsUrl(info.descriptionurl),
      license,
      license_url: httpsUrl(meta.LicenseUrl?.value),
      author: cleanMetadata(meta.Artist?.value || meta.Credit?.value, 180),
      provider: "Wikimedia Commons",
      is_product: false,
      width: Number.isFinite(Number(info.width)) ? Number(info.width) : null,
      height: Number.isFinite(Number(info.height)) ? Number(info.height) : null,
    }];
  });
}
async function rankImagesWithAi(apiKey: string | null, productName: string, productSize: string, images: Record<string, unknown>[]): Promise<Record<string, unknown>[]> {
  if (!apiKey || images.length < 2) return images;
  const candidates = images.slice(0, 8);
  const content: Record<string, unknown>[] = [{
    type: "text",
    text: [
      "Produto procurado: " + productName + (productSize ? " " + productSize : ""),
      "Confira se cada imagem mostra o produto correto, incluindo marca, embalagem e tamanho quando visíveis.",
      "Não confunda foto genérica do alimento com embalagem de uma marca específica. Não adivinhe.",
      "Os candidatos são apresentados em ordem: índice 0, índice 1 e assim por diante; cada imagem vem logo após o texto do seu índice.",
      'Retorne apenas JSON: {"ranking":[{"index":0,"confidence":"alta|media|baixa","reason":"motivo curto"}]}.',
    ].join(" "),
  }];
  candidates.forEach((candidate, index) => {
    content.push({ type: "text", text: "CANDIDATO " + index + ": " + String(candidate.title || "Imagem") + ". Fonte: " + String(candidate.source || "desconhecida") });
    const imageUrl = httpsUrl(candidate.thumbnail || candidate.image_url);
    if (imageUrl) content.push({ type: "image_url", image_url: { url: imageUrl, detail: "low" } });
  });
  try {
    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      signal: AbortSignal.timeout(30000),
      headers: {
        Authorization: "Bearer " + apiKey,
        "Content-Type": "application/json",
        "HTTP-Referer": "https://github.com/Ademir-123/preco-certo-atual",
        "X-OpenRouter-Title": "Preço Certo - Product Image Matcher",
      },
      body: JSON.stringify({
        model: "openrouter/auto", temperature: 0, max_tokens: 1000,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: "Verificador visual de correspondência de produtos. Seja conservador e retorne somente JSON válido." },
          { role: "user", content },
        ],
      }),
    });
    if (!response.ok) { console.warn("AI image ranking skipped:", response.status); return images; }
    const body = await response.json().catch(() => null);
    const raw = body?.choices?.[0]?.message?.content;
    const parsed = JSON.parse(typeof raw === "string" ? raw.trim() : "");
    const ranking = Array.isArray(parsed.ranking) ? parsed.ranking : [];
    const used = new Set<number>();
    const ranked: Record<string, unknown>[] = [];
    ranking.forEach((entry: Record<string, unknown>) => {
      const index = Number(entry.index);
      if (!Number.isInteger(index) || index < 0 || index >= candidates.length || used.has(index)) return;
      used.add(index);
      const confidence = ["alta", "media", "baixa"].includes(String(entry.confidence)) ? String(entry.confidence) : "baixa";
      ranked.push({ ...candidates[index], match_confidence: confidence, match_reason: cleanMetadata(entry.reason, 140) });
    });
    candidates.forEach((candidate, index) => {
      if (!used.has(index)) ranked.push({ ...candidate, match_confidence: "baixa", match_reason: "A IA não confirmou correspondência." });
    });
    return ranked.concat(images.slice(candidates.length));
  } catch (error) {
    console.warn("AI image ranking failed; using source order:", error instanceof Error ? error.message : "unknown");
    return images;
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return jsonResponse({ error: "Método não permitido." }, 405);

  const authorization = req.headers.get("Authorization") || "";
  if (!authorization.toLowerCase().startsWith("bearer ")) {
    return jsonResponse({ error: "Entre na conta do mercado para pesquisar imagens." }, 401);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const publishableKey = getPublishableKey();
  const serviceKey = getServiceKey();
  if (!supabaseUrl || !publishableKey || !serviceKey) {
    return jsonResponse({ error: "A configuração segura do Supabase está incompleta." }, 503);
  }

  let userResponse: Response;
  try {
    userResponse = await fetch(supabaseUrl + "/auth/v1/user", {
      headers: { apikey: publishableKey, Authorization: authorization },
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    return jsonResponse({ error: "Não foi possível validar sua sessão." }, 502);
  }
  if (!userResponse.ok) return jsonResponse({ error: "Sua sessão expirou. Entre novamente." }, 401);
  const user = await userResponse.json().catch(() => null);
  if (!user || typeof user.id !== "string") {
    return jsonResponse({ error: "Não foi possível confirmar a conta autenticada." }, 401);
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ error: "Solicitação inválida." }, 400);
  }

  const marketId = typeof body.market_id === "string" ? body.market_id.trim() : "";
  const productName = typeof body.product_name === "string" ? body.product_name.trim().slice(0, 140) : "";
  const productSize = typeof body.product_size === "string" ? body.product_size.trim().slice(0, 60) : "";
  if (!marketId || marketId.length > 200 || productName.length < 2) {
    return jsonResponse({ error: "Informe um mercado e o nome do produto." }, 400);
  }

  const membershipUrl = new URL(supabaseUrl + "/rest/v1/market_admins");
  membershipUrl.searchParams.set("user_id", "eq." + user.id);
  membershipUrl.searchParams.set("market_id", "eq." + marketId);
  membershipUrl.searchParams.set("select", "market_id,role");
  membershipUrl.searchParams.set("limit", "1");

  let membershipResponse: Response;
  try {
    membershipResponse = await fetch(membershipUrl, {
      headers: { apikey: publishableKey, Authorization: authorization },
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    return jsonResponse({ error: "Não foi possível verificar o acesso ao mercado." }, 502);
  }
  if (!membershipResponse.ok) {
    return jsonResponse({ error: "Não foi possível verificar as permissões desta conta." }, 403);
  }
  const memberships = await membershipResponse.json().catch(() => []);
  const membership = Array.isArray(memberships) ? memberships[0] : null;
  if (!membership || !["owner", "manager"].includes(String(membership.role || "").toLowerCase())) {
    return jsonResponse({ error: "Somente administradores aprovados do mercado podem pesquisar imagens." }, 403);
  }

  // A reserva é feita no servidor para limitar custo e impedir chamadas ilimitadas pelo navegador.
  let quotaResponse: Response;
  try {
    quotaResponse = await fetch(supabaseUrl + "/rest/v1/rpc/reserve_product_image_search", {
      method: "POST",
      headers: {
        apikey: serviceKey,
        Authorization: "Bearer " + serviceKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ p_user_id: user.id, p_market_id: marketId, p_max_per_hour: 10, p_max_per_market_day: 50 }),
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    return jsonResponse({ error: "Não foi possível validar o limite de buscas de imagem." }, 503);
  }
  if (!quotaResponse.ok) {
    console.error("Product image quota reservation failed:", quotaResponse.status);
    return jsonResponse({ error: "O controle de uso da busca de imagens está indisponível. Tente novamente mais tarde." }, 503);
  }
  const quota = await quotaResponse.json().catch(() => null);
  if (!quota || quota.allowed !== true) {
    return jsonResponse({
      error: quota?.limit_reason === "project_monthly_limit"
        ? "O Preço Certo atingiu o limite mensal de buscas de imagens. A franquia será renovada no próximo mês."
        : quota?.limit_reason === "market_daily_limit"
        ? "O mercado atingiu o limite diário de buscas de imagens (50)."
        : "Você atingiu o limite de 10 buscas de imagens por hora. Tente novamente mais tarde.",
      retry_after_seconds: quota?.retry_after_seconds ?? 3600,
    }, 429);
  }


  const serpApiKey = Deno.env.get("SERPAPI_KEY");
  const query = [productName, productSize, "embalagem produto Brasil"].filter(Boolean).join(" ").slice(0, 220);
  let images: Record<string, unknown>[] = [];
  let provider = "";

  if (serpApiKey) {
    try {
      const searchUrl = new URL("https://serpapi.com/search.json");
      searchUrl.searchParams.set("engine", "google_images");
      searchUrl.searchParams.set("q", query);
      searchUrl.searchParams.set("gl", "br");
      searchUrl.searchParams.set("hl", "pt");
      searchUrl.searchParams.set("api_key", serpApiKey);
      const searchResponse = await fetch(searchUrl, { signal: AbortSignal.timeout(20000) });
      const searchBody = await searchResponse.json().catch(() => null);
      if (searchResponse.ok && searchBody) {
        const rawImages = Array.isArray(searchBody.images_results) ? searchBody.images_results : [];
        images = rawImages.flatMap((item: Record<string, unknown>) => {
          const original = httpsUrl(item.original);
          const thumbnail = httpsUrl(item.thumbnail);
          const imageUrl = original || thumbnail;
          if (!imageUrl || item.unsafe === true) return [];
          return [{
            image_url: imageUrl,
            thumbnail: thumbnail || imageUrl,
            title: typeof item.title === "string" ? item.title.slice(0, 180) : "Imagem do produto",
            source: typeof item.source === "string" ? item.source.slice(0, 100) : "Busca na web",
            source_url: httpsUrl(item.link),
            license_url: httpsUrl(item.license_details_url),
            license: typeof item.license === "string" ? item.license.slice(0, 120) : "Não informada pelo provedor",
            author: "",
            provider: "Google Images via SerpApi",
            is_product: item.is_product === true,
            width: Number.isFinite(Number(item.original_width)) ? Number(item.original_width) : null,
            height: Number.isFinite(Number(item.original_height)) ? Number(item.original_height) : null,
          }];
        });
      } else {
        console.warn("SerpApi image search failed; trying Wikimedia:", searchResponse.status);
      }
      if (images.length) provider = "Google Images via SerpApi";
    } catch (error) {
      console.warn("SerpApi image search failed; trying Wikimedia:", error instanceof Error ? error.message : "unknown");
    }
  }

  if (!images.length) {
    try {
      images = await searchWikimediaCommons([productName, productSize].filter(Boolean).join(" "));
      if (images.length) provider = "Wikimedia Commons";
    } catch (error) {
      console.error("Wikimedia search failed:", error instanceof Error ? error.message : "unknown");
    }
  }

  if (!images.length) {
    return jsonResponse({
      query,
      provider: "none",
      images: [],
      total: 0,
      message: serpApiKey
        ? "Não encontramos imagens. Tente acrescentar marca, tamanho ou uma descrição mais específica."
        : "Não encontramos imagens nas fontes livres. A pesquisa ampliada por Google Images exige configurar SERPAPI_KEY nos segredos do Supabase.",
    });
  }

  const openRouterKey = Deno.env.get("OPENROUTER_API_KEY") || null;
  const rankedImages = await rankImagesWithAi(openRouterKey, productName, productSize, images.slice(0, 12));
  return jsonResponse({
    query,
    provider,
    ai_ranked: !!openRouterKey,
    images: rankedImages.slice(0, 12),
    total: Math.min(12, rankedImages.length),
  });
});
