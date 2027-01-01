# Checks the widget and makes talecast.icuewidget, using Corsair's packaging tool.
Push-Location $PSScriptRoot
try {
    Copy-Item LICENSE widget\LICENSE.txt # it goes with every copy
    npx -y -p icuewidget-cli icuewidget package widget
    if ($LASTEXITCODE) { throw "The widget could not be packaged." }
    $made = Get-ChildItem *.icuewidget | Sort-Object LastWriteTime | Select-Object -Last 1
    if ($made.Name -ne "talecast.icuewidget") { Move-Item $made.FullName talecast.icuewidget -Force }
    "Made $PSScriptRoot\talecast.icuewidget"
}
finally { Pop-Location }
