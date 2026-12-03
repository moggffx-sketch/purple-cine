import { getStore } from "@netlify/blobs";

const PRESENCE_TIMEOUT_MS = 12000;
const MAX_CALL_PARTICIPANTS = 8;

function sanitizeText(str, maxLen = 24) {
  if (typeof str !== "string") return "";
  return str.replace(/[<>/"'&]/g, "").trim().slice(0, maxLen);
}

function isValidId(id) {
  return typeof id === "string" && /^[a-zA-Z0-9_-]{8,64}$/.test(id);
}

export default async (req) => {
  const headers = {
    "Content-Type": "application/json",
    "Cache-Control": "no-store"
  };

  try {
    const store = getStore("purple-cine-state");
    let users = (await store.get("users", { type: "json" })) || {};
    const now = Date.now();
    let dirty = false;

    // Limpeza de usuários inativos
    for (const [uid, info] of Object.entries(users)) {
      if (!info || now - info.lastSeen > PRESENCE_TIMEOUT_MS) {
        delete users[uid];
        dirty = true;
      }
    }

    if (req.method === "POST") {
      const body = await req.json();
      const action = body.action || "heartbeat";
      const userId = body.userId;

      if (!isValidId(userId)) {
        return new Response(JSON.stringify({ error: "Identificador inválido." }), { status: 400, headers });
      }

      if (action === "leave") {
        if (users[userId]) {
          delete users[userId];
          dirty = true;
        }
      } else {
        const username = sanitizeText(body.username, 24) || "Convidado";
        const inCall = Boolean(body.inCall);
        const isMuted = Boolean(body.isMuted);
        const isSpeaking = Boolean(body.isSpeaking);
        const isSharingScreen = Boolean(body.isSharingScreen);

        // Verifica limite de participantes na call se estiver tentando entrar agora
        const currentlyInCall = Object.values(users).filter(u => u.inCall && u.userId !== userId).length;
        const allowedInCall = inCall ? (currentlyInCall < MAX_CALL_PARTICIPANTS) : false;

        // Garante que apenas um usuário transmita tela por vez para evitar conflitos
        const existingSharer = Object.values(users).find(u => u.isSharingScreen && u.userId !== userId);
        const allowedSharing = isSharingScreen && !existingSharer;

        users[userId] = {
          userId,
          username,
          inCall: allowedInCall,
          isMuted,
          isSpeaking: allowedInCall ? isSpeaking : false,
          isSharingScreen: allowedInCall ? allowedSharing : false,
          lastSeen: now
        };
        dirty = true;
      }
    }

    if (dirty) {
      await store.setJSON("users", users);
    }

    const userList = Object.values(users).sort((a, b) => a.username.localeCompare(b.username));
    return new Response(JSON.stringify({
      users: userList,
      maxCallParticipants: MAX_CALL_PARTICIPANTS,
      serverTime: now
    }), { status: 200, headers });

  } catch (err) {
    return new Response(JSON.stringify({ error: "Erro interno de presença." }), { status: 500, headers });
  }
};