#!/usr/bin/env python3
"""Live preview HTTP/1.1 server for SerpentLeviathanMecha bound to 0.0.0.0."""

import argparse
import mimetypes
import os
import urllib.parse
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

mimetypes.add_type("text/javascript", ".js")
mimetypes.add_type("text/javascript", ".mjs")
mimetypes.add_type("text/html", ".html")

HERE_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(HERE_DIR, "..", ".."))
VENDOR_DIR = os.path.realpath(os.path.join(REPO_ROOT, "Experimental", "DeadwoodRootCollapse", "vendor"))


class ConcurrentHttpServer(ThreadingHTTPServer):
    allow_reuse_address = True
    daemon_threads = True
    request_queue_size = 256


class PreviewRequestHandler(SimpleHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def translate_path(self, path):
        parsed = urllib.parse.urlsplit(path).path
        clean = urllib.parse.unquote(parsed)
        if clean in ("/", "/index.html"):
            return os.path.join(HERE_DIR, "SerpentLeviathanMecha.html")
        if clean.startswith("/vendor/"):
            rel = clean[len("/vendor/"):]
            candidate = os.path.realpath(os.path.join(VENDOR_DIR, rel))
            if candidate.startswith(VENDOR_DIR + os.sep) or candidate == VENDOR_DIR:
                return candidate
        if clean.startswith("/DeadwoodRootCollapse/vendor/"):
            rel = clean[len("/DeadwoodRootCollapse/vendor/"):]
            candidate = os.path.realpath(os.path.join(VENDOR_DIR, rel))
            if candidate.startswith(VENDOR_DIR + os.sep) or candidate == VENDOR_DIR:
                return candidate
        rel_here = clean.lstrip("/")
        candidate_here = os.path.realpath(os.path.join(HERE_DIR, rel_here))
        if candidate_here.startswith(HERE_DIR + os.sep) or candidate_here == HERE_DIR:
            return candidate_here
        return super().translate_path(path)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store, max-age=0")
        self.send_header("Access-Control-Allow-Origin", "*")
        super().end_headers()

    def log_message(self, fmt, *args):
        pass


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--host", default="0.0.0.0")
    parser.add_argument("--port", type=int, default=8090)
    args = parser.parse_args()
    os.chdir(HERE_DIR)
    server = ConcurrentHttpServer((args.host, args.port), PreviewRequestHandler)
    print(f"[SerpentLeviathanMecha] Serving http://{args.host}:{args.port}/SerpentLeviathanMecha.html", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
