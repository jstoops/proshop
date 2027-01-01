import { Card } from 'react-bootstrap';
import { Link } from 'react-router-dom';
import Rating from './Rating';
import { formatPrice } from '../utils/formatPrice';

const Product = ({ product }) => {
  return (
    <Card className='my-3 p-3 rounded'>
      <Card.Img src={product.image} variant='top' alt='' />

      <Card.Body>
        {/* The only link: it covers the whole card, picture included, so a
            screen reader says the product's name wherever the mouse is. A link
            around the picture has no name, and its address is read out */}
        <Link to={`/product/${product._id}`} className='stretched-link'>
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
