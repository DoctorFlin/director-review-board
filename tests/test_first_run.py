import http.client
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import unittest
from unittest.mock import patch

import servidor


SERVER = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'servidor.py'))


class FirstRunTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix='drb revisão ')
        self.addCleanup(self.temp.cleanup)

    @unittest.skipUnless(os.name == 'nt', 'Inicializador Windows')
    def test_windows_launcher_in_unicode_path(self):
        root = os.path.dirname(SERVER)
        shutil.copy2(SERVER, self.temp.name)
        shutil.copy2(os.path.join(root, 'iniciar_windows.bat'), self.temp.name)
        launcher = os.path.join(self.temp.name, 'iniciar_windows.bat')
        env = os.environ.copy()
        env['PATH'] = os.path.dirname(sys.executable) + os.pathsep + env.get('PATH', '')
        result = subprocess.run(['cmd', '/d', '/c', launcher, '--help'], input=b'\n', env=env,
                                stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=15)
        self.assertEqual(result.returncode, 0, repr((result.stdout, result.stderr)))
        self.assertIn(b'--porta', result.stdout)

    def test_occupied_port_reports_alternative(self):
        with socket.socket() as sock:
            sock.bind(('127.0.0.1', 0))
            sock.listen(1)
            port = sock.getsockname()[1]
            result = subprocess.run(
                [sys.executable, SERVER, '--dados', self.temp.name, '--porta', str(port), '--sem-navegador'],
                stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=10)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn(b'--porta 9000', result.stderr)
        self.assertNotIn(b'Traceback', result.stderr)

    def test_failed_probe_preserves_bind_error(self):
        error = OSError('bind failed')
        error.winerror = 10013
        with patch.object(sys, 'argv', ['servidor.py', '--dados', self.temp.name, '--sem-navegador']), \
             patch.object(servidor, 'DADOS', self.temp.name), \
             patch.object(servidor, 'ThreadingHTTPServer', side_effect=error), \
             patch.object(servidor.socket, 'socket', side_effect=OSError('probe failed')):
            with self.assertRaises(OSError) as caught:
                servidor.main()
        self.assertIs(caught.exception, error)

    def test_alternative_port_and_unicode_data_path(self):
        for attempt in range(3):
            with socket.socket() as sock:
                sock.bind(('127.0.0.1', 0))
                port = sock.getsockname()[1]
            stderr = tempfile.TemporaryFile()
            self.addCleanup(stderr.close)
            started = time.monotonic()
            process = subprocess.Popen(
                [sys.executable, SERVER, '--dados', self.temp.name, '--porta', str(port), '--sem-navegador'],
                stdout=subprocess.DEVNULL, stderr=stderr)
            def stop(process=process):
                if process.poll() is None:
                    process.terminate()
                try:
                    process.wait(timeout=10)
                except subprocess.TimeoutExpired:
                    process.kill()
                    process.wait(timeout=10)
            self.addCleanup(stop)
            def diagnostics():
                stderr.seek(0)
                return 'tempo={:.2f}s, porta={}, retorno={}, stderr={!r}'.format(
                    time.monotonic() - started, port, process.poll(),
                    stderr.read().decode('utf-8', errors='replace'))

            # HTTPServer can block in reverse DNS during initialization.
            deadline = started + 60
            while time.monotonic() < deadline:
                if process.poll() is not None:
                    details = diagnostics()
                    if '--porta 9000' in details and attempt < 2:
                        break
                    self.fail('Servidor terminou antes de iniciar: ' + details)
                try:
                    conn = http.client.HTTPConnection('127.0.0.1', port, timeout=1)
                    try:
                        conn.request('GET', '/api/ping')
                        response = conn.getresponse()
                        self.assertEqual(response.status, 200, diagnostics())
                        response.read()
                        self.assertIsNone(process.poll(), 'Servidor terminou durante a verificacao: ' + diagnostics())
                        return
                    finally:
                        conn.close()
                except OSError:
                    time.sleep(0.05)
            else:
                self.fail('Servidor não respondeu na porta alternativa: ' + diagnostics())


if __name__ == '__main__':
    unittest.main()
