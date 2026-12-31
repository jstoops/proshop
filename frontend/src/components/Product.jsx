import { Card } from 'react-bootstrap';
import { Link } from 'react-router-dom';
import Rating from './Rating';
import { formatPrice } from '../utils/formatPrice';

const Product = ({ product }) => {
  return (
    <Card className='my-3 p-3 rounded'>
      {/* The name below links to the same page, so screen readers and the
          keyboard skip this one */}
      <Link to={`/product/${product._id}`} tabIndex={-1} aria-hidden='true'>
        <Card.Img src={product.image} variant='top' alt='' />
      </Link>

      <Card.Body>
        <Link to={`/product/${product._id}`}>
          <Card.Title as='div' className='product-title'>
            <strong>{product.name}</strong>
          </Card.Title>
        </Link>

        <Card.Text as='div'>
          <Rating
            value={product.rating}
            text={`${product.numReviews} reviews`}
          />
        </Card.Text>

        <Card.Text as='h3'>{formatPrice(product.price)}</Card.Text>
      </Card.Body>
    </Card>
  );
};

export default Product;
