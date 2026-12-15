"""server.py 静态服务边界测试：隐藏文件、源码与仓库文件不得对外提供。

跑法：python3 test/server_test.py
"""

import http.client
import os
import sys
import threading
import unittest
from http.server import ThreadingHTTPServer

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

import server  # noqa: E402


class StaticGuardTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.httpd = ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        cls.port = cls.httpd.server_address[1]
        cls.thread = threading.Thread(target=cls.httpd.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.httpd.shutdown()
        cls.httpd.server_close()

    def get(self, path):
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        try:
            conn.request("GET", path)
            resp = conn.getresponse()
            return resp.status, resp.read()
        finally:
            conn.close()

    def test_entry_served(self):
        status, body = self.get("/")
        self.assertEqual(status, 200)
        self.assertIn(b"IRIS", body)

    def test_web_assets_served(self):
        self.assertEqual(self.get("/js/model.js")[0], 200)
        self.assertEqual(self.get("/styles.css")[0], 200)
        self.assertEqual(self.get("/design-system/tokens.css")[0], 200)
        self.assertEqual(self.get("/design-system/preview.html")[0], 200)

    def test_git_files_denied(self):
        self.assertEqual(self.get("/.git/config")[0], 403)
        self.assertEqual(self.get("/.git/HEAD")[0], 403)
        self.assertEqual(self.get("/.gitignore")[0], 403)

    def test_source_and_docs_denied(self):
        self.assertEqual(self.get("/server.py")[0], 403)
        self.assertEqual(self.get("/design-system/README.md")[0], 403)
        self.assertEqual(self.get("/package.json")[0], 200)

    def test_test_dir_denied(self):
        self.assertEqual(self.get("/test/run.js")[0], 403)
        self.assertEqual(self.get("/test/fixtures/mission.sample.json")[0], 403)

    def test_directory_listing_disabled(self):
        self.assertEqual(self.get("/js/")[0], 404)

    def test_api_health_still_works(self):
        status, body = self.get("/api/health")
        self.assertEqual(status, 200)
        self.assertIn(b'"ok"', body)


if __name__ == "__main__":
    unittest.main(verbosity=2)
