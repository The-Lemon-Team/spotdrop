param(
  [switch]$Release,
  [switch]$SkipBuild,
  [switch]$SkipSync,
  [switch]$SkipInstall,
  [string]$DeviceSerial = ''
)

$ErrorActionPreference = 'Stop'

function Resolve-Java21Home {
  $candidates = @(
    $env:LEMON_JAVA21_HOME,
    (Join-Path $env:USERPROFILE '.local\jdk-21')
  )
  foreach ($base in @('C:\Program Files\Microsoft', 'C:\Program Files\Eclipse Adoptium', 'C:\Program Files\Java')) {
    if (Test-Path $base) {
      Get-ChildItem -Path $base -Directory -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -match 'jdk-(2[1-4])' } |
        Sort-Object Name -Descending |
        ForEach-Object { $candidates += $_.FullName }
    }
  }
  $candidates += @(
    'C:\Program Files\Android\Android Studio\jbr',
    'C:\Program Files\Android\Android Studio1\jbr'
  )
  if ($env:JAVA_HOME) { $candidates += $env:JAVA_HOME }

  foreach ($c in $candidates) {
    if (-not $c) { continue }
    $javaExe = Join-Path $c 'bin\java.exe'
    if (Test-Path $javaExe) {
      $prevEap = $ErrorActionPreference
      $ErrorActionPreference = 'Continue'
      $verOut = (& cmd /c "`"$javaExe`" -version 2>&1") | Out-String
      $ErrorActionPreference = $prevEap
      if ($verOut -match 'version "(\d+)') {
        $major = [int]$Matches[1]
        if ($major -ge 21 -and $major -le 24) {
          return $c
        }
      }
    }
  }
  throw "JDK 21-24 not found (required by Capacitor 9 + Gradle). Install JDK 21 to $env:USERPROFILE\.local\jdk-21 or set LEMON_JAVA21_HOME."
}

$appDir = Split-Path -Parent $PSScriptRoot
$appId = 'stack.lemon.spotdrop'
$apkOutName = if ($Release) { 'spotdrop-release-unsigned.apk' } else { 'spotdrop-debug.apk' }

$javaHome = Resolve-Java21Home
$sdkHome = if ($env:ANDROID_HOME -and (Test-Path $env:ANDROID_HOME)) {
  $env:ANDROID_HOME
} elseif (Test-Path "$env:LOCALAPPDATA\Android\Sdk") {
  "$env:LOCALAPPDATA\Android\Sdk"
} else {
  throw "Android SDK not found. Set ANDROID_HOME or install to $env:LOCALAPPDATA\Android\Sdk"
}

$env:JAVA_HOME = $javaHome
$env:ANDROID_HOME = $sdkHome
$env:ANDROID_SDK_ROOT = $sdkHome
$env:PATH = "$javaHome\bin;$sdkHome\platform-tools;$env:PATH"

$tmpDir = Join-Path $appDir '.tmp-build'
New-Item -ItemType Directory -Force -Path $tmpDir | Out-Null
$env:TEMP = $tmpDir
$env:TMP = $tmpDir

Write-Host "[SpotDrop Capacitor] AppDir:       $appDir" -ForegroundColor Cyan
Write-Host "[SpotDrop Capacitor] JAVA_HOME:    $javaHome" -ForegroundColor DarkCyan
Write-Host "[SpotDrop Capacitor] ANDROID_HOME: $sdkHome" -ForegroundColor DarkCyan

Push-Location $appDir
try {
  if (-not $SkipBuild) {
    Write-Host "[1/3] Building SpotDrop web bundle..." -ForegroundColor Cyan
    & npm run build
    if ($LASTEXITCODE -ne 0) { throw "Web build failed with exit code $LASTEXITCODE" }
  }

  if (-not $SkipSync) {
    Write-Host "[2/3] Syncing Capacitor Android..." -ForegroundColor Cyan
    & npx cap sync android
    if ($LASTEXITCODE -ne 0) { throw "cap sync android failed with exit code $LASTEXITCODE" }
  }

  $gradleTask = if ($Release) { 'assembleRelease' } else { 'assembleDebug' }
  $apkRel = if ($Release) {
    'android\app\build\outputs\apk\release\app-release-unsigned.apk'
  } else {
    'android\app\build\outputs\apk\debug\app-debug.apk'
  }

  Write-Host "[3/3] Compiling Android APK ($gradleTask)..." -ForegroundColor Cyan
  Push-Location (Join-Path $appDir 'android')
  try {
    & .\gradlew.bat $gradleTask --no-daemon
    if ($LASTEXITCODE -ne 0) { throw "Gradle $gradleTask failed with exit code $LASTEXITCODE" }
  } finally {
    Pop-Location
  }

  $builtApk = Join-Path $appDir $apkRel
  if (-not (Test-Path $builtApk)) {
    throw "Expected APK not found at $builtApk"
  }

  $outDir = Join-Path $appDir 'dist-apk'
  if (-not (Test-Path $outDir)) { New-Item -ItemType Directory -Path $outDir | Out-Null }
  $outApk = Join-Path $outDir $apkOutName
  Copy-Item -Path $builtApk -Destination $outApk -Force
  $sizeMb = [Math]::Round((Get-Item $outApk).Length / 1MB, 2)
  Write-Host "APK ready: $outApk ($sizeMb MB)" -ForegroundColor Green

  if (-not $SkipInstall -and -not $Release) {
    $adb = Join-Path $sdkHome 'platform-tools\adb.exe'
    if (-not (Test-Path $adb)) { $adb = 'adb' }

    if ($DeviceSerial -and $DeviceSerial -match ':') {
      $connectedTarget = (& $adb devices) | Select-String ([regex]::Escape($DeviceSerial) + "\tdevice$")
      if (-not $connectedTarget) {
        Write-Host "Connecting ADB to $DeviceSerial..." -ForegroundColor Yellow
        & $adb connect $DeviceSerial | Out-Null
      }
    } elseif (-not $DeviceSerial) {
      $connected = (& $adb devices) | Select-String "\tdevice$"
      if (-not $connected) {
        foreach ($candidate in @('192.168.1.12:5555', '100.120.61.31:5555')) {
          Write-Host "Auto-connecting ADB to $candidate..." -ForegroundColor Yellow
          & $adb connect $candidate | Out-Null
          $check = (& $adb devices) | Select-String "\tdevice$"
          if ($check) {
            $DeviceSerial = $candidate
            break
          }
        }
      }
    }

    $adbArgs = @()
    if ($DeviceSerial) { $adbArgs += @('-s', $DeviceSerial) }
    Write-Host "Installing $apkOutName via ADB..." -ForegroundColor Cyan
    & $adb @adbArgs install -r $outApk
    if ($LASTEXITCODE -ne 0) { throw "adb install failed with exit code $LASTEXITCODE" }
    & $adb @adbArgs shell am start -n "$appId/.MainActivity"
    Write-Host "Launched $appId on device!" -ForegroundColor Green
  }
} finally {
  Pop-Location
}
