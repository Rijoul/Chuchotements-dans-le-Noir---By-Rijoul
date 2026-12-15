const FIREBASE_API_KEY = "AIzaSyByVHFVzlgJqNOKin5MGuvxh0r_WjAQbWE";
const FIREBASE_PROJECT_ID = "chuchotements-dans-le-noir";

function sendJson(res, status, data) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(data));
}

function base64url(value) {
  const bytes = typeof value === "string" ? new TextEncoder().encode(value) : value;
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

async function signAblyJwt(apiKey, uid, lobbyId) {
  const separator = apiKey.indexOf(":");
  if (separator <= 0 || separator === apiKey.length - 1) {
    throw new Error("ABLY_API_KEY_FORMAT");
  }

  const keyName = apiKey.slice(0, separator);
  const keySecret = apiKey.slice(separator + 1);
  const now = Math.floor(Date.now() / 1000);
  const header = { typ: "JWT", alg: "HS256", kid: keyName };
  const claims = {
    iat: now,
    exp: now + 15 * 60,
    "x-ably-clientId": uid,
    "x-ably-capability": JSON.stringify({
      ["game:" + lobbyId]: ["publish", "subscribe"]
    })
  };

  const unsigned = base64url(JSON.stringify(header)) + "." +
    base64url(JSON.stringify(claims));
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(keySecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign(
    "HMAC", cryptoKey, new TextEncoder().encode(unsigned)
  );
  return unsigned + "." + base64url(new Uint8Array(signature));
}

async function verifyFirebaseToken(idToken) {
  const response = await fetch(
    "https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=" + FIREBASE_API_KEY,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken })
    }
  );
  if (!response.ok) return null;
  const data = await response.json();
  return data.users?.[0]?.localId || null;
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return sendJson(res, 405, { error: "METHOD_NOT_ALLOWED" });
  }

  const authorization = req.headers.authorization || "";
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  if (!match) return sendJson(res, 401, { error: "AUTH_REQUIRED" });

  const lobbyId = typeof req.body?.lobbyId === "string" ? req.body.lobbyId.trim() : "";
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(lobbyId)) {
    return sendJson(res, 400, { error: "INVALID_LOBBY_ID" });
  }

  const apiKey = process.env.ABLY_API_KEY;
  if (!apiKey) return sendJson(res, 503, { error: "ABLY_SERVER_NOT_CONFIGURED" });

  try {
    const idToken = match[1];
    const uid = await verifyFirebaseToken(idToken);
    if (!uid) return sendJson(res, 401, { error: "INVALID_FIREBASE_TOKEN" });

    const lobbyUrl = "https://firestore.googleapis.com/v1/projects/" +
      FIREBASE_PROJECT_ID + "/databases/(default)/documents/lobbies/" +
      encodeURIComponent(lobbyId);
    const lobbyResponse = await fetch(lobbyUrl, {
      headers: { Authorization: "Bearer " + idToken }
    });
    if (!lobbyResponse.ok) {
      return sendJson(res, 403, { error: "LOBBY_NOT_ACCESSIBLE" });
    }

    const lobbyDocument = await lobbyResponse.json();
    const fields = lobbyDocument.fields || {};
    const playerUids = fields.playerUids?.arrayValue?.values || [];
    const isMember = playerUids.some((item) => item.stringValue === uid);
    const status = fields.status?.stringValue || "";
    if (!isMember || status !== "in_progress") {
      return sendJson(res, 403, { error: "NOT_AN_ACTIVE_LOBBY_MEMBER" });
    }

    const token = await signAblyJwt(apiKey, uid, lobbyId);
    res.statusCode = 200;
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    return res.end(token);
  } catch (error) {
    console.error("Ably token endpoint:", error?.message || "unknown error");
    return sendJson(res, 500, { error: "TOKEN_ISSUANCE_FAILED" });
  }
}
