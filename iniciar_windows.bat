@echo off
cd /d "%~dp0"
if errorlevel 1 exit /b 1
py -3 -c "import sys; sys.exit(sys.version_info < (3, 8))" >nul 2>nul
if not errorlevel 1 goto use_py
python -c "import sys; sys.exit(sys.version_info < (3, 8))" >nul 2>nul
if not errorlevel 1 goto use_python
echo Python 3.8 ou mais novo nao encontrado. Instale Python: https://www.python.org/downloads/
echo Python 3.8 or newer not found. Install Python: https://www.python.org/downloads/
echo Alternativa limitada: abra app\index.html no navegador e exporte os projetos regularmente.
echo Limited alternative: open app\index.html in a browser and export projects regularly.
pause
exit /b 1
:use_py
py -3 servidor.py %*
goto done
:use_python
python servidor.py %*
:done
set "result=%errorlevel%"
pause
exit /b %result%
