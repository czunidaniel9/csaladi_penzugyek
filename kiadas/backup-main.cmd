@echo off
setlocal
set "FINANCE_BACKUP_SELF=%~f0"
powershell.exe -NoLogo -NoProfile -Command "$s=Get-Content -LiteralPath $env:FINANCE_BACKUP_SELF -Raw; $p=$s.IndexOf([string]([char]35)+' PS_START'); if($p -lt 0){exit 1}; & ([scriptblock]::Create($s.Substring($p)))"
set "RC=%ERRORLEVEL%"
echo.
echo Eredmeny: %RC%. Nincs elesites.
exit /b %RC%
# PS_START
$ErrorActionPreference = 'Stop'
$report = $null
$secret = $null
$ptr = [IntPtr]::Zero

function Parse-NeonConnection([string]$value, [string]$expectedHost) {
    $v = $value.Trim()
    # Accept only a bare URI, a standard psql snippet, or a DATABASE_URL assignment.
    $v = $v -replace '^(?i:psql(?:\.exe)?\s+|(?:export\s+)?DATABASE_URL\s*=\s*)', ''
    if ($v.Length -ge 2 -and (($v[0] -eq [char]39 -and $v[$v.Length-1] -eq [char]39) -or ($v[0] -eq [char]34 -and $v[$v.Length-1] -eq [char]34))) {
        $v = $v.Substring(1,$v.Length-2)
    }
    $m = [regex]::Match($v, '\A(?i:postgres(?:ql)?://)(?<user>[^:@/\s]+):(?<pass>[^@/\s]+)@(?<host>[A-Za-z0-9.-]+)(?::(?<port>[0-9]+))?/(?<db>[^/?#\s]+)(?:\?[^#\s]*)?\z')
    if (-not $m.Success) { throw 'Nem felismerheto a kapcsolati formatum. A Neon Connect ablak masolas gombjat hasznald (psql vagy Connection string).' }
    $pooledHost = $expectedHost -replace '^([^.]+)\.', '$1-pooler.'
    $hostName = $m.Groups['host'].Value
    if ($hostName -ne $expectedHost -and $hostName -ne $pooledHost) { throw 'Masik Neon vegpont. A csaladi-penzugyek projekt main agat valaszd; mas agrol nem keszitunk mentest.' }
    $port = $m.Groups['port'].Value
    if ($port -and $port -ne '5432') { throw 'Nem engedelyezett PostgreSQL port.' }
    $u = $m.Groups['user'].Value; $p = $m.Groups['pass'].Value; $d = $m.Groups['db'].Value
    if (($u + $p + $d) -match '%(?![0-9a-fA-F]{2})') { throw 'Hibas URL-kodolas.' }
    $u = [Uri]::UnescapeDataString($u); $p = [Uri]::UnescapeDataString($p); $d = [Uri]::UnescapeDataString($d)
    if ($u -notmatch '\A[A-Za-z0-9_.-]+\z' -or $d -notmatch '\A[A-Za-z0-9_.-]+\z' -or -not $p -or $p -match '[\x00\r\n]') { throw 'Hibas vagy nem tamogatott kapcsolati adat.' }
    # The supplied query string is never used; the connection is always locked to the known direct host.
    return [PSCustomObject]@{User=$u;Password=$p;Database=$d;Pooled=($hostName -eq $pooledHost)}
}
function Test-ConnectionParser([string]$expectedHost) {
    $h = $expectedHost
    $p = $h -replace '^([^.]+)\.', '$1-pooler.'
    $url = "postgresql://test:fake%40pw@${h}/neondb?sslmode=require"
    $pool = "postgresql://test:fake%40pw@${p}/neondb?sslmode=require"
    foreach ($v in @($url, "psql '$url'", ('DATABASE_URL="' + $url + '"'), "postgresql://test:fake%40pw@${h}:5432/neondb")) {
        $r = Parse-NeonConnection $v $h
        if ($r.Pooled -or $r.Password -ne 'fake@pw' -or $r.Database -ne 'neondb') { throw 'Kapcsolati onteszt sikertelen.' }
    }
    $r = Parse-NeonConnection $pool $h
    if (-not $r.Pooled -or $r.User -ne 'test') { throw 'Pooler onteszt sikertelen.' }
    foreach ($v in @('postgresql://test:fake@wrong.neon.tech/neondb', "postgresql://test:fake@${h}:1234/neondb", "postgresql://test:fake@${h}/host%3Devil")) {
        $rejected = $false
        try { $null = Parse-NeonConnection $v $h } catch { $rejected = $true }
        if (-not $rejected) { throw 'Biztonsagi onteszt sikertelen.' }
    }
}

