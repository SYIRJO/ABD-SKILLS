<#
.SYNOPSIS
  Install all ABD skills into Claude Code, OpenCode, and Antigravity skill roots.
.EXAMPLE
  .\install.ps1
  .\install.ps1 -Runtime claude
  .\install.ps1 -Runtime opencode -SkipVerify
#>
param(
    [ValidateSet("all", "claude", "opencode", "antigravity")]
    [string]$Runtime = "all",
    [switch]$SkipVerify
)

$ErrorActionPreference = "Stop"

$repoRoot = $PSScriptRoot
$skillsSrc = Join-Path $repoRoot "skills"

if (-not (Test-Path $skillsSrc)) {
    throw "Expected skills directory at: $skillsSrc"
}

$runtimeRoots = @{
    claude      = @((Join-Path $env:USERPROFILE ".claude\skills"))
    opencode    = @((Join-Path $env:USERPROFILE ".config\opencode\skills"))
    antigravity = @(
        (Join-Path $env:USERPROFILE ".gemini\config\skills"),
        (Join-Path $env:USERPROFILE ".agents\skills")
    )
}

$selectedRuntimes = if ($Runtime -eq "all") {
    @("claude", "opencode", "antigravity")
} else {
    @($Runtime)
}

$skillDirs = Get-ChildItem -Path $skillsSrc -Directory | Sort-Object Name

foreach ($rt in $selectedRuntimes) {
    foreach ($root in $runtimeRoots[$rt]) {
        if (-not (Test-Path $root)) {
            New-Item -ItemType Directory -Force -Path $root | Out-Null
        }

        foreach ($skill in $skillDirs) {
            $dst = Join-Path $root $skill.Name
            if (Test-Path $dst) {
                $item = Get-Item $dst -Force
                if ($item.LinkType) {
                    $item.Delete()
                } else {
                    Remove-Item -Recurse -Force $dst
                }
            }
            Copy-Item -Recurse -Force $skill.FullName $dst
            Write-Host "[$rt] Installed $($skill.Name) -> $dst"
        }
    }
}

if (-not $SkipVerify) {
    $verifyScript = Join-Path $repoRoot "scripts\verify-skills.mjs"
    if ((Get-Command node -ErrorAction SilentlyContinue) -and (Test-Path $verifyScript)) {
        Write-Host ""
        node $verifyScript
    } else {
        Write-Host ""
        Write-Host "Skipping Node verification (node not found in PATH)."
    }
}

Write-Host ""
Write-Host "Done. Restart Claude Code / OpenCode / Antigravity if new skills do not appear immediately."
