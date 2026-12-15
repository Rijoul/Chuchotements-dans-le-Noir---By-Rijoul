const FIREBASE_API_KEY = "AIzaSyByVHFVzlgJqNOKin5MGuvxh0r_WjAQbWE";
const FIREBASE_PROJECT_ID = "chuchotements-dans-le-noir";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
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
    "HMAC",
    cryptoKey,
    new TextEncoder().encode(unsigned)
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

export default {
  async fetch(request) {
    if (request.method !== "POST") {
      return json({ error: "METHOD_NOT_ALLOWED" }, 405);
    }

    const origin = request.headers.get("origin");
    if (origin && origin !== new URL(request.url).origin) {
      return json({ error: "ORIGIN_NOT_ALLOWED" }, 403);
    }

    const authorization = request.headers.get("authorization") || "";
    const match = authorization.match(/^Bearer\s+(.+)$/i);
    if (!match) return json({ error: "AUTH_REQUIRED" }, 401);

    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: "INVALID_JSON" }, 400);
    }

    const lobbyId = typeof body.lobbyId === "string" ? body.lobbyId.trim() : "";
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(lobbyId)) {
      return json({ error: "INVALID_LOBBY_ID" }, 400);
    }

    const apiKey = process.env.ABLY_API_KEY;
    if (!apiKey) return json({ error: "ABLY_SERVER_NOT_CONFIGURED" }, 503);

    try {
      const idToken = match[1];
      const uid = await verifyFirebaseToken(idToken);
      if (!uid) return json({ error: "INVALID_FIREBASE_TOKEN" }, 401);

      const lobbyUrl = "https://firestore.googleapis.com/v1/projects/" +
        FIREBASE_PROJECT_ID + "/databases/(default)/documents/lobbies/" +
        encodeURIComponent(lobbyId);
      const lobbyResponse = await fetch(lobbyUrl, {
        headers: { Authorization: "Bearer " + idToken }
      });

      if (!lobbyResponse.ok) {
        return json({ error: "LOBBY_NOT_ACCESSIBLE" }, 403);
      }

      const lobbyDocument = await lobbyResponse.json();
      const fields = lobbyDocument.fields || {};
      const playerUids = fields.playerUids?.arrayValue?.values || [];
      const isMember = playerUids.some((item) => item.stringValue === uid);
      const status = fields.status?.stringValue || "";

      if (!isMember || status !== "in_progress") {
        return json({ error: "NOT_AN_ACTIVE_LOBBY_MEMBER" }, 403);
      }

      const token = await signAblyJwt(apiKey, uid, lobbyId);
      return new Response(token, {
        status: 200,
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": "no-store"
        }
      });
    } catch (error) {
      console.error("Ably token endpoint:", error?.message || "unknown error");
      return json({ error: "TOKEN_ISSUANCE_FAILED" }, 500);
    }
  }
};
