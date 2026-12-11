@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>&1 || (echo Node.js missing & exit /b 1)
where python >nul 2>&1 || (echo Python missing & exit /b 1)
python -c "import playwright" || exit /b 1
node kiadas\all-local-qa.cjs > QA-LOCAL.log 2>&1
set "RC=%ERRORLEVEL%"
type QA-LOCAL.log
exit /b %RC%
