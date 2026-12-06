import AuthLayout from '../../layouts/AuthLayout/AuthLayout';
import AuthPanel from './AuthPanel';

export default function Login() {
  return (
    <AuthLayout>
      <AuthPanel initialMode="login" />
    </AuthLayout>
  );
}
