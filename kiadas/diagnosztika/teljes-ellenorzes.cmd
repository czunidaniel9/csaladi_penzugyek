@echo off
setlocal
cd /d "%~dp0..\.."
title Csaladi penzugyek - teljes helyi ellenorzes
chcp 65001 >nul
where node.exe >nul 2>nul
if errorlevel 1 goto missing
node kiadas\all-local-qa.cjs
set "rc=%errorlevel%"
echo.
echo Eredmeny: %rc% (0 = minden teszt sikeres).
echo Naplo: "%CD%\TELJES-ELLENORZES.log"
echo Eredmeny: "%CD%\TELJES-ELLENORZES.json"
echo Az ablak csak billentyunyomasra zarodik be.
pause
exit /b %rc%
:missing
echo STOP: Node.js nem talalhato a PATH-ban.
>"TELJES-ELLENORZES.log" echo STOP: Node.js nem talalhato a PATH-ban.
pause
exit /b 1
