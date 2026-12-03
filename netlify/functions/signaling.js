import { getStore } from "@netlify/blobs";

const SIGNAL_TTL_MS = 20000; // 20 segundos para sinais WebRTC expirarem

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
    let signals = (await store.get("signals", { type: "json" })) || [];
    const now = Date.now();

    // Remove sinais antigos
    signals = signals.filter(s => now - s.timestamp < SIGNAL_TTL_MS);

    if (req.method === "POST") {
      const body = await req.json();
      const { from, to, type, payload } = body;

      if (!isValidId(from) || !isValidId(to) || !["offer", "answer", "candidate", "renegotiate"].includes(type)) {
        return new Response(JSON.stringify({ error: "Sinal inválido." }), { status: 400, headers });
      }

      signals.push({
        id: `${now}-${Math.random().toString(36).substring(2, 9)}`,
        from,
        to,
        type,
        payload,
        timestamp: now
      });

      // Mantém limite de segurança na fila
      if (signals.length > 300) {
        signals = signals.slice(signals.length - 300);
      }

      await store.setJSON("signals", signals);
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers });
    }

    if (req.method === "GET") {
      const url = new URL(req.url);
      const userId = url.searchParams.get("userId");

      if (!isValidId(userId)) {
        return new Response(JSON.stringify({ error: "userId obrigatório." }), { status: 400, headers });
      }

      const mySignals = [];
      const remainingSignals = [];

      for (const sig of signals) {
        if (sig.to === userId) {
          mySignals.push(sig);
        } else {
          remainingSignals.push(sig);
        }
      }

      // Atualiza o armazenamento removendo os sinais já entregues ao destinatário
      await store.setJSON("signals", remainingSignals);

      return new Response(JSON.stringify({ signals: mySignals }), { status: 200, headers });
    }

    return new Response(JSON.stringify({ error: "Método não suportado." }), { status: 405, headers });
  } catch (err) {
    return new Response(JSON.stringify({ error: "Erro na sinalização WebRTC." }), { status: 500, headers });
  }
};