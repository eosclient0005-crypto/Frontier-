#!/usr/bin/env python3
"""Preview HTTP server for HyenaContainerViewer.html and MechaHyenaVehicleHunt.html."""

import argparse
import http.server
import mimetypes
import os
import pathlib
import socketserver
import urllib.parse

HERE = pathlib.Path(__file__).resolve().parent
EXPERIMENTAL_ROOT = HERE.parent
REPO_ROOT = EXPERIMENTAL_ROOT.parent

mimetypes.add_type("text/javascript", ".mjs")
mimetypes.add_type("model/gltf-binary", ".glb")
mimetypes.add_type("model/gltf+json", ".gltf")
mimetypes.add_type("application/octet-stream", ".bin")
mimetypes.add_type("application/octet-stream", ".fbx")
mimetypes.add_type("application/octet-stream", ".meshy")
mimetypes.add_type("text/plain", ".obj")
mimetypes.add_type("text/plain", ".mtl")


class PreviewRequestHandler(http.server.SimpleHTTPRequestHandler):
    def translate_path(self, raw_path: str) -> str:
        clean = urllib.parse.unquote(raw_path.split("?", 1)[0].split("#", 1)[0])
        if clean in ("/", "/index.html"):
            return str(HERE / "HyenaContainerViewer.html")
        if clean.startswith("/google_drive/"):
            return str(REPO_ROOT / clean.lstrip("/"))
        if clean.startswith("/DeadwoodRootCollapse/"):
            return str(EXPERIMENTAL_ROOT / clean.lstrip("/"))
        if clean.startswith("/vendor/"):
            local_cand = HERE / clean.lstrip("/")
            if local_cand.exists():
                return str(local_cand)
            return str(EXPERIMENTAL_ROOT / "DeadwoodRootCollapse" / clean.lstrip("/"))
        return str(HERE / clean.lstrip("/"))

    def end_headers(self) -> None:
        self.send_header("Cache-Control", "no-store")
        parsed = urllib.parse.urlsplit(self.path)
        params = urllib.parse.parse_qs(parsed.query)
        if params.get("download") == ["1"]:
            filename = pathlib.Path(urllib.parse.unquote(parsed.path)).name
            if filename:
                self.send_header("Content-Disposition", f'attachment; filename="{filename}"')
        super().end_headers()

    def log_message(self, fmt: str, *args) -> None:
        pass


class ReusableTCPServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    allow_reuse_address = True
    daemon_threads = True


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--host", default="0.0.0.0")
    parser.add_argument("--port", type=int, default=8092)
    args = parser.parse_args()

    os.chdir(HERE)
    with ReusableTCPServer((args.host, args.port), PreviewRequestHandler) as httpd:
        print(
            f"[HyenaViewer] Serving http://{args.host}:{args.port}/HyenaContainerViewer.html",
            flush=True,
        )
        httpd.serve_forever()


if __name__ == "__main__":
    main()
