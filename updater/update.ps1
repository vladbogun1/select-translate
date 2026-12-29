# Скачивает последний релиз с GitHub и меняет файлы в папке extension рядом с собой.
# Браузер перезапускать не надо: расширение само заметит новую версию в течение минуты.
param([string]$Url = 'https://github.com/vladbogun1/select-translate/releases/latest/download/select-translate.zip')

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$target = Join-Path $PSScriptRoot 'extension'
$work = Join-Path ([IO.Path]::GetTempPath()) ('select-translate-' + [guid]::NewGuid())
$backup = Join-Path $work 'backup'

function Get-ExtensionVersion([string]$Folder) {
    $file = Join-Path $Folder 'manifest.json'
    if (-not (Test-Path -LiteralPath $file)) { return $null }
    return [version]((Get-Content -LiteralPath $file -Raw -Encoding UTF8 | ConvertFrom-Json).version)
}

# manifest.json копируется последним: по нему расширение понимает, что обновление закончено
function Copy-Extension([string]$From, [string]$To) {
    robocopy $From $To /MIR /XF manifest.json /R:3 /W:1 /NFL /NDL /NJH /NJS /NP | Out-Null
    if ($LASTEXITCODE -ge 8) { throw "Не удалось записать файлы в $To" }
    Copy-Item -LiteralPath (Join-Path $From 'manifest.json') -Destination $To -Force
}

try {
    New-Item -ItemType Directory -Path $work | Out-Null
    # Папка extension заменяется целиком, поэтому чужую не трогаем
    if ((Test-Path -LiteralPath $target) -and -not (Test-Path -LiteralPath (Join-Path $target 'manifest.json'))) {
        throw "В папке $target лежит что-то другое. Запусти update.bat из папки расширения."
    }
    $current = Get-ExtensionVersion $target

    Write-Host 'Скачиваю последнюю версию с GitHub...'
    $zip = Join-Path $work 'release.zip'
    Invoke-WebRequest -Uri $Url -OutFile $zip -UseBasicParsing -TimeoutSec 60
    Expand-Archive -LiteralPath $zip -DestinationPath (Join-Path $work 'new')
    $source = Join-Path $work 'new\select-translate\extension'
    $latest = Get-ExtensionVersion $source
    if (-not $latest) { throw 'В скачанном архиве нет расширения.' }

    if ($current -and $current -ge $latest) {
        Write-Host "Уже стоит последняя версия: $current" -ForegroundColor Green
        exit 0
    }

    if ($current) { Copy-Extension $target $backup }
    try {
        Copy-Extension $source $target
    } catch {
        if ($current) { Copy-Extension $backup $target }
        throw
    }

    if ($current) {
        Write-Host "Обновлено: $current -> $latest" -ForegroundColor Green
        Write-Host 'Расширение перезапустится само в течение минуты.'
    } else {
        Write-Host "Скачана версия $latest" -ForegroundColor Green
        Write-Host "Осталось один раз загрузить в браузер папку: $target"
    }
} catch {
    Write-Host "Не получилось обновить: $($_.Exception.Message)" -ForegroundColor Red
    Write-Host 'Проверь интернет и запусти ещё раз.'
    exit 1
} finally {
    Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue
}
