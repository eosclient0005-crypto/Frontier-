#!/usr/bin/env python3
"""Tiny threaded static server for The Inverted Sea.

A browser opens ~20 ES modules at once, so a single-threaded server stalls and
upstream proxies start answering 502. This one is threaded, speaks HTTP/1.1 and
sends the right MIME types for JavaScript modules.

    python3 serve.py            # http://localhost:8080
    python3 serve.py 9000       # custom port
"""
import http.server
import os
import socketserver
import sys

ROOT = os.path.dirname(os.path.abspath(__file__))
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8080


class Handler(http.server.SimpleHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    disable_nagle_algorithm = True

    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript",
        ".mjs": "text/javascript",
        ".css": "text/css",
        ".html": "text/html",
        ".json": "application/json",
        ".png": "image/png",
        ".jpg": "image/jpeg",
        ".svg": "image/svg+xml",
        ".glsl": "text/plain",
    }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        self.send_header("Access-Control-Allow-Origin", "*")
        super().end_headers()

    def do_GET(self):
        # serve index.html for directory requests
        if self.path in ("", "/"):
            self.path = "/index.html"
        super().do_GET()

    def log_message(self, fmt, *args):  # quiet logs
        pass


class Server(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


if __name__ == "__main__":
    os.chdir(ROOT)
    with Server(("0.0.0.0", PORT), Handler) as httpd:
        print(f"FRONTIER — The Inverted Sea on http://0.0.0.0:{PORT}", flush=True)
        httpd.serve_forever()
