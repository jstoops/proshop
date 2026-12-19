import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { loginUrl } from '../utils/safeRedirect';

const PrivateRoute = () => {
  const { userInfo } = useSelector((state) => state.auth);
  const { pathname, search } = useLocation();

  // Send signed-out users to sign in, then back to the page they asked for
  return userInfo ? (
    <Outlet />
  ) : (
    <Navigate to={loginUrl(`${pathname}${search}`)} replace />
  );
};
export default PrivateRoute;
