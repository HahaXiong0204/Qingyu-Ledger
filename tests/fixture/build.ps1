# Windows, JDK 17, Android SDK 35. Only builds a test APK. Never invokes adb.
param([string]$Sdk = $env:ANDROID_HOME)
$ErrorActionPreference = 'Stop'
$Sdk = & "$PSScriptRoot\..\..\tools\android-sdk.ps1" -Sdk $Sdk
$tools = (Get-ChildItem "$Sdk\build-tools\35.*" -Directory | Sort-Object Name -Descending | Select-Object -First 1).FullName
$platform = Join-Path $Sdk 'platforms\android-35\android.jar'

function Invoke-FixtureBuildStep {
    $program, $arguments = $args
    & $program @arguments
    if ($LASTEXITCODE -ne 0) { throw "$program failed ($LASTEXITCODE)" }
}

Push-Location -LiteralPath $PSScriptRoot
try {
    New-Item -ItemType Directory -Force -Path 'out\classes' | Out-Null
    Invoke-FixtureBuildStep javac -encoding UTF-8 --release 8 -cp $platform -d out\classes MainActivity.java
    Invoke-FixtureBuildStep "$tools\d8.bat" --min-api 26 --lib $platform --output out out\classes\cn\qingyu\sample\MainActivity.class
    Invoke-FixtureBuildStep "$tools\aapt2.exe" link --manifest AndroidManifest.xml -I $platform -o out\unsigned.apk
    Invoke-FixtureBuildStep jar uf out\unsigned.apk -C out classes.dex
    Invoke-FixtureBuildStep "$tools\zipalign.exe" -f 4 out\unsigned.apk out\aligned.apk
    if (-not (Test-Path -LiteralPath 'out\fixture.jks')) {
        Invoke-FixtureBuildStep keytool -genkeypair -keystore out\fixture.jks -storepass android -keypass android -alias sample -dname 'CN=Emulator Fixture' -keyalg RSA -keysize 2048 -validity 3650
    }
    Invoke-FixtureBuildStep "$tools\apksigner.bat" sign --ks out\fixture.jks --ks-pass pass:android --out out\sample.apk out\aligned.apk
    Invoke-FixtureBuildStep "$tools\apksigner.bat" verify out\sample.apk
    Write-Output (Resolve-Path -LiteralPath 'out\sample.apk').Path
} finally {
    Pop-Location
}
