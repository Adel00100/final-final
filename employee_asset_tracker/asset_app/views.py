from datetime import date

from django.contrib.auth.decorators import login_required
from django.http import HttpResponseForbidden
from django.shortcuts import get_object_or_404, redirect, render
from django.contrib import messages
from django.db import transaction
from django.views.decorators.http import require_http_methods

from .models import Asset, Assignment, Employee
from .roles import ADMIN, HR, SUPER_ADMIN, has_role


def _can_manage(user):
    return has_role(user, ADMIN, SUPER_ADMIN)


@login_required
def asset_directory(request):
    if not has_role(request.user, ADMIN, SUPER_ADMIN, HR):
        return HttpResponseForbidden('This page is for HR and admins.')
    assets = Asset.objects.select_related('employee').all()
    manufacturer = request.GET.get('manufacturer', '').strip()
    office = request.GET.get('office', '').strip()
    if manufacturer:
        assets = assets.filter(manufacturer=manufacturer)
    if office:
        assets = assets.filter(employee__office=office)
    return render(request, 'asset_app/asset_directory.html', {
        'assets': assets,
        'manufacturers': Asset.objects.order_by('manufacturer').values_list('manufacturer', flat=True).distinct(),
        'offices': Employee.objects.order_by('office').values_list('office', flat=True).distinct(),
        'selected_manufacturer': manufacturer,
        'selected_office': office,
    })


@login_required
@require_http_methods(['GET', 'POST'])
def asset_detail(request, pk):
    if not has_role(request.user, ADMIN, SUPER_ADMIN, HR):
        return HttpResponseForbidden('This page is for HR and admins.')
    asset = get_object_or_404(Asset.objects.select_related('employee'), pk=pk)
    if request.method == 'POST':
        if not _can_manage(request.user):
            return HttpResponseForbidden('Only asset managers can change assignments.')
        employee_id = request.POST.get('employee', '').strip()
        assigned_date = request.POST.get('assigned_date', '').strip()
        if employee_id:
            employee = get_object_or_404(Employee, pk=employee_id)
            try:
                assignment_day = date.fromisoformat(assigned_date)
            except ValueError:
                messages.error(request, 'Enter a valid assignment date.')
                return redirect('asset_detail', pk=pk)
            with transaction.atomic():
                Assignment.objects.filter(asset=asset, returned_date__isnull=True).update(returned_date=date.today())
                Assignment.objects.create(asset=asset, employee=employee, assigned_date=assignment_day)
                asset.employee = employee
                asset.assigned_date = assignment_day
                asset.save(update_fields=['employee', 'assigned_date'])
        else:
            with transaction.atomic():
                Assignment.objects.filter(asset=asset, returned_date__isnull=True).update(returned_date=date.today())
                asset.employee = None
                asset.assigned_date = None
                asset.save(update_fields=['employee', 'assigned_date'])
        messages.success(request, 'Asset assignment saved.')
        return redirect('asset_detail', pk=pk)
    return render(request, 'asset_app/asset_detail.html', {
        'asset': asset, 'employees': Employee.objects.all(), 'today': date.today().isoformat(),
        'assignment_history': asset.assignment_history.select_related('employee').all(),
    })

