<#
.SYNOPSIS
    定时并发探测本机 Clash 下常用国内外网站的连通性与延迟，并记录当时命中的实际出口节点到 CSV。

.EXAMPLE
    # 单次探测并写入日志
    .\Monitor-ClashNetwork.ps1

    # 查看最近 24 小时统计汇总与异常记录
    .\Monitor-ClashNetwork.ps1 -Summary

    # 注册 / 卸载每 5 分钟运行的 Windows 计划任务（无需管理员权限）
    .\Monitor-ClashNetwork.ps1 -InstallTask -IntervalMinutes 5
    .\Monitor-ClashNetwork.ps1 -UninstallTask
#>
[CmdletBinding()]
param(
    [string]$LogPath = (Join-Path $env:LOCALAPPDATA 'clash-network-monitor\network-log.csv'),
    [int]$TimeoutSec = 6,
    [switch]$Summary,
    [int]$LastHours = 24,
    [switch]$InstallTask,
    [switch]$UninstallTask,
    [int]$IntervalMinutes = 5,
    [string]$TaskName = 'ClashNetworkMonitor'
)

$ErrorActionPreference = 'Stop'
$OutputEncoding = [Console]::OutputEncoding = [Text.Encoding]::UTF8

# 常用国内外探测目标（按分流组覆盖）
$Targets = @(
    # 国内直连
    @{ key = 'baidu';      label = '百度 (国内)';       group = 'CN'; url = 'https://www.baidu.com/';                    codes = @(200, 301, 302) }
    @{ key = 'bilibili';   label = 'B站 (国内)';        group = 'CN'; url = 'https://www.bilibili.com/';                 codes = @(200, 301, 302) }
    @{ key = 'taobao';     label = '淘宝 (国内)';       group = 'CN'; url = 'https://www.taobao.com/';                   codes = @(200, 301, 302) }
    # 国外代理 / AI / 谷歌
    @{ key = 'google';     label = 'Google (204)';      group = 'OS'; url = 'https://www.gstatic.com/generate_204';      codes = @(204) }
    @{ key = 'youtube';    label = 'YouTube (204)';     group = 'OS'; url = 'https://www.youtube.com/generate_204';      codes = @(204) }
    @{ key = 'github';     label = 'GitHub';            group = 'OS'; url = 'https://github.com/';                       codes = @(200, 301, 302) }
    @{ key = 'cloudflare'; label = 'Cloudflare';        group = 'OS'; url = 'https://www.cloudflare.com/cdn-cgi/trace';  codes = @(200) }
    @{ key = 'openai';     label = 'OpenAI API';        group = 'OS'; url = 'https://api.openai.com/';                   codes = @(200, 301, 302, 400, 401, 403, 404, 421) }
    @{ key = 'gemini';     label = 'Google AI (地区)';  group = 'OS'; url = 'https://notebooklm.google.com/';            codes = @(200, 301, 302); checkRegion = $true }
    @{ key = 'claude';     label = 'Claude 链式出口';   group = 'OS'; url = 'https://api.anthropic.com/';                codes = @(200, 301, 302, 400, 401, 403, 404, 405) }
)

if ($UninstallTask) {
    & schtasks.exe /Delete /TN $TaskName /F | Out-Null
    Write-Host "已卸载计划任务: $TaskName" -ForegroundColor Yellow
    return
}

