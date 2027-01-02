import HTML from './html';
import COACH from './coach';

export default HTML.replace('</body>', () => COACH + '</body>');
