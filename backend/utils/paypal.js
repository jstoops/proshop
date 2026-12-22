import dotenv from 'dotenv';
dotenv.config();
const { PAYPAL_CLIENT_ID, PAYPAL_APP_SECRET, PAYPAL_API_URL } = process.env;

// Placing, opening and cancelling an order can wait for PayPal, so don't wait
// for long
const TIMEOUT_MS = 10 * 1000;

/**
 * Fetches an access token from the PayPal API.
 * @see {@link https://developer.paypal.com/reference/get-an-access-token/#link-getanaccesstoken}
 *
 * @returns {Promise<string>} The access token if the request is successful.
 * @throws {Error} If the request is not successful.
 *
 */
async function getPayPalAccessToken() {
  // Authorization header requires base64 encoding
  const auth = Buffer.from(PAYPAL_CLIENT_ID + ':' + PAYPAL_APP_SECRET).toString(
    'base64'
  );

  const url = `${PAYPAL_API_URL}/v1/oauth2/token`;

  const headers = {
    Accept: 'application/json',
    'Accept-Language': 'en_US',
    Authorization: `Basic ${auth}`,
  };

  const body = 'grant_type=client_credentials';
  const response = await fetch(url, {
    method: 'POST',
    headers,
    body,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

  if (!response.ok) throw new Error('Failed to get access token');

  const paypalData = await response.json();

  return paypalData.access_token;
}

/**
 * Checks if a PayPal transaction is new by comparing the transaction ID with existing orders in the database.
 *
 * @param {Mongoose.Model} orderModel - The Mongoose model for the orders in the database.
 * @param {string} paypalTransactionId - The PayPal transaction ID to be checked.
 * @returns {Promise<boolean>} Returns true if it is a new transaction (i.e., the transaction ID does not exist in the database), false otherwise.
 * @throws {Error} If there's an error in querying the database. The error is
 * not swallowed: treating a failed lookup as "already used" would hide the
 * real problem from the shopper.
 *
 */
export async function checkIfNewTransaction(orderModel, paypalTransactionId) {
  // Find all documents where Order.paymentResult.id is the same as the id passed paypalTransactionId
  const orders = await orderModel.find({
    'paymentResult.id': paypalTransactionId,
  });

  // If there are no such orders, then it's a new transaction.
  return orders.length === 0;
}

// Asks PayPal for one of its orders
function fetchPayPalOrder(id, accessToken) {
  return fetch(`${PAYPAL_API_URL}/v2/checkout/orders/${encodeURIComponent(id)}`, {
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
}

// What the shop needs to know about a PayPal order
function paymentOf(paypalData) {
  const unit = paypalData.purchase_units?.[0] ?? {};
  const amount = unit.amount ?? {};
  return {
    verified: paypalData.status === 'COMPLETED',
    value: amount.value,
    currency: amount.currency_code,
    orderId: unit.custom_id,
  };
}

/**
 * Verifies a PayPal payment by making a request to the PayPal API.
 * @see {@link https://developer.paypal.com/docs/api/orders/v2/#orders_get}
 *
 * @param {string} paypalTransactionId - The PayPal transaction ID to be verified.
 * @returns {Promise<Object>} An object with properties 'verified' indicating if the payment is completed, 'value' indicating the payment amount, 'currency' its currency code, and 'orderId' the shop's order it was made for (the purchase unit's custom_id, set by the order page).
 * @throws {Error} If the request is not successful.
 *
 */
export async function verifyPayPalPayment(paypalTransactionId) {
  const accessToken = await getPayPalAccessToken();
  const paypalResponse = await fetchPayPalOrder(paypalTransactionId, accessToken);
  if (!paypalResponse.ok) throw new Error('Failed to verify payment');

  return paymentOf(await paypalResponse.json());
}

/** Whether it can be the id of a PayPal order. */
export function isPayPalOrderId(id) {
  return typeof id === 'string' && /^[A-Za-z0-9-]{1,64}$/.test(id);
}

/**
 * Looks up several PayPal orders at once.
 *
 * @param {string[]} ids
 * @returns {Promise<Object[]>} For each order PayPal knows, what
 *   verifyPayPalPayment returns, with its 'id', 'updateTime' and the payer's
 *   'email'. PayPal forgets the ones nobody paid, so those are left out.
 * @throws {Error} If PayPal can't be reached or doesn't answer the question.
 */
export async function findPayPalPayments(ids) {
  const accessToken = await getPayPalAccessToken();
  const payments = await Promise.all(
    ids.map(async (id) => {
      const response = await fetchPayPalOrder(id, accessToken);
      // Not an order of this shop's PayPal account
      if ([400, 403, 404, 422].includes(response.status)) return null;
      if (!response.ok) throw new Error('Failed to look up payment');

      const paypalData = await response.json();
      return {
        ...paymentOf(paypalData),
        id,
        updateTime: paypalData.update_time,
        email: paypalData.payer?.email_address,
      };
    })
  );
  return payments.filter(Boolean);
}
