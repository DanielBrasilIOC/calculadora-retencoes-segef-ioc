import { createRemoteJWKSet, jwtVerify, customFetch } from "jose";

const SERVICES = new Set(["debitos", "creditos", "pagamentos", "recolhimentos"]);
const MAX_REQUEST_BYTES = 4096;
const MAX_RESULT_BYTES = 10 * 1024 * 1024;
const REQUEST_TIMEOUT_MS = 15000;
const DOWNLOAD_TIMEOUT_MS = 30000;
let cachedToken = null;
let cachedTokenUntil = 0;

function json(data, status = 200, origin = "*", credentials = false) {
  const headers = {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store, max-age=0",
    "pragma": "no-cache",
    "x-content-type-options": "nosniff",
    "access-control-allow-origin": origin,
    "vary": "Origin"
  };
  if (credentials) headers["access-control-allow-credentials"] = "true";
  return new Response(JSON.stringify(data), { status, headers });
}

function corsHeaders(origin, env) {
  const allowed = (env.APP_ORIGIN || "").split(",").map(x => x.trim()).filter(Boolean);
  if (!origin || !allowed.includes(origin)) return null;
  return {
    "access-control-allow-origin": origin,
    "access-control-allow-credentials": "true",
    "access-control-allow-methods": "GET,POST,OPTIONS",
    "access-control-allow-headers": "Content-Type,Cf-Access-Jwt-Assertion",
    "access-control-max-age": "600",
    "vary": "Origin"
  };
}

async function requireAccess(request, env) {
  if (!env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD) throw new Error("ACCESS_NOT_CONFIGURED");
  const assertion = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!assertion) throw new Error("LOGIN_REQUIRED");
  const team = env.ACCESS_TEAM_DOMAIN.replace(/^https?:\/\//, "").replace(/\/$/, "");
  const issuer = "https://" + team;
  const jwks = createRemoteJWKSet(new URL(issuer + "/cdn-cgi/access/certs"), { [customFetch]: fetch });
  const { payload } = await jwtVerify(assertion, jwks, { issuer, audience: env.ACCESS_AUD });
  if (typeof payload.sub !== "string" || !payload.sub) throw new Error("INVALID_ACCESS_SUBJECT");
  return payload.sub;
}

function toBase64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64Url(value) {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new Error("INVALID_TICKET_REFERENCE");
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - value.length % 4) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, char => char.charCodeAt(0));
}

async function ticketKey(env) {
  const secret = env.TICKET_SIGNING_SECRET || "";
  if (new TextEncoder().encode(secret).byteLength < 32) throw new Error("TICKET_SIGNING_NOT_CONFIGURED");
  return crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

async function createTicketReference(ticket, userId, service, cnpjBase, env) {
  const payload = {
    v: 1,
    ticket,
    sub: userId,
    service,
    cnpjBase,
    exp: Math.floor(Date.now() / 1000) + 48 * 60 * 60
  };
  const encoded = toBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
  const key = await ticketKey(env);
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(encoded));
  return encoded + "." + toBase64Url(new Uint8Array(signature));
}

async function readTicketReference(reference, userId, env) {
  if (typeof reference !== "string" || reference.length > 2048) throw new Error("INVALID_TICKET_REFERENCE");
  const parts = reference.split(".");
  if (parts.length !== 2) throw new Error("INVALID_TICKET_REFERENCE");
  const key = await ticketKey(env);
  let valid = false;
  try { valid = await crypto.subtle.verify("HMAC", key, fromBase64Url(parts[1]), new TextEncoder().encode(parts[0])); }
  catch { throw new Error("INVALID_TICKET_REFERENCE"); }
  if (!valid) throw new Error("INVALID_TICKET_REFERENCE");
  let payload;
  try {
    payload = JSON.parse(new TextDecoder().decode(fromBase64Url(parts[0])));
  } catch {
    throw new Error("INVALID_TICKET_REFERENCE");
  }
  if (!payload || payload.v !== 1 || typeof payload.ticket !== "string" ||
      typeof payload.sub !== "string" || typeof payload.cnpjBase !== "string" ||
      !SERVICES.has(payload.service) || !/^\d{8}$/.test(payload.cnpjBase)) {
    throw new Error("INVALID_TICKET_REFERENCE");
  }
  if (payload.exp <= Math.floor(Date.now() / 1000)) throw new Error("TICKET_REFERENCE_EXPIRED");
  if (payload.sub !== userId) throw new Error("TICKET_NOT_OWNED");
  if (!allowedCnpj(payload.cnpjBase, env, userId)) throw new Error("CNPJ_NOT_ALLOWED");
  return payload;
}

