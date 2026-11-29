// api/dfimoveis.js
// DF Imóveis / 62 Imóveis -> Bitrix24 Negócios
// Kojima Imóveis

const CONFIG = {
  CATEGORY_ID: 0,
  STAGE_ID: "UC_Q4U4H7",
  SOURCE_ID: "EMAIL",

  FIELD_LEAD: "UF_CRM_1795978487601",
  FIELD_PHONE: "UF_CRM_1795978234577",
  FIELD_EMAIL: "UF_CRM_1795978354999",
  FIELD_ORIGIN_URL: "UF_CRM_697DDADA7DBAE",

  LISTING_BASE_URL:
    "https://kojimaimoveis.com.br/Imovel/Detalhar"
};

function safeStr(v) {
  if (v === null || v === undefined) return "";
  return String(v).trim();
}

function onlyDigits(str = "") {
  return String(str).replace(/\D+/g, "");
}

function normalizePhoneBR(raw = "") {
  let digits = onlyDigits(raw);

  if (!digits) return "";

  if (digits.startsWith("55") && digits.length >= 12) {
    digits = digits.slice(2);
  }

  return `+55${digits}`;
}

function normalizeUrl(raw = "") {
  let url = safeStr(raw);

  if (!url) return "";

  if (!/^https?:\/\//i.test(url)) {
    url = "https://" + url;
  }

  return url.replace(/([^:]\/)\/+/g, "$1");
}

