import json
from functools import wraps
from datetime import date

from django.contrib.auth import authenticate, get_user_model, login, logout, update_session_auth_hash
from django.contrib.auth.models import Group
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.core.validators import validate_email
from django.http import JsonResponse
from django.db import transaction
from django.middleware.csrf import get_token
from django.utils import timezone
from django.views.decorators.csrf import ensure_csrf_cookie
from django.views.decorators.http import require_GET, require_POST

from .models import Asset, Assignment, Employee
from .roles import ADMIN, EMPLOYEE, HR, ROLES, SUPER_ADMIN, has_role, user_role


def _body(request):
    try:
        return json.loads(request.body or b"{}")
    except (json.JSONDecodeError, UnicodeDecodeError):
        return None


def _error(message, status=400):
    return JsonResponse({'error': message}, status=status)


def _employee_profile(user):
    try:
        return user.employee_profile
    except Employee.DoesNotExist:
        return None


def api_authenticated(view):
    @wraps(view)
    def wrapped(request, *args, **kwargs):
        if not request.user.is_authenticated:
            return _error('Sign in is required.', 401)
        return view(request, *args, **kwargs)
    return wrapped


def role_required(*roles):
    def decorate(view):
        @wraps(view)
        def wrapped(request, *args, **kwargs):
            if not request.user.is_authenticated:
                return _error('Sign in is required.', 401)
            if not has_role(request.user, *roles):
                return _error('You do not have permission to do that.', 403)
            return view(request, *args, **kwargs)
        return wrapped
    return decorate


def _asset_json(asset):
    active_assignment = asset.assignment_history.filter(employee_id=asset.employee_id, returned_date__isnull=True).order_by('-assigned_date', '-pk').first() if asset.employee_id else None
    expected_return_date = active_assignment.expected_return_date if active_assignment else None
    returning = bool(asset.employee_id and expected_return_date and expected_return_date <= timezone.localdate())
    return {
        'id': asset.pk, 'tag': asset.tag, 'manufacturer': asset.manufacturer,
        'model': asset.model, 'device_type': asset.device_type,
        'purchase_date': asset.purchase_date.isoformat(),
        'warranty_expiry': asset.warranty_expiry.isoformat(),
        'assigned_date': asset.assigned_date.isoformat() if asset.assigned_date else None,
        'employee': asset.employee_id,
        'employee_name': asset.employee.name if asset.employee else None,
        'office': asset.employee.office if asset.employee else None,
        'expected_return_date': expected_return_date.isoformat() if expected_return_date else None,
        'return_status': 'returning' if returning else 'assigned' if asset.employee_id else 'storage',
    }


def _employee_json(employee):
    return {
        'id': employee.pk, 'employee_number': employee.employee_number,
        'name': employee.name, 'title': employee.title,
        'department': employee.department, 'office': employee.office,
        'assets': [_asset_json(asset) for asset in employee.assets.select_related('employee')],
    }


@ensure_csrf_cookie
@require_GET
def session(request):
    profile = _employee_profile(request.user) if request.user.is_authenticated else None
    return JsonResponse({
        'authenticated': request.user.is_authenticated,
        'name': (request.user.first_name or request.user.get_username()) if request.user.is_authenticated else None,
        'email': request.user.email if request.user.is_authenticated else None,
        'role': user_role(request.user),
        'employee_id': profile.pk if profile else None,
        'csrfToken': get_token(request),
    })


@require_POST
def sign_in(request):
    data = _body(request)
    if data is None:
        return _error('Send valid JSON.')
    identifier = str(data.get('username', '')).strip()
    password = str(data.get('password', ''))
    username = identifier
    if '@' in identifier:
        user = get_user_model().objects.filter(email__iexact=identifier).first()
        if user:
            username = user.get_username()
    user = authenticate(request, username=username, password=password)
    if user is None:
        return _error('Email or password is incorrect.', 401)
    login(request, user)
    return JsonResponse({'authenticated': True, 'name': user.first_name or user.get_username(), 'role': user_role(user)})


@api_authenticated
@require_POST
def sign_out(request):
    logout(request)
    return JsonResponse({'authenticated': False})


@api_authenticated
@require_POST
def change_password(request):
    data = _body(request)
    if data is None:
        return _error('Send valid JSON.')
    current_password = str(data.get('current_password', ''))
    new_password = str(data.get('new_password', ''))
    confirm_password = str(data.get('confirm_password', ''))
    if not request.user.check_password(current_password):
        return _error('Your current password is incorrect.')
    if new_password != confirm_password:
        return _error('The new passwords do not match.')
    try:
        validate_password(new_password, user=request.user)
    except ValidationError as error:
        return _error(' '.join(error.messages))
    request.user.set_password(new_password)
    request.user.save(update_fields=['password'])
    update_session_auth_hash(request, request.user)
    return JsonResponse({'changed': True, 'message': 'Your password has been updated.'})


