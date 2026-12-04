import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPair, exportJWK, SignJWT } from "jose";
import worker from "../src/index.js";

const issuer = "https://segef-test.cloudflareaccess.com";
const audience = "segef-test-audience";
const origin = "https://danielbrasilioc.github.io";
const signingSecret = "test-only-signing-secret-at-least-32-bytes";
let privateKey;
let publicJwk;
let originalFetch;
let calls = [];
let mockMode = "normal";

const env = {
  ACCESS_TEAM_DOMAIN: "segef-test.cloudflareaccess.com",
  ACCESS_AUD: audience,
  APP_ORIGIN: origin,
  RFB_CLIENT_ID: "test-client",
  RFB_CLIENT_SECRET: "test-secret",
  RFB_CBS_API_BASE: "https://api.receitafederal.gov.br/apuracao-cbs/v2",
  RFB_TOKEN_URL: "https://oauth.receita.test/token",
  RFB_SIGNED_DOWNLOAD_HOSTS: "storage.receita.test",
  RTC_ADAPTER_URL: "https://rtc-adapter.receita.test",
  RTC_SERVICE_TOKEN: "test-rtc-service-token-at-least-32-bytes",
  ALLOWED_CNPJ_BASES: "12345678,87654321",
  USER_CNPJ_BASES: JSON.stringify({ "user-1": ["12345678"] }),
  TICKET_SIGNING_SECRET: signingSecret
};

test.before(async () => {
  const pair = await generateKeyPair("RS256");
  privateKey = pair.privateKey;
  publicJwk = await exportJWK(pair.publicKey);
  publicJwk.kid = "access-test-key";
  publicJwk.alg = "RS256";
  publicJwk.use = "sig";
  originalFetch = globalThis.fetch;
});

test.after(() => {
  globalThis.fetch = originalFetch;
});

async function accessJwt(subject = "user-1", aud = audience) {
  return new SignJWT({})
    .setProtectedHeader({ alg: "RS256", kid: publicJwk.kid })
    .setIssuer(issuer)
    .setAudience(aud)
    .setSubject(subject)
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(privateKey);
}

function jsonResponse(value, status = 200, headers = {}) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "content-type": "application/json", ...headers }
  });
}

function installFetchMock() {
  calls = [];
  mockMode = "normal";
  globalThis.fetch = async (input, init = {}) => {
    const rawUrl = typeof input === "string" || input instanceof URL ? String(input) : input.url;
    const url = new URL(rawUrl);
    calls.push({ url: url.toString(), init });
    if (url.pathname === "/cdn-cgi/access/certs") return jsonResponse({ keys: [publicJwk] });
    if (url.pathname === "/internal/rtc/calculate") {
      if (init.headers?.authorization !== "Bearer " + env.RTC_SERVICE_TOKEN) return jsonResponse({ error: "UNAUTHORIZED" }, 401);
      return jsonResponse({ objetos: [{ nObj: 1, estadoItem: "CALCULADO" }], total: { tribCalc: {} } });
    }
    if (url.pathname === "/token") return jsonResponse({ access_token: "fake-rfb-token", expires_in: 3600 });
    if (url.pathname.endsWith("/debitos/12345678")) return jsonResponse({ tiqueteSolicitacao: "TQ-TEST-00000001", tEASegundos: 30 });
    if (url.pathname.endsWith("/situacao/TQ-TEST-00000001")) return jsonResponse({ situacao: "CONCLUIDA" });
    if (url.pathname.endsWith("/download/TQ-TEST-00000001")) {
      return jsonResponse({
        urlAssinada: mockMode === "untrusted-host"
          ? "https://attacker.invalid/file?signature=fake"
          : "https://storage.receita.test/file?signature=fake",
        urlAssinadaExpiraEm: mockMode === "expired"
          ? "2000-01-01T00:00:00Z"
          : "2099-01-01T00:00:00Z"
      });
    }
    if (url.hostname === "storage.receita.test") {
      if (mockMode === "redirect") return new Response(null, { status: 302, headers: { location: "https://attacker.invalid/" } });
      if (mockMode === "too-large") return new Response("x".repeat(30), {
        status: 200,
        headers: { "content-type": "application/json", "content-length": "10485761" }
      });
      return jsonResponse({ registros: [{ id: 1 }] });
    }
    throw new Error("Unexpected fetch in test: " + url.toString());
  };
}

