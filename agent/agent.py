import os
import shutil
import time
import tempfile
import subprocess
import platform
from pathlib import Path

import requests
from dotenv import load_dotenv

load_dotenv()
API_BASE_URL = os.getenv("API_BASE_URL", "http://localhost:4000").rstrip("/")
AGENT_ID = os.getenv("AGENT_ID", "printer-agent")
AGENT_TOKEN = os.getenv("AGENT_TOKEN", "")
PRINTER_NAME = os.getenv("PRINTER_NAME", "").strip()
POLL_SECONDS = max(2, int(os.getenv("POLL_SECONDS", "5")))
OUTPUT_DIR = Path(os.getenv("PRINT_OUTPUT_DIR", Path(__file__).resolve().parent / "printed"))

if not AGENT_TOKEN:
    raise SystemExit("Set AGENT_TOKEN in agent/.env")

HEADERS = {"x-agent-token": AGENT_TOKEN, "Content-Type": "application/json"}

def report(job_id, success, message):
    response = requests.post(
        f"{API_BASE_URL}/api/agent/jobs/{job_id}/result",
        headers=HEADERS,
        json={"success": success, "message": message},
        timeout=30,
    )
    response.raise_for_status()

def default_printer_name():
    if platform.system().lower() != "windows":
        return ""
    try:
        result = subprocess.run(
            [
                "powershell", "-NoProfile", "-Command",
                "(Get-CimInstance Win32_Printer | Where-Object { $_.Default }).Name",
            ],
            capture_output=True, text=True, timeout=15,
        )
        return result.stdout.strip()
    except Exception:
        return ""


def print_pdf(pdf_path, settings, job_name):
    system = platform.system().lower()

    # NOTE: This starter invokes the OS print command. It does not guarantee that every
    # print_settings field is applied. Production should use tested Windows/CUPS adapters
    # and map settings to the installed driver's supported options.
    if system == "windows":
        printer = default_printer_name()

        # Microsoft Print to PDF is a virtual printer and normally opens a Save As
        # dialog. Save the job directly instead so the agent can run unattended.
        if printer.lower() == "microsoft print to pdf":
            OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
            safe_name = "".join(c if c.isalnum() or c in "-_" else "_" for c in job_name)
            output_path = OUTPUT_DIR / f"{safe_name}.pdf"
            shutil.copyfile(pdf_path, output_path)
            return f"Default printer is Microsoft Print to PDF. Saved output to {output_path}"

        if not printer:
            raise RuntimeError("No default Windows printer is installed.")
        if PRINTER_NAME:
            # Windows 'print' verb sends to the default associated printer; selecting a
            # named printer reliably requires a dedicated Windows printing adapter.
            raise RuntimeError("Named printer selection is not implemented in this starter. Leave PRINTER_NAME blank and set the desired default printer in Windows.")
        os.startfile(str(pdf_path), "print")
        return f"Print command submitted to the default Windows printer ({printer})."
    elif system in ("linux", "darwin"):
        command = ["lp"]
        if PRINTER_NAME:
            command += ["-d", PRINTER_NAME]
        command += ["-n", str(settings.get("copies", 1))]
        command.append(str(pdf_path))
        subprocess.run(command, check=True, capture_output=True, text=True)
        return "Print command submitted to CUPS."
    else:
        raise RuntimeError(f"Unsupported operating system: {system}")

def main():
    print(f"Print agent {AGENT_ID} connected to {API_BASE_URL}")
    while True:
        try:
            response = requests.post(
                f"{API_BASE_URL}/api/agent/claim",
                headers=HEADERS,
                json={"agent_id": AGENT_ID},
                timeout=30,
            )
            response.raise_for_status()
            job = response.json().get("job")
            if not job:
                time.sleep(POLL_SECONDS)
                continue

            job_id = job["id"]
            try:
                file_response = requests.get(job["downloadUrl"], timeout=60)
                file_response.raise_for_status()
                with tempfile.TemporaryDirectory() as temp_dir:
                    pdf_path = Path(temp_dir) / "document.pdf"
                    pdf_path.write_bytes(file_response.content)
                    message = print_pdf(pdf_path, job.get("settings", {}), job.get("orderNumber", job_id))
                report(job_id, True, message)
                print(f"Submitted job {job['orderNumber']}: {message}")
            except Exception as exc:
                try:
                    report(job_id, False, str(exc))
                except Exception as report_exc:
                    print(f"Could not report job failure: {report_exc}")
                print(f"Job failed: {exc}")
        except Exception as exc:
            print(f"Agent connection error: {exc}")
            time.sleep(POLL_SECONDS)

if __name__ == "__main__":
    main()
