param([Parameter(Mandatory)][long]$WindowHandle)

$ErrorActionPreference = 'Stop'
# The Node launcher can inherit PowerShell 7's modules. This helper uses
# the inbox Windows PowerShell cmdlets and desktop CLR.
$env:PSModulePath = Join-Path $PSHOME 'Modules'
if ($PSVersionTable.BuildVersion.Build -lt 19041) {
    throw 'Named Studio desktops require Windows 10 version 2004 or later, or Windows 11.'
}
$desktopName = 'Vice City Studio'
$hwnd = [IntPtr]$WindowHandle
# The session-local mutex covers both the first download and simultaneous launches.
$mutex = [Threading.Mutex]::new($false, 'Local\ViceCityStudio.DevelopmentDesktop')
$locked = $false
try {
    try { $locked = $mutex.WaitOne(45000) }
    catch [Threading.AbandonedMutexException] { $locked = $true }
    if (!$locked) { throw 'Timed out waiting for another Studio desktop launch.' }

    # Upstream selects the Windows shell COM interfaces for the installed OS build.
    $digest = '108ba45ccbe1b077a79c36953535dbdd2920e1aa03a51f935bbd06b6fb61747c'
    $revision = '175367d111f86b465fcf54e46a3cbcb96163521f'
    $cache = Join-Path $env:LOCALAPPDATA "Vice City Studio\DesktopTools\$revision"
    $library = Join-Path $cache 'VirtualDesktop.ps1'
    if (!(Test-Path -LiteralPath $library)) {
        [IO.Directory]::CreateDirectory($cache) | Out-Null
        $download = Join-Path $cache ([Guid]::NewGuid().ToString() + '.tmp')
        try {
            $url = "https://raw.githubusercontent.com/MScholtes/PSVirtualDesktop/$revision/Module/VirtualDesktop.ps1"
            Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile $download -TimeoutSec 20
            if ((Get-FileHash -LiteralPath $download).Hash -ne $digest) { throw 'Unexpected desktop helper checksum.' }
            Move-Item -LiteralPath $download -Destination $library
        } finally {
            if (Test-Path -LiteralPath $download) { Remove-Item -LiteralPath $download }
        }
    }
    if ((Get-FileHash -LiteralPath $library).Hash -ne $digest) { throw "Remove the damaged desktop helper and relaunch: $library" }
    . $library

    $matching = @(Get-DesktopList | Where-Object Name -eq $desktopName)
    if ($matching.Count -gt 1) { throw "Multiple desktops are named '$desktopName'. Give the other desktops distinct names in Task View." }
    $target = if ($matching.Count) { Get-Desktop $matching[0].Number } else {
        $created = New-Desktop
        $created.SetName($desktopName)
        $created
    }
    if ([VirtualDesktop.Desktop]::IsWindowPinned($hwnd) -or [VirtualDesktop.Desktop]::IsApplicationPinned($hwnd)) {
        throw 'Turn off Show on all desktops for Studio in Task View and relaunch.'
    }
    if (!$target.HasWindow($hwnd)) { $target.MoveWindow($hwnd) }
    if (!$target.HasWindow($hwnd)) { throw "Windows did not place Studio on '$desktopName'." }
} finally {
    if ($locked) { $mutex.ReleaseMutex() }
    $mutex.Dispose()
}
