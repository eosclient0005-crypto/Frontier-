#!/usr/bin/env python3
"""Standalone preview server for Frontier Screensavers executing C++ ScreensaverParticleRasterization.slang."""
import functools
import http.server
import os
import posixpath
import sys
import urllib.parse


class SlangScreensaverHandler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        '.js': 'text/javascript',
        '.mjs': 'text/javascript',
        '.css': 'text/css',
        '.json': 'application/json',
        '.woff2': 'font/woff2',
        '.slang': 'text/plain; charset=utf-8',
    }

    def translate_path(self, path):
        clean = posixpath.normpath(urllib.parse.urlsplit(path).path)
        screensaver_dir = self.directory
        frontier_os_dir = os.path.dirname(screensaver_dir)
        repo_root = os.path.abspath(os.path.join(frontier_os_dir, '..', '..', '..'))

        if clean in ('/', '/index.html'):
            return os.path.join(screensaver_dir, 'index.html')
        if clean.startswith('/Engine/'):
            target = os.path.abspath(os.path.join(repo_root, clean.lstrip('/')))
            if os.path.commonpath([repo_root, target]) == repo_root:
                return target
        if clean.startswith('/src/') or clean.startswith('/assets/'):
            target = os.path.abspath(os.path.join(frontier_os_dir, clean.lstrip('/')))
            if os.path.commonpath([frontier_os_dir, target]) == frontier_os_dir:
                return target
        return super().translate_path(path)

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, must-revalidate')
        self.send_header('Pragma', 'no-cache')
        self.send_header('Expires', '0')
        self.send_header('Access-Control-Allow-Origin', '*')
        super().end_headers()


if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8138
    screensaver_dir = os.path.dirname(os.path.abspath(__file__))
    handler = functools.partial(SlangScreensaverHandler, directory=screensaver_dir)
    with http.server.ThreadingHTTPServer(('0.0.0.0', port), handler) as srv:
        print(f'Screensaver (.slang Live) serving on http://0.0.0.0:{port}')
        srv.serve_forever()
