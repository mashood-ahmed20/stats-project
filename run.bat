@echo off
REM One-click launcher for the E-Commerce Customer Behaviour Intelligence Platform.
REM Starts the FastAPI backend on :8000 and the Next.js frontend on :3000,
REM each in its own console window, then opens the browser.
setlocal
set "ROOT=%~dp0"

echo Starting backend (FastAPI) on http://127.0.0.1:8000 ...
start "E-Commerce backend :8000" /D "%ROOT%backend" cmd /k python -m uvicorn app.main:app --host 127.0.0.1 --port 8000

echo Starting frontend (Next.js) on http://localhost:3000 ...
start "E-Commerce frontend :3000" /D "%ROOT%frontend" cmd /k npm run dev

timeout /t 5 >nul
start "" "http://localhost:3000"
echo Both servers launched. Close this window whenever you like.
