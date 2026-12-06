@echo off
cd /d "%~dp0"
title PoE2 Farm - modo celular
where py >nul 2>nul
if %errorlevel%==0 (
  py -3 -m src.farm.remote %*
) else (
  python -m src.farm.remote %*
)
echo.
echo Modo celular encerrado. Se houve erro, copie a mensagem acima.
pause
