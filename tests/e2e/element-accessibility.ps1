param([Parameter(Mandatory=$true)][int]$StudioProcessId)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
$handle = (Get-Process -Id $StudioProcessId).MainWindowHandle
if ($handle -eq [IntPtr]::Zero) { throw 'Studio has no top-level window handle' }
$window = [System.Windows.Automation.AutomationElement]::FromHandle($handle)
$scope = [System.Windows.Automation.TreeScope]::Descendants
$name = [System.Windows.Automation.AutomationElement]::NameProperty
$type = [System.Windows.Automation.AutomationElement]::ControlTypeProperty
$treeCondition = [System.Windows.Automation.AndCondition]::new(
    [System.Windows.Automation.PropertyCondition]::new($name, 'Elements'),
    [System.Windows.Automation.PropertyCondition]::new($type, [System.Windows.Automation.ControlType]::Tree))
$rowCondition = [System.Windows.Automation.PropertyCondition]::new($type, [System.Windows.Automation.ControlType]::TreeItem)
$deadline = [DateTime]::UtcNow.AddSeconds(8)
do {
    $tree = $window.FindFirst($scope, $treeCondition)
    if ($null -ne $tree) {
        $observed = foreach ($row in $tree.FindAll($scope, $rowCondition)) {
            if ($row.Current.Name -notin @('Main Menu','Start Game','Options')) { continue }
            $selection = $null
            $expanded = $null
            $selected = if ($row.TryGetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern,[ref]$selection)) {
                $selection.Current.IsSelected
            }
            $state = if ($row.TryGetCurrentPattern([System.Windows.Automation.ExpandCollapsePattern]::Pattern,[ref]$expanded)) {
                [string]$expanded.Current.ExpandCollapseState
            }
            [ordered]@{name=$row.Current.Name; type=$row.Current.ControlType.ProgrammaticName;
                selected=$selected; focused=$row.Current.HasKeyboardFocus; focusable=$row.Current.IsKeyboardFocusable;
                help=$row.Current.HelpText; expanded=$state}
        }
        if (@($observed | Where-Object { $_.name -eq 'Start Game' -and $_.selected }).Count -gt 0) { break }
    }
    Start-Sleep -Milliseconds 150
} until ([DateTime]::UtcNow -ge $deadline)
if ($null -eq $tree) { throw 'Windows UI Automation did not expose the Elements tree' }
$textScale = (Get-ItemProperty -LiteralPath 'HKCU:\Software\Microsoft\Accessibility' -Name TextScaleFactor -ErrorAction SilentlyContinue).TextScaleFactor
[ordered]@{name=$tree.Current.Name; type=$tree.Current.ControlType.ProgrammaticName; rows=@($observed); windowsTextScale=$textScale} |
    ConvertTo-Json -Depth 4 -Compress
