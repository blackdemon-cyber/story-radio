"""Run the isolated Story Radio guest preview, with no external account service."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import webbrowser
import sys

ROOT = Path(__file__).resolve().parent / "reader"
PORT = 18731
POLICY = (ROOT / "security-policy.txt").read_text(encoding="utf-8").strip().replace(
    " https://uguxkbjscjnsfuyzlbwh.supabase.co", ""
)
class PreviewHandler(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json'}

    def do_GET(self):
        if self.headers.get("Host") != f"127.0.0.1:{PORT}":
            self.send_error(403)
            return
        super().do_GET()

    def do_HEAD(self):
        if self.headers.get("Host") != f"127.0.0.1:{PORT}":
            self.send_error(403)
            return
        super().do_HEAD()

    def list_directory(self, path):
        self.send_error(403)
        return None

    def end_headers(self):
        self.send_header("Content-Security-Policy", POLICY)
        self.send_header("Cross-Origin-Opener-Policy", "same-origin")
        self.send_header("Cross-Origin-Embedder-Policy", "require-corp")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        super().end_headers()

if __name__ == "__main__":
    with ThreadingHTTPServer(("127.0.0.1", PORT), partial(PreviewHandler, directory=str(ROOT))) as server:
        url = f"http://127.0.0.1:{PORT}/"
        print("Story Radio guest preview:", url, flush=True)
        print("Keep this window open. Press Ctrl+C to stop.", flush=True)
        if '--no-browser' not in sys.argv:
            webbrowser.open(url)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
