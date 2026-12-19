# Screenshots each banner in banners.html at 2x (1456x180), with Microsoft Edge in headless mode.
$edge = "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
$page = (Resolve-Path "$PSScriptRoot\banners.html").Path
foreach ($n in 1..4) {
    $out = Join-Path $PSScriptRoot "formhire-banner-$n.png"
    $url = "file:///" + $page.Replace("\", "/") + "#$n"
    & $edge --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=2 --window-size=728,90 --virtual-time-budget=4000 "--screenshot=$out" $url | Out-Null
}