try {
    $expectedHost = 'ep-morning-shape-bhta5t7n.c-10.eu-central-1.aws.neon.tech'
    $base = Join-Path $env:LOCALAPPDATA 'Penzugyek_QA'
    $pg = @(if (Test-Path -LiteralPath $base) { Get-ChildItem -LiteralPath $base -Directory -Filter 'postgresql-17*' | Sort-Object LastWriteTime -Descending | ForEach-Object { Join-Path $_.FullName 'pgsql\bin' } }; if ($env:ProgramFiles) { Join-Path $env:ProgramFiles 'PostgreSQL\17\bin' }) | Where-Object { (Test-Path (Join-Path $_ 'pg_dump.exe')) -and (Test-Path (Join-Path $_ 'pg_restore.exe')) -and (Test-Path (Join-Path $_ 'psql.exe')) } | Select-Object -First 1
    if (-not $pg) { throw 'Nem talalhato helyi PostgreSQL 17. Elobb futtasd: 00-INDITAS.cmd' }
    $stamp = Get-Date -Format 'yyyyMMdd-HHmmss-fff'
    $folder = Join-Path $env:LOCALAPPDATA ('Penzugyek_Biztonsagi_Mentes\' + $stamp)
    New-Item -ItemType Directory -Path $folder | Out-Null
    $report = Join-Path $folder 'MENTES-EREDMENY.txt'
    $partial = Join-Path $folder 'main.dump.partial'
    $dump = Join-Path $folder 'main.dump'
    Test-ConnectionParser $expectedHost
    Write-Host 'PASS: kapcsolati cim ellenorzese (8 mesterseges proba).' -ForegroundColor Green
    Write-Host 'Neon: main ag, Connect, Connection string masolasa. Pooling ON/OFF egyarant jo.'
    Write-Host 'A kapcsolati adatot CSAK ide illeszd be. Nem kerul a naploba.'
    $secret = Read-Host 'Connection string (beillesztes utan Enter)' -AsSecureString
    $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
    $raw = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
    $connection = Parse-NeonConnection $raw $expectedHost
    if ($connection.Pooled) { Write-Host 'A main ag pooled cimet automatikusan kozvetlen kapcsolatra valtottam.' }
    Write-Host 'PASS: a main ag ismert vegpontja, kozvetlen kapcsolat.' -ForegroundColor Green
    Get-ChildItem Env: | Where-Object { $_.Name -match '^PG' } | ForEach-Object { Remove-Item -LiteralPath ('Env:' + $_.Name) }
    $env:PGHOST = $expectedHost
    $env:PGPORT = '5432'
    $env:PGDATABASE = $connection.Database
    $env:PGUSER = $connection.User
    $env:PGPASSWORD = $connection.Password
    $env:PGSSLMODE = 'require'
    $env:PGCHANNELBINDING = 'require'
    $env:PGCONNECT_TIMEOUT = '15'
    $env:PGOPTIONS = '-c default_transaction_read_only=on'
    $raw = $null; $connection = $null
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr); $ptr = [IntPtr]::Zero
    $secret.Dispose(); $secret = $null
    Write-Host '1/3 - Adatbazis azonositasa (csak olvasas)...'
    $check = & (Join-Path $pg 'psql.exe') -X -w -At -v 'ON_ERROR_STOP=1' -c "SELECT CASE WHEN to_regclass('finance_private.transactions') IS NOT NULL AND to_regclass('finance_private.workspaces') IS NOT NULL THEN 'FINANCE_OK' ELSE 'WRONG_DATABASE' END;"
    if ($LASTEXITCODE -ne 0 -or ($check | Out-String).Trim() -ne 'FINANCE_OK') { throw 'A penzugyi adatbazis azonositasa sikertelen.' }
    Write-Host '2/3 - Teljes adatbazis logikai mentese...'
    & (Join-Path $pg 'pg_dump.exe') -w -Fc --lock-wait-timeout=10000 -f $partial
    if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $partial) -or (Get-Item -LiteralPath $partial).Length -lt 1024) { throw 'A pg_dump sikertelen. Nincs ellenorzott mentes.' }
    Get-ChildItem Env: | Where-Object { $_.Name -match '^PG' } | ForEach-Object { Remove-Item -LiteralPath ('Env:' + $_.Name) }
    Write-Host '3/3 - Archivumjegyzek es teljes SQL-kiolvasas ellenorzese (helyben)...'
    $toc = & (Join-Path $pg 'pg_restore.exe') --list $partial
    if ($LASTEXITCODE -ne 0 -or -not ($toc -match 'TABLE DATA finance_private transactions') -or -not ($toc -match 'TABLE DATA finance_private workspaces')) { throw 'Az archivumjegyzek ellenorzese sikertelen.' }
    & (Join-Path $pg 'pg_restore.exe') --exit-on-error --file=NUL $partial
    if ($LASTEXITCODE -ne 0) { throw 'Az archivum teljes kiolvasasa sikertelen.' }
    Move-Item -LiteralPath $partial -Destination $dump
    $hash = (Get-FileHash -LiteralPath $dump -Algorithm SHA256).Hash
    $size = (Get-Item -LiteralPath $dump).Length
    @('PASS: MAIN_LOGICAL_BACKUP_READABLE', ('UTC: ' + [DateTime]::UtcNow.ToString('o')), ('Bytes: ' + $size), ('SHA256: ' + $hash), 'pg_dump + TOC + full archive decoding PASS', 'Production restore NOT executed. Cluster-global roles not exported.', 'Production migration NOT executed. No deploy.') | Set-Content -LiteralPath $report -Encoding UTF8
    Write-Host 'PASS: MAIN_LOGICAL_BACKUP_READABLE' -ForegroundColor Green
    Write-Host "Mentes (NE kuldd el): $dump"
    Write-Host "Csak ezt a jelentest kuldd: $report"
    exit 0
} catch {
    Write-Host ('STOP: ' + $_.Exception.Message) -ForegroundColor Red
    if ($report) { @('STOP: backup not verified','Production migration NOT executed. No deploy.') | Set-Content -LiteralPath $report -Encoding UTF8 }
    exit 1
} finally {
    if ($ptr -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
    if ($secret) { $secret.Dispose() }
    Get-ChildItem Env: | Where-Object { $_.Name -match '^PG' } | ForEach-Object { Remove-Item -LiteralPath ('Env:' + $_.Name) -ErrorAction SilentlyContinue }
}
