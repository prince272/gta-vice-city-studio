param([Parameter(Mandatory=$true)][int]$StudioProcessId)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
$handle = (Get-Process -Id $StudioProcessId).MainWindowHandle
if ($handle -eq [IntPtr]::Zero) { throw 'Studio has no top-level window handle' }
$window = [System.Windows.Automation.AutomationElement]::FromHandle($handle)
$scope = [System.Windows.Automation.TreeScope]::Descendants
$property = [System.Windows.Automation.AutomationElement]::NameProperty
# The named graph region contains its own screen controls and never the document tab or tree row.
$mapCondition = [System.Windows.Automation.PropertyCondition]::new($property, 'Navigation Map')
$nodeCondition = [System.Windows.Automation.PropertyCondition]::new($property, 'Options')
$deadline = [DateTime]::UtcNow.AddSeconds(8)
do {
    foreach ($candidate in $window.FindAll($scope, $mapCondition)) {
        $node = $candidate.FindFirst($scope, $nodeCondition)
        if ($null -ne $node) { break }
    }
    if ($null -eq $node) { Start-Sleep -Milliseconds 100 }
} until ($null -ne $node -or [DateTime]::UtcNow -ge $deadline)
if ($null -eq $node) { throw 'The Windows accessibility tree did not expose the Options graph node' }
$type = [System.Windows.Automation.ControlType]
$buttons = $candidate.FindAll($scope, [System.Windows.Automation.PropertyCondition]::new(
    [System.Windows.Automation.AutomationElement]::ControlTypeProperty, $type::Button))
$toggle = $null
$pressed = if ($node.TryGetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern,[ref]$toggle)) {
    [string]$toggle.Current.ToggleState
}
[ordered]@{
    name = $node.Current.Name
    control = $node.Current.ControlType.ProgrammaticName
    keyboardFocusable = $node.Current.IsKeyboardFocusable
    keyboardFocused = $node.Current.HasKeyboardFocus
    help = $node.Current.HelpText
    toggle = $pressed
    buttons = @($buttons | ForEach-Object { $_.Current.Name })
} | ConvertTo-Json -Depth 3 -Compress
