$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $projectRoot
& ./.venv/Scripts/python.exe -m pytest --cov=backend.app --cov-report=term-missing
if ($LASTEXITCODE -ne 0) { throw 'Backend tests failed.' }
Push-Location -LiteralPath frontend
try {
    npm run build
    if ($LASTEXITCODE -ne 0) { throw 'Frontend build failed.' }
} finally { Pop-Location }
