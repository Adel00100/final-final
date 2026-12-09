from datetime import date
import secrets

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand

from asset_app.models import Asset, Assignment, Employee

EMPLOYEES = [
    ('EMP-001', 'Adel Ahmed', 'Software Engineer', 'Engineering', 'London'),
    ('EMP-002', 'Sara Mohamed', 'Marketing Manager', 'Marketing', 'New York'),
    ('EMP-003', 'Omar Ali', 'Operations Lead', 'Operations', 'Chicago'),
    ('EMP-004', 'Layla Ibrahim', 'Financial Analyst', 'Finance', 'London'),
    ('EMP-005', 'Khalid Nasser', 'IT Support Specialist', 'IT', 'Dubai'),
    ('EMP-006', 'Maya Chen', 'Product Designer', 'Design', 'Chicago'),
]

# tag, manufacturer, model, type, purchase date, warranty expiry, owner (employee number or None), assigned date
ASSETS = [
    ('AST-1024', 'Dell', 'Latitude 5420', 'Laptop', date(2025, 4, 12), date(2028, 4, 12), 'EMP-001', date(2025, 4, 14)),
    ('AST-1025', 'Apple', 'iPhone 15', 'Phone', date(2025, 6, 5), date(2026, 12, 5), 'EMP-002', date(2025, 6, 7)),
    ('AST-1026', 'HP', 'E27 G5 Monitor', 'Monitor', date(2025, 8, 19), date(2028, 8, 19), 'EMP-003', date(2025, 8, 20)),
    ('AST-1027', 'Apple', 'MacBook Pro 14', 'Laptop', date(2025, 1, 10), date(2028, 1, 10), 'EMP-004', date(2025, 1, 12)),
    ('AST-1028', 'Logitech', 'MX Keys', 'Keyboard', date(2025, 9, 2), date(2026, 10, 24), 'EMP-005', date(2025, 9, 3)),
    ('AST-1029', 'Dell', 'XPS 13', 'Laptop', date(2024, 11, 16), date(2027, 11, 16), 'EMP-006', date(2024, 11, 18)),
    ('AST-1030', 'Samsung', 'Galaxy S24', 'Phone', date(2025, 2, 22), date(2027, 2, 22), 'EMP-002', date(2025, 2, 24)),
    ('AST-1031', 'HP', 'EliteBook 840 G10', 'Laptop', date(2024, 10, 3), date(2027, 10, 3), 'EMP-001', date(2024, 10, 5)),
    ('AST-1032', 'Apple', 'iPad Air', 'Tablet', date(2025, 3, 14), date(2027, 3, 14), 'EMP-004', date(2025, 3, 16)),
    ('AST-1033', 'Dell', 'WD22 Docking Station', 'Accessory', date(2026, 1, 20), date(2029, 1, 20), None, None),
    ('AST-1034', 'Lenovo', 'ThinkPad E14', 'Laptop', date(2026, 2, 1), date(2029, 2, 1), None, None),
    ('AST-1035', 'Samsung', 'ViewFinity S6 27', 'Monitor', date(2025, 10, 10), date(2028, 10, 10), None, None),
]


class Command(BaseCommand):
    help = 'Adds the sample employees, assets and a demo login (safe to run more than once).'

    def handle(self, *args, **options):
        people = {}
        for number, name, title, department, office in EMPLOYEES:
            people[number], _ = Employee.objects.get_or_create(
                employee_number=number,
                defaults={'name': name, 'title': title, 'department': department, 'office': office},
            )

        new_assets = 0
        for tag, maker, model, kind, bought, warranty, owner, assigned in ASSETS:
            asset, created = Asset.objects.get_or_create(
                tag=tag,
                defaults={
                    'manufacturer': maker, 'model': model, 'device_type': kind,
                    'purchase_date': bought, 'warranty_expiry': warranty,
                    'employee': people[owner] if owner else None, 'assigned_date': assigned,
                },
            )
            new_assets += created
            if owner and assigned:
                Assignment.objects.get_or_create(asset=asset, employee=people[owner], assigned_date=assigned)

        # The milestone directory is expected to demonstrate 70 database-backed rows.
        makers = ['Dell', 'Apple', 'HP', 'Lenovo', 'Logitech', 'Samsung', 'Microsoft']
        kinds = ['Laptop', 'Phone', 'Tablet', 'Monitor', 'Keyboard', 'Mouse', 'Accessory']
        offices = list(people.values())
        for offset in range(58):
            number = 1036 + offset
            owner = offices[offset % len(offices)] if offset % 4 else None
            bought = date(2025 + (offset % 2), (offset % 12) + 1, (offset % 27) + 1)
            asset, created = Asset.objects.get_or_create(
                tag=f'AST-{number}',
                defaults={
                    'manufacturer': makers[offset % len(makers)],
                    'model': f'{kinds[offset % len(kinds)]} Model {offset + 1:02d}',
                    'device_type': kinds[offset % len(kinds)],
                    'purchase_date': bought,
                    'warranty_expiry': date(bought.year + 3, bought.month, bought.day),
                    'employee': owner,
                    'assigned_date': bought if owner else None,
                },
            )
            new_assets += created
            if owner:
                Assignment.objects.get_or_create(asset=asset, employee=owner, assigned_date=bought)

        User = get_user_model()
        if not User.objects.filter(username='adel').exists():
            initial_password = secrets.token_urlsafe(24)
            User.objects.create_superuser('adel', 'adel@corpgear.com', initial_password, first_name='Adel (Super Admin)')
            self.stdout.write(f'Created Super Admin login -> email: adel@corpgear.com   initial password: {initial_password} (save it now)')

        self.stdout.write(self.style.SUCCESS(f'Done! {len(EMPLOYEES)} employees checked, {Asset.objects.count()} assets available ({new_assets} added), {Assignment.objects.count()} assignment records.'))
