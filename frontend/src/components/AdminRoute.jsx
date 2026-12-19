import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { loginUrl } from '../utils/safeRedirect';

const AdminRoute = () => {
  const { userInfo } = useSelector((state) => state.auth);
  const { pathname, search } = useLocation();

  if (userInfo && userInfo.isAdmin) {
    return <Outlet />;
  }

  // Signed-out admins come back here after signing in. Signed-in shoppers
  // get no redirect: it would only bounce them back to this page.
  return (
    <Navigate to={userInfo ? '/login' : loginUrl(`${pathname}${search}`)} replace />
  );
};
export default AdminRoute;
