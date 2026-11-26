param([long]$Handle, [int]$OwnerPid, [string]$Directory)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type @'
using System;
using System.Runtime.InteropServices;
public class StudioWindowIcons {
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
    [DllImport("user32.dll")] public static extern IntPtr SendMessageTimeout(IntPtr hwnd, uint msg,
        UIntPtr wParam, IntPtr lParam, uint flags, uint timeout, out IntPtr result);
}
'@
$window = [IntPtr]$Handle
[uint32]$owner = 0
[void][StudioWindowIcons]::GetWindowThreadProcessId($window, [ref]$owner)
if ($owner -ne $OwnerPid) { throw 'The HWND does not belong to the launched Studio.' }
foreach ($type in 0, 1) {
    $icon = [IntPtr]::Zero
    $sent = [StudioWindowIcons]::SendMessageTimeout($window, 0x7f, [UIntPtr][uint32]$type,
        [IntPtr]::Zero, 2, 2000, [ref]$icon)
    if ($sent -eq [IntPtr]::Zero -or $icon -eq [IntPtr]::Zero) { throw "Missing WM_GETICON type $type" }
    $bitmap = [Drawing.Icon]::FromHandle($icon).ToBitmap()
    try { $bitmap.Save((Join-Path $Directory "window-icon-$type.png"), [Drawing.Imaging.ImageFormat]::Png) }
    finally { $bitmap.Dispose() }
}
