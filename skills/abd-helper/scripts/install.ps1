# Sync abd-helper into Claude Code, OpenCode, and Antigravity skill roots.
param(
    [switch]$SkipVerify
)

$ErrorActionPreference = "Stop"

$src = Split-Path -Parent $PSScriptRoot
$srcResolved = (Resolve-Path $src).Path

$targets = @(
    (Join-Path $env:USERPROFILE ".claude\skills\abd-helper"),
    (Join-Path $env:USERPROFILE ".config\opencode\skills\abd-helper"),
    (Join-Path $env:USERPROFILE ".gemini\config\skills\abd-helper"),
    (Join-Path $env:USERPROFILE ".agents\skills\abd-helper")
)

foreach ($dst in $targets) {
    if (Test-Path $dst) {
        $dstResolved = (Resolve-Path $dst).Path
        if ($dstResolved -eq $srcResolved) {
            Write-Host "Skipped self: $dst"
            continue
        }
        $item = Get-Item $dst -Force
        if ($item.LinkType) {
            $item.Delete()
        } else {
            Remove-Item -Recurse -Force $dst
        }
    }
    $parent = Split-Path -Parent $dst
    if (-not (Test-Path $parent)) {
        New-Item -ItemType Directory -Force -Path $parent | Out-Null
    }
    Copy-Item -Recurse -Force $src $dst
    Write-Host "Installed: $dst"
}

if (-not $SkipVerify) {
    $nodeHelper = Join-Path $env:USERPROFILE ".claude\skills\abd-helper\scripts\abd_helper.node.js"
    $pyHelper = Join-Path $env:USERPROFILE ".claude\skills\abd-helper\scripts\abd_helper.py"

    if (Get-Command node -ErrorAction SilentlyContinue) {
        Write-Host ""
        node $nodeHelper --list | Select-Object -First 25
    } elseif (Get-Command python -ErrorAction SilentlyContinue) {
        Write-Host ""
        python $pyHelper --list | Select-Object -First 25
    }
}

Write-Host ""
Write-Host "Restart Claude Code / OpenCode / Antigravity if the skill does not appear immediately."
