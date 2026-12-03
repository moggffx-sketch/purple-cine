import { getStore } from "@netlify/blobs";

const MAX_MESSAGES = 80;
const MAX_MSG_LENGTH = 600;
const MESSAGE_TTL_MS = 24 * 60 * 60 * 1000; // 24 horas

function sanitizeText(str, maxLen) {
  if (typeof str !== "string") return "";
  return str.replace(/\0/g, "").trim().slice(0, maxLen);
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
    let messages = (await store.get("messages", { type: "json" })) || [];
    const now = Date.now();

    // Limpa mensagens expiradas
    const validMessages = messages.filter(m => now - m.timestamp < MESSAGE_TTL_MS);
    let dirty = validMessages.length !== messages.length;
    messages = validMessages;

    if (req.method === "POST") {
      const body = await req.json();
      const userId = body.userId;
      const username = sanitizeText(body.username, 24).replace(/[<>/"'&]/g, "") || "Convidado";
      const text = sanitizeText(body.text, MAX_MSG_LENGTH);

      if (!isValidId(userId) || !text) {
        return new Response(JSON.stringify({ error: "Dados de mensagem inválidos." }), { status: 400, headers });
      }

      const newMessage = {
        id: `${now}-${Math.random().toString(36).substring(2, 9)}`,
        userId,
        username,
        text,
        timestamp: now
      };

      messages.push(newMessage);
      if (messages.length > MAX_MESSAGES) {
        messages = messages.slice(messages.length - MAX_MESSAGES);
      }
      dirty = true;
    }

    if (dirty) {
      await store.setJSON("messages", messages);
    }

    return new Response(JSON.stringify({ messages }), { status: 200, headers });
  } catch (err) {
    return new Response(JSON.stringify({ error: "Erro ao processar mensagens." }), { status: 500, headers });
  }
};