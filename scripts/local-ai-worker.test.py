import contextlib
import importlib.util
import io
import json
import sys
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

sys.dont_write_bytecode = True

spec = importlib.util.spec_from_file_location('worker', Path(__file__).resolve().parents[1] / 'backend/scripts/local-ai-worker.py')
worker = importlib.util.module_from_spec(spec)
spec.loader.exec_module(worker)


class WorkerTests(unittest.TestCase):
    def test_language_calls_are_local_and_return_all_languages(self):
        values = ['운송비 USD 100', 'Freight USD 100', 'Cước vận chuyển USD 100']
        calls = []
        def request(url, body, **kwargs):
            calls.append((url, body, kwargs))
            return {'message': {'content': json.dumps({'text': values[len(calls) - 1]})}}
        with patch.object(worker, 'request', request):
            self.assertEqual(worker.translate('Freight USD 100', 'qwen2.5:0.5b', 'per-language'), dict(zip(worker.LANGUAGES, values)))
        self.assertEqual(len(calls), 3)
        for index, (url, body, options) in enumerate(calls):
            self.assertEqual(url, 'http://127.0.0.1:11434/api/chat')
            self.assertEqual(body['model'], 'qwen2.5:0.5b')
            self.assertIn(list(worker.LANGUAGES.values())[index], body['messages'][0]['content'])
            self.assertEqual(body['messages'][1]['content'], 'Freight USD 100')
            self.assertLessEqual(options['timeout'], 720)

    def test_changed_numbers_or_currency_and_partial_output_are_rejected(self):
        for bad in ['Freight USD 200', 'Freight VND 100', 'Freight USD 100, extra 5']:
            with self.assertRaises(ValueError):
                worker.validate_translations('Freight USD 100', {'ko': bad, 'en': bad, 'vi': bad})
        with patch.object(worker, 'request', return_value={'done_reason': 'length', 'message': {'content': '{"text":"partial"}'}}):
            with self.assertRaises(ValueError):
                worker.translate('Source', 'small', 'per-language')
        with patch.object(worker, 'request', return_value={'message': {'content': '{"text":"text","extra":"unexpected"}'}}):
            with self.assertRaises(ValueError):
                worker.translate('Source', 'small', 'per-language')

    def test_one_shared_deadline_stays_within_the_server_lease(self):
        with patch.object(worker.time, 'monotonic', side_effect=[0, 1, 721]), patch.object(worker, 'request', return_value={'message': {'content': '{"text":"text"}'}}) as request:
            with self.assertRaises(TimeoutError):
                worker.translate('Source', 'small', 'per-language')
            self.assertEqual(request.call_count, 1)

    def test_legacy_three_language_mode_still_works(self):
        values = {'ko': '운송비 USD 100', 'en': 'Freight USD 100', 'vi': 'Cước USD 100'}
        with patch.object(worker, 'request', return_value={'message': {'content': json.dumps(values)}}) as request:
            self.assertEqual(worker.translate('Freight USD 100', 'small'), values)
            self.assertEqual(request.call_count, 1)

    def test_heartbeat_does_not_send_source_text_or_renew_the_job_lease(self):
        event = unittest.mock.Mock()
        event.wait.side_effect = [False, True]
        def thread_factory(target, daemon):
            thread = unittest.mock.Mock()
            thread.start.side_effect = target
            return thread
        with patch.object(worker.threading, 'Thread', side_effect=thread_factory), patch.object(worker.threading, 'Event', return_value=event), patch.object(worker, 'request') as request:
            with worker.connection_heartbeat('https://example.test', 'private-test-token'):
                pass
            request.assert_called_once_with('https://example.test/local-ai/worker/heartbeat', {}, 'private-test-token', timeout=10)
            event.set.assert_called_once()

    def test_model_change_preserves_key_and_unsent_result(self):
        with tempfile.TemporaryDirectory() as directory:
            config = Path(directory) / 'connection.json'
            outbox = Path(directory) / 'result.json'
            config.write_text(json.dumps({'base': 'https://example.test', 'token': 'test-private-key', 'model': 'large'}), encoding='utf-8')
            outbox.write_text('retained-unsent-result', encoding='utf-8')
            output = io.StringIO()
            with patch.object(worker, 'ROOT', directory), patch.object(worker, 'CONFIG', str(config)), patch.object(worker.sys, 'argv', ['worker.py', '--configure-model', 'qwen2.5:0.5b']), contextlib.redirect_stdout(output):
                worker.main()
            value = json.loads(config.read_text(encoding='utf-8'))
            self.assertEqual(value['base'], 'https://example.test')
            self.assertEqual(value['token'], 'test-private-key')
            self.assertEqual(value['model'], 'qwen2.5:0.5b')
            self.assertEqual(value['mode'], 'per-language')
            self.assertEqual(outbox.read_text(encoding='utf-8'), 'retained-unsent-result')
            self.assertNotIn('test-private-key', output.getvalue())


if __name__ == '__main__':
    unittest.main()
