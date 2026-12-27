var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// ../server/shareCore.ts
var ALLOWED_HOSTS = /* @__PURE__ */ new Set(["chatgpt.com", "www.chatgpt.com", "chat.openai.com", "www.chat.openai.com"]);
var SHARE_PATH_RE = /^\/share\/(?:e\/)?([a-zA-Z0-9-]{8,})\/?$/;
function validateChatGptShareUrl(raw) {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, message: "Please paste a ChatGPT share link (e.g. https://chatgpt.com/share/...)." };
  }
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, message: "That does not look like a valid URL." };
  }
  if (parsed.protocol !== "https:") {
    return { ok: false, message: "Only HTTPS ChatGPT share links are supported." };
  }
  if (!ALLOWED_HOSTS.has(parsed.hostname.toLowerCase())) {
    return {
      ok: false,
      message: "Only public ChatGPT share URLs (chatgpt.com/share/... or chat.openai.com/share/...) are supported."
    };
  }
  if (!SHARE_PATH_RE.test(parsed.pathname)) {
    return {
      ok: false,
      message: "URL must point to a public share link like https://chatgpt.com/share/<id>."
    };
  }
  const canonical = new URL(`https://chatgpt.com${parsed.pathname.replace(/\/$/, "")}`);
  return { ok: true, url: canonical };
}
__name(validateChatGptShareUrl, "validateChatGptShareUrl");
function detectBlockPage(status, headers, html) {
  const cfMitigated = headers?.get("cf-mitigated")?.toLowerCase() || "";
  const lower = html.slice(0, 8e3).toLowerCase();
  if (cfMitigated.includes("challenge") || lower.includes("just a moment...") || lower.includes("cf-browser-verification") || lower.includes("__cf_chl_") || lower.includes("verify you are human") || lower.includes("attention required! | cloudflare") || status === 403 && lower.includes("cloudflare")) {
    return {
      ok: false,
      code: "BLOCKED_BY_CHALLENGE",
      status: 502,
      message: "ChatGPT protected this page with an anti-bot verification check, so automated fetching is blocked. Open the link in your browser, press Ctrl+A then Ctrl+C, and paste it in the Paste Chat tab."
    };
  }
  if (status === 404 || status === 410) {
    return {
      ok: false,
      code: "NOT_FOUND",
      status: 404,
      message: "This share link was not found. It may have been deleted, revoked, or made private."
    };
  }
  if (status === 401) {
    return {
      ok: false,
      code: "LOGIN_REQUIRED",
      status: 403,
      message: "This conversation requires signing in and cannot be read as a public link."
    };
  }
  if (status === 403 || status === 429) {
    return {
      ok: false,
      code: "BLOCKED_BY_CHALLENGE",
      status: 502,
      message: `ChatGPT refused the automated request (HTTP ${status}). Open the share link in your browser, copy it (Ctrl+A, Ctrl+C), and paste it in the Paste Chat tab.`
    };
  }
  return null;
}
__name(detectBlockPage, "detectBlockPage");
function decodeTurboStreamValue(pool, rootIdx, maxDepth = 40) {
  const memo = /* @__PURE__ */ new Map();
  function resolve(val, depth) {
    if (depth > maxDepth) return void 0;
    if (typeof val === "number") {
      if (val < 0) return void 0;
      if (val >= 0 && val < pool.length) {
        if (memo.has(val)) return memo.get(val);
        const raw = pool[val];
        if (raw === null || typeof raw === "boolean" || typeof raw === "string" || typeof raw === "number") {
          return raw;
        }
        if (Array.isArray(raw)) {
          const out = [];
          memo.set(val, out);
          for (const item of raw) out.push(resolve(item, depth + 1));
          return out;
        }
        if (typeof raw === "object") {
          const out = {};
          memo.set(val, out);
          for (const [k, v] of Object.entries(raw)) {
            let keyName = k;
            if (/^_\d+$/.test(k)) {
              const resolvedKey = pool[Number(k.slice(1))];
              if (typeof resolvedKey !== "string") continue;
              keyName = resolvedKey;
            }
            out[keyName] = resolve(v, depth + 1);
          }
          return out;
        }
      }
      return val;
    }
    return val;
  }
  __name(resolve, "resolve");
  return resolve(rootIdx, 0);
}
__name(decodeTurboStreamValue, "decodeTurboStreamValue");
function findConversationObject(node, depth = 0, seen = /* @__PURE__ */ new Set()) {
  if (!node || typeof node !== "object" || depth > 14) return null;
  if (seen.has(node)) return null;
  seen.add(node);
  if (!Array.isArray(node)) {
    const rec = node;
    const hasLinear = Array.isArray(rec.linear_conversation) && rec.linear_conversation.length > 0;
    const hasMapping = rec.mapping !== null && typeof rec.mapping === "object" && !Array.isArray(rec.mapping);
    if (hasLinear || hasMapping) return rec;
    for (const val of Object.values(rec)) {
      const found = findConversationObject(val, depth + 1, seen);
      if (found) return found;
    }
  } else {
    for (const item of node) {
      const found = findConversationObject(item, depth + 1, seen);
      if (found) return found;
    }
  }
  return null;
}
__name(findConversationObject, "findConversationObject");
function cleanOctaneMarkdown(md) {
  if (!md) return "";
  let out = md.replace(/\r\n/g, "\n");
  out = out.replace(/:::writing(?:\{([^}]*)\})?\s*\n([\s\S]*?)\n:::/g, (_match, attrs, body) => {
    const subjectMatch = attrs?.match(/subject="([^"]+)"/);
    const subjectLine = subjectMatch?.[1] ? `**Subject:** ${subjectMatch[1].trim()}

` : "";
    const cleanedBody = body.trim();
    const quoted = `${subjectLine}${cleanedBody}`.split("\n").map((line) => line.trim() ? `> ${line}` : ">").join("\n");
    return `

${quoted}

`;
  });
  out = out.replace(/^:::[a-zA-Z0-9_-]*(?:\{[^}]*\})?\s*$/gm, "");
  out = out.replace(/\\([:!?.])/g, "$1");
  out = out.replace(/\ue200[\s\S]*?\ue201/g, "").replace(/[\ue200-\ue20f]/g, "");
  return out.replace(/\n{3,}/g, "\n\n").trim();
}
__name(cleanOctaneMarkdown, "cleanOctaneMarkdown");
function extractOctaneTranscript(html) {
  const match = html.match(/<script[^>]*id=["']octane-conversation-transcript["'][^>]*>([\s\S]*?)<\/script>/i);
  if (!match?.[1]) return null;
  try {
    const parsed = JSON.parse(match[1]);
    if (!Array.isArray(parsed.rows) || parsed.rows.length === 0) return null;
    const linear = [];
    for (let i = 0; i < parsed.rows.length; i++) {
      const row = parsed.rows[i];
      const role = row.frame?.role;
      if (role !== "user" && role !== "assistant") continue;
      const id = row.frame?.id || row.key || `octane-${i}`;
      let text = "";
      if (role === "user") {
        text = typeof row.frame?.text === "string" ? row.frame.text.trim() : "";
      } else {
        const md = typeof row.source?.markdown === "string" ? row.source.markdown.trim() : "";
        const fb = typeof row.source?.dil?.fallbackMarkdown === "string" ? row.source.dil.fallbackMarkdown.trim() : "";
        if (md) {
          text = cleanOctaneMarkdown(md);
        } else if (fb) {
          text = cleanOctaneMarkdown(fb);
        } else if (Array.isArray(row.source?.references)) {
          const widgetTexts = row.source.references.map((ref) => {
            const content = ref.data?.data?.content;
            if (!content) return "";
            const subj = ref.data?.data?.subject;
            return subj ? `**Subject:** ${subj}

${content}` : content;
          }).filter(Boolean);
          text = cleanOctaneMarkdown(widgetTexts.join("\n\n"));
        }
      }
      if (!text) continue;
      linear.push({
        id,
        message: { id, author: { role }, content: { content_type: "text", parts: [text] } }
      });
    }
    if (linear.length === 0) return null;
    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const rawTitle = titleMatch?.[1]?.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s*[-|•]\s*ChatGPT\s*$/i, "").trim();
    const title = rawTitle && rawTitle.toLowerCase() !== "check out this chat" ? rawTitle : "Shared ChatGPT Conversation";
    return { title, linear_conversation: linear };
  } catch {
    return null;
  }
}
__name(extractOctaneTranscript, "extractOctaneTranscript");
function extractConversationFromShareHtml(html) {
  const octane = extractOctaneTranscript(html);
  if (octane) return octane;
  const nextMatch = html.match(/<script[^>]*id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i);
  if (nextMatch?.[1]) {
    try {
      const found = findConversationObject(JSON.parse(nextMatch[1]));
      if (found) return found;
    } catch {
    }
  }
  const enqueueRe = /streamController\.enqueue\(("(?:\\.|[^"\\])*")\)/g;
  let match;
  while ((match = enqueueRe.exec(html)) !== null) {
    try {
      const decodedStr = JSON.parse(match[1]);
      if (typeof decodedStr !== "string") continue;
      if (!decodedStr.includes("linear_conversation") && !decodedStr.includes('"mapping"')) continue;
      const parsed = JSON.parse(decodedStr);
      if (Array.isArray(parsed)) {
        const direct = findConversationObject(parsed);
        if (direct) {
          const maybeLinear = direct.linear_conversation;
          const maybeMapping = direct.mapping;
          const isPlain = Array.isArray(maybeLinear) && maybeLinear.some((x) => typeof x === "object" && x !== null) || maybeMapping && typeof maybeMapping === "object" && Object.values(maybeMapping).some(
            (v) => typeof v === "object" && v !== null
          );
          if (isPlain) return direct;
        }
        for (let i = 0; i < parsed.length; i++) {
          const item = parsed[i];
          if (item && typeof item === "object" && !Array.isArray(item)) {
            const valuesStr = JSON.stringify(item);
            if (!valuesStr.includes('"linear_conversation"') && !valuesStr.includes('"mapping"')) {
              const resolvesToConv = Object.keys(item).some((k) => {
                if (!/^_\d+$/.test(k)) return false;
                const ref = parsed[Number(k.slice(1))];
                return ref === "linear_conversation" || ref === "mapping";
              });
              if (!resolvesToConv) continue;
            }
            const found = findConversationObject(decodeTurboStreamValue(parsed, i));
            if (found) return found;
          }
        }
      } else {
        const found = findConversationObject(parsed);
        if (found) return found;
      }
    } catch {
    }
  }
  const jsonScriptRe = /<script[^>]*type=["']application\/json["'][^>]*>([\s\S]*?)<\/script>/gi;
  while ((match = jsonScriptRe.exec(html)) !== null) {
    if (!match[1].includes("linear_conversation") && !match[1].includes('"mapping"')) continue;
    try {
      const found = findConversationObject(JSON.parse(match[1]));
      if (found) return found;
    } catch {
    }
  }
  return null;
}
__name(extractConversationFromShareHtml, "extractConversationFromShareHtml");
async function fetchChatGptShare(rawUrl) {
  const valid = validateChatGptShareUrl(rawUrl);
  if (!valid.ok) {
    return { ok: false, code: "INVALID_URL", status: 400, message: valid.message };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12e3);
  try {
    const res = await fetch(valid.url.toString(), {
      method: "GET",
      redirect: "follow",
      signal: controller.signal,
      headers: {
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
        "Sec-Fetch-Dest": "document",
        "Sec-Fetch-Mode": "navigate",
        "Sec-Fetch-Site": "none",
        "Sec-Fetch-User": "?1",
        "Upgrade-Insecure-Requests": "1",
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
      }
    });
    const html = await res.text();
    const blockError = detectBlockPage(res.status, res.headers, html);
    if (blockError) return blockError;
    if (!res.ok) {
      return {
        ok: false,
        code: "NETWORK_ERROR",
        status: 502,
        message: `ChatGPT returned HTTP ${res.status} for this share link.`
      };
    }
    const convObj = extractConversationFromShareHtml(html);
    if (convObj) {
      return { ok: true, sourceUrl: valid.url.toString(), kind: "conversation-json", conversation: convObj };
    }
    if (html.includes("data-message-author-role") || html.includes("conversation-turn-")) {
      return { ok: true, sourceUrl: valid.url.toString(), kind: "html", html };
    }
    if (res.url.includes("/auth/login") || html.includes("/auth/login")) {
      return {
        ok: false,
        code: "LOGIN_REQUIRED",
        status: 403,
        message: "This link redirected to ChatGPT login. Make sure the conversation is shared publicly."
      };
    }
    return {
      ok: false,
      code: "NO_CONVERSATION_FOUND",
      status: 422,
      message: "Could not extract conversation data from this share page. Open the link in your browser, press Ctrl+A then Ctrl+C, and paste it in the Paste Chat tab."
    };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === "AbortError";
    return {
      ok: false,
      code: "NETWORK_ERROR",
      status: 504,
      message: isAbort ? "Timed out while trying to reach ChatGPT. Please try again or paste the conversation directly." : `Network error fetching share link: ${err instanceof Error ? err.message : "Unknown error"}`
    };
  } finally {
    clearTimeout(timer);
  }
}
__name(fetchChatGptShare, "fetchChatGptShare");

// src/index.ts
var ALLOWED_ORIGINS = /* @__PURE__ */ new Set([
  "https://aichatexporter.ferrypot.in",
  "https://chatfolio-ferrypot.web.app",
  "https://chatfolio-ferrypot.firebaseapp.com",
  "http://localhost:5173",
  "http://localhost:4173"
]);
function corsHeaders(origin) {
  const allow = origin && ALLOWED_ORIGINS.has(origin) ? origin : "https://aichatexporter.ferrypot.in";
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin"
  };
}
__name(corsHeaders, "corsHeaders");
var index_default = {
  async fetch(request) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin");
    const cors = corsHeaders(origin);
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors });
    }
    if (url.pathname === "/health" || url.pathname === "/") {
      return new Response(JSON.stringify({ ok: true, service: "ai-chat-exporter-share-proxy" }), {
        status: 200,
        headers: { ...cors, "Content-Type": "application/json; charset=utf-8" }
      });
    }
    if (url.pathname !== "/api/fetch-share") {
      return new Response(JSON.stringify({ ok: false, message: "Not found" }), {
        status: 404,
        headers: { ...cors, "Content-Type": "application/json; charset=utf-8" }
      });
    }
    if (request.method !== "GET") {
      return new Response(JSON.stringify({ ok: false, code: "INVALID_URL", message: "Use GET /api/fetch-share?url=..." }), {
        status: 405,
        headers: { ...cors, "Content-Type": "application/json; charset=utf-8" }
      });
    }
    const targetUrl = url.searchParams.get("url") || "";
    const result = await fetchChatGptShare(targetUrl);
    return new Response(JSON.stringify(result), {
      status: result.ok ? 200 : result.status,
      headers: {
        ...cors,
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store"
      }
    });
  }
};
export {
  index_default as default
};
//# sourceMappingURL=index.js.map