async function request(path, { subject = "user-1", method = "GET", body, contentType = "application/json", aud = audience } = {}) {
  const token = await accessJwt(subject, aud);
  const headers = {
    Origin: origin,
    "Cf-Access-Jwt-Assertion": token
  };
  if (contentType) headers["Content-Type"] = contentType;
  return worker.fetch(new Request("https://gateway.test" + path, {
    method,
    headers,
    ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) })
  }), env);
}

async function openRequest() {
  const response = await request("/api/cbs/requests", {
    method: "POST",
    body: { service: "debitos", cnpjBase: "12345678" }
  });
  assert.equal(response.status, 201);
  return (await response.json()).ticket;
}

test("CORS rejects an unlisted browser origin", async () => {
  installFetchMock();
  const token = await accessJwt();
  const response = await worker.fetch(new Request("https://gateway.test/api/cbs/requests", {
    headers: { Origin: "https://evil.example", "Cf-Access-Jwt-Assertion": token }
  }), env);
  assert.equal(response.status, 403);
  assert.equal(calls.length, 0);
});


test("a user cannot open a CNPJ-base assigned to another user", async () => {
  installFetchMock();
  const response = await request("/api/cbs/requests", {
    method: "POST",
    subject: "user-2",
    body: { service: "debitos", cnpjBase: "87654321" }
  });
  assert.equal(response.status, 403);
  assert.equal((await response.json()).error, "CNPJ_NOT_ALLOWED");
  assert.equal(calls.some(call => call.url.endsWith("/debitos/87654321")), false);
});

test("JWT with an incorrect audience is rejected", async () => {
  installFetchMock();
  const response = await request("/api/cbs/requests", {
    method: "POST",
    aud: "different-audience",
    body: { service: "debitos", cnpjBase: "12345678" }
  });
  assert.equal(response.status, 403);
  assert.equal((await response.json()).error, "ACCESS_DENIED");
  assert.equal(calls.some(call => call.url.endsWith("/debitos/12345678")), false);
});

test("opening a CBS request returns an opaque signed ticket reference", async () => {
  installFetchMock();
  const ticketRef = await openRequest();
  assert.notEqual(ticketRef, "TQ-TEST-00000001");
  assert.equal(ticketRef.split(".").length, 2);
  assert.ok(calls.some(call => call.url.endsWith("/debitos/12345678")));
});

test("a different authenticated user cannot reuse another user's ticket", async () => {
  installFetchMock();
  const ticketRef = await openRequest();
  const response = await request("/api/cbs/requests/" + encodeURIComponent(ticketRef) + "/status", { subject: "user-2" });
  assert.equal(response.status, 403);
  assert.equal((await response.json()).error, "TICKET_NOT_OWNED");
  assert.equal(calls.some(call => call.url.endsWith("/situacao/TQ-TEST-00000001")), false);
});

test("the ticket owner can query status using the signed reference", async () => {
  installFetchMock();
  const ticketRef = await openRequest();
  const response = await request("/api/cbs/requests/" + encodeURIComponent(ticketRef) + "/status");
  assert.equal(response.status, 200);
  assert.equal((await response.json()).situacao, "CONCLUIDA");
  assert.ok(calls.some(call => call.url.endsWith("/situacao/TQ-TEST-00000001")));
});

