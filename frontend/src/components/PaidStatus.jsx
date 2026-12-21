import { FaTimes } from 'react-icons/fa';
import { formatDate } from '../utils/formatDate';
import { closedLabel } from '../utils/orderStatus';

// The PAID column of the order lists: when it was paid, or why it can't be
const PaidStatus = ({ order }) => {
  if (order.isPaid) return formatDate(order.paidAt);
  if (order.refundDue) return 'Refund due';
  if (order.closedAt) return `${closedLabel(order)} ${formatDate(order.closedAt)}`;
  return <FaTimes style={{ color: 'red' }} title='Not paid' />;
};

export default PaidStatus;
