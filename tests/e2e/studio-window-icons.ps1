param([long]$Handle, [int]$OwnerPid, [string]$Directory)
$ErrorActionPreference = 'Stop'
$env:PSModulePath = Join-Path $PSHOME 'Modules'
Add-Type -AssemblyName System.Drawing
Add-Type @'
using System;
using System.Runtime.InteropServices;
public class StudioWindowIcons {
    [StructLayout(LayoutKind.Sequential)] struct Key { public Guid fmtid; public uint id; }
    [StructLayout(LayoutKind.Explicit, Size=24)] struct PropVariant {
        [FieldOffset(0)] public ushort type;
        [FieldOffset(8)] public IntPtr value;
    }
    [ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface PropertyStore {
        void GetCount(out uint count);
        void GetAt(uint index, out Key key);
        void GetValue(ref Key key, out PropVariant value);
    }
    [DllImport("shell32.dll", PreserveSig=false)]
    static extern void SHGetPropertyStoreForWindow(IntPtr window, ref Guid iid, [MarshalAs(UnmanagedType.Interface)] out PropertyStore store);
    [DllImport("ole32.dll")] static extern int PropVariantClear(ref PropVariant value);
    public static string RelaunchIcon(IntPtr window) {
        var iid = typeof(PropertyStore).GUID;
        PropertyStore store;
        SHGetPropertyStoreForWindow(window, ref iid, out store);
        try {
            var key = new Key { fmtid = new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3"), id = 3 };
            PropVariant value;
            store.GetValue(ref key, out value);
            try { return value.type == 31 ? Marshal.PtrToStringUni(value.value) : null; }
            finally { PropVariantClear(ref value); }
        } finally { Marshal.ReleaseComObject(store); }
    }
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
    [DllImport("user32.dll")] public static extern IntPtr SendMessageTimeout(IntPtr hwnd, uint msg,
        UIntPtr wParam, IntPtr lParam, uint flags, uint timeout, out IntPtr result);
}
'@
$window = [IntPtr]$Handle
[uint32]$owner = 0
[void][StudioWindowIcons]::GetWindowThreadProcessId($window, [ref]$owner)
if ($owner -ne $OwnerPid) { throw 'The HWND does not belong to the launched Studio.' }
$resource = [StudioWindowIcons]::RelaunchIcon($window)
$digest = (Get-FileHash -LiteralPath (Join-Path $PSScriptRoot '../../build/icon.ico')).Hash.ToLowerInvariant()
if (!$resource -or !($resource.EndsWith("studio-$digest.ico,0", [StringComparison]::OrdinalIgnoreCase))) {
    throw "Unexpected taskbar relaunch icon: $resource"
}
$shellIcon = $resource.Substring(0,$resource.Length-2)
if ((Get-FileHash -LiteralPath $shellIcon).Hash -ne $digest) { throw 'Taskbar icon bytes differ from the approved ICO.' }
[pscustomobject]@{resource=$resource;sha256=$digest} | ConvertTo-Json | Set-Content (Join-Path $Directory 'taskbar-resource.json')
foreach ($type in 0, 1) {
    $icon = [IntPtr]::Zero
    $sent = [StudioWindowIcons]::SendMessageTimeout($window, 0x7f, [UIntPtr][uint32]$type,
        [IntPtr]::Zero, 2, 2000, [ref]$icon)
    if ($sent -eq [IntPtr]::Zero -or $icon -eq [IntPtr]::Zero) { throw "Missing WM_GETICON type $type" }
    $bitmap = [Drawing.Icon]::FromHandle($icon).ToBitmap()
    try { $bitmap.Save((Join-Path $Directory "window-icon-$type.png"), [Drawing.Imaging.ImageFormat]::Png) }
    finally { $bitmap.Dispose() }
}
