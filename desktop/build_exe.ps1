# Builds the studio UI, then packages it with the Python shell into one
# Songframe.exe. Run from anywhere:  .\build_exe.ps1
param([switch]$SkipUi)

$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$root = Split-Path -Parent $here
Set-Location $here

$python = Join-Path $root '.venv\Scripts\python.exe'
if (-not (Test-Path $python)) {
    Write-Host 'Creating the virtual environment with Python 3.12...'
    py -3.12 -m venv (Join-Path $root '.venv')
}
$python = Join-Path $root '.venv\Scripts\python.exe'

if (-not $SkipUi) {
    Write-Host 'Building the UI...'
    Push-Location $root
    npm run build
    node tools/pack-desktop.mjs
    Pop-Location
}

Write-Host 'Installing Python dependencies...'
& $python -m pip install --quiet --upgrade pip
& $python -m pip install --quiet --upgrade -r (Join-Path $here 'requirements.txt') pyinstaller

# A running copy holds a lock on the exe. PyInstaller then dies with WinError 5
# and leaves the previous build in place, so the script used to print "Built"
# over a stale binary and a release could ship last version's exe.
$running = @(Get-Process -Name Songframe -ErrorAction SilentlyContinue)
if ($running.Count -gt 0) {
    Write-Host "Closing $($running.Count) running Songframe instance(s) so the exe can be replaced..."
    $running | Stop-Process -Force
    Start-Sleep -Seconds 2
    if (@(Get-Process -Name Songframe -ErrorAction SilentlyContinue).Count -gt 0) {
        throw 'Songframe is still running - close it and build again.'
    }
}

$started = Get-Date
Write-Host 'Packaging Songframe.exe...'
& $python -m PyInstaller `
    --noconfirm --clean --windowed --onefile `
    --name Songframe `
    --icon (Join-Path $here 'songframe.ico') `
    --add-data "ui;ui" `
    (Join-Path $here 'songframe.py')

$exe = Join-Path $here 'dist\Songframe.exe'
if (-not (Test-Path $exe)) {
    throw 'PyInstaller did not produce dist\Songframe.exe'
}
if ((Get-Item $exe).LastWriteTime -lt $started) {
    $stamp = (Get-Item $exe).LastWriteTime
    throw "dist\Songframe.exe was not replaced (still $stamp) - something holds it open."
}
$size = [math]::Round((Get-Item $exe).Length / 1MB, 1)
Write-Host ''
Write-Host "Built $exe ($size MB)"
Write-Host 'Copy it anywhere - it runs without Python installed.'
