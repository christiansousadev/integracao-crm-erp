# Sales integration from CRM to ERP

[![Ler em português (PT-BR)](docs/readme-pt-br.svg)](README.pt-BR.md)

A sale arrives twice. The ERP then goes offline during the next sale. This local Node.js lab demonstrates how to acknowledge a CRM event after storing it in PostgreSQL, retry delivery through n8n and keep one order per sale.

![Sales delivery report showing a duplicate submission, a failed delivery and two final orders totaling BRL 210](docs/report-en.png)

*The sample run sends three requests for two distinct sales. Only two orders should appear in the ERP.*

## Reproduce the outage

Use PowerShell and Docker Compose in this directory. Keep ports `8013` and `8113` free and start with a fresh Compose project. The startup script builds the services, imports the [n8n workflow](workflows/vendas-ganhas.json) and waits for readiness.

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

| Script stage | What to look for |
|---|---|
| `Duplicidade` | Two copies of `EVT-01` produce a single `VEN-100` for BRL 150.00. |
| `VendaComErpIndisponivel` | The ERP is stopped. `EVT-02` remains pending with a recorded error. |
| `Retomada` | The ERP receives `VEN-200` for BRL 60.00. The two orders total **BRL 210.00**. |

If startup takes longer than the script allows, inspect `docker compose logs --tail 30 n8n` and `GET http://127.0.0.1:8013/workflow`. Start the demo after `pronto` is true. For another complete run, stop the previous stack and set `$env:COMPOSE_PROJECT_NAME = 'crm-demo-02'` before starting. An already completed `EVT-02` cannot reproduce the outage.

## Delivery and recovery

```mermaid
sequenceDiagram
    participant CRM
    participant I as Integration service
    participant W as n8n
    participant ERP
    CRM->>I: Submit a won sale
    I-->>CRM: Acknowledge the stored event
    W->>I: Claim the next event
    W->>I: Request delivery
    I->>ERP: Create or retrieve the order
    ERP-->>I: Return the order or a failure
    W->>I: Confirm or reschedule
```

- Send a [sample event](dados/exemplo) to `POST http://127.0.0.1:8113/vendas`. The [integration service](servicos/integrador/server.js) on port `8013` exposes `GET /eventos`, `GET /pedidos` and `POST /processar`. A scheduled workflow also attempts one delivery per minute.
- A claim expires after 20 seconds. Failed events become eligible again after two seconds. After eight failed attempts, `POST /reprocessar` with `{"id":"EVT-02"}` reopens an exhausted event.
- PostgreSQL enforces [unique event and sale IDs](sql/esquema.sql). Reusing an ID with conflicting content returns HTTP 409. A missing acknowledgement can trigger another delivery without creating another order.

## What the tests cover

The [integration test](tests/reentrega.test.js) runs isolated Node.js services and a temporary PostgreSQL database. It checks concurrent duplicates, mismatched payloads, expired claims and a lost acknowledgement after the ERP commits an order. The test removes its own database. The PowerShell scenario additionally exercises n8n and an actual ERP shutdown. The local credentials and sales data are fictitious.

---

[**Developer Christian Sousa**](https://christiansousa.dev)
