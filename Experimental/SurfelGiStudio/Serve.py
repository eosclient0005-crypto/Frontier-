#!/usr/bin/env python3
"""High-concurrency HTTP/1.1 preview server bound to 0.0.0.0 with persistent keep-alive and 512-slot TCP backlog."""

import argparse
import mimetypes
import os
import urllib.parse
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

mimetypes.add_type("text/plain", ".wgsl")
mimetypes.add_type("text/javascript", ".js")
mimetypes.add_type("text/javascript", ".mjs")
mimetypes.add_type("application/octet-stream", ".facet")
mimetypes.add_type("application/octet-stream", ".bin")
mimetypes.add_type("model/gltf-binary", ".glb")
mimetypes.add_type("text/plain", ".ies")

STUDIO_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(STUDIO_DIR, "..", ".."))
STUDIO_KIT_DIR = os.path.realpath(os.path.join(REPO_ROOT, "Content", "Geometry", "StudioKit"))


class HighConcurrencyHttpServer(ThreadingHTTPServer):
    allow_reuse_address = True
    daemon_threads = True
    request_queue_size = 512


class StudioNoCacheHandler(SimpleHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def translate_path(self, path):
        parsed = urllib.parse.urlsplit(path).path
        clean = urllib.parse.unquote(parsed)
        for prefix in ("/Content/Geometry/StudioKit/", "/StudioKit/"):
            if clean.startswith(prefix):
                rel = clean[len(prefix):]
                candidate = os.path.realpath(os.path.join(STUDIO_KIT_DIR, rel))
                if candidate.startswith(STUDIO_KIT_DIR + os.sep):
                    return candidate
        return super().translate_path(path)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store, max-age=0")
        self.send_header("Access-Control-Allow-Origin", "*")
        super().end_headers()

    def handle_one_request(self):
        try:
            super().handle_one_request()
        except (BrokenPipeError, ConnectionResetError):
            self.close_connection = True

    def log_message(self, fmt, *args):
        pass


def main():
    parser = argparse.ArgumentParser(description="Serve WebGPU 3D Surfel GI Studio")
    parser.add_argument("--host", default="0.0.0.0")
    parser.add_argument("--port", type=int, default=8080)
    args = parser.parse_args()

    os.chdir(STUDIO_DIR)
    server = HighConcurrencyHttpServer((args.host, args.port), StudioNoCacheHandler)
    print(
        f"AutoSpace 3D Surfel GI WebGPU HTTP/1.1 Server (backlog={server.request_queue_size}) "
        f"listening on http://{args.host}:{args.port}/",
        flush=True,
    )
    server.serve_forever()


if __name__ == "__main__":
    main()
