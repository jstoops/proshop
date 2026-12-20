import { useState } from 'react';
import { Table, Form, Button, Row, Col } from 'react-bootstrap';
import { useDispatch, useSelector } from 'react-redux';
import { FaTimes } from 'react-icons/fa';

import { toast } from 'react-toastify';
import Message from '../components/Message';
import Loader from '../components/Loader';
import { useProfileMutation } from '../slices/usersApiSlice';
import { useGetMyOrdersQuery } from '../slices/ordersApiSlice';
import { setCredentials } from '../slices/authSlice';
import { Link } from 'react-router-dom';
import { errorMessage } from '../utils/errorMessage';
import { formatPrice } from '../utils/formatPrice';
import { formatDate } from '../utils/formatDate';

const ProfileScreen = () => {
  // Only signed-in users reach this page (PrivateRoute), so userInfo is set
  const { userInfo } = useSelector((state) => state.auth);

  const [name, setName] = useState(userInfo.name);
  const [email, setEmail] = useState(userInfo.email);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');

  const { data: orders, isLoading, error } = useGetMyOrdersQuery();

  const [updateProfile, { isLoading: loadingUpdateProfile }] =
    useProfileMutation();

  const dispatch = useDispatch();
  const submitHandler = async (e) => {
    e.preventDefault();
    if (password !== confirmPassword) {
      toast.error('Passwords do not match');
    } else {
      try {
        const res = await updateProfile({
          // NOTE: here we don't need the _id in the request payload as this is
          // not used in our controller.
          // _id: userInfo._id,
          name,
          email,
          password,
          currentPassword,
        }).unwrap();
        dispatch(setCredentials({ ...res }));
        // Show what was saved, which the server may have tidied (e.g. spaces)
        setName(res.name);
        setEmail(res.email);
        setPassword('');
        setConfirmPassword('');
        setCurrentPassword('');
        toast.success('Profile updated successfully');
      } catch (err) {
        toast.error(errorMessage(err));
      }
    }
  };

  return (
    <Row>
      <Col md={3}>
        <h2>User Profile</h2>

        <Form onSubmit={submitHandler}>
          <Form.Group className='my-2' controlId='name'>
            <Form.Label>Name</Form.Label>
            <Form.Control
              maxLength={50}
              type='text'
              placeholder='Enter name'
              required
              autoComplete='name'
              value={name}
              onChange={(e) => setName(e.target.value)}
            ></Form.Control>
          </Form.Group>

          <Form.Group className='my-2' controlId='email'>
            <Form.Label>Email Address</Form.Label>
            <Form.Control
              maxLength={254}
              type='email'
              placeholder='Enter email'
              required
              autoComplete='email'
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            ></Form.Control>
          </Form.Group>

          <Form.Group className='my-2' controlId='password'>
            <Form.Label>Password</Form.Label>
            <Form.Control
              type='password'
              placeholder='Enter password'
              autoComplete='new-password'
              minLength={8}
              maxLength={64}
              aria-describedby='passwordHelp'
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            ></Form.Control>
            <Form.Text id='passwordHelp' muted>
              8 to 64 characters. Avoid common passwords
            </Form.Text>
          </Form.Group>

          <Form.Group className='my-2' controlId='confirmPassword'>
            <Form.Label>Confirm Password</Form.Label>
            <Form.Control
              type='password'
              placeholder='Confirm password'
              autoComplete='new-password'
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
            ></Form.Control>
          </Form.Group>

          <Form.Group className='my-2' controlId='currentPassword'>
            <Form.Label>Current Password</Form.Label>
            <Form.Control
              type='password'
              placeholder='Enter current password'
              autoComplete='current-password'
              aria-describedby='currentPasswordHelp'
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
            ></Form.Control>
            <Form.Text id='currentPasswordHelp' muted>
              Needed to change your email or password
            </Form.Text>
          </Form.Group>

          <Button
            type='submit'
            variant='primary'
            disabled={loadingUpdateProfile}
          >
            Update
          </Button>
          {loadingUpdateProfile && <Loader />}
        </Form>
      </Col>
      <Col md={9}>
        <h2>My Orders</h2>
        {isLoading ? (
          <Loader />
        ) : error ? (
          <Message variant='danger'>{errorMessage(error)}</Message>
        ) : orders.length === 0 ? (
          <Message>You have no orders yet</Message>
        ) : (
          <Table striped hover responsive className='table-sm'>
            <thead>
              <tr>
                <th>ID</th>
                <th>DATE</th>
                <th>TOTAL</th>
                <th>PAID</th>
                <th>DELIVERED</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {orders.map((order) => (
                <tr key={order._id}>
                  <td>{order._id}</td>
                  <td>{formatDate(order.createdAt)}</td>
                  <td>{formatPrice(order.totalPrice)}</td>
                  <td>
                    {order.isPaid ? (
                      formatDate(order.paidAt)
                    ) : (
                      <FaTimes style={{ color: 'red' }} title='Not paid' />
                    )}
                  </td>
                  <td>
                    {order.isDelivered ? (
                      formatDate(order.deliveredAt)
                    ) : (
                      <FaTimes style={{ color: 'red' }} title='Not delivered' />
                    )}
                  </td>
                  <td>
                    <Button
                      as={Link}
                      to={`/order/${order._id}`}
                      className='btn-sm'
                      variant='light'
                    >
                      Details
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Col>
    </Row>
  );
};

export default ProfileScreen;
