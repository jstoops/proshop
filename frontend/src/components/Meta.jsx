import { Helmet } from 'react-helmet-async';

// Every page has one, with a title that says which page it is (WCAG 2.4.2).
// The home page has the shop's own
const Meta = ({
  title,
  description = 'We sell the best products for cheap',
  keywords = 'electronics, buy electronics, cheap electroincs',
}) => {
  return (
    <Helmet>
      <title>{title ? `${title} - JDSCraft` : 'Welcome To JDSCraft Shop!'}</title>
      <meta name='description' content={description} />
      <meta name='keyword' content={keywords} />
    </Helmet>
  );
};

export default Meta;
