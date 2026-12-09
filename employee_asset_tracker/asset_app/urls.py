from django.urls import path

from . import api

urlpatterns = [
    path('session/', api.session, name='api_session'),
    path('login/', api.sign_in, name='api_login'),
    path('logout/', api.sign_out, name='api_logout'),
    path('password/change/', api.change_password, name='api_password_change'),
    path('dashboard/', api.dashboard, name='api_dashboard'),
    path('assets/', api.assets, name='api_assets'),
    path('assets/create/', api.create_asset, name='api_asset_create'),
    path('assets/<int:pk>/assignment/', api.assign_asset, name='api_asset_assignment'),
    path('assets/<int:pk>/return-action/', api.return_action, name='api_asset_return_action'),
    path('employees/', api.employees, name='api_employees'),
    path('employees/<int:pk>/', api.employee_detail, name='api_employee_detail'),
    path('users/', api.users, name='api_users'),
    path('users/create/', api.create_user, name='api_user_create'),
    path('users/<int:pk>/active/', api.set_user_active, name='api_user_active'),
    path('users/<int:pk>/delete/', api.delete_user, name='api_user_delete'),
]
