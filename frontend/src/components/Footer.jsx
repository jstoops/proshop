import { Container, Row, Col } from 'react-bootstrap';

const Footer = () => {
  // Reading the clock during render is impure, but the year only changes on reload
  // eslint-disable-next-line @eslint-react/purity
  const currentYear = new Date().getFullYear();

  return (
    <footer>
      <Container>
        <Row>
          <Col className='text-center py-3'>
            <p>JDSCraft &copy; {currentYear}</p>
          </Col>
        </Row>
      </Container>
    </footer>
  );
};
export default Footer;
