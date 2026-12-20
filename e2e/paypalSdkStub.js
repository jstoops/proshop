// Stand-in for the PayPal JavaScript SDK (https://www.paypal.com/sdk/js),
// served to the browser by the test in place of the real script. It renders a
// "Pay with PayPal" button that runs the page's createOrder and onApprove
// callbacks, as the real button does once the shopper approves the payment in
// PayPal's popup. Orders are created and captured on the fake PayPal API
// (fakePayPal.js), where the backend then verifies them.
//
// This file runs in the browser, not Node: the test reads it as text and
// fills in the fake PayPal API's address below.
(function () {
  var api = '__FAKE_PAYPAL_URL__';

  function post(path, body) {
    return fetch(api + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    }).then(function (response) {
      if (!response.ok) throw new Error('Fake PayPal answered ' + response.status);
      return response.json();
    });
  }

  window.paypal = {
    version: 'e2e-stub',
    Buttons: function (props) {
      var button;
      return {
        isEligible: function () {
          return true;
        },
        render: function (container) {
          var target =
            typeof container === 'string' ? document.querySelector(container) : container;
          button = document.createElement('button');
          button.type = 'button';
          button.textContent = 'Pay with PayPal';
          button.addEventListener('click', function () {
            var createActions = {
              order: {
                create: function (body) {
                  return post('/v2/checkout/orders', body).then(function (order) {
                    return order.id;
                  });
                },
              },
            };
            Promise.resolve(props.createOrder({}, createActions))
              .then(function (orderID) {
                var approveActions = {
                  order: {
                    capture: function () {
                      return post('/v2/checkout/orders/' + orderID + '/capture');
                    },
                  },
                };
                return props.onApprove({ orderID: orderID }, approveActions);
              })
              .catch(function (err) {
                if (props.onError) props.onError(err);
              });
          });
          target.appendChild(button);
          return Promise.resolve();
        },
        // The page closes its button before drawing it again, so one that stayed
        // would leave two
        close: function () {
          if (button) button.remove();
          return Promise.resolve();
        },
      };
    },
  };
})();
