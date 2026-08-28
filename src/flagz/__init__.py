def main() -> None:
    import functools
    import os
    from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
    from pathlib import Path

    repo_root = Path(__file__).resolve().parents[2]
    host = os.environ.get("FLAGZ_HOST", "127.0.0.1")
    port = int(os.environ.get("PORT", os.environ.get("FLAGZ_PORT", "8000")))

    handler = functools.partial(SimpleHTTPRequestHandler, directory=str(repo_root))
    httpd = ThreadingHTTPServer((host, port), handler)
    print(f"Serving flagz at http://{host}:{port}/")
    httpd.serve_forever()