function resolveListingCode(input = {}) {
  const direct =
    safeStr(input.listingCode) ||
    safeStr(input.ListingCode) ||
    safeStr(input.ClientListingId) ||
    safeStr(input.clientListingId);

  if (direct) return direct;

  const url =
    safeStr(input.listingUrl) ||
    safeStr(input.ListingUrl) ||
    safeStr(input.listingURL);

  const match = url.match(/\/imovel\/([^/?#]+)/i);

  return match ? match[1] : "NAO_INFORMADO";
}

function resolveDfRawUrl(input = {}) {
  return normalizeUrl(
    input.listingUrl ||
    input.ListingUrl ||
    input.listingURL ||
    ""
  );
}

function resolveKojimaListingUrl(input = {}) {
  const code = resolveListingCode(input);

  if (!code || code === "NAO_INFORMADO") {
    return "";
  }

  return `${CONFIG.LISTING_BASE_URL}?CodigoImovel=${encodeURIComponent(code)}`;
}

function buildComments(payload = {}) {
  const leadOrigin = safeStr(
    payload.leadOrigin ||
    payload.LeadOrigin ||
    "dfimoveis"
  );

  const timestamp =
    safeStr(payload.timestamp || payload.Timestamp) ||
    new Date().toISOString();

  const originLeadId = safeStr(
    payload.originLeadId || payload.OriginLeadId
  );

  const originListingId = safeStr(
    payload.originListingId || payload.OriginListingId
  );

  const name = safeStr(payload.name || payload.Name);

  const email = safeStr(payload.email || payload.Email);

  const phone = normalizePhoneBR(
    payload.phone ||
    payload.Phone ||
    payload.PhoneNumber
  );

  const listingCode = resolveListingCode(payload);
  const listingUrl = resolveKojimaListingUrl(payload);
  const dfUrl = resolveDfRawUrl(payload);

  const message = safeStr(
    payload.message || payload.Message
  );

  const lines = [];

  lines.push("Novo contato - DF Imóveis");
  lines.push("");
  lines.push(`Código do anúncio: ${listingCode}`);

  if (listingUrl) {
    lines.push(`Link do imóvel (Kojima): ${listingUrl}`);
  }

  if (dfUrl) {
    lines.push(`Link original (DF): ${dfUrl}`);
  }

  if (name) lines.push(`Nome: ${name}`);
  if (phone) lines.push(`Telefone: ${phone}`);
  if (email) lines.push(`E-mail: ${email}`);

  lines.push(`leadOrigin: ${leadOrigin}`);
  lines.push("");
  lines.push("Mensagem:");
  lines.push(message || "(sem mensagem)");
  lines.push("");
  lines.push("-- Dados técnicos --");
  lines.push(`timestamp: ${timestamp}`);

  if (originLeadId) {
    lines.push(`originLeadId: ${originLeadId}`);
  }

  if (originListingId) {
    lines.push(`originListingId: ${originListingId}`);
  }

  return lines.join("\n");
}

async function callBitrix(method, params) {
  const base = safeStr(
    process.env.BITRIX_WEBHOOK_BASE_URL
  ).replace(/\/+$/, "");

  if (!base) {
    throw new Error(
      "MISSING_ENV: BITRIX_WEBHOOK_BASE_URL"
    );
  }

  const url = `${base}/${method}.json`;

  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(params)
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok || data.error) {
    const error = new Error(
      data.error_description ||
      data.error ||
      `HTTP_${response.status}`
    );

    error.bitrix = data;

    throw error;
  }

  return data;
}

function parseIncoming(req) {
  if (req.method === "POST") {
    if (typeof req.body === "string") {
      try {
        return JSON.parse(req.body);
      } catch {
        const error = new Error("JSON inválido");
        error.statusCode = 400;
        throw error;
      }
    }

    return req.body || {};
  }

  return req.query || {};
}

function validateIdentity(payload = {}) {
  const name = safeStr(
    payload.name || payload.Name
  );

  const email = safeStr(
    payload.email || payload.Email
  );

  const phone = safeStr(
    payload.phone ||
    payload.Phone ||
    payload.PhoneNumber
  );

  if (!name && !email && !phone) {
    const error = new Error(
      "Precisa de ao menos nome, e-mail ou telefone"
    );

    error.statusCode = 400;

    throw error;
  }
}

export default async function handler(req, res) {
  try {
    if (!["GET", "POST"].includes(req.method)) {
      res.setHeader("Allow", "GET, POST");

      return res.status(405).json({
        error: "METHOD_NOT_ALLOWED"
      });
    }

    // Healthcheck
    if (
      req.method === "GET" &&
      req.query?.ping === "1"
    ) {
      return res.status(200).json({
        ok: true,
        pong: true,
        integration: "DF Imóveis - Negócios"
      });
    }

    // Exemplo de payload
    if (
      req.method === "GET" &&
      req.query?.mode === "sample"
    ) {
      return res.status(200).json({
        ok: true,
        expected: {
          LeadOrigin: "DFimoveis",
          Timestamp: new Date().toISOString(),
          OriginLeadId: "uuid",
          Name: "Teste DF Imóveis",
          Email: "teste@example.com",
          Phone: "(61) 99999-9999",
          PhoneNumber: "(61) 99999-9999",
          ClientListingId: "VILLA152067V01",
          OriginListingId: 1227330,
          Message: "Teste integração Negócios"
        }
      });
    }

    const incoming = parseIncoming(req);

    if (
      !incoming ||
      typeof incoming !== "object" ||
      Array.isArray(incoming)
    ) {
      return res.status(400).json({
        error: "INVALID_PAYLOAD"
      });
    }

    validateIdentity(incoming);

    const name = safeStr(
      incoming.name || incoming.Name
    );

    const email = safeStr(
      incoming.email || incoming.Email
    );

    const phone = normalizePhoneBR(
      incoming.phone ||
      incoming.Phone ||
      incoming.PhoneNumber
    );

    const leadOrigin = safeStr(
      incoming.leadOrigin ||
      incoming.LeadOrigin ||
      "dfimoveis"
    );

    const listingCode = resolveListingCode(incoming);

    const listingUrl = resolveKojimaListingUrl(incoming);

    const originLeadId = safeStr(
      incoming.originLeadId ||
      incoming.OriginLeadId
    );

    const comments = buildComments(incoming);

    // Criação direta em Negócios
    const dealFields = {
      TITLE: `DF Imóveis | ${listingCode} | ${name || "Novo Lead"}`,

      CATEGORY_ID: CONFIG.CATEGORY_ID,
      STAGE_ID: CONFIG.STAGE_ID,
      SOURCE_ID: CONFIG.SOURCE_ID,

      COMMENTS: comments,

      ORIGINATOR_ID: "DFIMOVEIS",

      [CONFIG.FIELD_LEAD]: name
    };

    if (phone) {
      dealFields[CONFIG.FIELD_PHONE] = phone;
    }

    if (email) {
      dealFields[CONFIG.FIELD_EMAIL] = email;
    }

    if (listingUrl) {
      dealFields[CONFIG.FIELD_ORIGIN_URL] = listingUrl;
    }

    if (originLeadId) {
      dealFields.ORIGIN_ID = originLeadId;
    }

    const created = await callBitrix(
      "crm.deal.add",
      {
        fields: dealFields
      }
    );

    const dealId = created?.result;

    if (!dealId) {
      throw new Error("BITRIX_DEAL_ID_NOT_RETURNED");
    }

    return res.status(200).json({
      ok: true,
      status: "DEAL_CREATED",
      dealId,
      listingCode,
      listingUrl,
      leadOrigin,
      categoryId: CONFIG.CATEGORY_ID,
      stageId: CONFIG.STAGE_ID,
      sourceId: CONFIG.SOURCE_ID,
      receivedMethod: req.method
    });

  } catch (error) {
    console.error(
      "DFIMOVEIS_DEAL_ERROR",
      error.message
    );

    const status = error.statusCode || 500;

    return res.status(status).json({
      ok: false,
      error:
        status === 500
          ? "INTERNAL_ERROR"
          : "BAD_REQUEST",
      message:
        status === 500
          ? "Falha na integração com o Bitrix"
          : error.message
    });
  }
}
