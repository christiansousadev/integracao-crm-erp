# Integração de vendas do CRM ao ERP

[![Read in English](docs/readme-en.svg)](README.md)

Uma venda chega duas vezes. Em seguida, o ERP fica fora do ar durante a entrega de outra venda. Este laboratório local em Node.js mostra como confirmar o recebimento após gravar o evento no PostgreSQL, repetir a entrega pelo n8n e manter um pedido por venda.

![Relatório de vendas com um envio repetido, uma falha de entrega e dois pedidos finais de R$ 210,00 no total](docs/report-pt.png)

*A demonstração envia três solicitações para duas vendas distintas. Apenas dois pedidos devem aparecer no ERP.*

## Reproduzir a indisponibilidade

Use o PowerShell e o Docker Compose nesta pasta. Mantenha as portas `8013` e `8113` livres e comece com um projeto Compose novo. O script de inicialização constrói os serviços, importa o [fluxo do n8n](workflows/vendas-ganhas.json) e aguarda a prontidão.

```powershell
.\scripts\iniciar.ps1
.\scripts\demo.ps1 -Etapa Duplicidade
docker compose stop erp
.\scripts\demo.ps1 -Etapa VendaComErpIndisponivel
docker compose start erp
.\scripts\demo.ps1 -Etapa Retomada
docker compose exec -T integrador npm test
docker compose stop
```

| Etapa do script | O que observar |
|---|---|
| `Duplicidade` | Duas cópias de `EVT-01` geram um único pedido `VEN-100` de R$ 150,00. |
| `VendaComErpIndisponivel` | O ERP está parado. `EVT-02` fica pendente com o erro registrado. |
| `Retomada` | O ERP recebe `VEN-200` de R$ 60,00. Os dois pedidos somam **R$ 210,00**. |

Se a inicialização exceder o tempo do script, consulte `docker compose logs --tail 30 n8n` e `GET http://127.0.0.1:8013/workflow`. Comece quando `pronto` retornar verdadeiro. Para repetir toda a demonstração, pare os serviços anteriores e defina `$env:COMPOSE_PROJECT_NAME = 'crm-demo-02'` antes da inicialização. Um `EVT-02` já concluído impede a reprodução da falha.

## Entrega e recuperação

```mermaid
sequenceDiagram
    participant CRM
    participant I as Integrador
    participant W as n8n
    participant ERP
    CRM->>I: Enviar venda ganha
    I-->>CRM: Confirmar evento gravado
    W->>I: Reservar próximo evento
    W->>I: Solicitar entrega
    I->>ERP: Criar ou obter pedido
    ERP-->>I: Retornar pedido ou falha
    W->>I: Confirmar ou reagendar
```

- Envie um [evento de exemplo](dados/exemplo) para `POST http://127.0.0.1:8113/vendas`. O [integrador](servicos/integrador/server.js) na porta `8013` oferece `GET /eventos`, `GET /pedidos` e `POST /processar`. O agendamento do fluxo também tenta uma entrega por minuto.
- Uma reserva expira após 20 segundos. Eventos com falha ficam disponíveis após dois segundos. Depois de oito falhas, `POST /reprocessar` com `{"id":"EVT-02"}` reabre o evento esgotado.
- O PostgreSQL exige [IDs únicos de evento e venda](sql/esquema.sql). Reutilizar um ID com outro conteúdo retorna HTTP 409. Uma confirmação perdida pode ocasionar uma nova entrega sem duplicar o pedido.

## Cobertura dos testes

O [teste de integração](tests/reentrega.test.js) executa serviços Node.js isolados e um banco PostgreSQL temporário. Verifica duplicatas simultâneas, conteúdo divergente, reservas expiradas e perda da confirmação após o ERP gravar o pedido. Ao terminar, remove seu próprio banco. O roteiro PowerShell exercita também o n8n e a interrupção real do ERP local. As credenciais e vendas são fictícias.

---

[**Desenvolvedor Christian Sousa**](https://christiansousa.dev)
