"""Serve the test reader with the same isolation policy as the app."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer


class ReaderHandler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cross-Origin-Opener-Policy", "same-origin")
        self.send_header("Cross-Origin-Embedder-Policy", "require-corp")
        super().end_headers()


ThreadingHTTPServer(("127.0.0.1", 8000), partial(ReaderHandler, directory="reader")).serve_forever()
