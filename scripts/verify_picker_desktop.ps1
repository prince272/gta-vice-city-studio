# Run from a desktop other than Studio after the first development launch.
# Stay on that desktop for this diagnostic so a manual switch is distinguishable
# from a passing run. Ordinary editor tests allow the user to visit Studio.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$cache = Join-Path $env:LOCALAPPDATA 'Vice City Studio\DesktopTools'
$library = Join-Path $cache '175367d111f86b465fcf54e46a3cbcb96163521f\VirtualDesktop.ps1'
if ((Get-FileHash -LiteralPath $library).Hash -ne '108ba45ccbe1b077a79c36953535dbdd2920e1aa03a51f935bbd06b6fb61747c') {
    throw 'The cached desktop helper does not match the Studio development build.'
}
. $library
$initial = Get-CurrentDesktop
if ((Get-DesktopName $initial) -eq 'Vice City Studio') {
    throw 'Run this background-picker check from the desktop you want to keep using.'
}

# Run the real journeys afresh, even when this candidate already has receipts.
$start = [Diagnostics.ProcessStartInfo]::new()
$start.FileName = (Get-Command python.exe -CommandType Application | Select-Object -First 1).Source
$start.Arguments = 'tools/studio.py verify --editor-only --editor-area studio-feedback --editor-area main-menu-imported-images'
$start.WorkingDirectory = $root
$start.UseShellExecute = $false
$start.CreateNoWindow = $true
$process = [Diagnostics.Process]::Start($start)
$samples = 0
$away = 0
try {
    do {
        if (!$initial.IsVisible) { $away++ }
        $samples++
    } until ($process.WaitForExit(15))
    if (!$initial.IsVisible) { $away++ }
    if ($process.ExitCode -ne 0) { throw "The picker journeys failed (exit $($process.ExitCode))." }
    if ($away) { throw "The original desktop was inactive in $away observations." }
    Write-Output "Both picker journeys passed. The original desktop stayed active across $samples samples and at exit."
} finally {
    $process.Dispose()
}
