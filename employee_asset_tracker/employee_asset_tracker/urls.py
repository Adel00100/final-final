"""Django hosts the JavaScript app and provides its database API."""
from pathlib import Path

from django.contrib import admin
from django.http import FileResponse
from django.shortcuts import redirect
from django.urls import include, path
from asset_app import views
from asset_app.roles import ADMIN, EMPLOYEE, HR, user_role


def app_shell(request, page='dashboard.html'):
    if not request.user.is_authenticated and page != 'login.html':
        return redirect('/login.html')
    role = user_role(request.user)
    if role == EMPLOYEE:
        if page not in ('dashboard.html', 'change-password.html'):
            return redirect('/dashboard.html')
        if page == 'dashboard.html':
            page = 'employee-dashboard.html'
    elif role == HR and page in ('assign-asset.html', 'admin-users.html'):
        return redirect('/dashboard.html')
    elif role and page == 'login.html':
        return redirect('/dashboard.html')
    return FileResponse(open(Path(__file__).resolve().parent.parent / 'static' / page, 'rb'), content_type='text/html; charset=utf-8')


def static_html_shell(request, page):
    allowed = {'login', 'dashboard', 'assets', 'emp_mock', 'assign-asset', 'admin-users', 'change-password'}
    if page not in allowed:
        return redirect('/dashboard.html')
    return app_shell(request, f'{page}.html')

urlpatterns = [
    path('static/<str:page>.html', static_html_shell),
    path('directory/', views.asset_directory, name='asset_directory'),
    path('assets/<int:pk>/', views.asset_detail, name='asset_detail'),
    path('admin/', admin.site.urls),
    path('api/', include('asset_app.urls')),
    path('', app_shell, name='app_shell'),
    path('dashboard.html', app_shell, {'page': 'dashboard.html'}),
    path('assets.html', app_shell, {'page': 'assets.html'}),
    path('emp_mock.html', app_shell, {'page': 'emp_mock.html'}),
    path('assign-asset.html', app_shell, {'page': 'assign-asset.html'}),
    path('admin-users.html', app_shell, {'page': 'admin-users.html'}),
    path('change-password.html', app_shell, {'page': 'change-password.html'}),
    path('login.html', app_shell, {'page': 'login.html'}),
]
