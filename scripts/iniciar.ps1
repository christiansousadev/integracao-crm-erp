$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
docker compose up --build -d
if ($LASTEXITCODE -ne 0) { throw 'Falha ao iniciar.' }
for ($i=0; $i -lt 120; $i++) {
    try { if ((Invoke-RestMethod 'http://127.0.0.1:8013/workflow').pronto) { return } } catch { Start-Sleep -Seconds 1 }
}
throw 'n8n não ficou pronto. Consulte docker compose logs n8n.'
