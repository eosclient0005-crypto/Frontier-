# Preview server for the 3D Ruined City Street Generator.
# Roots the whole single-page generator (HTML + vendored ES modules) at one
# folder so the root-relative `/vendor/three.module.min.js` import and the
# relative `./vendor/*.mjs` imports all resolve inside this directory.

import http.server
import mimetypes
import os
import socketserver
import sys

PORT = int(os.environ.get("PORT", sys.argv[1] if len(sys.argv) > 1 else "8090"))
ROOT = os.path.dirname(os.path.abspath(__file__))

mimetypes.add_type("text/javascript", ".mjs")
mimetypes.add_type("text/javascript", ".js")
mimetypes.add_type("model/obj", ".obj")
mimetypes.add_type("text/plain", ".txt")


class GeneratorRequestHandler(http.server.SimpleHTTPRequestHandler):
    default_page = "RuinedCityStreetGenerator.html"

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def end_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_GET(self):
        if self.path in ("/", "/index.html"):
            self.path = "/" + self.default_page
        super().do_GET()


class ReusableTcpServer(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True


if __name__ == "__main__":
    with ReusableTcpServer(("0.0.0.0", PORT), GeneratorRequestHandler) as server:
        print(f"[RuinedCityStreetGenerator] Serving http://0.0.0.0:{PORT}/{GeneratorRequestHandler.default_page}", flush=True)
        server.serve_forever()
