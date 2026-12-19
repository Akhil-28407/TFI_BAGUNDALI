import { Link } from 'react-router-dom';
import Navbar from '../components/Navbar';

export default function NotFound() {
  return (
    <div>
      <Navbar />
      <div className="flex flex-col items-center justify-center py-32 text-center">
        <div className="font-display text-9xl text-scarlet">404</div>
        <div className="font-display text-3xl tracking-wide">This reel is missing</div>
        <Link to="/" className="btn-gold mt-6">Back to the big screen</Link>
      </div>
    </div>
  );
}
