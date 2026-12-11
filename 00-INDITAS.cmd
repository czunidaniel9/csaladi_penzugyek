@echo off
setlocal
cd /d "%~dp0"
title 1/4 - Telepites es teljes helyi teszt
where node.exe >nul 2>nul
if errorlevel 1 goto nonode
node -e "const v=process.versions.node.split('.').map(Number);process.exit(v[0]*100+v[1]<2213?1:0)"
if errorlevel 1 goto nonode
py.exe -3 -V >nul 2>nul
if not errorlevel 1 goto install
python.exe -V >nul 2>nul
if errorlevel 1 goto nopython
:install
call "kiadas\osszetevok.cmd"
if errorlevel 1 goto stop
node kiadas\qa-gate.cjs
if errorlevel 1 goto stop
echo.
echo KESZ. Kovetkezo lepes: 01-MENTES.cmd
pause
exit /b 0
:nonode
echo STOP: Node.js 22.13 vagy ujabb kell. Telepites, majd uj CMD ablak:
echo   winget install OpenJS.NodeJS.LTS
pause
exit /b 1
:nopython
echo STOP: Python 3 kell. Telepites, majd uj CMD ablak:
echo   winget install Python.Python.3.13
pause
exit /b 1
:stop
echo.
echo STOP: nem sikerult. Kuldd el: TELJES-ELLENORZES.log es TELJES-ELLENORZES.json. Nem tortent elesites.
pause
exit /b 1
