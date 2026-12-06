import AuthLayout from '../../layouts/AuthLayout/AuthLayout';
import AuthPanel from '../Login/AuthPanel';

export default function Register() {
  return (
    <AuthLayout>
      <AuthPanel initialMode="register" />
    </AuthLayout>
  );
}
