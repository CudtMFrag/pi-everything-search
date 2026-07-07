$ErrorActionPreference = 'Stop'

function Write-Step($Message) { Write-Host "==> $Message" }
function Fail($Message) { throw "E2E failed: $Message" }
function Assert-True($Condition, $Message) { if (-not $Condition) { Fail $Message } }

function Get-CommandPath($Name) {
  $cmd = Get-Command $Name -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  return $null
}

function Find-EverythingExe {
  $fromPath = Get-CommandPath 'Everything.exe'
  if ($fromPath) { return $fromPath }
  $candidates = @(
    "$env:ProgramFiles\Everything\Everything.exe",
    "${env:ProgramFiles(x86)}\Everything\Everything.exe",
    "$env:LOCALAPPDATA\Everything\Everything.exe",
    "$env:USERPROFILE\scoop\apps\everything\current\Everything.exe",
    "$env:USERPROFILE\scoop\apps\everything-beta\current\Everything.exe"
  )
  foreach ($candidate in $candidates) {
    if ($candidate -and (Test-Path -LiteralPath $candidate)) { return $candidate }
  }
  return $null
}

function Invoke-Es([string[]]$Arguments, [int]$TimeoutSeconds = 30, [switch]$AllowFailure) {
  $es = Get-CommandPath 'es.exe'
  Assert-True $es 'es.exe must be available in PATH. Install Everything CLI.'
  $outFile = New-TemporaryFile
  $errFile = New-TemporaryFile
  try {
    $proc = Start-Process -FilePath $es -ArgumentList $Arguments -NoNewWindow -PassThru -Wait -RedirectStandardOutput $outFile -RedirectStandardError $errFile
    $stdout = Get-Content -LiteralPath $outFile -Raw -ErrorAction SilentlyContinue
    $stderr = Get-Content -LiteralPath $errFile -Raw -ErrorAction SilentlyContinue
    if ($proc.ExitCode -ne 0 -and -not $AllowFailure) {
      Fail "es.exe $($Arguments -join ' ') exited $($proc.ExitCode): $stderr $stdout"
    }
    return [pscustomobject]@{ ExitCode = $proc.ExitCode; Stdout = $stdout; Stderr = $stderr }
  } finally {
    Remove-Item -LiteralPath $outFile,$errFile -Force -ErrorAction SilentlyContinue
  }
}

function Wait-EsReady([int]$TimeoutSeconds = 30) {
  $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
  do {
    $probe = Invoke-Es @('-get-everything-version') -AllowFailure
    if ($probe.ExitCode -eq 0 -and $probe.Stdout.Trim()) { return $probe.Stdout.Trim() }
    Start-Sleep -Milliseconds 500
  } while ((Get-Date) -lt $deadline)
  Fail 'Everything IPC did not become ready'
}

function Invoke-EsJson([string[]]$Arguments) {
  $result = Invoke-Es (@('-json') + $Arguments)
  $trimmed = $result.Stdout.Trim()
  if (-not $trimmed) { return @() }
  return $trimmed | ConvertFrom-Json
}

Write-Step 'Check prerequisites'
Assert-True ($IsWindows -or $env:OS -eq 'Windows_NT') 'Windows E2E must run on Windows'
Assert-True (Get-CommandPath 'es.exe') 'es.exe must be available'
$everythingExe = Find-EverythingExe
Assert-True $everythingExe 'Everything.exe must be installed or available in PATH'
Write-Host "Everything.exe: $everythingExe"

Write-Step 'Force stopped state for auto-start coverage'
Get-Process Everything -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Seconds 2

Write-Step 'Start Everything silently and wait for IPC'
Start-Process -FilePath $everythingExe -ArgumentList '-startup' -WindowStyle Hidden | Out-Null
$version = Wait-EsReady 45
Write-Host "Everything version: $version"

Write-Step 'Wait for query engine readiness'
$ready = Invoke-EsJson @('-n','1','*')
Assert-True ($null -ne $ready) 'JSON readiness query should parse'

Write-Step 'README query syntax: ext:exe'
$exe = Invoke-EsJson @('-name','-path-column','-size','-date-modified','-date-format','1','-n','5','ext:exe')
Assert-True ($exe.Count -ge 1) 'ext:exe should return at least one result'

Write-Step 'README query syntax: ext:py;js'
$multi = Invoke-EsJson @('-name','-path-column','-n','5','ext:py;js')
Assert-True ($null -ne $multi) 'ext:py;js should parse, even if runner has few files'

Write-Step 'README query syntax: wildcard *.config.*'
$config = Invoke-EsJson @('-name','-path-column','-n','5','*.config.*')
Assert-True ($null -ne $config) '*.config.* should parse'

Write-Step 'README query syntax: test*'
$testPrefix = Invoke-EsJson @('-name','-path-column','-n','5','test*')
Assert-True ($null -ne $testPrefix) 'test* should parse'

Write-Step 'README query syntax: folder:Windows'
$folder = Invoke-EsJson @('-name','-path-column','-n','5','folder:Windows')
Assert-True ($null -ne $folder) 'folder:Windows should parse'

Write-Step 'path_filter equivalent: -path C:\Windows + dll'
$dll = Invoke-EsJson @('-name','-path-column','-n','5','-path','C:\Windows','ext:dll')
Assert-True ($dll.Count -ge 1) 'C:\Windows ext:dll should return results'

Write-Step 'regex support'
$regex = Invoke-EsJson @('-name','-path-column','-n','5','-regex','.*\.exe$')
Assert-True ($null -ne $regex) 'regex query should parse'

Write-Step 'files_only equivalent: /a-d'
$files = Invoke-EsJson @('-name','-path-column','-n','5','/a-d','ext:exe')
Assert-True ($files.Count -ge 1) '/a-d ext:exe should return files'

Write-Step 'sort variants mentioned by tool schema'
foreach ($sort in @('name','path','size','date-modified')) {
  $sorted = Invoke-EsJson @('-name','-path-column','-size','-date-modified','-date-format','1','-sort',$sort,'-sort-descending','-n','3','ext:exe')
  Assert-True ($null -ne $sorted) "sort $sort should parse"
}

Write-Step 'max_results/truncation precondition'
$one = Invoke-EsJson @('-name','-path-column','-n','1','ext:exe')
Assert-True ($one.Count -eq 1) 'max result n=1 should return exactly one item when ext:exe exists'

Write-Step 'instance 1.5a failure should be clean if unavailable'
$alpha = Invoke-Es @('-instance','1.5a','-get-everything-version') -AllowFailure
Assert-True ($alpha.ExitCode -eq 0 -or ($alpha.Stdout + $alpha.Stderr) -match 'IPC|Error') '1.5a probe should either work or fail with IPC-style message'

Write-Step 'bad instance failure should be clean'
$bad = Invoke-Es @('-instance','definitely-not-a-real-instance','-get-everything-version') -AllowFailure
Assert-True ($bad.ExitCode -ne 0) 'bad custom instance should fail'

Write-Step 'E2E passed'
