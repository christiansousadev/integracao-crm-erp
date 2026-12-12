import { chamar, servir, Rejeicao } from "../comum.js";
servir(async (m, p, evento) => {
  if (m === "POST" && p === "/vendas")
    return chamar("http://integrador:3000/eventos", evento);
  throw new Rejeicao(404, "Rota desconhecida");
});
