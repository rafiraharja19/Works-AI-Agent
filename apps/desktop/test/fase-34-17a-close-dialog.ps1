# Cari dialog "Open external application?" (UI Automation) lalu tutup (= Cancel). Cetak FOUND/NONE.
Add-Type -AssemblyName UIAutomationClient
$name = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::NameProperty, 'Works')
$w = [System.Windows.Automation.AutomationElement]::RootElement.FindFirst([System.Windows.Automation.TreeScope]::Children, $name)
if (-not $w) { 'NONE'; exit }
$d = $w.FindFirst([System.Windows.Automation.TreeScope]::Children, (New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::NameProperty, 'Open external application?')))
if (-not $d) { 'NONE'; exit }
$d.GetCurrentPattern([System.Windows.Automation.WindowPattern]::Pattern).Close()
'FOUND'
