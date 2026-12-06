import { Outlet } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import Navbar from '../../components/Navbar/Navbar';
import Footer from '../../components/Footer/Footer';
import CustomerNavbar from '../../components/navigation/CustomerNavbar';
import CustomerFooter from '../../components/navigation/CustomerFooter';
import CartDrawer from '../../components/CartDrawer/CartDrawer';

export default function MainLayout() {
  const { user } = useAuth();

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      {user ? <CustomerNavbar /> : <Navbar />}
      <main style={{ flex: 1 }}>
        <Outlet />
      </main>
      {user ? <CustomerFooter /> : <Footer />}
      <CartDrawer />
    </div>
  );
}
