#!/usr/bin/env python3
"""No-cache HTTP server for the Storm Vessel Run 3D ocean demo."""
import functools
import http.server


class NoCacheReply(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store, must-revalidate")
        self.send_header("Pragma", "no-cache")
        self.send_header("Expires", "0")
        super().end_headers()


if __name__ == "__main__":
    replyFactory = functools.partial(NoCacheReply, directory=".")
    print("[StormVesselRun] Serving http://0.0.0.0:8132/", flush=True)
    http.server.ThreadingHTTPServer(("0.0.0.0", 8132), replyFactory).serve_forever()
