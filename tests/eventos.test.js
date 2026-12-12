import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { validar } from "../servicos/comum.js";
const fixture = async n =>
  JSON.parse(
    await readFile(new URL("../dados/exemplo/" + n + ".json", import.meta.url))
  );
test("total das duas vendas e reentrega idêntica", async () => {
  const a = await fixture("venda-100");
  assert.deepEqual(a, await fixture("reentrega-100"));
  assert.equal(validar(a), 15000);
  assert.equal(validar(await fixture("venda-200")), 6000);
});
test("quantidade, preço e total inválidos", async () => {
  const a = await fixture("venda-100");
  for (const valor of [0, -1, 1.2, Number.MAX_SAFE_INTEGER]) {
    a.itens[0].quantidade = valor;
    assert.throws(() => validar(a));
  }
});
