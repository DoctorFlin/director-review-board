import copy
import http.client
import json
import os
import tempfile
import threading
import unittest
from http.server import ThreadingHTTPServer
from unittest.mock import patch

import servidor


class ServerTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.data_patch = patch.object(servidor, 'DADOS', os.path.realpath(self.temp.name))
        self.data_patch.start()
        self.addCleanup(self.data_patch.stop)
        self.server = ThreadingHTTPServer(('127.0.0.1', 0), servidor.Painel)
        self.addCleanup(self.server.server_close)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.addCleanup(self.thread.join)
        self.addCleanup(self.server.shutdown)
        self.host = '127.0.0.1:{}'.format(self.server.server_port)

    def request(self, method, path, data=None, headers=None, include_origin=True):
        h = {'Host': self.host, 'Origin': 'http://' + self.host}
        if headers:
            h.update(headers)
        if not include_origin:
            h.pop('Origin', None)
        if isinstance(data, dict):
            data = json.dumps(data).encode()
            h['Content-Type'] = 'application/json'
        conn = http.client.HTTPConnection('127.0.0.1', self.server.server_port, timeout=5)
        try:
            conn.request(method, path, body=data, headers=h)
            response = conn.getresponse()
            return response.status, json.loads(response.read())
        finally:
            conn.close()

    def create(self):
        status, project = self.request('POST', '/api/projetos', {'nome': 'Sintetico'})
        self.assertEqual(status, 201, 'Resposta HTTP: {!r}'.format(project))
        return project

    def assert_http_status(self, response, expected):
        status, body = response
        self.assertEqual(status, expected, 'Resposta HTTP: {!r}'.format(body))

    def test_startup_ping(self):
        status, result = self.request('GET', '/api/ping')
        self.assertEqual(status, 200, 'Resposta HTTP: {!r}'.format(result))
        self.assertTrue(result['ok'])

    def test_create_and_load(self):
        project = self.create()
        status, loaded = self.request('GET', '/api/projetos/' + project['id'])
        self.assertEqual(status, 200, 'Resposta HTTP: {!r}'.format(loaded))
        self.assertEqual(loaded, project)

    def test_validation(self):
        project = self.create()
        for field, value in [('fps', 0), ('revisao', True), ('midias', {}), ('formato', 'outro')]:
            invalid = copy.deepcopy(project)
            invalid[field] = value
            with self.subTest(field=field), self.assertRaises(ValueError):
                servidor.validar(invalid)

    def test_revision_history_restore(self):
        project = self.create()
        path = '/api/projetos/' + project['id']
        updated = copy.deepcopy(project)
        updated['nome'] = 'Alterado'
        status, saved = self.request('PUT', path, updated)
        self.assertEqual(status, 200, 'Resposta HTTP: {!r}'.format(saved))
        self.assertEqual(saved['revisao'], 2)
        self.assert_http_status(self.request('PUT', path, project), 409)
        status, history = self.request('GET', path + '/historico')
        self.assertEqual(status, 200, 'Resposta HTTP: {!r}'.format(history))
        self.assertEqual(len(history), 1)
        status, restored = self.request('POST', path + '/restaurar/' + history[0]['arquivo'], {})
        self.assertEqual(status, 200, 'Resposta HTTP: {!r}'.format(restored))
        self.assertEqual((restored['nome'], restored['revisao']), (project['nome'], 3))
        status, loaded = self.request('GET', path)
        self.assertEqual(status, 200, 'Resposta HTTP: {!r}'.format(loaded))
        self.assertEqual(loaded, restored)

    def test_traversal(self):
        project = self.create()
        self.assert_http_status(self.request('GET', '/api/projetos/%2e%2e'), 400)
        self.assert_http_status(self.request('GET', '/projetos/' + project['id'] + '/midia/%2e%2e%2fsegredo.mp4'), 400)
        with self.assertRaises(ValueError):
            servidor.seguro(self.temp.name, '..', 'segredo')

    def test_host_and_origin(self):
        self.assert_http_status(self.request('GET', '/api/ping', headers={'Host': 'evil.example'}), 403)
        self.assert_http_status(self.request('GET', '/api/ping', headers={'Origin': 'http://evil.example'}), 403)
        self.assert_http_status(self.request('POST', '/api/projetos', {}, {'Origin': 'null'}), 403)

    def test_write_without_origin_is_rejected(self):
        self.assert_http_status(self.request('POST', '/api/projetos', {}, include_origin=False), 403)

    def test_invalid_upload_and_json(self):
        project = self.create()
        path = '/api/projetos/' + project['id'] + '/midia?nome=teste.mp4'
        self.assert_http_status(self.request('POST', path, b'nao e video'), 400)
        self.assert_http_status(self.request('POST', path.replace('.mp4', '.txt'), b'dados'), 400)
        self.assert_http_status(self.request('POST', '/api/projetos', b'{', {'Content-Type': 'application/json'}), 400)
        self.assert_http_status(self.request('POST', '/api/projetos', {'importar': {}}), 400)


if __name__ == '__main__':
    unittest.main()
