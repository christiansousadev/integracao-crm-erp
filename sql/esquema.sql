CREATE SCHEMA IF NOT EXISTS inbox;
CREATE SCHEMA IF NOT EXISTS vendas;
CREATE TABLE IF NOT EXISTS inbox.eventos (
  id text PRIMARY KEY, payload jsonb NOT NULL, estado text NOT NULL DEFAULT 'pendente',
  tentativas integer NOT NULL DEFAULT 0, disponivel timestamptz NOT NULL DEFAULT now(),
  reserva uuid, erro text, pedido text
);
CREATE TABLE IF NOT EXISTS vendas.pedidos (
  venda text PRIMARY KEY, itens jsonb NOT NULL, total_centavos bigint NOT NULL
);
