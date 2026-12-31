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
    def test_document_guidance_is_advisory(self):
        for model in ('nemotron', 'other'):
            prompt = worker.document_prompt(model, 'Extract JSON.')
            self.assertTrue(prompt.startswith('Extract JSON.'))
            self.assertIn('fallible references', prompt)
            self.assertIn('source evidence', prompt)
            self.assertIn('human reviewer decides', prompt)
            self.assertEqual(prompt.endswith(' /no_think'), model == 'nemotron')

    def test_purchase_excludes_summary_rows_and_keeps_evidence(self):
        import base64
        cost = dict(description='Freight', priceCurrency='USD', currencyCode='USD', rate='1')
        sample = dict(remark='', lines=[cost, dict(description='Net VND', evidence='Net VND 200'), dict(description='VAT 8%', evidence='VAT 8% USD 16'),
                                       dict(description='Total payable', evidence='USD 216')])
        job = dict(type='PURCHASE_REVIEW', mime='text/plain', base64=base64.b64encode(b'Freight USD 200'),
                   context=dict(start='MAIN_CARRIAGE', end='MAIN_CARRIAGE'))
        with patch.object(worker, 'request', return_value={'message': {'content': json.dumps(sample)}}) as chat:
            result = worker.extract_bill(job, 'local')
            self.assertEqual(result['lines'], [dict(cost, rate='')])
            self.assertIn('USD 216', result['remark'])
            payload = chat.call_args.args[1]
            self.assertEqual(json.loads(payload['messages'][1]['content'])['shipment'], job['context'])
            self.assertIn('human reviewer decides', payload['messages'][0]['content'])
            self.assertIn('payments', payload['format']['required'])
        with patch.object(worker, 'request', return_value={'done_reason': 'length'}):
            with self.assertRaises(ValueError):
                worker.extract_bill(job, 'local')

    def test_partner_code_mapping_context(self):
        catalog = dict(partners=[dict(id=7, names=['A'])], selected=7,
                       bases=[dict(id=1, code='INF', names=['Infrastructure fee'])],
                       examples=[dict(partyId=7, description='CSHT', stage='pickup', baseId=1)])
        sample = dict(lines=[], remark='')
        with patch.object(worker, 'request', return_value={'message': {'content': json.dumps(sample)}}) as chat:
            worker.purchase_fields('CSHT', dict(catalog=catalog), 'local')
            body = chat.call_args.args[1]
            sent = json.loads(body['messages'][1]['content'])['shipment']['catalog']
            self.assertEqual(sent['verified'], [[7, 'CSHT', 'pickup', 'INF']])
            self.assertEqual(sent['bases'], [['INF', 'Infrastructure fee']])
            self.assertIn('mapping', body['format']['properties']['lines']['items']['required'])
            self.assertIn('Never transfer', body['messages'][0]['content'])
            self.assertNotIn('SLF', body['messages'][0]['content'])
            catalog['bases'].append(dict(id=2, code='SLF', names=['Seal Charge']))
            worker.purchase_fields('Phí kẹp chì', dict(catalog=catalog), 'local')
            self.assertIn('suggest SLF for Seal Charge, Phí seal or Phí kẹp chì',
                          chat.call_args.args[1]['messages'][0]['content'])

    def test_instruction_sparse_excel(self):
        import zipfile
        import base64
        source = io.BytesIO()
        with zipfile.ZipFile(source, 'w') as book:
            book.writestr('xl/worksheets/sheet1.xml', '<worksheet><row><c r="A1"><v>S</v></c><c r="C1"><v>XL</v></c></row><row><c r="C2"><v>40</v></c></row></worksheet>')
        with patch.object(worker, 'request', return_value={'message': {'content': '{"orderNumber":"A","rows":[]}'}}) as chat:
            result = worker.extract_bill({'type': 'ORDER_INSTRUCTION', 'mime': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                                          'base64': base64.b64encode(source.getvalue())}, 'local')
            self.assertEqual(result['orderNumber'], 'A')
            self.assertEqual(chat.call_args.args[1]['messages'][-1]['content'], 'S\t\tXL\n\t\t40')

    def test_booking_containers(self):
        self.assertEqual(worker.booking_containers("2 x 40'HC + 1 X 20GP"), [
            {'size':'40','type':'HQ','count':'2'}, {'size':'20','type':'DC','count':'1'}])
        self.assertEqual(worker.booking_containers('3X40HQ 2X40HQ'), [])
        self.assertEqual(worker.booking_containers('500 cartons / 40HQ'), [])

    def test_sr_combined_documents(self):
        m = 'MASTER BILL OF LADING\nShipper Agent'
        h = 'HOUSE BILL OF LADING\nShipper Factory'
        with patch.object(worker, 'sr_fields', return_value={'kind':'HOUSE'}) as read:
            for pages in ([m,h],[h,m]):
                self.assertEqual(worker.sr_pages(pages,'local')['kind'],'HOUSE')
                read.assert_called_with(h,'local')
            for pages in ([h,h],[m,h,h],[m+'\n'+h],[m,h,'unmarked']):
                self.assertEqual(worker.sr_pages(pages,'local')['kind'],'MIXED')
            self.assertEqual(read.call_count,2)

    def test_sr_grounding_and_master_guard(self):
        def extract(text, kind='HOUSE'):
            def local(url, payload, timeout):
                self.assertEqual(url, 'http://127.0.0.1:11434/api/chat')
                values = dict.fromkeys(payload['format']['required'], '')
                values.update(kind=kind, shipper='Agent', consignee='Invented', weightKg='1,240')
                return {'message': {'content': json.dumps(values)}}
            with patch.object(worker, 'request', side_effect=local):
                return worker.sr_fields(text, 'local')
        self.assertEqual(extract('Master B/L Shipper Agent'), {'kind':'MASTER'})
        self.assertEqual(extract('Master B/L Agent House B/L'), {'kind':'MIXED'})
        self.assertEqual(extract('House B/L Shipper Agent 1,240 kg'), {'kind':'HOUSE','weightKg':'1240','shipper':'Agent'})
        self.assertEqual(extract('Bill of Lading Shipper Agent')['kind'], 'BL')
        self.assertEqual(extract('Seller Agent', 'INVOICE'), {'kind':'INVOICE'})


    def test_manual_review_rereads_original_even_without_differing_checks(self):
        file = {'mime': 'text/plain', 'base64': 'YQ=='}
        with patch.object(worker, 'extract_bill', return_value={'number': 'BL1'}) as read:
            self.assertEqual(worker.review_bill({'checks': [], 'file': file}, 'local'),
                             {'findings': [], 'readback': {'number': 'BL1'}})
            read.assert_called_once_with(file, 'local')


    def test_office_document_conversion_uses_values_and_keeps_rows_separate(self):
        import zipfile
        import base64
        source = io.BytesIO()
        with zipfile.ZipFile(source, 'w') as book:
            book.writestr('xl/sharedStrings.xml', '<sst><si><t>BLUE JACKETS</t></si></sst>')
            book.writestr('xl/worksheets/sheet1.xml', '<worksheet><row><c t="s"><v>0</v></c><c><v>40</v></c></row></worksheet>')

        with patch.object(worker, 'sr_fields', return_value={'kind': 'PACKING'}) as fields:
            worker.extract_bill({'type': 'SR_ANALYSIS', 'mime': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                                 'base64': base64.b64encode(source.getvalue())}, 'local')
            fields.assert_called_once_with('BLUE JACKETS\t40', 'local')

        def respond(url, payload, timeout):
            self.assertIn('BLUE JACKETS\t40', payload['messages'][-1]['content'])
            fields = dict.fromkeys(payload['format']['required'], '')
            fields['number'] = 'INV-1'
            fields['lines'] = [{'description': 'BLUE JACKETS', 'quantity': '40'}, {'description': 'BLUE JACKETS', 'quantity': '2'}]
            return {'message': {'content': json.dumps(fields)}}

        with patch.object(worker, 'request', side_effect=respond):
            result = worker.extract_bill({'documentKind': 'COMMERCIAL_INVOICE', 'mime': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                                          'base64': base64.b64encode(source.getvalue())}, 'local')
        self.assertEqual(result['document']['number'], 'INV-1')
        self.assertEqual([line['quantity'] for line in result['document']['lines']], ['40', '2'])
        self.assertEqual(result['data'], {})

    def test_delivery_order_does_not_infer_schedule_from_expiry(self):
        def respond(url, payload, timeout):
            fields = dict.fromkeys(payload['format']['required'], '')
            fields.update(expiry='2026-12-27', pickup='Haiphong', lines=[])
            return {'message': {'content': json.dumps(fields)}}
        with patch.object(worker, 'request', side_effect=respond):
            result = worker.extract_reference('DO', 'Pickup Haiphong valid until 2026-12-27', 'local')
        self.assertEqual(result['document']['pickup'], 'Haiphong')
        self.assertEqual(result['data'], {})

    def test_hybrid_pdf_reads_image_labels_and_keeps_embedded_values(self):
        from types import SimpleNamespace
        class Page:
            rect=SimpleNamespace(get_area=lambda:10000)
            def get_image_info(self): return [{'bbox':(0,0,100,100)}]
            def get_text(self, **kwargs): return 'Shipper\nOCR PARTY\nConsignee\nOCR BUYER' if kwargs else 'RELIABLE EMBEDDED PARTY\n' * 5
            def get_textpage_ocr(self, **kwargs):
                self.options=kwargs
                return 'ocr-page'
        page=Page()
        with patch.object(worker, 'bill_ocr_directory', return_value='/private/tessdata'):
            result=worker.bill_page_text(page)
        self.assertIn('RELIABLE EMBEDDED PARTY',result)
        self.assertIn('Shipper',result)
        self.assertEqual(page.options,{'language':'eng','dpi':150,'full':True,'tessdata':'/private/tessdata'})

    def test_missing_ocr_data_is_reported_without_silently_dropping_scanned_pages(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(worker,'ROOT',directory), patch.dict(worker.os.environ,{'TESSDATA_PREFIX':directory}):
            with self.assertRaisesRegex(RuntimeError,'BL_OCR_UNAVAILABLE'):
                worker.bill_ocr_directory()

    def test_ocr_preparation_verifies_data_and_reuses_local_cache_without_claiming_jobs(self):
        data=b'known-test-language-data'
        with tempfile.TemporaryDirectory() as directory, patch.object(worker,'ROOT',directory), patch.object(worker,'OCR_DATA_SHA256',worker.hashlib.sha256(data).hexdigest()), patch.object(worker.urllib.request,'urlopen',return_value=io.BytesIO(data)) as download:
            worker.prepare_bill_ocr()
            self.assertEqual((Path(directory)/'tessdata'/'eng.traineddata').read_bytes(),data)
            worker.prepare_bill_ocr()
            download.assert_called_once()
        with tempfile.TemporaryDirectory() as directory, patch.object(worker,'ROOT',directory), patch.object(worker.urllib.request,'urlopen',return_value=io.BytesIO(b'invalid')):
            with self.assertRaisesRegex(ValueError,'Invalid OCR language data'): worker.prepare_bill_ocr()
            self.assertFalse((Path(directory)/'tessdata'/'eng.traineddata').exists())

    def test_registered_house_totals_are_not_reinterpreted_by_the_model(self):
        with patch.object(worker, 'request') as request:
            result=worker.review_bill({'checks':[{'field':'weightKg','source':'HOUSES','expected':'90','actual':'100'}]}, 'local-model')
        self.assertEqual(result, {'findings':[]})
        request.assert_not_called()

    def test_pc_setup_uses_known_https_api_but_keeps_key_hidden_and_outbox(self):
        with tempfile.TemporaryDirectory() as directory:
            config = Path(directory) / 'connection.json'
            outbox = Path(directory) / 'result.json'
            outbox.write_text('unsent-result', encoding='utf-8')
            output = io.StringIO()
            with patch.object(worker, 'ROOT', directory), patch.object(worker, 'CONFIG', str(config)), patch.object(worker.sys, 'argv', ['worker.py', '--setup', '--api-base', 'https://example.test/']), patch('builtins.input', side_effect=AssertionError('API prompt not needed')), patch.object(worker.getpass, 'getpass', return_value='a' * 64) as secret, contextlib.redirect_stdout(output):
                worker.main()
            self.assertEqual(json.loads(config.read_text(encoding='utf-8'))['base'], 'https://example.test')
            secret.assert_called_once()
            self.assertNotIn('a' * 64, output.getvalue())
            self.assertEqual(outbox.read_text(encoding='utf-8'), 'unsent-result')

    def test_invalid_pc_api_is_rejected_before_asking_for_key(self):
        for value in ['', 'http://example.test', 'https://user:pass@example.test', 'https://example.test/?key=secret']:
            with patch.object(worker.sys, 'argv', ['worker.py', '--setup', '--api-base', value]), patch.object(worker.getpass, 'getpass') as secret, patch.object(worker, 'save_private') as save:
                with self.assertRaises(ValueError):
                    worker.main()
                secret.assert_not_called()
                save.assert_not_called()

    def test_malformed_key_retries_without_logging_it_or_writing_a_config(self):
        with tempfile.TemporaryDirectory() as directory:
            config = Path(directory) / 'connection.json'
            output = io.StringIO()
            with patch.object(worker, 'ROOT', directory), patch.object(worker, 'CONFIG', str(config)), patch.object(worker.sys, 'argv', ['worker.py', '--setup', '--api-base', 'https://example.test']), patch.object(worker.getpass, 'getpass', side_effect=['not-a-lineos-secret', 'b' * 64]) as secret, contextlib.redirect_stdout(output):
                worker.main()
            self.assertEqual(secret.call_count, 2)
            self.assertEqual(json.loads(config.read_text(encoding='utf-8'))['token'], 'b' * 64)
            self.assertNotIn('not-a-lineos-secret', output.getvalue())
            self.assertNotIn('b' * 64, output.getvalue())

    def test_worker_does_not_claim_jobs_before_local_model_is_available(self):
        with tempfile.TemporaryDirectory() as directory:
            config = Path(directory) / 'connection.json'
            config.write_text(json.dumps({'base': 'https://example.test', 'token': 'private-test-token', 'model': 'nemotron-9b'}), encoding='utf-8')
            output = io.StringIO()
            with patch.object(worker, 'CONFIG', str(config)), patch.object(worker, 'OUTBOX', str(Path(directory) / 'result.json')), patch.object(worker.sys, 'argv', ['worker.py']), patch.object(worker, 'request', side_effect=TimeoutError) as request, patch.object(worker.time, 'sleep', side_effect=KeyboardInterrupt), contextlib.redirect_stdout(output):
                with self.assertRaises(KeyboardInterrupt):
                    worker.main()
            request.assert_called_once_with('http://127.0.0.1:11434/api/show', {'model': 'nemotron-9b'}, timeout=10)
            self.assertNotIn('private-test-token', output.getvalue())

    def test_notify_reference_overrides_adjacent_issuer(self):
        for text in ['Notify Party\nSAME AS CONSIGNEE\nWORLD BEST', 'Notify Party: Same as the consignee', 'SAME AS CONSIGNEE\nWORLD BEST']:
            data = {'consignee': 'THAI HIEN\nHANOI', 'notify': 'WORLD BEST'}
            worker.resolve_notify_reference(text, data, 'WORLD BEST')
            self.assertEqual(data['notify'], data['consignee'])
        data = {'notify': 'OTHER'}
        worker.resolve_notify_reference('Notify Party\nOTHER\nDelivery\nSAME AS CONSIGNEE', data)
        self.assertEqual(data['notify'], 'OTHER')
        worker.resolve_notify_reference('Delivery address\nSAME AS CONSIGNEE', data)
        self.assertEqual(data['notify'], 'OTHER')
        worker.resolve_notify_reference('Notify Party: SAME AS CONSIGNEE', data)
        self.assertEqual(data['notify'], 'SAME AS CONSIGNEE')

    def test_windows_stopped_engine_recovers_once_and_rechecks_model(self):
        refused = worker.urllib.error.URLError(ConnectionRefusedError())
        with patch.object(worker.sys, 'platform', 'win32'), patch.dict(worker.os.environ, {'LOCALAPPDATA': 'local'}), \
                patch.object(worker.os.path, 'isfile', return_value=True), patch.object(worker.time, 'monotonic', return_value=100), \
                patch.object(worker.subprocess, 'CREATE_NO_WINDOW', 0x08000000, create=True), patch.object(worker.subprocess, 'Popen') as launch, \
                patch.object(worker, 'request', side_effect=[refused, refused, {}, TimeoutError]), contextlib.redirect_stdout(io.StringIO()):
            ready, retry = worker.check_local_model('local', 0)
            self.assertFalse(ready)
            self.assertEqual(worker.check_local_model('local', retry), (False, 160))
            self.assertTrue(worker.check_local_model('local', retry)[0])
            with self.assertRaises(TimeoutError):
                worker.check_local_model('local', 0)
            launch.assert_called_once()
            self.assertEqual(launch.call_args.args[0][-1], 'serve')
            self.assertEqual(launch.call_args.kwargs['env']['OLLAMA_HOST'], '127.0.0.1:11434')

    def test_two_queued_reviews_drain_without_sleep_or_another_user_request(self):
        with tempfile.TemporaryDirectory() as directory:
            config, outbox = Path(directory)/'connection.json', Path(directory)/'result.json'
            config.write_text(json.dumps({'base':'https://example.test','token':'test','model':'local'}), encoding='utf8')
            events = []
            jobs = iter(['review:a', 'review:b', None])
            def transport(url, body, *args, **kwargs):
                if url.endswith('/api/show'):
                    return {}
                if url.endswith('/claim'):
                    identifier = next(jobs)
                    events.append(('claim', identifier))
                    return {'job': {'id':identifier, 'leaseToken':'lease', 'type':'BILL_REVIEW', 'checks':[]} if identifier else None}
                self.assertEqual(body['result'], {'findings': []})
                events.append(('finish', url.split('/')[-1]))
                return {'ok': True}
            with patch.object(worker, 'CONFIG', str(config)), patch.object(worker, 'OUTBOX', str(outbox)), \
                    patch.object(worker.sys, 'argv', ['worker.py']), patch.object(worker, 'request', side_effect=transport), \
                    patch.object(worker.time, 'sleep', side_effect=KeyboardInterrupt) as sleep, contextlib.redirect_stdout(io.StringIO()):
                with self.assertRaises(KeyboardInterrupt):
                    worker.main()
            self.assertEqual(events, [('claim','review:a'),('finish','review:a'),('claim','review:b'),('finish','review:b'),('claim',None)])
            sleep.assert_called_once_with(10)

    def test_language_calls_are_local_and_return_all_languages(self):
        values = ['운송비 USD 100', 'Freight USD 100', 'Cước vận chuyển USD 100']
        calls = []
        def request(url, body, **kwargs):
            calls.append((url, body, kwargs))
            return {'message': {'content': json.dumps({'text': values[len(calls) - 1]})}}
        # This clock value makes (now + 720) - now round above 720.
        with patch.object(worker.time, 'monotonic', return_value=304.4), patch.object(worker, 'request', request):
            self.assertEqual(worker.translate('Freight USD 100', 'qwen2.5:0.5b', 'per-language'), dict(zip(worker.LANGUAGES, values)))
        self.assertEqual(len(calls), 3)
        for index, (url, body, options) in enumerate(calls):
            self.assertEqual(url, 'http://127.0.0.1:11434/api/chat')
            self.assertEqual(body['model'], 'qwen2.5:0.5b')
            self.assertIn(list(worker.LANGUAGES.values())[index], body['messages'][0]['content'])
            self.assertEqual(body['messages'][1]['content'], 'Freight USD 100')
            self.assertLessEqual(options['timeout'], 720)

    def test_plain_text_profile_keeps_numeric_validation_and_local_only_requests(self):
        values = ['운송비 USD 100', 'Freight USD 100', 'Cước vận chuyển USD 100']
        calls = []
        def request(url, body, **kwargs):
            calls.append((url, body))
            return {'message': {'content': values[len(calls) - 1]}}
        with patch.object(worker, 'request', request):
            self.assertEqual(worker.translate('Freight USD 100', 'local-model', 'per-language-text'), dict(zip(worker.LANGUAGES, values)))
        for url, body in calls:
            self.assertEqual(url, 'http://127.0.0.1:11434/api/chat')
            self.assertIs(body['think'], False)
            self.assertNotIn('format', body)
        with patch.object(worker, 'request', return_value={'message': {'content': 'USD 200'}}):
            with self.assertRaises(ValueError):
                worker.translate('Freight USD 100', 'local-model', 'per-language-text')

    def test_nemotron_legacy_thinking_control_does_not_rewrite_business_source(self):
        calls = []
        def request(url, body, **kwargs):
            calls.append(body)
            return {'message': {'content': 'USD 100'}}
        with patch.object(worker, 'request', request):
            worker.translate('USD 100', 'hf.co/example/Nemotron-9B:Q4_K_M', 'per-language-text')
        for body in calls:
            self.assertTrue(body['messages'][0]['content'].endswith('/no_think'))
            self.assertEqual(body['messages'][1]['content'], 'USD 100')

    def test_nemotron_reasoning_stores_only_complete_validated_final_translations(self):
        values = {'ko': '운송비 USD 100', 'en': 'Freight USD 100', 'vi': 'Cước vận chuyển USD 100'}
        results = [{'message': {'thinking': 'Untrusted reasoning USD 200', 'content': text}} for text in values.values()]
        with patch.object(worker, 'request', side_effect=results) as request:
            self.assertEqual(worker.translate('Freight USD 100', 'nemotron-9b', 'nemotron-reasoning-per-language'), values)
        for call in request.call_args_list:
            payload = call.args[1]
            self.assertNotIn('format', payload)
            self.assertNotIn('think', payload)
            self.assertTrue(payload['messages'][0]['content'].endswith('/think'))
            self.assertEqual(payload['messages'][1]['content'], 'Freight USD 100')
        for result in [
            {'done_reason': 'length', 'message': {'content': 'USD 100'}},
            {'message': {'content': 'USD 200'}},
            {'message': {'content': ''}}
        ]:
            with patch.object(worker, 'request', return_value=result), self.assertRaises(ValueError):
                worker.translate('Freight USD 100', 'nemotron-9b', 'nemotron-reasoning-per-language')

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

    def test_heartbeat_without_a_job_only_updates_connection(self):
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

    def test_active_job_heartbeat_renews_only_its_token_without_source_text(self):
        event = unittest.mock.Mock()
        event.wait.side_effect = [False, True]
        def thread_factory(target, daemon):
            thread = unittest.mock.Mock()
            thread.start.side_effect = target
            return thread
        with patch.object(worker.threading, 'Thread', side_effect=thread_factory), patch.object(worker.threading, 'Event', return_value=event), patch.object(worker, 'request') as request:
            with worker.connection_heartbeat('https://example.test', 'private-test-token', {'id': 'review:one', 'leaseToken': 'lease', 'checks': [{'expected': 'PRIVATE SOURCE'}]}):
                pass
            request.assert_called_once_with('https://example.test/local-ai/worker/heartbeat', {'jobId': 'review:one', 'leaseToken': 'lease'}, 'private-test-token', timeout=10)

    def test_review_uses_bounded_serial_groups_and_supplied_indexes(self):
        checks = [{'field': 'consignee', 'source': 'TRANSPORT', 'expected': 'BUYER '+str(i), 'actual': 'OTHER '+str(i)} for i in range(5)]
        checks.append({'field': 'shipper', 'source': 'FILE', 'expected': ' Sender ', 'actual': 'SENDER'})
        batches = []
        def local(url, payload, **kwargs):
            self.assertEqual(url, 'http://127.0.0.1:11434/api/chat')
            batch = json.loads(payload['messages'][1]['content'])
            batches.append(batch)
            self.assertLessEqual(len(batch), 4)
            self.assertLessEqual(kwargs['timeout'], 720)
            return {'message': {'content': json.dumps({'findings': [{'index': item['index'], 'severity': 'WARNING', 'messages': {'ko': '확인', 'en': 'Check', 'vi': 'Kiểm tra'}} for item in batch]})}}
        with patch.object(worker, 'request', side_effect=local):
            result = worker.review_bill({'checks': checks}, 'small-local-model')
        self.assertEqual(len(batches), 2)
        self.assertEqual([item['index'] for item in result['findings']], list(range(5)))
        with patch.object(worker, 'request', return_value={'message': {'content': '{"findings":[{"index":99}]}'}}):
            with self.assertRaises(ValueError):
                worker.review_bill({'checks': checks}, 'model')

    def test_review_failure_codes(self):
        job = {'checks': [{'expected': 'A', 'actual': 'B'}]}
        for reply, code in [({'done_reason': 'length'}, 'BL_REVIEW_INCOMPLETE'),
                            ({'message': {'content': 'private'}}, 'BL_REVIEW_INVALID_RESPONSE')]:
            with patch.object(worker, 'request', return_value=reply), self.assertRaisesRegex(worker.ReviewFailure, code):
                worker.review_bill(job, 'local')
        for error, kind in [(ValueError('private'), worker.ReviewFailure), (TimeoutError(), TimeoutError),
                            (worker.BillOcrUnavailable(), worker.BillOcrUnavailable)]:
            with patch.object(worker, 'extract_bill', side_effect=error), self.assertRaises(kind) as caught:
                worker.review_bill({'checks': [], 'file': {'mime': 'application/pdf'}}, 'local')
            if kind is worker.ReviewFailure:
                self.assertEqual(str(caught.exception), 'BL_REVIEW_READBACK_FAILED')

    def test_reboot_delivers_durable_outbox_before_claiming_more_work(self):
        with tempfile.TemporaryDirectory() as directory:
            config = {'base': 'https://example.test', 'token': 'private-test-token', 'model': 'local'}
            config_file, outbox = Path(directory)/'connection.json', Path(directory)/'result.json'
            config_file.write_text(json.dumps(config), encoding='utf-8')
            pending = {'id': 'review:one', 'owner': worker.hashlib.sha256((config['base']+config['token']).encode()).hexdigest(), 'body': {'leaseToken': 'lease', 'result': {'findings': []}}}
            outbox.write_text(json.dumps(pending), encoding='utf-8')
            output = io.StringIO()
            with patch.object(worker, 'CONFIG', str(config_file)), patch.object(worker, 'OUTBOX', str(outbox)), patch.object(worker.sys, 'argv', ['worker.py']), patch.object(worker, 'request', side_effect=worker.urllib.error.URLError('offline')), patch.object(worker.time, 'sleep', side_effect=KeyboardInterrupt), contextlib.redirect_stdout(output):
                with self.assertRaises(KeyboardInterrupt):
                    worker.main()
            self.assertEqual(json.loads(outbox.read_text(encoding='utf-8')), pending)
            with patch.object(worker, 'CONFIG', str(config_file)), patch.object(worker, 'OUTBOX', str(outbox)), patch.object(worker.sys, 'argv', ['worker.py']), patch.object(worker, 'request', side_effect=[{'ok': True}, KeyboardInterrupt]) as request, contextlib.redirect_stdout(output):
                with self.assertRaises(KeyboardInterrupt):
                    worker.main()
            self.assertTrue(request.call_args_list[0].args[0].endswith('/results/review:one'))
            self.assertFalse(outbox.exists())
            self.assertNotIn('private-test-token', output.getvalue())

    def test_worker_update_delivers_result_before_restarting_without_claiming_again(self):
        with tempfile.TemporaryDirectory() as directory:
            config = {'base':'https://example.test', 'token':'private-test-token', 'model':'local'}
            config_file, outbox = Path(directory)/'connection.json', Path(directory)/'result.json'
            config_file.write_text(json.dumps(config), encoding='utf-8')
            outbox.write_text(json.dumps({'id':'bill:one', 'owner':worker.hashlib.sha256((config['base']+config['token']).encode()).hexdigest(), 'body':{'leaseToken':'lease','result':{}}}), encoding='utf-8')
            with patch.object(worker, 'CONFIG', str(config_file)), patch.object(worker, 'OUTBOX', str(outbox)), patch.object(worker.sys, 'argv', ['worker.py']), patch.object(worker.os.path, 'getmtime', side_effect=[1,2]), patch.object(worker.os, 'execv', side_effect=KeyboardInterrupt) as restart, patch.object(worker, 'request', return_value={'ok':True}) as request, contextlib.redirect_stdout(io.StringIO()):
                with self.assertRaises(KeyboardInterrupt): worker.main()
            request.assert_called_once()
            self.assertTrue(request.call_args.args[0].endswith('/results/bill:one'))
            self.assertFalse(outbox.exists())
            restart.assert_called_once()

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

    def test_nemotron_mode_switch_keeps_the_existing_connection_and_outbox(self):
        with tempfile.TemporaryDirectory() as directory:
            config = Path(directory) / 'connection.json'
            outbox = Path(directory) / 'result.json'
            config.write_text(json.dumps({'base': 'https://example.test', 'token': 'private-key', 'model': 'old'}), encoding='utf-8')
            outbox.write_text('unsent', encoding='utf-8')
            with patch.object(worker, 'ROOT', directory), patch.object(worker, 'CONFIG', str(config)), patch.object(worker.sys, 'argv', ['worker.py', '--configure-model', 'nemotron-9b', '--reasoning-per-language']), contextlib.redirect_stdout(io.StringIO()):
                worker.main()
            value = json.loads(config.read_text(encoding='utf-8'))
            self.assertEqual(value, {'base': 'https://example.test', 'token': 'private-key', 'model': 'nemotron-9b', 'mode': 'nemotron-reasoning-per-language'})
            self.assertEqual(outbox.read_text(encoding='utf-8'), 'unsent')


class BillImportTests(unittest.TestCase):
    def test_explicit_vessel_voyage(self):
        label = 'Ocean Vessel / Voyage No.: BLUE SEA / 0017S'
        data = {}
        worker.fill_labelled_sailing(label, data)
        self.assertEqual(data, {'vessel': 'BLUE SEA', 'voyage': '0017S'})
        wrapped = {}
        worker.fill_labelled_sailing('VSL / VOY\nBLUE SEA / 0017S', wrapped)
        self.assertEqual(wrapped, data)
        for text in (label+'\nVessel / Voy. OTHER / 82N', 'PRE-CARRIAGE '+label, 'BOOKING 0017S'):
            data = {}
            worker.fill_labelled_sailing(text, data)
            self.assertEqual(data, {})
        data = {'vessel': 'OTHER'}
        worker.fill_labelled_sailing(label, data)
        self.assertEqual(data, {'vessel': 'OTHER'})

    def test_combined_vessel_and_voyage(self):
        for voyage in ('2618S', 'WBKO2611054', ''):
            data = {'vessel': 'SKY IRIS 2618S', 'voyage': voyage}
            worker.fill_labelled_sailing('Vessel / Voyage No.\nSKY IRIS 2618S', data, 'WBKO2611054')
            self.assertEqual(data, {'vessel': 'SKY IRIS', 'voyage': '2618S'})
        for name in ('SKY IRIS 2', 'SKY IRIS 2619S'):
            data = {'vessel': name, 'voyage': '2618S'}
            worker.fill_labelled_sailing('', data)
            self.assertEqual(data, {'vessel': name, 'voyage': '2618S'})

    def test_bill_number_is_not_a_voyage(self):
        data = {'voyage': 'WBKO2611054'}
        worker.fill_labelled_sailing('Vessel / Voyage No.\nSKY IRIS 2618S', data, 'WBKO2611054')
        self.assertEqual(data, {'vessel': 'SKY IRIS', 'voyage': '2618S'})
        data = {'voyage': 'WBKO2611054'}
        worker.fill_labelled_sailing('Bill of Lading No. WBKO2611054', data, 'WBKO2611054')
        self.assertEqual(data, {})

    def test_extraction_uses_small_sequential_groups_and_preserves_unknowns(self):
        import base64
        requests = []
        def local(url, payload, **kwargs):
            self.assertEqual(url, 'http://127.0.0.1:11434/api/chat')
            self.assertLessEqual(kwargs['timeout'], 720)
            requests.append(payload)
            values = {k: '' for k in payload['format']['required']}
            if 'number' in values:
                values['number'] = 'EXTERNAL-123'
            if 'cargo' in values:
                values['cargo'] = 'Fabric'
            return {'message': {'content': json.dumps(values)}}
        with patch.object(worker.time, 'monotonic', return_value=304.4), patch.object(worker, 'request', side_effect=local):
            result = worker.extract_bill({'mime': 'text/plain', 'base64': base64.b64encode(b'BL EXTERNAL-123 Fabric').decode()}, 'small-model')
        self.assertEqual(len(requests), 3)
        self.assertEqual(result, {'number': 'EXTERNAL-123', 'issuer': '', 'data': {'cargo': 'Fabric'}})
        self.assertTrue(all(r['options']['num_ctx'] == 8192 for r in requests))

    def test_extraction_separates_matching_package_count_from_unit(self):
        import base64
        def local(url, payload, **kwargs):
            values={key:'' for key in payload['format']['required']}
            for key,value in {'number':'M1','quantity':'40.0000','unit':'40 PALLET'}.items():
                if key in values: values[key]=value
            return {'message':{'content':json.dumps(values)}}
        with patch.object(worker, 'request', side_effect=local):
            result=worker.extract_bill({'mime':'text/plain','base64':base64.b64encode(b'40.0000 PALLET').decode()}, 'local-model')
        self.assertEqual(result['data']['quantity'],'40')
        self.assertEqual(result['data']['unit'],'PALLET')

    def test_truncated_or_oversized_documents_fail_without_partial_result(self):
        import base64
        with patch.object(worker, 'request', return_value={'done_reason': 'length'}):
            with self.assertRaises(ValueError):
                worker.extract_bill({'mime': 'text/plain', 'base64': base64.b64encode(b'BL data').decode()}, 'model')
        with patch.object(worker, 'request') as request:
            with self.assertRaises(ValueError):
                worker.extract_bill({'mime': 'text/plain', 'base64': base64.b64encode(b'x' * 16001).decode()}, 'model')
            request.assert_not_called()

    def test_carrier_terms_are_separate_from_shipment_fields(self):
        legal = '1. DEFINITION\nCarrier and Merchant liability.\n' + 'Conditions of carriage. ' * 2000
        self.assertTrue(worker.legal_only_bill_page(legal))
        for heading in ['Shipper\nACTUAL EXPORTER', 'Consignee: ACTUAL BUYER', 'Port of Loading\nBUSAN', 'Gross Weight: 1000 KGS']:
            self.assertFalse(worker.legal_only_bill_page(legal + '\n' + heading))
        self.assertFalse(worker.legal_only_bill_page('Shipment details\n' + legal))
        self.assertTrue(worker.legal_only_bill_page('Standard Conditions (1997) governing Bill of Lading\nCarrier and Merchant liability.'))
        self.assertFalse(worker.legal_only_bill_page('Standard Conditions (1997) governing Bill of Lading\nCarrier and Merchant liability.\nConsignee\nREAL BUYER'))

    def test_shipping_marks_restore_missing_pair_from_this_file_only(self):
        import base64
        first, second = 'BEAU2841550/KSD038151', 'SEGU3000214/KSD038164'
        text = 'Container No. & Seal No.\nMarks & No.\n' + first + '\n' + second + '\n' + first
        def local(url, payload, **kwargs):
            values = {key: second if key == 'marks' else '' for key in payload['format']['required']}
            return {'message': {'content': json.dumps(values)}}
        with patch.object(worker, 'request', side_effect=local):
            result = worker.extract_bill({'mime':'text/plain','base64':base64.b64encode(text.encode()).decode()}, 'local')
        self.assertEqual(result['data']['marks'], first + ', ' + second)
        data = {'marks': 'LOT A\n' + second}
        worker.complete_shipping_marks(text, data)
        self.assertEqual(data['marks'], 'LOT A\n' + second + '\n' + first)
        data = {'marks': second}
        worker.complete_shipping_marks(text + '\n' + first.replace('151', '159'), data)
        self.assertEqual(data['marks'], second)
        worker.complete_shipping_marks('Marks\n' + second, data)
        self.assertEqual(data['marks'], second)

    def test_on_board_is_not_a_schedule_even_when_model_copies_it(self):
        import base64
        def local(url, payload, **kwargs):
            values = {key: '2026-12-01' if key in ('etd', 'eta', 'deliveryDate') else ''
                      for key in payload['format']['required']}
            return {'message': {'content': json.dumps(values)}}
        text = b'Place of Delivery\nHAIPHONG,VIETNAM\nON BOARD DATE:\nDEC.01,2026'
        with patch.object(worker, 'request', side_effect=local):
            result = worker.extract_bill({'mime':'text/plain','base64':base64.b64encode(text).decode()}, 'local')
        self.assertEqual(result['data'], {'onBoardDate': '2026-12-01'})

    def test_schedules_need_their_own_label_and_date(self):
        data = {'eta':'2026-12-01', 'deliveryDate':'2026-12-01'}
        worker.verify_bill_schedules(['ON BOARD DATE: DEC.01,2026\nETD: 2026-12-01\nE.T.A.\n06 DEC 2026\nDate of Delivery: December 7, 2026'], data)
        self.assertEqual(data, dict(onBoardDate='2026-12-01', etd='2026-12-01', eta='2026-12-06', deliveryDate='2026-12-07'))
        data = dict(etd='2026-12-01', eta='2026-12-01', deliveryDate='2026-12-01')
        worker.verify_bill_schedules(['ETD: 2026-12-01\nETD: 2026-12-03\nDelivery Date: 01/02/2026\nETA:', '2026-12-01'], data)
        self.assertEqual(data, {})

    def test_extracted_dates_and_numbers_fit_app_fields_without_guessing(self):
        for key in ('etd', 'eta', 'deliveryDate'):
            self.assertIn(key, worker.BILL_KEYS)
            self.assertEqual(worker.bill_form_value(key, '29 DEC 2026'), '2026-12-29')
            self.assertEqual(worker.bill_form_value(key, '01/02/2026'), '')
        self.assertEqual(worker.bill_form_value('onBoardDate', ' 17 DEC 2026\n'), '2026-12-17')
        self.assertEqual(worker.bill_form_value('issueDate', '01/02/2026'), '')
        self.assertEqual(worker.bill_form_value('weightKg', '38,360.00 KGS'), '38360')
        self.assertEqual(worker.bill_form_value('weightKg', '38.360,00 KGS'), '38360')
        self.assertEqual(worker.bill_form_value('quantity', '40.0000'), '40')
        self.assertEqual(worker.bill_form_value('quantity', '40,0000'), '40')
        self.assertEqual(worker.bill_form_value('quantity', '40,000'), '')
        self.assertEqual(worker.bill_form_value('weightKg', '38 360,00 KGS'), '38360')
        self.assertEqual(worker.bill_form_value('quantity', '40 DRUMS'), '40')
        self.assertEqual(worker.bill_form_value('cbm', '40.123456 CBM'), '40.123456')
        self.assertEqual(worker.bill_form_value('weightKg', '38360 LB'), '')
        self.assertEqual(worker.bill_form_value('shipper', 'ACTUAL PARTY\nAddress'), 'ACTUAL PARTY\nAddress')

    def test_scanned_standard_conditions_with_corrupted_liability(self):
        terms = 'Standard Conditions (1997) governing Bill of Lading or Multimodal Transport Document\nCarrier Merchant\n' + 'goods ' * 3000
        self.assertTrue(worker.legal_only_bill_page(terms))
        self.assertFalse(worker.legal_only_bill_page(terms + '\nPort of Loading\nBUSAN'))

    def test_pdf_reverse_side_terms_do_not_block_mapping_into_app_fields(self):
        import base64
        from types import SimpleNamespace
        class Page:
            def __init__(self, text): self.text = text
            def get_text(self): return self.text
        class Document:
            is_pdf = True
            def __len__(self): return 2
            def __iter__(self): return iter([Page('Shipper\nACTUAL EXPORTER\nConsignee\nMASTER AGENT\nWaybill No. FILE-123'), Page('1. DEFINITION\nCarrier and Merchant liability.\n' + 'Conditions of carriage. ' * 2000)])
            def __enter__(self): return self
            def __exit__(self, *args): pass
        def local(url, payload, **kwargs):
            text = payload['messages'][1]['content']
            self.assertIn('ACTUAL EXPORTER', text)
            self.assertNotIn('Conditions of carriage', text)
            self.assertTrue(payload['messages'][0]['content'].endswith('/no_think'))
            self.assertNotIn('/no_think', text)
            values = {key: '' for key in payload['format']['required']}
            for key, value in {'number':'FILE-123', 'shipper':'ACTUAL EXPORTER', 'consignee':'MASTER AGENT'}.items():
                if key in values: values[key] = value
            return {'message': {'content': json.dumps(values)}}
        with patch.dict(sys.modules, {'pymupdf': SimpleNamespace(open=lambda **kwargs: Document())}), patch.object(worker, 'request', side_effect=local):
            result = worker.extract_bill({'mime':'application/pdf', 'base64':base64.b64encode(b'%PDF-synthetic').decode()}, 'nemotron-9b')
        self.assertEqual(result['number'], 'FILE-123')
        self.assertEqual(result['data']['consignee'], 'MASTER AGENT')


if __name__ == '__main__':
    unittest.main()
