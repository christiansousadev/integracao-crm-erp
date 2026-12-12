param([Parameter(Mandatory)][ValidateSet('Duplicidade','VendaComErpIndisponivel','Retomada')]$Etapa)
$ErrorActionPreference = 'Stop'
$base = 'http://127.0.0.1:8013'
function Enviar($nome) {
    $file = Join-Path $PSScriptRoot "../dados/exemplo/$nome.json"
    Invoke-RestMethod 'http://127.0.0.1:8113/vendas' -Method Post -ContentType application/json -InFile $file | Out-Null
}
if ($Etapa -eq 'Duplicidade') { Enviar 'venda-100'; Enviar 'reentrega-100'; $alvo = 'EVT-01' }
else { $alvo = 'EVT-02' }
if ($Etapa -eq 'VendaComErpIndisponivel') { Enviar 'venda-200' }
for ($passo=0; $passo -lt 20; $passo++) {
    Invoke-RestMethod "$base/processar" -Method Post | Out-Null
    $evento = @(Invoke-RestMethod "$base/eventos") | ForEach-Object { $_ } | Where-Object id -eq $alvo
    if ($Etapa -eq 'VendaComErpIndisponivel' -and $evento.erro) {
        $evento | ConvertTo-Json
        return
    }
    if ($Etapa -ne 'VendaComErpIndisponivel' -and $evento.estado -eq 'concluido') {
        [PSCustomObject]@{ evento=$evento; pedidos=(Invoke-RestMethod "$base/pedidos") } | ConvertTo-Json -Depth 5
        return
    }
    Start-Sleep -Seconds 1
}
throw "Estado esperado não alcançado em $Etapa."
