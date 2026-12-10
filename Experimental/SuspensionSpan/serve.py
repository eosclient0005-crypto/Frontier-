#!/usr/bin/env python3
"""Static preview server for Experimental/SuspensionSpan on 0.0.0.0:8134."""
import http.server
import os
import socketserver


class SpanPreviewRequestHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cross-Origin-Opener-Policy", "same-origin")
        self.send_header("Cross-Origin-Embedder-Policy", "require-corp")
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


if __name__ == "__main__":
    os.chdir(os.path.dirname(os.path.abspath(__file__)))
    port = int(os.environ.get("PORT", "8134"))
    socketserver.TCPServer.allow_reuse_address = True
    with socketserver.TCPServer(("0.0.0.0", port), SpanPreviewRequestHandler) as httpd:
        print(f"Serving SuspensionSpan on http://0.0.0.0:{port}/", flush=True)
        httpd.serve_forever()
