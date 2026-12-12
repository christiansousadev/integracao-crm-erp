import { iniciarBanco, pool, servir, validar, Rejeicao } from "../comum.js";
await iniciarBanco();
servir(async (m, p, e) => {
  if (m === "GET" && p === "/pedidos")
    return (
      await pool.query(
        "SELECT venda,total_centavos::text FROM vendas.pedidos ORDER BY venda"
      )
    ).rows;
  if (m === "POST" && p === "/pedidos") {
    const total = validar(e);
    const { rows } = await pool.query(
      `INSERT INTO vendas.pedidos(venda,itens,total_centavos) VALUES ($1,$2::jsonb,$3)
      ON CONFLICT(venda) DO UPDATE SET venda=excluded.venda WHERE vendas.pedidos.itens=excluded.itens RETURNING venda,total_centavos`,
      [e.venda, JSON.stringify(e.itens), total]
    );
    if (!rows.length)
      throw new Rejeicao(409, "Venda já registrada com outros itens");
    return rows[0];
  }
  throw new Rejeicao(404, "Rota desconhecida");
});
