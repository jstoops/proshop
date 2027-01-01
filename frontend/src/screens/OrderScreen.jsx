import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Row, Col, ListGroup, Image, Card, Button, Form } from 'react-bootstrap';
import { PayPalButtons, usePayPalScriptReducer } from '@paypal/react-paypal-js';
import { useSelector } from 'react-redux';
import { toast } from 'react-toastify';
import Message from '../components/Message';
import Meta from '../components/Meta';
import Loader from '../components/Loader';
import { addDecimals } from '../utils/cartUtils';
import { formatDateTime } from '../utils/formatDate';
import {
  useCancelOrderMutation,
  useDeliverOrderMutation,
  useGetOrderDetailsQuery,
  useGetPaypalClientIdQuery,
  usePayOrderMutation,
  useReturnOrderMutation,
  useSavePayPalOrderMutation,
} from '../slices/ordersApiSlice';
import { errorMessage } from '../utils/errorMessage';
import { formatPrice } from '../utils/formatPrice';
import { closedLabel, whyNotPayable } from '../utils/orderStatus';

const OrderScreen = () => {
  const { id: orderId } = useParams();

  const {
    data: order,
    refetch,
    isLoading,
    error,
  } = useGetOrderDetailsQuery(orderId);

  const [savePayPalOrder] = useSavePayPalOrderMutation();

  const [payOrder, { isLoading: loadingPay }] = usePayOrderMutation();

  const [deliverOrder, { isLoading: loadingDeliver }] =
    useDeliverOrderMutation();

  const [cancelOrder, { isLoading: loadingCancel }] = useCancelOrderMutation();

  const [returnOrder, { isLoading: loadingReturn }] = useReturnOrderMutation();

  const { userInfo } = useSelector((state) => state.auth);

  // The form for delivering an order that isn't paid
  const [showUnpaidDelivery, setShowUnpaidDelivery] = useState(false);
  const [justification, setJustification] = useState('');

  const [{ isPending, isRejected }, paypalDispatch] = usePayPalScriptReducer();

  const {
    data: paypal,
    isLoading: loadingPayPal,
    error: errorPayPal,
  } = useGetPaypalClientIdQuery();

  // PayPal's buttons would be an empty space, with nothing to say why
  const paypalFailed =
    isRejected || errorPayPal || (!loadingPayPal && !paypal?.clientId);

  useEffect(() => {
    if (!errorPayPal && !loadingPayPal && paypal?.clientId) {
      const loadPaypalScript = async () => {
        paypalDispatch({
          type: 'resetOptions',
          value: {
            'client-id': paypal.clientId,
            currency: 'USD',
          },
        });
        paypalDispatch({ type: 'setLoadingStatus', value: 'pending' });
      };
      if (order && !whyNotPayable(order)) {
        if (!window.paypal) {
          loadPaypalScript();
        }
      }
    }
  }, [errorPayPal, loadingPayPal, order, paypal, paypalDispatch]);

  // Asks the server whether the order can still be paid, since it may have
  // been cancelled or expired since the page loaded. Throws if it can't
  async function checkStillPayable() {
    // A failed refetch still has the order as it was, so check for the error
    const { data: latest, error: checkError } = await refetch();
    const reason = checkError ? errorMessage(checkError) : whyNotPayable(latest);
    if (reason) throw new Error(reason);
  }

  async function onApprove(data, actions) {
    // Checked again just before PayPal takes the money
    try {
      await checkStillPayable();
    } catch (err) {
      toast.error(err.message);
      return;
    }
    return actions.order.capture().then(async function (details) {
      try {
        await payOrder({ orderId, details }).unwrap();
        refetch();
        toast.success('Order is paid');
      } catch (err) {
        // PayPal has the money. Unless the server refused the payment, it
        // will find it by itself
        const refused = err.status >= 400 && err.status < 500;
        toast.error(
          refused
            ? errorMessage(err)
            : "PayPal took your payment, but the shop couldn't confirm it yet. Don't pay again: open this order again in a few minutes."
        );
      }
    });
  }

  // TESTING ONLY! REMOVE BEFORE PRODUCTION
  // async function onApproveTest() {
  //   await payOrder({ orderId, details: { payer: {} } });
  //   refetch();

  //   toast.success('Order is paid');
  // }

  function onError(err) {
    toast.error(err.message);
  }

  async function createOrder(data, actions) {
    // PayPal shows this as an error (onError) and takes nothing
    await checkStillPayable();
    return actions.order
      .create({
        purchase_units: [
          {
            // The server only accepts a payment that names this order, in
            // USD, for the exact total
            custom_id: order._id,
            amount: {
              currency_code: 'USD',
              value: addDecimals(order.totalPrice),
            },
          },
        ],
      })
      .then(async (paypalOrderId) => {
        // Before PayPal can take any money, so that the server can find the
        // payment even if this page closes. If this fails, PayPal takes nothing
        try {
          await savePayPalOrder({ orderId, paypalOrderId }).unwrap();
        } catch (err) {
          throw new Error(errorMessage(err), { cause: err });
        }
        return paypalOrderId;
      });
  }

  const cancelHandler = async () => {
    if (!window.confirm('Cancel this order? Its items go back on sale.')) return;
    try {
      await cancelOrder(orderId).unwrap();
      refetch();
      toast.success('Order cancelled');
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const deliverHandler = async (e) => {
    e.preventDefault();
    try {
      await deliverOrder({
        orderId,
        ...(!order.isPaid && { justification }),
      }).unwrap();
      refetch();
      toast.success('Order delivered');
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const returnHandler = async () => {
    const refund = order.isPaid
      ? ', and its payment is marked as due for a refund'
      : '';
    if (
      !window.confirm(
        `Was the whole order returned? Its items go back on sale${refund}. This can't be undone.`
      )
    ) {
      return;
    }
    try {
      await returnOrder(orderId).unwrap();
      refetch();
      toast.success('Order returned');
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const meta = <Meta title={`Order ${orderId}`} />;

  return isLoading ? (
    <>
      {meta}
      <Loader />
    </>
  ) : error ? (
    <>
      {meta}
      <Message variant='danger'>{errorMessage(error)}</Message>
    </>
  ) : (
    <>
      {meta}
      <h1>Order {order._id}</h1>
      <Row>
        <Col md={8}>
          <ListGroup variant='flush'>
            <ListGroup.Item>
              <h2>Shipping</h2>
              {order.user ? (
                <>
                  <p>
                    <strong>Name: </strong> {order.user.name}
                  </p>
                  <p>
                    <strong>Email: </strong>{' '}
                    <a href={`mailto:${order.user.email}`}>{order.user.email}</a>
                  </p>
                </>
              ) : (
                // An admin can delete an account that has orders
                <p>The account that placed this order has been deleted.</p>
              )}
              <p>
                <strong>Address:</strong>
                {order.shippingAddress.address}, {order.shippingAddress.city}{' '}
                {order.shippingAddress.postalCode},{' '}
                {order.shippingAddress.country}
              </p>
              {order.isDelivered ? (
                <Message variant='success'>
                  Delivered on {formatDateTime(order.deliveredAt)}
                </Message>
              ) : (
                <Message variant='danger'>Not Delivered</Message>
              )}
              {order.returnedAt && (
                <Message variant='warning'>
                  Returned on {formatDateTime(order.returnedAt)}
                  {/* The server sends this to admins only */}
                  {order.returnRecordedBy &&
                    `, recorded by ${order.returnRecordedBy.name}`}
                </Message>
              )}
              {/* The server sends this to admins only */}
              {order.unpaidDelivery && (
                <Message variant='warning'>
                  Marked delivered before it was paid, by{' '}
                  {order.unpaidDelivery.name}:{' '}
                  {order.unpaidDelivery.justification}
                </Message>
              )}
            </ListGroup.Item>

            <ListGroup.Item>
              <h2>Payment Method</h2>
              <p>
                <strong>Method: </strong>
                {order.paymentMethod}
              </p>
              {order.isPaid ? (
                <Message variant='success'>Paid on {formatDateTime(order.paidAt)}</Message>
              ) : order.closedAt ? (
                <Message variant='warning'>
                  {closedLabel(order)} on {formatDateTime(order.closedAt)}. It
                  can no longer be paid, and its items are back on sale.
                </Message>
              ) : (
                <Message variant='danger'>
                  Not Paid
                  {order.returnedAt &&
                    '. The order was returned, so it can no longer be paid.'}
                  {order.expiresAt &&
                    `. Pay by ${formatDateTime(order.expiresAt)}, or the order is cancelled.`}
                </Message>
              )}
              {order.refundDue && (
                <Message variant='danger'>
                  {order.isPaid
                    ? 'The order was returned, and its payment'
                    : `A payment arrived after the order was ${
                        order.returnedAt ? 'returned' : 'closed'
                      }, and`}{' '}
                  will be refunded (PayPal transaction {order.paymentResult?.id}).
                </Message>
              )}
            </ListGroup.Item>

            <ListGroup.Item>
              <h2>Order Items</h2>
              {order.orderItems.length === 0 ? (
                <Message>Order is empty</Message>
              ) : (
                <ListGroup variant='flush'>
                  {order.orderItems.map((item) => (
                    // An order has one line per product (the server rejects duplicates)
                    <ListGroup.Item key={item.product}>
                      <Row>
                        <Col md={1}>
                          <Image
                            src={item.image}
                            alt={item.name}
                            fluid
                            rounded
                          />
                        </Col>
                        <Col>
                          <Link to={`/product/${item.product}`}>
                            {item.name}
                          </Link>
                        </Col>
                        <Col md={4}>
                          {item.qty} x {formatPrice(item.price)} ={' '}
                          {formatPrice(item.qty * item.price)}
                        </Col>
                      </Row>
                    </ListGroup.Item>
                  ))}
                </ListGroup>
              )}
            </ListGroup.Item>
          </ListGroup>
        </Col>
        <Col md={4}>
          <Card>
            <ListGroup variant='flush'>
              <ListGroup.Item>
                <h2>Order Summary</h2>
              </ListGroup.Item>
              <ListGroup.Item>
                <Row>
                  <Col>Items</Col>
                  <Col>{formatPrice(order.itemsPrice)}</Col>
                </Row>
              </ListGroup.Item>
              <ListGroup.Item>
                <Row>
                  <Col>Shipping</Col>
                  <Col>{formatPrice(order.shippingPrice)}</Col>
                </Row>
              </ListGroup.Item>
              <ListGroup.Item>
                <Row>
                  <Col>Tax</Col>
                  <Col>{formatPrice(order.taxPrice)}</Col>
                </Row>
              </ListGroup.Item>
              <ListGroup.Item>
                <Row>
                  <Col>Total</Col>
                  <Col>{formatPrice(order.totalPrice)}</Col>
                </Row>
              </ListGroup.Item>
              {!whyNotPayable(order) && (
                <ListGroup.Item>
                  {loadingPay && <Loader />}

                  {paypalFailed ? (
                    <Message variant='danger'>
                      PayPal didn&apos;t load, so this order can&apos;t be paid
                      right now. Refresh the page, or come back later: the order
                      is saved in your profile.
                    </Message>
                  ) : isPending || loadingPayPal ? (
                    <Loader />
                  ) : (
                    <div>
                      {/* THIS BUTTON IS FOR TESTING! REMOVE BEFORE PRODUCTION! */}
                      {/* <Button
                        style={{ marginBottom: '10px' }}
                        onClick={onApproveTest}
                      >
                        Test Pay Order
                      </Button> */}

                      <div>
                        <PayPalButtons
                          createOrder={createOrder}
                          onApprove={onApprove}
                          onError={onError}
                        ></PayPalButtons>
                      </div>
                    </div>
                  )}
                </ListGroup.Item>
              )}

              {!whyNotPayable(order) && !order.isDelivered && (
                <ListGroup.Item>
                  {loadingCancel && <Loader />}
                  <Button
                    type='button'
                    variant='outline-danger'
                    className='btn btn-block'
                    onClick={cancelHandler}
                    disabled={loadingCancel}
                  >
                    Cancel Order
                  </Button>
                </ListGroup.Item>
              )}

              {loadingDeliver && <Loader />}

              {userInfo &&
                userInfo.isAdmin &&
                order.isPaid &&
                !order.isDelivered && (
                  <ListGroup.Item>
                    <Button
                      type='button'
                      className='btn btn-block'
                      onClick={deliverHandler}
                    >
                      Mark As Delivered
                    </Button>
                  </ListGroup.Item>
                )}

              {userInfo?.isAdmin && order.isDelivered && !order.returnedAt && (
                <ListGroup.Item>
                  {loadingReturn && <Loader />}
                  <Button
                    type='button'
                    variant='outline-secondary'
                    className='btn btn-block'
                    onClick={returnHandler}
                    disabled={loadingReturn}
                  >
                    Mark As Returned
                  </Button>
                </ListGroup.Item>
              )}

              {userInfo?.isAdmin &&
                !whyNotPayable(order) &&
                !order.isDelivered && (
                  <ListGroup.Item>
                    {showUnpaidDelivery ? (
                      <Form onSubmit={deliverHandler}>
                        <Form.Group controlId='justification' className='mb-2'>
                          <Form.Label>
                            Why is it delivered without being paid?
                          </Form.Label>
                          <Form.Control
                            as='textarea'
                            rows={3}
                            required
                            maxLength={500}
                            value={justification}
                            onChange={(e) => setJustification(e.target.value)}
                          />
                          <Form.Text>
                            Kept on the order with your name, for admins only.
                          </Form.Text>
                        </Form.Group>
                        <Button
                          type='submit'
                          className='btn btn-block'
                          disabled={loadingDeliver || !justification.trim()}
                        >
                          Mark As Delivered Unpaid
                        </Button>
                      </Form>
                    ) : (
                      <Button
                        type='button'
                        variant='outline-secondary'
                        className='btn btn-block'
                        onClick={() => setShowUnpaidDelivery(true)}
                      >
                        Deliver Without Payment
                      </Button>
                    )}
                  </ListGroup.Item>
                )}
            </ListGroup>
          </Card>
        </Col>
      </Row>
    </>
  );
};

export default OrderScreen;
