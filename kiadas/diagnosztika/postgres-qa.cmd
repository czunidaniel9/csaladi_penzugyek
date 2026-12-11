@echo off
setlocal
cd /d "%~dp0..\.."
echo Kizarolag ideiglenes helyi PostgreSQL, mesterseges adatok.
where node.exe >nul 2>nul
if errorlevel 1 goto missing
node tests\postgres-v03516-local.cjs >"POSTGRES-QA.log" 2>&1
set "rc=%errorlevel%"
type "POSTGRES-QA.log"
echo Eredmeny: %rc%
pause
exit /b %rc%
:missing
echo STOP: Node.js nem talalhato.
>"POSTGRES-QA.log" echo STOP: Node.js nem talalhato.
pause
exit /b 1
