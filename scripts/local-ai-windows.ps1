param(
    [ValidateSet('Prepare', 'PrepareDocuments', 'Setup', 'CheckConnection', 'InstallStartup', 'Run', 'Benchmark')]
    [string]$Mode = 'Benchmark',
    [ValidatePattern('^[A-Za-z0-9][A-Za-z0-9_./:-]{0,99}$')]
    [string]$Model = 'hf.co/bartowski/nvidia_NVIDIA-Nemotron-Nano-9B-v2-GGUF:Q4_K_M',
    [switch]$FastTranslation
)

$ErrorActionPreference = 'Stop'
$worker = Join-Path $PSScriptRoot '../backend/scripts/local-ai-worker.py'
$python = Join-Path $env:LOCALAPPDATA 'Programs/Python/Python312/python.exe'
if (-not (Test-Path -LiteralPath $python)) {
    throw 'Install Python 3.12 for the current Windows user first.'
}
$env:PYTHONUTF8 = '1'
$env:PYTHONDONTWRITEBYTECODE = '1'
$env:LOCAL_AI_CONFIG_DIR = Join-Path $env:LOCALAPPDATA 'LINEOS/local-ai'

if ($Mode -in @('Prepare', 'PrepareDocuments')) {
    & $python -m pip install 'PyMuPDF>=1.26,<2' 'xlrd>=2.0.2,<3'
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    & $python $worker --prepare-documents
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    if ($Mode -eq 'PrepareDocuments') { exit 0 }
    $ollama = Join-Path $env:LOCALAPPDATA 'Programs/Ollama/ollama.exe'
    if ($Model -eq 'lineos-nemotron:4b') {
        & $ollama pull nemotron-3-nano:4b
        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
        & $ollama create $Model -f (Join-Path $PSScriptRoot 'local-ai-nemotron.Modelfile')
    } else {
        & $ollama pull $Model
    }
    exit $LASTEXITCODE
}

if ($Mode -eq 'Benchmark') {
    $translationMode = if ($FastTranslation) { 'per-language-text' } else { 'nemotron-reasoning-per-language' }
    # No server connection, credentials, queue claims or business document writes.
    @'
import importlib.util,json,sys,time
spec=importlib.util.spec_from_file_location('worker',sys.argv[1])
worker=importlib.util.module_from_spec(spec)
spec.loader.exec_module(worker)
failed=False
for source in ['Freight USD 100', 'Sai Giao Dich', '\uc6b4\uc1a1\ube44 USD 100\uc744 \ud655\uc778\ud574 \uc8fc\uc138\uc694.']:
    started=time.monotonic()
    try:
        values=worker.translate(source,sys.argv[2],sys.argv[3])
        print(json.dumps({'source':source,'seconds':round(time.monotonic()-started,1),'translations':values},ensure_ascii=False),flush=True)
    except Exception as error:
        failed=True
        print(json.dumps({'source':source,'seconds':round(time.monotonic()-started,1),'status':'FAILED','errorType':type(error).__name__},ensure_ascii=False),flush=True)
sys.exit(1 if failed else 0)
'@ | & $python - $worker $Model $translationMode
    exit $LASTEXITCODE
}

# Credentials and durable unsent results stay outside the repository.
$env:LOCAL_AI_CONFIG_DIR = Join-Path $env:LOCALAPPDATA 'LINEOS/local-ai'
$null = New-Item -ItemType Directory -Path $env:LOCAL_AI_CONFIG_DIR -Force
$identity = [System.Security.Principal.WindowsIdentity]::GetCurrent().User
$acl = [System.IO.Directory]::GetAccessControl($env:LOCAL_AI_CONFIG_DIR, [System.Security.AccessControl.AccessControlSections]::Access)
$acl.SetAccessRuleProtection($true, $false)
foreach ($existingRule in @($acl.Access)) { $acl.RemoveAccessRuleSpecific($existingRule) }
$rule = New-Object System.Security.AccessControl.FileSystemAccessRule($identity, 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow')
$acl.AddAccessRule($rule)
[System.IO.Directory]::SetAccessControl($env:LOCAL_AI_CONFIG_DIR, $acl)
$config = Join-Path $env:LOCAL_AI_CONFIG_DIR 'connection.json'
if ($Mode -eq 'Setup') {
    if (-not (Test-Path -LiteralPath $config)) {
        Write-Host 'API: https://baro-production.up.railway.app'
        Write-Host 'Enter the SYSTEM connection key only at the hidden prompt. Never paste it into chat.'
        & $python $worker --setup --api-base https://baro-production.up.railway.app
        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    }
    $modeFlag = if ($FastTranslation) { '--plain-text' } else { '--reasoning-per-language' }
    & $python $worker --configure-model $Model $modeFlag
    exit $LASTEXITCODE
}
if (-not (Test-Path -LiteralPath $config)) { throw 'Run with -Mode Setup first.' }
if ($Mode -eq 'CheckConnection') {
    @'
import importlib.util,json,sys
spec=importlib.util.spec_from_file_location('worker',sys.argv[1])
worker=importlib.util.module_from_spec(spec)
spec.loader.exec_module(worker)
try:
    with open(worker.CONFIG,encoding='utf-8') as stream: config=json.load(stream)
    worker.request(config['base']+'/local-ai/worker/heartbeat',{},config['token'])
    print('LINEOS connection verified. No jobs claimed.')
except Exception:
    print('LINEOS connection failed. Check the API and connection key locally.')
    sys.exit(1)
'@ | & $python - $worker
    exit $LASTEXITCODE
}
if ($Mode -eq 'InstallStartup') {
    $shortcutPath = Join-Path ([Environment]::GetFolderPath('Startup')) 'LINEOS Local AI.lnk'
    $shortcut = (New-Object -ComObject WScript.Shell).CreateShortcut($shortcutPath)
    $shortcut.TargetPath = Join-Path $env:SystemRoot 'System32/WindowsPowerShell/v1.0/powershell.exe'
    $shortcut.Arguments = '-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "' + $PSCommandPath + '" -Mode Run'
    $shortcut.WorkingDirectory = $PSScriptRoot
    $shortcut.WindowStyle = 7
    $shortcut.Description = 'LINEOS local AI connector (current Windows user)'
    $shortcut.Save()
    Write-Output 'LINEOS worker will start at Windows sign-in. Keep this checkout available.'
    exit 0
}
$mutex = New-Object System.Threading.Mutex($false, ('Local\LINEOSLocalAiWorker-' + $identity.Value))
try {
    try { $acquired = $mutex.WaitOne(0) } catch [System.Threading.AbandonedMutexException] { $acquired = $true }
    if (-not $acquired) { Write-Output 'LINEOS worker is already running.'; exit 0 }
    & $python -u $worker
    $workerExit = $LASTEXITCODE
} finally {
    if ($acquired) { $mutex.ReleaseMutex() }
    $mutex.Dispose()
}
exit $workerExit
