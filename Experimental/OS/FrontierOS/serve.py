#!/usr/bin/env python3
"""Serve Frontier OS with Cache-Control: no-store, CORS, and /Engine/ resolution for live .slang shaders."""
import functools
import http.server
import os
import posixpath
import sys
import urllib.parse


class FrontierOsHandler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        '.js': 'text/javascript',
        '.mjs': 'text/javascript',
        '.css': 'text/css',
        '.json': 'application/json',
        '.wasm': 'application/wasm',
        '.slang': 'text/plain; charset=utf-8',
    }

    def translate_path(self, path):
        clean_path = posixpath.normpath(urllib.parse.urlsplit(path).path)
        repo_root = os.path.abspath(os.path.join(self.directory, '..', '..', '..'))
        if clean_path.startswith('/Engine/'):
            rel = clean_path.lstrip('/')
            return os.path.join(repo_root, rel)
        return super().translate_path(path)

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, must-revalidate')
        self.send_header('Pragma', 'no-cache')
        self.send_header('Expires', '0')
        self.send_header('Access-Control-Allow-Origin', '*')
        super().end_headers()


if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8129
    root = os.path.dirname(os.path.abspath(__file__))
    handler = functools.partial(FrontierOsHandler, directory=root)
    with http.server.ThreadingHTTPServer(('0.0.0.0', port), handler) as srv:
        print(f'Frontier OS serving on http://0.0.0.0:{port} (root: {root})')
        srv.serve_forever()
