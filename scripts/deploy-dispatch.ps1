param(
    [string]$Destino = 'C:\inetpub\wwwroot\distribucion_rutas',
    [string]$Operador = 'supervisor'
)
$ErrorActionPreference = 'Stop'
if ($Operador -notmatch '^[a-zA-Z0-9._-]{1,64}$') { throw 'Nombre de operador inválido.' }
$origen = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$destino = (Resolve-Path -LiteralPath $Destino).Path
$archivos = @(
    'api\src\orders\orders.module.ts',
    'api\src\orders\dispatch.controller.ts',
    'web\src\features\asignacion-pedidos\pages\OrderAssignmentPage.tsx',
    'web\src\features\asignacion-pedidos\pages\dispatch.scss'
)
foreach ($archivo in $archivos) {
    if (!(Test-Path -LiteralPath (Join-Path $origen $archivo))) { throw "Falta $archivo en el checkout." }
}

$servicio = Get-Service -Name DistribucionRutas -ErrorAction Stop
if ($servicio.Status -ne 'Running') { throw 'El servicio debe estar iniciado antes de actualizar.' }
$api = Join-Path $destino 'api'
$nombres = @('.env.production.local', '.env.production', '.env.local', '.env')
$envs = @($nombres | ForEach-Object { Join-Path $api $_ } | Where-Object { Test-Path -LiteralPath $_ })
if (!$envs.Count) { throw 'No se encontró la configuración de la API instalada.' }
$config = $envs[0]
$envText = [IO.File]::ReadAllText($config)
$match = [regex]::Match($envText, "(?m)^DISPATCH_OPERATORS='([^']*)'\x0d?$")
$operators = @{}
if ($match.Success) {
    $existing = ConvertFrom-Json $match.Groups[1].Value
    foreach ($prop in $existing.PSObject.Properties) { $operators[$prop.Name] = $prop.Value }
} elseif ($envText -match '(?m)^\s*DISPATCH_OPERATORS\s*=') {
    throw 'Existe DISPATCH_OPERATORS en un formato distinto. Revise esa variable antes de continuar.'
}
$secret = Read-Host "Clave para $Operador (al menos 16 caracteres, guárdela en su gestor)" -AsSecureString
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
$sha = [Security.Cryptography.SHA256]::Create()
try {
    $value = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
    if ($value.Length -lt 16 -or $value.Length -gt 128) { throw 'Use de 16 a 128 caracteres.' }
    $hash = ([BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($value)))).Replace('-','').ToLowerInvariant()
    $operators[$Operador] = $hash
} finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
    $sha.Dispose()
    $secret.Dispose()
    $value = $null
}
$line = "DISPATCH_OPERATORS='" + ($operators | ConvertTo-Json -Compress) + "'"
$newEnv = if ($match.Success) {
    $envText.Substring(0,$match.Index) + $line + $envText.Substring($match.Index+$match.Length)
} else {
    $envText.TrimEnd() + [Environment]::NewLine + $line + [Environment]::NewLine
}

$state = Join-Path $env:ProgramData 'DistribucionRutas\backups'
New-Item -ItemType Directory -Path $state -Force | Out-Null
$backup = Join-Path $state ([guid]::NewGuid().ToString())
New-Item -ItemType Directory -Path $backup | Out-Null
& icacls.exe $backup /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'No se pudo proteger el respaldo.' }
$items = @($archivos) + @('api\dist','web\dist',('api\' + (Split-Path -Leaf $config)))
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
    [IO.File]::WriteAllText($config,$newEnv,(New-Object Text.UTF8Encoding($false)))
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
    Write-Output "Servicio iniciado. Abra Distribución -> Asignación de pedidos. Usuario: $Operador."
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
