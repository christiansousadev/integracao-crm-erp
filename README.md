# Integração CRM → n8n → ERP

Demonstre reentrega e indisponibilidade em uma rede Docker local. O CRM envia eventos ao integrador, que os persiste antes de confirmar o recebimento. O workflow do n8n reserva uma venda, aciona a entrega ao ERP e registra a resposta. O relógio do workflow também faz uma tentativa por minuto.

```mermaid
sequenceDiagram
    participant CRM
    participant IN as Integrador
    participant FL as n8n
    participant ERP
    CRM->>IN: Evento de venda ganha
    IN-->>CRM: Evento gravado
    FL->>IN: Reservar próximo evento
    FL->>IN: Entregar venda reservada
    IN->>ERP: Criar ou obter pedido
    ERP-->>IN: Pedido ou falha
    FL->>IN: Confirmar ou reagendar
```

## Demonstração no PowerShell

Use Docker Compose e portas locais 8013 e 8113 disponíveis. Na primeira execução, as imagens e dependências são baixadas. Execute a sequência em um ambiente novo.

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

A primeira etapa cria apenas VEN-100 (R$ 150,00), mesmo recebendo EVT-01 duas vezes. A segunda mantém EVT-02 pendente com o erro da tentativa. A última entrega VEN-200 (R$ 60,00). Confira os dois pedidos e R$ 210,00 no total. A falha simulada requer que EVT-02 ainda não tenha sido concluído nessa base. Para uma nova demonstração integral, use outro nome de projeto Compose com volumes próprios, depois de parar a instância anterior.

## Interfaces e persistência

- O CRM recebe os arquivos de [eventos fictícios](dados/exemplo) em `POST http://127.0.0.1:8113/vendas`.
- O integrador expõe `GET /eventos`, `GET /pedidos` e `POST /processar` na porta 8013. O processamento passa pelo [workflow exportado](workflows/vendas-ganhas.json).
- A reserva vence em 20 segundos. Falhas aguardam dois segundos antes da próxima tentativa. Após oito falhas, `POST /reprocessar` com o JSON do ID reabre um evento esgotado.
- As tabelas PostgreSQL usam ID de evento e ID de venda únicos. O mesmo ID com dados diferentes retorna HTTP 409. Uma venda entregue e confirmada tardiamente pode ser repetida com o mesmo conteúdo sem duplicar o pedido.

Todos os serviços foram desenhados para demonstração local com dados artificiais. O editor n8n e o banco ficam na rede interna. As credenciais fixas do Compose são demonstrativas.

A suíte inicia processos de ERP e integrador em portas temporárias e cria um banco PostgreSQL exclusivo para verificar entregas concorrentes, conflito de conteúdo e confirmação perdida após gravar o pedido. Ao final, encerra apenas seus processos e remove esse banco de teste.
