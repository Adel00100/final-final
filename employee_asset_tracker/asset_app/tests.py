import json
from datetime import date

from django.contrib.auth import get_user_model
from django.test import Client, TestCase
from django.urls import reverse

from .models import Asset, Assignment, Employee


class JavaScriptAppTests(TestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(username='tester', password='SafeTestPass123!')
        self.employee = Employee.objects.create(
            employee_number='EMP-901', name='Test Employee', title='Engineer',
            department='Engineering', office='London',
        )
        self.asset = Asset.objects.create(
            tag='AST-9901', manufacturer='Dell', model='Latitude Test', device_type='Laptop',
            purchase_date=date(2025, 1, 1), warranty_expiry=date(2028, 1, 1),
        )
        self.client = Client()
        self.client.force_login(self.user)

    def test_home_serves_javascript_app(self):
        response = self.client.get('/')
        self.assertEqual(response.status_code, 200)
        self.assertIn('/static/js/tracker.js', b''.join(response.streaming_content).decode())

    def test_template_directory_and_asset_detail_render_database_records(self):
        directory = self.client.get(reverse('asset_directory'))
        self.assertEqual(directory.status_code, 200)
        self.assertContains(directory, self.asset.tag)
        detail = self.client.get(reverse('asset_detail', args=[self.asset.pk]))
        self.assertEqual(detail.status_code, 200)
        self.assertContains(detail, self.asset.model)

    def test_unauthenticated_api_returns_json_401(self):
        response = Client().get('/api/assets/')
        self.assertEqual(response.status_code, 401)
        self.assertJSONEqual(response.content, {'error': 'Sign in is required.'})

    def test_dashboard_and_asset_data(self):
        dashboard = self.client.get('/api/dashboard/')
        self.assertEqual(dashboard.status_code, 200)
        self.assertEqual(len(dashboard.json()['assets']), 1)
        rows = self.client.get('/api/assets/?manufacturer=Dell&status=storage')
        self.assertEqual(rows.status_code, 200)
        self.assertEqual([row['id'] for row in rows.json()['assets']], [self.asset.pk])

    def test_create_asset_and_assign_then_return_to_storage(self):
        created = self.client.post('/api/assets/create/', data=json.dumps({
            'manufacturer': 'Apple', 'model': 'MacBook Test', 'device_type': 'Laptop',
            'purchase_date': '2025-02-01', 'warranty_expiry': '2028-02-01',
            'employee': '', 'assigned_date': '',
        }), content_type='application/json')
        self.assertEqual(created.status_code, 201)
        new_id = created.json()['asset']['id']
        assigned = self.client.post(f'/api/assets/{new_id}/assignment/', data=json.dumps({
            'employee': self.employee.pk, 'assigned_date': '2025-02-02',
        }), content_type='application/json')
        self.assertEqual(assigned.status_code, 200)
        self.assertEqual(assigned.json()['asset']['employee'], self.employee.pk)
        self.assertTrue(Assignment.objects.filter(asset_id=new_id, employee=self.employee, returned_date__isnull=True).exists())
        returned = self.client.post(f'/api/assets/{new_id}/assignment/', data=json.dumps({
            'employee': None, 'assigned_date': '',
        }), content_type='application/json')
        self.assertEqual(returned.status_code, 200)
        self.assertIsNone(returned.json()['asset']['employee'])
        self.assertIsNotNone(Assignment.objects.get(asset_id=new_id, employee=self.employee).returned_date)

    def test_login_and_csrf_protect_writes(self):
        client = Client(enforce_csrf_checks=True)
        csrf = client.get('/api/session/').json()['csrfToken']
        response = client.post('/api/login/', data=json.dumps({
            'username': 'tester', 'password': 'SafeTestPass123!',
        }), content_type='application/json', HTTP_X_CSRFTOKEN=csrf)
        self.assertEqual(response.status_code, 200)
        blocked = Client(enforce_csrf_checks=True)
        blocked.force_login(self.user)
        rejected = blocked.post('/api/assets/1/assignment/', data='{}', content_type='application/json')
        self.assertEqual(rejected.status_code, 403)
