from django.contrib import admin

from .models import Asset, Assignment, Employee


@admin.register(Employee)
class EmployeeAdmin(admin.ModelAdmin):
    list_display = ['employee_number', 'name', 'title', 'department', 'office']
    list_filter = ['office', 'department']
    search_fields = ['name', 'employee_number']


@admin.register(Asset)
class AssetAdmin(admin.ModelAdmin):
    list_display = ['tag', 'manufacturer', 'model', 'device_type', 'employee', 'warranty_expiry']
    list_filter = ['manufacturer', 'device_type', 'employee__office']
    search_fields = ['tag', 'model', 'employee__name']


@admin.register(Assignment)
class AssignmentAdmin(admin.ModelAdmin):
    list_display = ['asset', 'employee', 'assigned_date', 'returned_date']
    list_filter = ['assigned_date', 'returned_date', 'employee__office']
    search_fields = ['asset__tag', 'employee__name']