async function getToken(env) {
  const now = Date.now();
  if (cachedToken && now < cachedTokenUntil) return cachedToken;
  if (!env.RFB_CLIENT_ID || !env.RFB_CLIENT_SECRET || !env.RFB_TOKEN_URL) throw new Error("RFB_CREDENTIALS_NOT_CONFIGURED");
  let tokenUrl;
  try { tokenUrl = new URL(env.RFB_TOKEN_URL); } catch { throw new Error("RFB_TOKEN_URL_INVALID"); }
  if (tokenUrl.protocol !== "https:" || tokenUrl.username || tokenUrl.password || tokenUrl.hash) throw new Error("RFB_TOKEN_URL_INVALID");
  const basic = btoa(env.RFB_CLIENT_ID + ":" + env.RFB_CLIENT_SECRET);
  const response = await fetch(tokenUrl.toString(), {
    method: "POST",
    headers: {
      authorization: "Basic " + basic,
      "content-type": "application/x-www-form-urlencoded",
      accept: "application/json"
    },
    body: "grant_type=client_credentials",
    redirect: "error",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || !body.access_token) throw new Error("RFB_AUTH_FAILED");
  cachedToken = body.access_token;
  cachedTokenUntil = now + Math.max(5, Number(body.expires_in || 3600) - 90) * 1000;
  return cachedToken;
}

function allowedCnpj(cnpj, env, userId) {
  if (!/^\d{8}$/.test(cnpj) || !userId) return false;
  const globalAllowlist = (env.ALLOWED_CNPJ_BASES || "").split(",").map(x => x.trim()).filter(Boolean);
  if (!globalAllowlist.includes(cnpj)) return false;
  let assignments;
  try { assignments = JSON.parse(env.USER_CNPJ_BASES || "{}"); } catch { return false; }
  const userBases = assignments && assignments[userId];
  return Array.isArray(userBases) && userBases.includes(cnpj);
}

async function rfbFetch(url, token, options = {}) {
  const response = await fetch(url, {
    ...options,
    redirect: "error",
    signal: options.signal || AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    headers: {
      ...(options.headers || {}),
      authorization: "Bearer " + token,
      accept: "application/json"
    }
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error("RFB_API_ERROR");
    error.status = response.status === 429 ? 429 : (response.status >= 400 && response.status < 500 ? 502 : 503);
    error.code = "RFB_API_ERROR";
    throw error;
  }
  if (!data || typeof data !== "object") throw new Error("RFB_INVALID_JSON");
  return data;
}

function signedDownloadHostAllowed(signedUrl, env) {
  if (signedUrl.protocol !== "https:" || signedUrl.username || signedUrl.password ||
      (signedUrl.port && signedUrl.port !== "443") || signedUrl.hash) return false;
  const hosts = (env.RFB_SIGNED_DOWNLOAD_HOSTS || "")
    .split(",").map(x => x.trim().toLowerCase()).filter(Boolean);
  return hosts.length > 0 && hosts.includes(signedUrl.hostname.toLowerCase());
}

async function readLimitedBody(response, maxBytes, tooLargeCode = "RFB_RESULT_TOO_LARGE") {
  const declared = Number(response.headers.get("content-length") || 0);
  if (declared > maxBytes) throw new Error(tooLargeCode);
  if (!response.body) {
    const text = await response.text();
    if (new TextEncoder().encode(text).byteLength > maxBytes) throw new Error(tooLargeCode);
    return text;
  }
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        throw new Error(tooLargeCode);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const joined = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    joined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder("utf-8", { fatal: true }).decode(joined);
}

async function handle(request, env) {
  const url = new URL(request.url);
  if (url.pathname === "/health" && request.method === "GET") {
    return json({
      status: "ok",
      service: "segef-cbs-gateway",
      configured: Boolean(
        env.RFB_CLIENT_ID && env.RFB_CLIENT_SECRET && env.RFB_TOKEN_URL && env.ACCESS_TEAM_DOMAIN &&
        env.ACCESS_AUD && env.ALLOWED_CNPJ_BASES && env.USER_CNPJ_BASES && env.TICKET_SIGNING_SECRET &&
        env.RFB_CBS_API_BASE && env.RFB_SIGNED_DOWNLOAD_HOSTS
      ),
      rtcConfigured: Boolean(env.RTC_ADAPTER_URL && env.RTC_SERVICE_TOKEN &&
        new TextEncoder().encode(env.RTC_SERVICE_TOKEN).byteLength >= 32)
    });
  }

  const origin = request.headers.get("Origin") || "";
  const cors = corsHeaders(origin, env);
  if (request.method === "OPTIONS") return cors ? new Response(null, { status: 204, headers: cors }) : new Response(null, { status: 403 });
  if (!cors) return json({ error: "ORIGIN_NOT_ALLOWED" }, 403);

  let userId;
  try {
    userId = await requireAccess(request, env);
  } catch (error) {
    const code = error.message === "LOGIN_REQUIRED" ? "LOGIN_REQUIRED" : "ACCESS_DENIED";
    const status = code === "LOGIN_REQUIRED" ? 401 : 403;
    return json({ error: code, message: status === 401
      ? "Entre pelo acesso institucional autorizado e tente novamente."
      : "Acesso não autorizado ou configuração de autenticação incompleta." }, status, origin, true);
  }

  try {
    if (url.pathname === "/api/rtc/calculate" && request.method === "POST") {
      if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get("Content-Type") || "")) {
        return json({ error: "JSON_CONTENT_TYPE_REQUIRED" }, 415, origin, true);
      }
      const declared = Number(request.headers.get("Content-Length") || 0);
      if (declared > 1024 * 1024) return json({ error: "REQUEST_TOO_LARGE" }, 413, origin, true);
      const raw = await readLimitedBody(request, 1024 * 1024, "REQUEST_TOO_LARGE");
      let input;
      try { input = JSON.parse(raw); } catch { return json({ error: "INVALID_JSON" }, 400, origin, true); }
      if (!input || typeof input !== "object" || Array.isArray(input) || Object.keys(input).length === 0) {
        return json({ error: "INVALID_JSON_OBJECT" }, 400, origin, true);
      }
      const cnpjBase = String(input.cnpjBase || "").replace(/[.\/\s-]/g, "");
      if (!allowedCnpj(cnpjBase, env, userId)) {
        return json({ error: "CNPJ_NOT_ALLOWED", message: "CNPJ-base não está autorizado para este usuário." }, 403, origin, true);
      }
      const operation = input.operation;
      if (!operation || typeof operation !== "object" || Array.isArray(operation) || Object.keys(operation).length === 0) {
        return json({ error: "INVALID_RTC_OPERATION" }, 400, origin, true);
      }
      if (!env.RTC_ADAPTER_URL || !env.RTC_SERVICE_TOKEN ||
          new TextEncoder().encode(env.RTC_SERVICE_TOKEN).byteLength < 32) {
        return json({ error: "RTC_SERVICE_NOT_CONFIGURED" }, 503, origin, true);
      }
      let adapterUrl;
      try { adapterUrl = new URL(env.RTC_ADAPTER_URL); } catch { return json({ error: "RTC_ADAPTER_URL_INVALID" }, 503, origin, true); }
      if (adapterUrl.protocol !== "https:" || adapterUrl.username || adapterUrl.password || adapterUrl.search || adapterUrl.hash ||
          (adapterUrl.pathname !== "/" && adapterUrl.pathname !== "")) {
        return json({ error: "RTC_ADAPTER_URL_INVALID" }, 503, origin, true);
      }
      const adapterResponse = await fetch(new URL("/internal/rtc/calculate", adapterUrl).toString(), {
        method: "POST",
        headers: {
          authorization: "Bearer " + env.RTC_SERVICE_TOKEN,
          "content-type": "application/json",
          accept: "application/json"
        },
        body: JSON.stringify(operation),
        redirect: "error",
        signal: AbortSignal.timeout(35000)
      });
      if (!adapterResponse.ok) return json({ error: "RTC_ENGINE_UNAVAILABLE" }, 502, origin, true);
      const adapterContentType = (adapterResponse.headers.get("content-type") || "").toLowerCase();
      if (!adapterContentType.includes("application/json")) return json({ error: "RTC_INVALID_RESPONSE" }, 502, origin, true);
      const adapterBody = await readLimitedBody(adapterResponse, MAX_RESULT_BYTES, "RTC_RESULT_TOO_LARGE");
      let calculation;
      try { calculation = JSON.parse(adapterBody); } catch { return json({ error: "RTC_INVALID_RESPONSE" }, 502, origin, true); }
      if (!calculation || typeof calculation !== "object" || Array.isArray(calculation)) {
        return json({ error: "RTC_INVALID_RESPONSE" }, 502, origin, true);
      }
      return json({ engine: "receita-rtc-regime-regular", result: calculation }, 200, origin, true);
    }

    let base = env.RFB_CBS_API_BASE || "";
    while (base.endsWith("/")) base = base.slice(0, -1);
    if (!base) return json({ error: "RFB_API_BASE_NOT_CONFIGURED" }, 503, origin, true);

    if (url.pathname === "/api/cbs/requests" && request.method === "POST") {
      if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get("Content-Type") || "")) {
        return json({ error: "JSON_CONTENT_TYPE_REQUIRED" }, 415, origin, true);
      }
      const declared = Number(request.headers.get("Content-Length") || 0);
      if (declared > MAX_REQUEST_BYTES) return json({ error: "REQUEST_TOO_LARGE" }, 413, origin, true);
      const raw = await readLimitedBody(request, MAX_REQUEST_BYTES, "REQUEST_TOO_LARGE");
      let input;
      try { input = JSON.parse(raw); } catch { return json({ error: "INVALID_JSON" }, 400, origin, true); }
      if (!input || typeof input !== "object" || Array.isArray(input)) return json({ error: "INVALID_JSON_OBJECT" }, 400, origin, true);
      const service = String(input.service || "");
      const cnpjBase = String(input.cnpjBase || "").replace(/[.\/\s-]/g, "");
      if (!SERVICES.has(service)) return json({ error: "INVALID_SERVICE" }, 400, origin, true);
      if (!allowedCnpj(cnpjBase, env, userId)) return json({ error: "CNPJ_NOT_ALLOWED", message: "CNPJ-base não está autorizado para este usuário." }, 403, origin, true);
      const token = await getToken(env);
      const result = await rfbFetch(base + "/" + service + "/" + cnpjBase, token, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ urlRetorno: "" })
      });
      if (typeof result.tiqueteSolicitacao !== "string" || !result.tiqueteSolicitacao) {
        return json({ error: "INVALID_RFB_RESPONSE" }, 502, origin, true);
      }
      const ticketRef = await createTicketReference(result.tiqueteSolicitacao, userId, service, cnpjBase, env);
      return json({
        service,
        cnpjBase,
        ticket: ticketRef,
        estimatedSeconds: result.tEASegundos ?? null,
        message: "Solicitação recebida pela Receita Federal. Acompanhe o processamento pelo tíquete."
      }, 201, origin, true);
    }

    const match = url.pathname.match(/^\/api\/cbs\/requests\/([A-Za-z0-9._-]{20,2048})\/(status|result)$/);
    if (match && request.method === "GET") {
      let ticket;
      try {
        ticket = await readTicketReference(match[1], userId, env);
      } catch (error) {
        const code = error.message;
        const status = code === "TICKET_NOT_OWNED" || code === "CNPJ_NOT_ALLOWED" ? 403 :
          code === "TICKET_REFERENCE_EXPIRED" ? 410 : 400;
        return json({ error: code }, status, origin, true);
      }
      const token = await getToken(env);
      const statusData = await rfbFetch(base + "/situacao/" + encodeURIComponent(ticket.ticket), token);
      if (match[2] === "status") return json(statusData, 200, origin, true);
      if (statusData.situacao !== "CONCLUIDA") {
        return json({
          situacao: statusData.situacao,
          codigoErro: statusData.codigoErro,
          mensagemErro: statusData.mensagemErro
        }, 409, origin, true);
      }
      const download = await rfbFetch(base + "/download/" + encodeURIComponent(ticket.ticket), token);
      if (typeof download.urlAssinada !== "string") return json({ error: "SIGNED_URL_MISSING" }, 502, origin, true);
      let signedUrl;
      try { signedUrl = new URL(download.urlAssinada); } catch { return json({ error: "INVALID_SIGNED_URL" }, 502, origin, true); }
      if (!signedDownloadHostAllowed(signedUrl, env)) return json({ error: "SIGNED_URL_HOST_NOT_ALLOWED" }, 502, origin, true);
      if (download.urlAssinadaExpiraEm) {
        const expiry = Date.parse(download.urlAssinadaExpiraEm);
        if (!Number.isFinite(expiry)) return json({ error: "INVALID_SIGNED_URL_EXPIRY" }, 502, origin, true);
        if (expiry <= Date.now()) return json({ error: "SIGNED_URL_EXPIRED" }, 410, origin, true);
      }
      // A URL pré-assinada é segredo temporário: GET sem Authorization e sem headers adicionais.
      // Redirects são recusados para impedir que a allowlist seja contornada.
      const fileResponse = await fetch(signedUrl.toString(), {
        method: "GET",
        redirect: "manual",
        signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS)
      });
      if (!fileResponse.ok || fileResponse.status >= 300) return json({ error: "RFB_FILE_DOWNLOAD_FAILED" }, 502, origin, true);
      const contentType = (fileResponse.headers.get("content-type") || "").toLowerCase();
      if (!contentType.includes("application/json") && !contentType.includes("text/json")) {
        return json({ error: "RFB_RESULT_CONTENT_TYPE_INVALID" }, 502, origin, true);
      }
      const body = await readLimitedBody(fileResponse, MAX_RESULT_BYTES);
      let data;
      try { data = JSON.parse(body); } catch { return json({ error: "RFB_RESULT_JSON_INVALID" }, 502, origin, true); }
      return json({ situacao: "CONCLUIDA", ticket: match[1], data }, 200, origin, true);
    }

    return json({ error: "NOT_FOUND" }, 404, origin, true);
  } catch (error) {
    const status = error.message === "RFB_CREDENTIALS_NOT_CONFIGURED" || error.message === "RFB_TOKEN_URL_INVALID" || error.message === "TICKET_SIGNING_NOT_CONFIGURED" ? 503 :
      (error.message === "RFB_RESULT_TOO_LARGE" || error.message === "RTC_RESULT_TOO_LARGE" || error.message === "REQUEST_TOO_LARGE") ? 413 : (error.status || 502);
    const code = error.message === "REQUEST_TOO_LARGE" ? "REQUEST_TOO_LARGE" : error.message === "RTC_RESULT_TOO_LARGE" ? "RTC_RESULT_TOO_LARGE" : error.message === "RFB_RESULT_TOO_LARGE" ? "RFB_RESULT_TOO_LARGE" :
      error.message === "RFB_INVALID_JSON" ? "RFB_INVALID_JSON" :
      error.message === "RFB_AUTH_FAILED" ? "RFB_AUTH_FAILED" : "INTEGRATION_ERROR";
    const message = code === "RFB_AUTH_FAILED"
      ? "Falha na autenticação com a Receita Federal. Confira o ambiente e a configuração das credenciais."
      : code === "RTC_RESULT_TOO_LARGE"
        ? "O resultado do motor RTC excede o limite de tamanho permitido."
        : code === "RFB_RESULT_TOO_LARGE"
          ? "O arquivo de retorno excede o limite de tamanho permitido."
        : code === "REQUEST_TOO_LARGE"
          ? "O corpo da requisição excede o limite de tamanho permitido."
          : "Não foi possível concluir a operação com a Receita Federal.";
    return json({ error: code, message }, status, origin, true);
  }
}

export default { async fetch(request, env) { return handle(request, env); } };
