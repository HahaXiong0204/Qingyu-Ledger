# Offline build with JDK 17 and Android SDK 35. Run from PowerShell.
param([string]$Sdk=$env:ANDROID_HOME, [switch]$Test)
$ErrorActionPreference='Stop'
Set-Location -LiteralPath $PSScriptRoot
$Sdk = & "$PSScriptRoot\tools\android-sdk.ps1" -Sdk $Sdk
$bt = (Get-ChildItem "$Sdk\build-tools\35.*" -Directory | Sort-Object Name -Descending | Select-Object -First 1).FullName
$android = "$Sdk\platforms\android-35\android.jar"
if (!(Test-Path $android) -or !$bt) { throw "Android SDK Platform 35 and Build-Tools 35 are required." }
if ($env:JAVA_HOME) { $env:Path="$env:JAVA_HOME\bin;$env:Path" }
function Invoke-BuildStep([string]$Tool,[string[]]$Arguments) {
    & $Tool @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Tool exited with code $LASTEXITCODE" }
}
$work = "build\offline"
$src = 'app\src\main'
$pkg = 'cn.qingyu.ledger'
if (Test-Path "$work\classes") { Get-ChildItem "$work\classes" -Recurse -Filter '*.class' -File | Remove-Item }
New-Item -ItemType Directory -Force -Path "$work\classes","$work\dex","$work\gen","dist",".signing" | Out-Null
$manifest=Get-Content "$src\AndroidManifest.xml" -Raw -Encoding utf8
$manifest=$manifest.Replace('<manifest ', '<manifest package="cn.qingyu.ledger" android:versionName="1.6.0" android:versionCode="10" ')
[IO.File]::WriteAllText("$PSScriptRoot\$work\AndroidManifest.xml",$manifest,[Text.UTF8Encoding]::new($false))
Invoke-BuildStep "$bt\aapt2.exe" @('compile','--dir',"$src\res",'-o',"$work\res.zip")
Invoke-BuildStep "$bt\aapt2.exe" @('link','-o',"$work\raw.apk",'-I',$android,'--manifest',"$work\AndroidManifest.xml",'--min-sdk-version','26','--target-sdk-version','35','--java',"$work\gen",'-A',"$src\assets","$work\res.zip")
$files=Get-ChildItem "$src\java","$work\gen" -Recurse -Filter '*.java' -File | ForEach-Object FullName
Invoke-BuildStep javac (@('-encoding','UTF-8','--release','8','-cp',$android,'-d',"$work\classes")+$files)
if($Test) {
    Invoke-BuildStep node @('tests/ReportsTest.js')
    Invoke-BuildStep node @('tools/category-rules.js','--check')
    Invoke-BuildStep node @('tests/PlatformTest.js')
    Invoke-BuildStep node @('tests/BillReaderTest.js')
    Invoke-BuildStep node @('tests/ReceiptTest.js')
    Invoke-BuildStep node @('tests/ReconcileTest.js')
    Invoke-BuildStep node @('tools/offline.js','--test')
    New-Item -ItemType Directory -Force -Path "$work\tests" | Out-Null
    foreach ($case in @('ParserTest','DedupTest','WalletSourceTest','PlatformTest','PlatformHintsTest')) {
        $file="tests\$case.java"
        Invoke-BuildStep javac @('-encoding','UTF-8','--release','8','-cp',"$work\classes",'-d',"$work\tests",$file)
        if ((Get-Content $file -Raw) -match 'package cn.qingyu.ledger;') { $case="$pkg.$case" }
        Invoke-BuildStep java @('-Dfile.encoding=UTF-8','-cp',"$work\classes;$work\tests",$case)
    }
}
Invoke-BuildStep jar @('cf',"$work\code.jar",'-C',"$work\classes",'.')
Invoke-BuildStep java @('-cp',"$bt\lib\d8.jar",'com.android.tools.r8.D8','--release','--lib',$android,'--min-api','26','--output',"$work\dex","$work\code.jar")
Invoke-BuildStep jar @('uf',"$work\raw.apk",'-C',"$work\dex",'classes.dex')
Invoke-BuildStep "$bt\zipalign.exe" @('-f','-p','4',"$work\raw.apk","$work\aligned.apk")
$store='.signing\qingyu.p12'
$pass='.signing\password'
if (!(Test-Path $store)) {
    [IO.File]::WriteAllText("$PSScriptRoot\$pass",[guid]::NewGuid().ToString('N'),[Text.Encoding]::ASCII)
    Invoke-BuildStep keytool @('-genkeypair','-keystore',$store,'-storetype','PKCS12','-storepass:file',$pass,'-alias','qingyu','-keyalg','RSA','-keysize','3072','-validity','10000','-dname','CN=Qingyu Local')
}
$apk='dist\Qingyu-1.6.0.apk'
Invoke-BuildStep java @('-jar',"$bt\lib\apksigner.jar",'sign','--ks',$store,'--ks-pass',"file:$pass",'--out',$apk,"$work\aligned.apk")
Invoke-BuildStep java @('-jar',"$bt\lib\apksigner.jar",'verify','--verbose',$apk)
$digest = Get-FileHash -LiteralPath $apk -Algorithm SHA256
$checksum = $digest.Hash.ToLowerInvariant() + '  ' + [IO.Path]::GetFileName($apk)
[IO.File]::WriteAllText("$PSScriptRoot\dist\SHA256SUMS.txt", $checksum + [Environment]::NewLine, [Text.Encoding]::ASCII)
$digest | Format-List
