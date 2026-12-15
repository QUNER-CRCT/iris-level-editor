"""IRIS 关卡编辑器本地服务：静态文件 + 豆包语音合成代理

用法：python server.py [端口]
浏览器直连火山引擎语音合成会被 CORS 拦截，这里用本机同源代理转发。
密钥由前端页面提交（只存在浏览器 localStorage），服务本身不落盘。
"""

import json
import os
import sys
import uuid
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib import error, request
from urllib.parse import unquote

ROOT = os.path.dirname(os.path.abspath(__file__))
TTS_URL = "https://openspeech.bytedance.com/api/v1/tts"

# 只放行前端实际用到的静态资源：源码、文档、仓库文件（.git*）一律不对外提供
STATIC_EXTENSIONS = {
    ".html", ".css", ".js", ".json", ".svg", ".png", ".jpg", ".jpeg", ".gif",
    ".webp", ".ico", ".woff", ".woff2", ".ttf", ".mp3", ".wav", ".map",
}
DENY_DIRS = {"__pycache__", "test"}


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, fmt, *args):
        if self.path.startswith("/api/"):
            sys.stderr.write("%s - %s\n" % (self.address_string(), fmt % args))

    def translate_path(self, path):
        translated = super().translate_path(path)
        root = os.path.realpath(ROOT)
        target = os.path.realpath(translated)
        # 越界路径（含指向仓库外的符号链接）按不存在处理
        if target != root and not target.startswith(root + os.sep):
            return os.path.join(root, ".forbidden")
        return translated

    def static_allowed(self, path):
        rel = unquote(path.split("?", 1)[0].split("#", 1)[0]).lstrip("/")
        parts = [part for part in rel.split("/") if part]
        for part in parts:
            if part.startswith(".") or part in DENY_DIRS:
                return False
        if not parts:
            return True
        target = self.translate_path(path)
        if os.path.isdir(target):
            return True
        return os.path.splitext(target)[1].lower() in STATIC_EXTENSIONS

    def send_head(self):
        if not self.static_allowed(self.path):
            self.send_error(403, "Forbidden")
            return None
        return super().send_head()

    def list_directory(self, path):
        # 不提供目录列表，避免暴露仓库里的文件名
        self.send_error(404, "Not Found")
        return None

    def send_json(self, code, payload):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path.split("?")[0] == "/api/health":
            self.send_json(200, {"ok": True})
            return
        super().do_GET()

    def do_POST(self):
        if self.path.split("?")[0] != "/api/tts":
            self.send_json(404, {"code": 404, "message": "not found"})
            return

        length = int(self.headers.get("Content-Length") or 0)
        try:
            data = json.loads(self.rfile.read(length).decode("utf-8"))
        except Exception:
            self.send_json(400, {"code": 400, "message": "invalid json"})
            return

        appid = str(data.get("appid") or "").strip()
        token = str(data.get("token") or "").strip()
        text = str(data.get("text") or "").strip()
        if not (appid and token and text):
            self.send_json(200, {"code": 3001, "message": "缺少 appid / token / text"})
            return

        try:
            speed = float(data.get("speed_ratio") or 1)
            loudness = float(data.get("loudness_ratio") or 1)
        except (TypeError, ValueError):
            speed, loudness = 1.0, 1.0

        payload = {
            "app": {
                "appid": appid,
                "token": token,
                "cluster": str(data.get("cluster") or "volcano_tts"),
            },
            "user": {"uid": "iris_editor"},
            "audio": {
                "voice_type": str(data.get("voice_type") or "zh_male_m191_uranus_bigtts"),
                "encoding": "mp3",
                "speed_ratio": max(0.2, min(3.0, speed)),
                "loudness_ratio": max(0.5, min(2.0, loudness)),
            },
            "request": {
                "reqid": str(uuid.uuid4()),
                "text": text,
                "operation": "query",
            },
        }

        req = request.Request(
            TTS_URL,
            data=json.dumps(payload).encode("utf-8"),
            method="POST",
            headers={
                "Authorization": "Bearer;" + token,
                "Content-Type": "application/json",
            },
        )
        try:
            with request.urlopen(req, timeout=40) as resp:
                body = resp.read()
        except error.HTTPError as exc:
            body = exc.read()
        except Exception as exc:
            self.send_json(502, {"code": 502, "message": "无法连接豆包语音服务：%s" % exc})
            return

        self.send_response(200)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


def main():
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 5599
    server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    print("IRIS level editor running at http://localhost:%d/" % port)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
