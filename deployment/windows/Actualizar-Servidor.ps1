# Instala un commit exacto en el servidor donde ya corre el servicio.
# Prepara todo aparte, respalda lo anterior y, si algo falla, lo restaura.
# No toca api\.env, las fotos, los registros ni la base de datos.
param(
    [Parameter(Mandatory)][ValidatePattern('^[0-9a-f]{40}$')][string]$Commit,
    [Parameter(Mandatory)][ValidatePattern('^[0-9a-f]{40}$')][string]$Web,
    [string]$Repositorio = 'Dominickxd3/rutasgp',
    [string]$Servicio = 'DistribucionRutas',
    [int]$Puerto = 3002,
    [switch]$SoloPreparar
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem

$identidad = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
if (-not $identidad.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'Abra PowerShell como administrador.' }

function Write-Paso([string]$Texto) { Write-Host "== $Texto" -ForegroundColor Cyan }
function Invoke-Programa([string]$Orden) {
    & $env:ComSpec /d /c "$Orden 2>&1" | Out-Host
    if ($LASTEXITCODE -ne 0) { throw "Fallo: $Orden (codigo $LASTEXITCODE)" }
}
function Get-Paquete([string]$Sha, [string]$Destino) {
    $zip = "$Destino.zip"
    Invoke-WebRequest "https://codeload.github.com/$Repositorio/zip/$Sha" -UseBasicParsing -OutFile $zip
    # Solo lo que usa el servidor y sin la carpeta del paquete: las rutas largas no caben en Windows
    $archivo = [IO.Compression.ZipFile]::OpenRead($zip)
    try {
        foreach ($entrada in $archivo.Entries) {
            $relativa = $entrada.FullName.Substring($entrada.FullName.IndexOf('/') + 1)
            if ($entrada.Name -eq '' -or $relativa -notmatch '^((api|web|scripts|dist)/|package(-lock)?\.json$|README\.md$)') { continue }
            if ($relativa -match '(^|/)\.\.(/|$)') { throw "Ruta no valida en el paquete: $relativa" }
            $salida = Join-Path $Destino $relativa
            [IO.Directory]::CreateDirectory((Split-Path $salida)) | Out-Null
            [IO.Compression.ZipFileExtensions]::ExtractToFile($entrada, $salida, $true)
        }
    }
    finally { $archivo.Dispose() }
    Remove-Item -LiteralPath $zip
    $Destino
}
function Test-Salud {
    foreach ($intento in 1..45) {
        try {
            if ((Invoke-WebRequest "http://127.0.0.1:$Puerto/api/health" -UseBasicParsing -TimeoutSec 5).StatusCode -eq 200) { return $true }
        } catch { }
        Start-Sleep -Seconds 2
    }
    return $false
}

# La carpeta se toma del propio servicio: <raiz>\daemon\<ejecutable>
$registro = Get-CimInstance Win32_Service -Filter "Name='$Servicio'"
if (-not $registro) { throw "No existe el servicio $Servicio en este equipo." }
$ejecutable = if ($registro.PathName -match '^"([^"]+)"') { $Matches[1] } else { ($registro.PathName -split '\.exe')[0] + '.exe' }
$raiz = Split-Path (Split-Path $ejecutable)
if (-not (Test-Path -LiteralPath "$raiz\api\dist\main.js")) { throw "No se reconoce la instalacion en $raiz" }
$base = Join-Path (Split-Path (Split-Path $raiz)) "respaldos_$(Split-Path $raiz -Leaf)"
$marca = '{0:yyyyMMdd-HHmmss}-{1}' -f (Get-Date), $Commit.Substring(0, 7)
$respaldo = Join-Path $base $marca
$temporal = Join-Path $base "t$($Commit.Substring(0, 7))"
if (Test-Path -LiteralPath $temporal) { Remove-Item -LiteralPath $temporal -Recurse -Force }
New-Item -ItemType Directory -Path $temporal -Force | Out-Null

Write-Paso 'Descargando (el sistema sigue funcionando)'
$nuevo = Get-Paquete $Commit "$temporal\a"
$compilada = Get-Paquete $Web "$temporal\w"
if (-not (Select-String -LiteralPath "$compilada\README.md" -Pattern $Commit -Quiet)) { throw 'La web compilada no corresponde a ese commit.' }

Write-Paso 'Instalando dependencias y compilando la API'
Push-Location $nuevo
try {
    # Sin scripts de instalacion: el servidor bloquea esbuild.exe y aqui no hace falta
    Invoke-Programa 'npm ci --ignore-scripts --no-audit --no-fund'
    # El conector de SQL Server trae codigo nativo: se reutiliza el que ya funciona si es la misma version
    $actual = "$raiz\node_modules\msnodesqlv8"
    $propio = "$nuevo\node_modules\msnodesqlv8"
    $misma = (Test-Path "$actual\package.json") -and
        ((Get-Content "$actual\package.json" -Raw | ConvertFrom-Json).version -eq (Get-Content "$propio\package.json" -Raw | ConvertFrom-Json).version)
    if ($misma) { Remove-Item -LiteralPath $propio -Recurse -Force; Copy-Item -LiteralPath $actual -Destination $propio -Recurse }
    else { Invoke-Programa 'npm rebuild msnodesqlv8' }
    Invoke-Programa 'node -e "require(''msnodesqlv8'')"'
    Invoke-Programa 'npm run build -w api'
    if (-not (Test-Path 'api\dist\main.js')) { throw 'No se genero la API.' }
    & $env:ComSpec /d /c 'node -e "require(''sharp'')" 2>&1' | Out-Null
    if ($LASTEXITCODE -ne 0) { Write-Warning 'Este servidor no deja cargar sharp: las fotos se guardaran sin reducir.' }
}
finally { Pop-Location }
if (Test-Path -LiteralPath "$nuevo\web\dist") { Remove-Item -LiteralPath "$nuevo\web\dist" -Recurse -Force }
Move-Item -LiteralPath "$compilada\dist" -Destination "$nuevo\web\dist"
if (Test-Path -LiteralPath "$raiz\web\dist\config-mapa.js") { Copy-Item -LiteralPath "$raiz\web\dist\config-mapa.js" -Destination "$nuevo\web\dist" }
if ($SoloPreparar) { Write-Host "Todo listo en $nuevo. No se cambio nada." -ForegroundColor Green; return }

$partes = 'node_modules', 'api\dist', 'api\src', 'api\package.json', 'web\dist', 'scripts', 'package.json', 'package-lock.json'
$retiradas = @(); $puestas = @()
New-Item -ItemType Directory -Path "$respaldo\api", "$respaldo\web" -Force | Out-Null
Write-Paso 'Cambiando de version'
try {
    Stop-Service -Name $Servicio
    foreach ($parte in $partes) {
        if (Test-Path -LiteralPath "$raiz\$parte") { Move-Item -LiteralPath "$raiz\$parte" -Destination "$respaldo\$parte"; $retiradas += $parte }
        Move-Item -LiteralPath "$nuevo\$parte" -Destination "$raiz\$parte"; $puestas += $parte
    }
    Start-Service -Name $Servicio
    if (-not (Test-Salud)) { throw 'El sistema no respondio despues del cambio.' }
}
catch {
    Write-Warning "$($_.Exception.Message) Restaurando la version anterior."
    Stop-Service -Name $Servicio -ErrorAction Continue
    foreach ($parte in $puestas) { Move-Item -LiteralPath "$raiz\$parte" -Destination "$nuevo\$parte" }
    foreach ($parte in $retiradas) { Move-Item -LiteralPath "$respaldo\$parte" -Destination "$raiz\$parte" }
    Start-Service -Name $Servicio
    if (Test-Salud) { Write-Warning 'La version anterior esta funcionando.' } else { Write-Warning 'La version anterior no responde: revise daemon\logs.' }
    throw
}
Remove-Item -LiteralPath $temporal -Recurse -Force -ErrorAction SilentlyContinue
Write-Host "Publicado $($Commit.Substring(0, 7)). Version anterior en $respaldo" -ForegroundColor Green
