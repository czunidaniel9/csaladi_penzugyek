@echo off
setlocal
cd /d "%~dp0"
title 2/4 - Eles adatbazis mentese es visszaallitasi proba
echo Csak olvas az eles adatbazisbol. A mentes a sajat gepeden marad.
call "kiadas\backup-main.cmd"
if errorlevel 1 goto stop
node kiadas\restore-proba.cjs
if errorlevel 1 goto stop
echo.
echo KESZ. Kovetkezo lepesek 24 oran belul: 02-ELESITES.cmd, majd 03-ADATBAZIS.cmd
pause
exit /b 0
:stop
echo.
echo STOP: nincs ellenorzott mentes. Elesites nem lehetseges.
pause
exit /b 1
