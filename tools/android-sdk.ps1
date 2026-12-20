# Resolve SDK locations for the application and its emulator fixtures.
param([string]$Sdk)
$ErrorActionPreference='Stop'
if (!$Sdk) { $Sdk=$env:ANDROID_HOME }
if (!$Sdk) { $Sdk=$env:ANDROID_SDK_ROOT }
$local=Join-Path $PSScriptRoot '..\local.properties'
if (!$Sdk -and (Test-Path -LiteralPath $local)) {
    foreach ($line in (Get-Content -LiteralPath $local -Encoding UTF8)) {
        if ($line -match '^\s*sdk\.dir\s*=\s*(.+?)\s*$') {
            $Sdk=$Matches[1].Replace('\:',':').Replace('\\','\')
            break
        }
    }
}
if (!$Sdk) { $Sdk="$env:LOCALAPPDATA\Android\Sdk" }
if (!(Test-Path -LiteralPath "$Sdk\platforms\android-35\android.jar")) {
    throw 'Set ANDROID_HOME or pass -Sdk with an Android SDK that includes Platform 35.'
}
return (Resolve-Path -LiteralPath $Sdk).Path