test("download uses allowlisted host without Authorization or extra headers", async () => {
  installFetchMock();
  const ticketRef = await openRequest();
  const response = await request("/api/cbs/requests/" + encodeURIComponent(ticketRef) + "/result");
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).data, { registros: [{ id: 1 }] });
  const downloadCall = calls.find(call => call.url.startsWith("https://storage.receita.test/"));
  assert.ok(downloadCall);
  assert.equal(downloadCall.init.method, "GET");
  assert.equal(downloadCall.init.redirect, "manual");
  assert.equal(downloadCall.init.headers, undefined);
});

test("download refuses a host outside the explicit allowlist", async () => {
  installFetchMock();
  mockMode = "untrusted-host";
  const ticketRef = await openRequest();
  const response = await request("/api/cbs/requests/" + encodeURIComponent(ticketRef) + "/result");
  assert.equal(response.status, 502);
  assert.equal((await response.json()).error, "SIGNED_URL_HOST_NOT_ALLOWED");
  assert.equal(calls.some(call => call.url.startsWith("https://attacker.invalid/")), false);
});

test("download refuses expired signed URLs", async () => {
  installFetchMock();
  mockMode = "expired";
  const ticketRef = await openRequest();
  const response = await request("/api/cbs/requests/" + encodeURIComponent(ticketRef) + "/result");
  assert.equal(response.status, 410);
  assert.equal((await response.json()).error, "SIGNED_URL_EXPIRED");
});

test("download refuses redirects and oversized result files", async () => {
  installFetchMock();
  mockMode = "redirect";
  const redirectTicket = await openRequest();
  const redirectResponse = await request("/api/cbs/requests/" + encodeURIComponent(redirectTicket) + "/result");
  assert.equal(redirectResponse.status, 502);
  assert.equal((await redirectResponse.json()).error, "RFB_FILE_DOWNLOAD_FAILED");

  installFetchMock();
  mockMode = "too-large";
  const largeTicket = await openRequest();
  const largeResponse = await request("/api/cbs/requests/" + encodeURIComponent(largeTicket) + "/result");
  assert.equal(largeResponse.status, 413);
  assert.equal((await largeResponse.json()).error, "RFB_RESULT_TOO_LARGE");
});

test("request body must be JSON and within the configured limit", async () => {
  installFetchMock();
  const wrongType = await request("/api/cbs/requests", { method: "POST", body: "service=debitos", contentType: "text/plain" });
  assert.equal(wrongType.status, 415);
  const oversized = await request("/api/cbs/requests", { method: "POST", body: "x".repeat(5000) });
  assert.equal(oversized.status, 413);
});

test("RTC calculation is forwarded only through the authenticated adapter", async () => {
  installFetchMock();
  const response = await request("/api/rtc/calculate", {
    method: "POST",
    body: { cnpjBase: "12345678", operation: { id: "test-operation", versao: "1.0.0", dhFatoGerador: "2026-12-04T10:00:00-03:00", municipio: 3304557, uf: "RJ", itens: [{ numero: 1 }] } }
  });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.engine, "receita-rtc-regime-regular");
  assert.equal(body.result.objetos[0].estadoItem, "CALCULADO");
  const call = calls.find(item => item.url.endsWith("/internal/rtc/calculate"));
  assert.ok(call);
  assert.equal(call.init.headers.authorization, "Bearer " + env.RTC_SERVICE_TOKEN);
  assert.equal(call.init.redirect, "error");
});

test("RTC calculation enforces per-user CNPJ assignment when CNPJ-base is supplied", async () => {
  installFetchMock();
  const response = await request("/api/rtc/calculate", {
    method: "POST",
    subject: "user-2",
    body: { cnpjBase: "87654321", operation: { id: "test-operation", itens: [{}] } }
  });
  assert.equal(response.status, 403);
  assert.equal((await response.json()).error, "CNPJ_NOT_ALLOWED");
  assert.equal(calls.some(item => item.url.endsWith("/internal/rtc/calculate")), false);
});
