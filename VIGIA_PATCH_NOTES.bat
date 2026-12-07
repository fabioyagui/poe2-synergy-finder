@echo off
rem ASCII only in this file (no accents): cmd reads it in the OEM code page.
rem Vigia das patch notes do PoE 2 (forum oficial). Sem argumento mostra o estado.
rem   VIGIA_PATCH_NOTES.bat agendar          tarefa do Windows a cada 15 min (sem janela)
rem   VIGIA_PATCH_NOTES.bat desagendar
rem   VIGIA_PATCH_NOTES.bat verificar        uma verificacao agora
rem   VIGIA_PATCH_NOTES.bat vigiar           laco nesta janela (alternativa ao agendamento)
rem   VIGIA_PATCH_NOTES.bat verificar --simular 4016665 --sem-analise   teste a seco com um topico antigo
cd /d "%~dp0"
title PoE2 - vigia das patch notes
set "ARGS=%*"
if "%ARGS%"=="" set "ARGS=status"
where py >nul 2>nul
if %errorlevel%==0 (
  py -3 -m src.patch_watch %ARGS%
) else (
  python -m src.patch_watch %ARGS%
)
echo.
pause
