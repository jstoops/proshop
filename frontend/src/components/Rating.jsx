import { FaStar, FaStarHalfAlt, FaRegStar } from 'react-icons/fa';

// The stars are colored by .rating svg in index.css
const Rating = ({ value, text }) => {
  return (
    <div className='rating'>
      {/* One picture to a screen reader, not five */}
      <span role='img' aria-label={`Rated ${Math.round(value * 10) / 10} out of 5 stars`}>
        <span>
          {value >= 1 ? (
            <FaStar />
          ) : value >= 0.5 ? (
            <FaStarHalfAlt />
          ) : (
            <FaRegStar />
          )}
        </span>
        <span>
          {value >= 2 ? (
            <FaStar />
          ) : value >= 1.5 ? (
            <FaStarHalfAlt />
          ) : (
            <FaRegStar />
          )}
        </span>
        <span>
          {value >= 3 ? (
            <FaStar />
          ) : value >= 2.5 ? (
            <FaStarHalfAlt />
          ) : (
            <FaRegStar />
          )}
        </span>
        <span>
          {value >= 4 ? (
            <FaStar />
          ) : value >= 3.5 ? (
            <FaStarHalfAlt />
          ) : (
            <FaRegStar />
          )}
        </span>
        <span>
          {value >= 5 ? (
            <FaStar />
          ) : value >= 4.5 ? (
            <FaStarHalfAlt />
          ) : (
            <FaRegStar />
          )}
        </span>
      </span>
      <span className='rating-text'>{text && text}</span>
    </div>
  );
};

export default Rating;
