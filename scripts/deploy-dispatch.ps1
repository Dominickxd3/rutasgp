param(
    [string]$Destino = 'C:\inetpub\wwwroot\distribucion_rutas'
)
$ErrorActionPreference = 'Stop'
$origen = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$destino = (Resolve-Path -LiteralPath $Destino).Path
$archivos = @(
    'api\src\orders\orders.module.ts',
    'api\src\orders\dispatch.controller.ts',
    'web\src\features\asignacion-pedidos\pages\OrderAssignmentPage.tsx',
    'web\src\features\asignacion-pedidos\pages\dispatch.scss',
    'web\src\layout\AppLayout.tsx',
    'web\src\styles\_shell.scss'
)
foreach ($archivo in $archivos) {
    if (!(Test-Path -LiteralPath (Join-Path $origen $archivo))) { throw "Falta $archivo en el checkout." }
}

$servicio = Get-Service -Name DistribucionRutas -ErrorAction Stop
if ($servicio.Status -ne 'Running') { throw 'El servicio debe estar iniciado antes de actualizar.' }
$state = Join-Path $env:ProgramData 'DistribucionRutas\backups'
New-Item -ItemType Directory -Path $state -Force | Out-Null
$backup = Join-Path $state ([guid]::NewGuid().ToString())
New-Item -ItemType Directory -Path $backup | Out-Null
& icacls.exe $backup /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'No se pudo proteger el respaldo.' }
$items = @($archivos) + @('api\dist','web\dist')
$existingItems = @()
foreach ($item in $items) {
    $source = Join-Path $destino $item
    if (Test-Path -LiteralPath $source) {
        $copy = Join-Path $backup $item
        New-Item -ItemType Directory -Path (Split-Path -Parent $copy) -Force | Out-Null
        Copy-Item -LiteralPath $source -Destination $copy -Recurse -Force
        $existingItems += $item
    }
}

Push-Location $destino
try {
    Stop-Service -Name DistribucionRutas -ErrorAction Stop
    foreach ($archivo in $archivos) {
        Copy-Item -LiteralPath (Join-Path $origen $archivo) -Destination (Join-Path $destino $archivo) -Force
    }
    npm.cmd run build:production
    if ($LASTEXITCODE -ne 0) { throw 'Falló la compilación de producción.' }
    Start-Service -Name DistribucionRutas
    $ready = $false
    for ($attempt=0; $attempt -lt 15; $attempt++) {
        try {
            $health = Invoke-RestMethod 'http://127.0.0.1:3002/api/health' -TimeoutSec 3
            if ($health.status -eq 'ok') { $ready = $true; break }
        } catch {}
        Start-Sleep -Seconds 2
    }
    if (!$ready) { throw 'El servicio actualizado no respondió.' }
    Write-Output "Servicio iniciado. Abra Distribución -> Asignación de pedidos."
} catch {
    $failure = $_
    Stop-Service -Name DistribucionRutas -ErrorAction SilentlyContinue
    foreach ($item in $existingItems) {
        $source = Join-Path $backup $item
        $target = Join-Path $destino $item
        if (Test-Path -LiteralPath $source -PathType Container) {
            Copy-Item -Path "$source\*" -Destination $target -Recurse -Force
        } else {
            Copy-Item -LiteralPath $source -Destination $target -Force
        }
    }
    foreach ($archivo in $archivos) {
        if ($archivo -notin $existingItems -and (Test-Path -LiteralPath (Join-Path $destino $archivo))) {
            Remove-Item -LiteralPath (Join-Path $destino $archivo) -Force
        }
    }
    Start-Service -Name DistribucionRutas
    throw $failure
} finally {
    Pop-Location
}
