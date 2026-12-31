// What a closed order (one with closedAt) is shown as: "Cancelled" or
// "Expired"
export function closedLabel(order) {
  return order.closedReason === 'expired' ? 'Expired' : 'Cancelled';
}

// Why it can't be paid now, or null if it can
export function whyNotPayable(order) {
  if (order.isPaid) return 'This order is already paid';
  if (order.returnedAt) return 'This order was returned';
  if (order.closedAt) {
    return order.closedReason === 'expired'
      ? 'This order has expired'
      : 'This order was cancelled';
  }
  return null;
}
