# Vice City Studio icons

![Selected dark Studio icon](windows/studio-256.png)

Studio uses this dark mark in both interface themes. The files here are the retained exports of the accepted design. The editable master and Windows executable icon live at the paths the application uses. [Master SVG](../src/studio/renderer/brand/studio.svg) · [Nine-frame Windows ICO](../build/icon.ico)

| Asset | Location |
| --- | --- |
| Transparent 1024px artwork | [Studio PNG](studio-dark-1024.png) |
| Individual Windows PNGs at 16, 20, 24, 32, 40, 48, 64, 96 and 256px | [Windows sizes](windows/) · [Actual-size preview](previews/contact.png) |
| Themed single-colour mark | [Monochrome SVG](platforms/studio-monochrome.svg) |
| Android adaptive and themed icon resources | [Android resources](platforms/android/res/) |
| Opaque 1024px iOS image and asset catalogue entry | [iOS app icon](platforms/ios/AppIcon.appiconset/) |
| Web maskable 192px and 512px images and manifest fragment | [Web exports](platforms/web/) |
| Platform sizes and extracted colours | [Platform sheet](previews/platform-contact.png) · [Swatches](previews/swatches.png) |

The Windows PNGs were decoded directly from the verified ICO. The other exports and sheets were matched to the verified icon kit. Android, iOS and web entries are design handoffs. Device and browser installation coverage is recorded in the [verification report](../docs/studio-brand.md).

To check the saved files from the repository root in PowerShell, run the following. The checksum list includes the runtime SVG and ICO.

```powershell
Get-Content branding/SHA256SUMS | ForEach-Object {
    $hash, $path = $_ -split '  ', 2
    if ((Get-FileHash -LiteralPath $path -Algorithm SHA256 -ErrorAction Stop).Hash -ne $hash) {
        throw "Brand asset differs: $path"
    }
}
```
