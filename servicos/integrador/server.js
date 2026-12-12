import { randomUUID } from "node:crypto";
import {
  chamar,
  iniciarBanco,
  pool,
  servir,
  validar,
  Rejeicao
} from "../comum.js";
await iniciarBanco();
const enderecoPedidos = (process.env.ERP_URL || "http://erp:3000") + "/pedidos";
servir(async (m, p, e) => {
  if (m === "GET" && p === "/eventos")
    return (
      await pool.query(
        "SELECT id,estado,tentativas,erro,pedido FROM inbox.eventos ORDER BY id"
      )
    ).rows;
  if (m === "GET" && p === "/pedidos") return chamar(enderecoPedidos);
  if (m === "GET" && p === "/workflow") {
    const resp = await fetch("http://n8n:5678/healthz/readiness", {
      signal: AbortSignal.timeout(3000)
    });
    if (!resp.ok) throw new Rejeicao(503, "n8n iniciando");
    return { pronto: true };
  }
  if (m === "POST" && p === "/processar")
    return chamar("http://n8n:5678/webhook/vendas-demo", {}, 25000);
  if (m === "POST" && p === "/eventos") {
    validar(e);
    const { rows } = await pool.query(
      `INSERT INTO inbox.eventos(id,payload) VALUES ($1,$2::jsonb)
      ON CONFLICT(id) DO UPDATE SET id=excluded.id WHERE inbox.eventos.payload=excluded.payload RETURNING id,estado`,
      [e.id, JSON.stringify(e)]
    );
    if (!rows.length)
      throw new Rejeicao(
        409,
        "ID de evento reutilizado com conteúdo divergente"
      );
    return rows[0];
  }
  if (m === "POST" && p === "/reservar") {
    const { rows } = await pool.query(
      `WITH candidato AS (
      SELECT id FROM inbox.eventos WHERE estado IN ('pendente','reservado') AND disponivel<=now()
      ORDER BY disponivel,id LIMIT 1 FOR UPDATE SKIP LOCKED)
      UPDATE inbox.eventos e SET estado='reservado', reserva=$1, tentativas=tentativas+1, disponivel=now()+interval '20 seconds'
      FROM candidato c WHERE e.id=c.id RETURNING e.id,e.payload,e.reserva`,
      [randomUUID()]
    );
    return rows[0] || { ocioso: true };
  }
  if (m === "POST" && p === "/entregar") {
    if (e.ocioso) return e;
    try {
      const pedido = await chamar(enderecoPedidos, e.payload);
      return { id: e.id, reserva: e.reserva, pedido: pedido.venda };
    } catch (erro) {
      return { id: e.id, reserva: e.reserva, erro: erro.message.slice(0, 160) };
    }
  }
  if (m === "POST" && p === "/confirmar") {
    if (e.ocioso) return e;
    const { rows } = await pool.query(
      `UPDATE inbox.eventos SET estado=CASE WHEN $3::text IS NULL THEN 'concluido'
      WHEN tentativas>=8 THEN 'esgotado' ELSE 'pendente' END, disponivel=now()+interval '2 seconds',reserva=NULL,erro=$3,pedido=$4
      WHERE id=$1 AND reserva=$2::uuid RETURNING id,estado,tentativas`,
      [e.id, e.reserva, e.erro || null, e.pedido || null]
    );
    return rows[0] || { reserva_expirada: true };
  }
  if (m === "POST" && p === "/reprocessar") {
    const { rows } = await pool.query(
      "UPDATE inbox.eventos SET estado='pendente',tentativas=0,disponivel=now() WHERE id=$1 AND estado='esgotado' RETURNING id,estado",
      [e.id]
    );
    if (!rows.length) throw new Rejeicao(409, "Evento não esgotado");
    return rows[0];
  }
  throw new Rejeicao(404, "Rota desconhecida");
});
