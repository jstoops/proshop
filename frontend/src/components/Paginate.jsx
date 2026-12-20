import { Pagination } from 'react-bootstrap';
import { Link } from 'react-router-dom';

function pageUrl(pageNumber, { isAdmin, keyword }) {
  if (isAdmin) return `/admin/productlist/${pageNumber}`;
  // The keyword is typed by the shopper: "usb c/hdmi" must stay one segment
  if (keyword) return `/search/${encodeURIComponent(keyword)}/page/${pageNumber}`;
  return `/page/${pageNumber}`;
}

const Paginate = ({ pages, page, isAdmin = false, keyword = '' }) => {
  return (
    pages > 1 && (
      <Pagination>
        {[...Array(pages).keys()].map((x) => {
          const pageNumber = x + 1;
          const active = pageNumber === page;
          return (
            // Router links, so changing page doesn't reload the whole app. The
            // current page renders as a span, which gets no link props
            <Pagination.Item
              key={pageNumber}
              active={active}
              {...(!active && { as: Link, to: pageUrl(pageNumber, { isAdmin, keyword }) })}
            >
              {pageNumber}
            </Pagination.Item>
          );
        })}
      </Pagination>
    )
  );
};

export default Paginate;
