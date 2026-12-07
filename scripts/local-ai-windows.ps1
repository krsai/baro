param(
    [ValidateSet('Prepare', 'Setup', 'CheckConnection', 'Run', 'Benchmark')]
    [string]$Mode = 'Benchmark',
    [ValidatePattern('^[A-Za-z0-9][A-Za-z0-9_./:-]{0,99}$')]
    [string]$Model = 'lineos-nemotron:4b'
)

$ErrorActionPreference = 'Stop'
$worker = Join-Path $PSScriptRoot '../backend/scripts/local-ai-worker.py'
$python = Join-Path $env:LOCALAPPDATA 'Programs/Python/Python312/python.exe'
if (-not (Test-Path -LiteralPath $python)) {
    throw 'Install Python 3.12 for the current Windows user first.'
}
$env:PYTHONUTF8 = '1'
$env:PYTHONDONTWRITEBYTECODE = '1'

if ($Mode -eq 'Prepare') {
    if ($Model -ne 'lineos-nemotron:4b') { throw 'Prepare creates only the 4B test profile. Pull other models explicitly with Ollama.' }
    $ollama = Join-Path $env:LOCALAPPDATA 'Programs/Ollama/ollama.exe'
    & $ollama pull nemotron-3-nano:4b
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    & $ollama create $Model -f (Join-Path $PSScriptRoot 'local-ai-nemotron.Modelfile')
    exit $LASTEXITCODE
}

if ($Mode -eq 'Benchmark') {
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
        values=worker.translate(source,sys.argv[2],'per-language-text')
        print(json.dumps({'source':source,'seconds':round(time.monotonic()-started,1),'translations':values},ensure_ascii=False),flush=True)
    except Exception as error:
        failed=True
        print(json.dumps({'source':source,'seconds':round(time.monotonic()-started,1),'status':'FAILED','errorType':type(error).__name__},ensure_ascii=False),flush=True)
sys.exit(1 if failed else 0)
'@ | & $python - $worker $Model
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
    & $python $worker --configure-model $Model --plain-text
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
& $python -u $worker
exit $LASTEXITCODE