@role_required(ADMIN, SUPER_ADMIN, HR, EMPLOYEE)
@require_GET
def dashboard(request):
    role = user_role(request.user)
    if role == EMPLOYEE:
        profile = _employee_profile(request.user)
        if profile is None:
            return JsonResponse({'role': role, 'employee': None, 'assets': []})
        owned_assets = profile.assets.select_related('employee').all()
        return JsonResponse({
            'role': role,
            'employee': {
                'id': profile.pk, 'employee_number': profile.employee_number,
                'name': profile.name, 'title': profile.title,
                'department': profile.department, 'office': profile.office,
            },
            'assets': [_asset_json(asset) for asset in owned_assets],
        })
    return JsonResponse({
        'role': role,
        'employee_total': Employee.objects.count(),
        'assets': [_asset_json(a) for a in Asset.objects.select_related('employee')],
    })


@role_required(ADMIN, SUPER_ADMIN, HR)
@require_GET
def assets(request):
    rows = [_asset_json(a) for a in Asset.objects.select_related('employee')]
    return JsonResponse({'assets': rows})


@role_required(ADMIN, SUPER_ADMIN, HR)
@require_GET
def employees(request):
    return JsonResponse({'employees': [_employee_json(e) for e in Employee.objects.all()]})


@role_required(ADMIN, SUPER_ADMIN, HR)
@require_GET
def employee_detail(request, pk):
    employee = Employee.objects.filter(pk=pk).first()
    if employee is None:
        return _error('Employee not found.', 404)
    return JsonResponse({'employee': _employee_json(employee)})


@role_required(ADMIN, SUPER_ADMIN)
@require_POST
def create_asset(request):
    data = _body(request)
    if data is None:
        return _error('Send valid JSON.')
    required = ('manufacturer', 'model', 'device_type', 'purchase_date', 'warranty_expiry')
    if any(not str(data.get(field, '')).strip() for field in required):
        return _error('Complete all required asset fields.')
    try:
        purchase = date.fromisoformat(data['purchase_date'])
        warranty = date.fromisoformat(data['warranty_expiry'])
        employee_id = data.get('employee')
        employee = Employee.objects.filter(pk=employee_id).first() if employee_id else None
        if employee_id and employee is None:
            return _error('Choose a valid employee.')
        if warranty < purchase:
            return _error('Warranty expiry must be on or after the purchase date.')
        if data['manufacturer'] not in dict(Asset.MANUFACTURER_CHOICES) or data['device_type'] not in dict(Asset.DEVICE_TYPE_CHOICES):
            return _error('Choose a valid manufacturer and device type.')
        assigned_day = date.fromisoformat(data['assigned_date']) if employee and data.get('assigned_date') else None
        return_day = date.fromisoformat(data['expected_return_date']) if employee and data.get('expected_return_date') else None
        if employee and (assigned_day is None or return_day is None):
            return _error('Choose both an assignment date and an expected return date.')
        if employee and return_day < assigned_day:
            return _error('The expected return date must be on or after the assignment date.')
        asset = Asset(
            manufacturer=data['manufacturer'], model=data['model'].strip(),
            device_type=data['device_type'], purchase_date=purchase,
            warranty_expiry=warranty, employee=employee,
            assigned_date=assigned_day,
        )
        if employee and asset.assigned_date is None:
            return _error('Choose an assignment date.')
        with transaction.atomic():
            asset.save()
            if employee:
                Assignment.objects.create(asset=asset, employee=employee, assigned_date=asset.assigned_date, expected_return_date=return_day)
    except (TypeError, ValueError):
        return _error('Enter valid dates and asset details.')
    return JsonResponse({'asset': _asset_json(asset)}, status=201)


@role_required(ADMIN, SUPER_ADMIN)
@require_POST
def assign_asset(request, pk):
    data = _body(request)
    if data is None:
        return _error('Send valid JSON.')
    asset = Asset.objects.filter(pk=pk).first()
    if asset is None:
        return _error('Asset not found.', 404)
    # The explicit return toggle always clears the live asset owner. The
    # nullable employee relation is the stored In Storage state.
    returned_to_it = data.get('returned_to_it') is True
    employee_id = None if returned_to_it else data.get('employee')
    employee = Employee.objects.filter(pk=employee_id).first() if employee_id else None
    if employee_id and employee is None:
        return _error('Choose a valid employee.')
    assigned_date = data.get('assigned_date')
    expected_return_date = data.get('expected_return_date')
    if employee and not assigned_date:
        return _error('Choose an assignment date.')
    if employee and not expected_return_date:
        return _error('Choose an expected return date.')
    try:
        asset.assigned_date = date.fromisoformat(assigned_date) if employee else None
        return_day = date.fromisoformat(expected_return_date) if employee else None
    except (TypeError, ValueError):
        return _error('Enter a valid assignment date.')
    if employee and return_day < asset.assigned_date:
        return _error('The expected return date must be on or after the assignment date.')
    with transaction.atomic():
        Assignment.objects.filter(asset=asset, returned_date__isnull=True).update(returned_date=timezone.localdate())
        asset.employee = employee
        asset.save()
        if employee:
            Assignment.objects.create(asset=asset, employee=employee, assigned_date=asset.assigned_date, expected_return_date=return_day)
    return JsonResponse({'asset': _asset_json(asset)})


