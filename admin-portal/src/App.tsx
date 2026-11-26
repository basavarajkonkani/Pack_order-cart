import { Routes, Route } from 'react-router-dom';
import LoginPage from '@/features/auth/LoginPage';
import ForgotPasswordEmailPage from '@/features/auth/ForgotPasswordEmailPage';
// Fallback phone OTP recovery route (kept for emergency use if email delivery fails)
// import ForgotPasswordPhoneOtpPage from '@/features/auth/ForgotPasswordPhoneOtpPage';
import ProtectedRoute from '@/features/auth/ProtectedRoute';
import AppLayout from '@/app/AppLayout';
import DashboardPage from '@/features/dashboard/DashboardPage';
import ProductsListPage from '@/features/products/ProductsListPage';
import ProductFormPage from '@/features/products/ProductFormPage';
import OrdersListPage from '@/features/orders/OrdersListPage';
import OrderDetailPage from '@/features/orders/OrderDetailPage';
import CustomersListPage from '@/features/customers/CustomersListPage';
import CategoriesListPage from '@/features/categories/CategoriesListPage';
import PackagingRequestsListPage from '@/features/packaging/PackagingRequestsListPage';
import NotificationsPage from '@/features/notifications/NotificationsPage';
import SettingsPage from '@/features/settings/SettingsPage';
import BusinessSettingsPage from '@/features/business/BusinessSettingsPage';
import PrintedPouchPricingPage from '@/features/printedPricing/PrintedPouchPricingPage';
import ComingSoon from '@/components/ComingSoon';

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordEmailPage />} />
      {/* Fallback phone OTP recovery route (uncomment if email delivery fails)
      <Route path="/forgot-password-otp" element={<ForgotPasswordPhoneOtpPage />} />
      */}

      <Route element={<ProtectedRoute />}>
        <Route element={<AppLayout />}>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/products" element={<ProductsListPage />} />
          <Route path="/products/:id" element={<ProductFormPage />} />
          <Route path="/orders" element={<OrdersListPage />} />
          <Route path="/orders/:id" element={<OrderDetailPage />} />
          <Route path="/customers" element={<CustomersListPage />} />
          <Route path="/categories" element={<CategoriesListPage />} />
          <Route path="/packaging" element={<PackagingRequestsListPage />} />
          <Route path="/printed-pouch-pricing" element={<PrintedPouchPricingPage />} />
          <Route path="/notifications" element={<NotificationsPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/business-settings" element={<BusinessSettingsPage />} />
        </Route>
      </Route>

      <Route path="*" element={<ComingSoon title="Page not found" />} />
    </Routes>
  );
}
