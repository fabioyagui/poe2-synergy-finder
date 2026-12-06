@echo off
cd /d "%~dp0"
title PoE2 Farm - retratos do exchange
rem Retrato do exchange do poe.ninja a cada 3 h por 7 dias (inicio de liga). Deixe a janela aberta.
rem Outros intervalos: START_FARM_RETRATOS.bat --horas 2 --dias 3
where py >nul 2>nul
if %errorlevel%==0 (
  py -3 -m src.farm.detector vigiar %*
) else (
  python -m src.farm.detector vigiar %*
)
echo.
echo Coleta encerrada. Se houve erro, copie a mensagem acima.
pause
