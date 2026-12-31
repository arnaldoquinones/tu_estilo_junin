@echo off
cd /d "%~dp0"
where py >nul 2>nul && (set PY=py -3) || (set PY=python)
%PY% -c "import sys; sys.exit(sys.version_info < (3, 11))" 2>nul
if errorlevel 1 (
  echo Falta Python 3.11 o mas nuevo. Instalalo desde https://www.python.org/downloads/
  echo y tilda "Add python.exe to PATH" al instalar. Despues abre este archivo de nuevo.
  pause
  exit /b 1
)
if not exist entorno\listo.txt (
  echo Preparando el sistema. Solo la primera vez, necesita internet y puede tardar unos minutos.
  %PY% -m venv entorno || goto mal
  entorno\Scripts\python -m pip install -r requirements.txt || goto mal
  echo listo> entorno\listo.txt
)
echo Para cerrar el sistema, cierra esta ventana.
entorno\Scripts\python -m streamlit run app.py
pause
exit /b 0
:mal
echo No se pudo preparar. Revisa la conexion a internet y vuelve a intentar.
pause
exit /b 1
