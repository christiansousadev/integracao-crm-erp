import http from "node:http";
import { readFile } from "node:fs/promises";
import pg from "pg";

export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
export async function iniciarBanco() {
  const cliente = await pool.connect();
  try {
    await cliente.query("BEGIN");
    await cliente.query("SELECT pg_advisory_xact_lock(310213)");
    await cliente.query(
      await readFile(new URL("../sql/esquema.sql", import.meta.url), "utf8")
    );
    await cliente.query("COMMIT");
  } catch (e) {
    await cliente.query("ROLLBACK");
    throw e;
  } finally {
    cliente.release();
  }
}
export class Rejeicao extends Error {
  constructor(status, msg) {
    super(msg);
    this.status = status;
  }
}
export function validar(e) {
  if (
    !e ||
    typeof e.id !== "string" ||
    !e.id.trim() ||
    typeof e.venda !== "string" ||
    !e.venda.trim() ||
    e.tipo !== "venda.ganha" ||
    e.moeda !== "BRL" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(e.data) ||
    !Array.isArray(e.itens) ||
    !e.itens.length
  )
    throw new Rejeicao(422, "Evento inválido");
  const dia = new Date(e.data + "T00:00:00Z");
  if (Number.isNaN(dia.valueOf()) || dia.toISOString().slice(0, 10) !== e.data) {
    throw new Rejeicao(422, "Data de venda inválida");
  }
  let total = 0;
  for (const linha of e.itens) {
    if (
      !linha ||
      typeof linha.sku !== "string" ||
      !linha.sku.trim() ||
      !Number.isSafeInteger(linha.quantidade) ||
      linha.quantidade < 1 ||
      !Number.isSafeInteger(linha.preco_centavos) ||
      linha.preco_centavos < 0
    )
      throw new Rejeicao(422, "Item inválido");
    total += linha.quantidade * linha.preco_centavos;
    if (!Number.isSafeInteger(total))
      throw new Rejeicao(422, "Total fora do limite");
  }
  return total;
}
export async function chamar(url, dados, timeoutMs = 5000) {
  const op =
    dados === undefined
      ? {}
      : {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(dados)
        };
  const resp = await fetch(url, { ...op, signal: AbortSignal.timeout(timeoutMs) });
  if (!resp.ok)
    throw new Rejeicao(
      resp.status,
      "Serviço remoto: " + resp.status + " " + (await resp.text()).slice(0, 130)
    );
  return resp.json();
}
export function servir(rotear) {
  http
    .createServer(async (req, res) => {
      try {
        const partes = [];
        let tamanho = 0;
        for await (const parte of req) {
          tamanho += parte.length;
          if (tamanho > 200000)
            throw new Rejeicao(413, "Corpo muito grande");
          partes.push(parte);
        }
        const corpo = Buffer.concat(partes).toString("utf8");
        let dados = {};
        try {
          if (corpo) dados = JSON.parse(corpo);
        } catch {
          throw new Rejeicao(400, "JSON inválido");
        }
        const url = new URL(req.url, "http://localhost");
        const saida =
          url.pathname === "/health"
            ? { ok: true }
            : await rotear(req.method, url.pathname, dados);
        res.writeHead(200, {
          "Content-Type": "application/json; charset=utf-8"
        });
        res.end(JSON.stringify(saida));
      } catch (e) {
        res.writeHead(e.status || 503, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ erro: e.message }));
      }
    })
    .listen(Number(process.env.PORT || 3000), "0.0.0.0");
}