@role_required(ADMIN, SUPER_ADMIN)
@require_POST
def return_action(request, pk):
    data = _body(request)
    if data is None:
        return _error('Send valid JSON.')
    asset = Asset.objects.filter(pk=pk).first()
    if asset is None:
        return _error('Asset not found.', 404)
    assignment = Assignment.objects.filter(asset=asset, employee_id=asset.employee_id, returned_date__isnull=True).order_by('-assigned_date', '-pk').first()
    if assignment is None or asset.employee_id is None:
        return _error('This device does not have an active employee assignment.')
    today = timezone.localdate()
    action = data.get('action')
    if action == 'extend':
        try:
            new_date = date.fromisoformat(str(data.get('expected_return_date', '')))
        except (TypeError, ValueError):
            return _error('Choose a valid new return date.')
        if new_date <= today:
            return _error('The new return date must be in the future.')
        if assignment.expected_return_date and new_date <= assignment.expected_return_date:
            return _error('Choose a date later than the current return date.')
        assignment.expected_return_date = new_date
        assignment.save(update_fields=['expected_return_date'])
    elif action == 'accept':
        if not assignment.expected_return_date or assignment.expected_return_date > today:
            return _error('This return is not due yet.')
        with transaction.atomic():
            assignment.returned_date = today
            assignment.save(update_fields=['returned_date'])
            asset.employee = None
            asset.assigned_date = None
            asset.save(update_fields=['employee', 'assigned_date'])
    else:
        return _error('Choose Extend or Accept return.')
    asset.refresh_from_db()
    return JsonResponse({'asset': _asset_json(asset)})


@role_required(ADMIN, SUPER_ADMIN)
@require_GET
def users(request):
    rows = []
    for user in get_user_model().objects.order_by('email', 'username'):
        profile = _employee_profile(user)
        rows.append({
            'id': user.pk, 'email': user.email, 'name': user.first_name or user.get_username(),
            'role': user_role(user), 'employee': profile.name if profile else None,
            'active': user.is_active, 'protected': user.is_superuser,
        })
    return JsonResponse({'users': rows})


@role_required(ADMIN, SUPER_ADMIN)
@require_POST
def create_user(request):
    data = _body(request)
    if data is None:
        return _error('Send valid JSON.')
    email = str(data.get('email', '')).strip().lower()
    password = str(data.get('password', ''))
    role = str(data.get('role', '')).strip()
    try:
        validate_email(email)
    except ValidationError:
        return _error('Enter a valid email address.')
    if role not in ROLES:
        return _error('Choose Admin, HR, or Employee.')

    User = get_user_model()
    if User.objects.filter(email__iexact=email).exists():
        return _error('An account with that email already exists.')

    employee = None
    profile_data = None
    if role == EMPLOYEE:
        fields = {
            'name': str(data.get('name', '')).strip(),
            'title': str(data.get('title', '')).strip(),
            'department': str(data.get('department', '')).strip(),
            'office': str(data.get('office', '')).strip(),
        }
        if any(not value for value in fields.values()):
            return _error('Complete the employee profile details.')
        profile_data = fields

    candidate = User(username=email.split('@', 1)[0][:150], email=email)
    try:
        validate_password(password, user=candidate)
    except ValidationError as error:
        return _error(' '.join(error.messages))

    base = candidate.username or 'user'
    username = base
    suffix = 1
    while User.objects.filter(username=username).exists():
        tail = str(suffix)
        username = f'{base[:150 - len(tail)]}{tail}'
        suffix += 1

    with transaction.atomic():
        account = User.objects.create_user(
            username=username, email=email, password=password,
            first_name=profile_data['name'] if profile_data else email.split('@', 1)[0],
            is_staff=False, is_superuser=False,
        )
        account.groups.set([Group.objects.get_or_create(name=role)[0]])
        if role == EMPLOYEE:
            employee = Employee.objects.create(**profile_data, user=account)
    return JsonResponse({
        'user': {'id': account.pk, 'email': account.email, 'name': account.first_name, 'role': role,
                 'employee': employee.name if employee else None},
    }, status=201)


@role_required(SUPER_ADMIN)
@require_POST
def set_user_active(request, pk):
    User = get_user_model()
    account = User.objects.filter(pk=pk).first()
    if account is None:
        return _error('Account not found.', 404)
    if account.pk == request.user.pk or account.is_superuser:
        return _error('The Super Admin account is protected.', 400)
    data = _body(request)
    if not isinstance(data, dict) or not isinstance(data.get('active'), bool):
        return _error('Choose whether the account should be active.')
    account.is_active = data['active']
    account.save(update_fields=['is_active'])
    return JsonResponse({'id': account.pk, 'active': account.is_active})


@role_required(SUPER_ADMIN)
@require_POST
def delete_user(request, pk):
    User = get_user_model()
    account = User.objects.filter(pk=pk).first()
    if account is None:
        return _error('Account not found.', 404)
    if account.pk == request.user.pk or account.is_superuser:
        return _error('The Super Admin account is protected.', 400)
    account.delete()
    return JsonResponse({'deleted': True, 'id': pk})
