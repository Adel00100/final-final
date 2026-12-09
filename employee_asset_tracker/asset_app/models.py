from django.conf import settings
from django.db import models


class Employee(models.Model):
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True,
        related_name='employee_profile',
    )
    employee_number = models.CharField(max_length=20, unique=True, blank=True)
    name = models.CharField(max_length=100)
    title = models.CharField(max_length=100)
    department = models.CharField(max_length=100)
    office = models.CharField(max_length=100)

    class Meta:
        ordering = ['name']

    def save(self, *args, **kwargs):
        # leave the employee number empty in the admin and it is made for you: EMP-001, EMP-002 ...
        if not self.employee_number:
            numbers = [
                int(n[4:]) for n in Employee.objects.values_list('employee_number', flat=True)
                if n.startswith('EMP-') and n[4:].isdigit()
            ]
            self.employee_number = f'EMP-{max(numbers, default=0) + 1:03d}'
        super().save(*args, **kwargs)

    @property
    def initials(self):
        """'Adel Ahmed' -> 'AA' (shown in the round avatar)."""
        return ''.join(part[0] for part in self.name.split())[:2].upper()

    def __str__(self):
        return self.name


class Asset(models.Model):
    MANUFACTURER_CHOICES = [
        (name, name) for name in ['Apple', 'Dell', 'HP', 'Lenovo', 'Logitech', 'Samsung', 'Microsoft', 'Other']
    ]
    DEVICE_TYPE_CHOICES = [
        (name, name) for name in ['Laptop', 'Phone', 'Tablet', 'Monitor', 'Keyboard', 'Mouse', 'Accessory']
    ]

    tag = models.CharField(max_length=20, unique=True, blank=True, help_text='Leave empty - it is generated (AST-1036 ...)')
    manufacturer = models.CharField(max_length=50, choices=MANUFACTURER_CHOICES)
    model = models.CharField(max_length=100)
    device_type = models.CharField(max_length=30, choices=DEVICE_TYPE_CHOICES)
    purchase_date = models.DateField()
    warranty_expiry = models.DateField()
    # empty employee = the asset is "In storage"
    employee = models.ForeignKey(
        Employee, on_delete=models.SET_NULL, null=True, blank=True, related_name='assets'
    )
    assigned_date = models.DateField(null=True, blank=True)

    class Meta:
        ordering = ['tag']

    def save(self, *args, **kwargs):
        if not self.tag:
            numbers = [
                int(t[4:]) for t in Asset.objects.values_list('tag', flat=True)
                if t.startswith('AST-') and t[4:].isdigit()
            ]
            self.tag = f'AST-{max(numbers, default=1023) + 1:04d}'
        super().save(*args, **kwargs)

    @property
    def is_assigned(self):
        return self.employee_id is not None

    def __str__(self):
        return f'{self.tag} - {self.manufacturer} {self.model}'


class Assignment(models.Model):
    asset = models.ForeignKey(Asset, on_delete=models.CASCADE, related_name='assignment_history')
    employee = models.ForeignKey(Employee, on_delete=models.PROTECT, related_name='asset_assignments')
    assigned_date = models.DateField()
    expected_return_date = models.DateField(null=True, blank=True)
    returned_date = models.DateField(null=True, blank=True)

    class Meta:
        ordering = ['-assigned_date', '-pk']

    def __str__(self):
        return f'{self.asset.tag} assigned to {self.employee.name} on {self.assigned_date}'
