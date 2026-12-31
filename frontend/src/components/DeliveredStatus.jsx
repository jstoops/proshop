import { FaTimes } from 'react-icons/fa';
import { formatDate } from '../utils/formatDate';

// The DELIVERED column of the order lists: when it was delivered, or came back
const DeliveredStatus = ({ order }) => {
  if (order.returnedAt) return `Returned ${formatDate(order.returnedAt)}`;
  if (order.isDelivered) return formatDate(order.deliveredAt);
  return <FaTimes style={{ color: 'red' }} title='Not delivered' />;
};

export default DeliveredStatus;