if ($InstallTask) {
    $pwsh = (Get-Command pwsh.exe -ErrorAction SilentlyContinue).Source
    if (-not $pwsh) { $pwsh = (Get-Command powershell.exe).Source }
    $scriptFull = $MyInvocation.MyCommand.Path
    $vbsDir = Split-Path -Parent $LogPath
    New-Item -ItemType Directory -Force -Path $vbsDir | Out-Null
    $vbsPath = Join-Path $vbsDir 'run-hidden.vbs'
    $vbsContent = "CreateObject(`"WScript.Shell`").Run `"`"`"$pwsh`"`" -NoProfile -NonInteractive -WindowStyle Hidden -File `"`"$scriptFull`"`"`", 0, False`r`n"
    Set-Content -Path $vbsPath -Value $vbsContent -Encoding ASCII

    $tr = "wscript.exe `"$vbsPath`""
    & schtasks.exe /Create /SC MINUTE /MO $IntervalMinutes /TN $TaskName /TR $tr /F
    if ($LASTEXITCODE -ne 0) { throw "注册计划任务失败 (exit=$LASTEXITCODE)" }
    Write-Host "已注册计划任务 '$TaskName'：每 $IntervalMinutes 分钟后台静默检测 $($Targets.Count) 个站点，日志位于 $LogPath" -ForegroundColor Green
    return
}

if ($Summary) {
    if (-not (Test-Path $LogPath)) {
        Write-Host "暂无日志文件: $LogPath" -ForegroundColor Yellow
        return
    }
    $cutoff = (Get-Date).AddHours(-$LastHours)
    $rows = @(Import-Csv -Path $LogPath | Where-Object {
        try { [datetime]$_.time -ge $cutoff } catch { $false }
    })
    if ($rows.Count -eq 0) {
        Write-Host "最近 $LastHours 小时无记录。" -ForegroundColor Yellow
        return
    }

    Write-Host "=== 最近 $LastHours 小时网络稳定性统计（共 $($rows.Count) 次采样）===" -ForegroundColor Cyan
    foreach ($t in $Targets) {
        $okCol = "$($t.key)_ok"
        $msCol = "$($t.key)_ms"
        if (-not ($rows[0].PSObject.Properties.Name -contains $okCol)) { continue }
        $okRows = @($rows | Where-Object { $_.$okCol -eq '1' })
        $rate = [math]::Round(($okRows.Count / $rows.Count) * 100, 1)
        $msList = @($okRows | ForEach-Object { [int]$_.$msCol } | Sort-Object)
        if ($msList.Count -gt 0) {
            $p50 = $msList[[int][math]::Floor(($msList.Count - 1) * 0.5)]
            $p95 = $msList[[int][math]::Floor(($msList.Count - 1) * 0.95)]
            $max = $msList[-1]
            $msText = "P50=${p50}ms  P95=${p95}ms  Max=${max}ms"
        } else {
            $msText = '无成功样本'
        }
        $color = if ($rate -ge 99) { 'Green' } elseif ($rate -ge 95) { 'Yellow' } else { 'Red' }
        Write-Host ("  [{0}] {1,-18} 可用率 {2,5}% ({3}/{4})  {5}" -f $t.group, $t.label, $rate, $okRows.Count, $rows.Count, $msText) -ForegroundColor $color
    }

    $fails = @($rows | Where-Object {
        $anyFail = $false
        foreach ($t in $Targets) {
            $okCol = "$($t.key)_ok"
            if (($_.PSObject.Properties.Name -contains $okCol) -and $_.$okCol -ne '1') { $anyFail = $true; break }
        }
        $anyFail
    })
    Write-Host ("`n异常采样: {0} 次" -f $fails.Count) -ForegroundColor ($fails.Count -gt 0 ? 'Yellow' : 'Green')
    $fails | Select-Object -Last 15 | ForEach-Object {
        $badItems = @()
        foreach ($t in $Targets) {
            $okCol = "$($t.key)_ok"
            $codeCol = "$($t.key)_code"
            $msCol = "$($t.key)_ms"
            if (($_.PSObject.Properties.Name -contains $okCol) -and $_.$okCol -ne '1') {
                $badItems += "$($t.key)=$($_.$codeCol)($($_.$msCol)ms)"
            }
        }
        Write-Host ("  {0}  失败: {1} | main={2} ai={3} claude={4}" -f `
            $_.time, ($badItems -join ', '), $_.main_node, $_.ai_node, $_.claude_node) -ForegroundColor Yellow
    }
    return
}

# ---------------- 单次并发探测 ----------------
function Get-ClashLeafNodes {
    $result = @{ main = ''; ai = ''; google = ''; claude = '' }
    $cvYaml = Join-Path $env:APPDATA 'io.github.clash-verge-rev.clash-verge-rev\clash-verge.yaml'
    if (-not (Test-Path $cvYaml)) { return $result }

    $secret = ''
    $ctrl = '127.0.0.1:9097'
    foreach ($line in (Get-Content -Path $cvYaml -TotalCount 60 -ErrorAction SilentlyContinue)) {
        if ($line -match '^secret:\s*[''"]?([^''"\r\n]+)') { $secret = $Matches[1].Trim() }
        elseif ($line -match '^external-controller:\s*[''"]?([^''"\r\n]+)') { $ctrl = $Matches[1].Trim() }
    }
    $url = if ($ctrl -match '^https?://') { "$ctrl/proxies" } else { "http://$ctrl/proxies" }
    $headers = @{}
    if ($secret) { $headers['Authorization'] = "Bearer $secret" }
    try {
        $resp = Invoke-RestMethod -Uri $url -Headers $headers -TimeoutSec 3
        $proxies = $resp.proxies
        $resolve = {
            param([string]$start)
            $cur = $start
            for ($i = 0; $i -lt 10; $i++) {
                $prop = $proxies.PSObject.Properties[$cur]
                if (-not $prop -or -not $prop.Value.now) { break }
                $cur = [string]$prop.Value.now
            }
            return $cur
        }
        $result.main = & $resolve '🚀 节点选择'
        $result.ai = & $resolve '🤖 人工智能'
        $result.google = & $resolve '🇬 谷歌服务'
        $result.claude = & $resolve '🧠 Claude'
    } catch {}
    return $result
}

$now = (Get-Date).ToString('yyyy-MM-dd HH:mm:ss')
$nodes = Get-ClashLeafNodes

$probeResults = $Targets | ForEach-Object -ThrottleLimit 10 -Parallel {
    $t = $_
    $timeout = $using:TimeoutSec
    if ($t.checkRegion) {
        $raw = & curl.exe -sS --ssl-no-revoke -o NUL -D - -w "`n__CODE__:%{http_code} %{time_total}`n" --max-time $timeout $t.url 2>$null
        $text = ($raw -join "`n")
        $code = 0; $ms = 0
        if ($text -match '__CODE__:(\d{3})\s+([\d\.]+)') {
            $code = [int]$Matches[1]
            $ms = [int][math]::Round([double]$Matches[2] * 1000)
        }
        $unsupported = ($text -match '(?im)^location:.*unsupported')
        $ok = if (($t.codes -contains $code) -and (-not $unsupported)) { 1 } else { 0 }
        $codeOut = if ($unsupported) { 'UNSUP' } else { "$code" }
        [pscustomobject]@{ key = $t.key; ok = $ok; code = $codeOut; ms = $ms }
    } else {
        $out = & curl.exe -sS --ssl-no-revoke -A 'Mozilla/5.0' -o NUL -w '%{http_code} %{time_total}' --max-time $timeout $t.url 2>$null
        $code = 0; $ms = 0
        if ($out -and $out -match '^(\d{3})\s+([\d\.]+)') {
            $code = [int]$Matches[1]
            $ms = [int][math]::Round([double]$Matches[2] * 1000)
        }
        $ok = if ($t.codes -contains $code) { 1 } else { 0 }
        [pscustomobject]@{ key = $t.key; ok = $ok; code = "$code"; ms = $ms }
    }
}

$byKey = @{}
foreach ($r in $probeResults) { $byKey[$r.key] = $r }

$rowDict = [ordered]@{ time = $now }
$summaryParts = @()
foreach ($t in $Targets) {
    $r = $byKey[$t.key]
    $rowDict["$($t.key)_ok"]   = $r.ok
    $rowDict["$($t.key)_code"] = $r.code
    $rowDict["$($t.key)_ms"]   = $r.ms
    $summaryParts += "$($t.key)=$($r.code)($($r.ms)ms)"
}
$rowDict['main_node']   = $nodes.main
$rowDict['ai_node']     = $nodes.ai
$rowDict['google_node'] = $nodes.google
$rowDict['claude_node'] = $nodes.claude

$logDir = Split-Path -Parent $LogPath
New-Item -ItemType Directory -Force -Path $logDir | Out-Null

# 若旧 CSV 表头列与新结构不一致，自动归档旧文件后新建表头
$expectedHeader = ($rowDict.Keys | ForEach-Object { "`"$_`"" }) -join ','
$append = $false
if (Test-Path $LogPath) {
    $firstLine = (Get-Content -Path $LogPath -TotalCount 1 -ErrorAction SilentlyContinue)
    if ($firstLine -eq $expectedHeader) {
        $append = $true
    } else {
        $bak = "$LogPath.old-$(Get-Date -Format 'yyyyMMdd-HHmmss')"
        Move-Item -Path $LogPath -Destination $bak -Force
    }
}

[pscustomobject]$rowDict | Export-Csv -Path $LogPath -NoTypeInformation -Encoding UTF8 -Append:$append
Write-Output ("[{0}] {1} | main={2} | ai={3}" -f $now, ($summaryParts -join ' '), $nodes.main, $nodes.ai)
