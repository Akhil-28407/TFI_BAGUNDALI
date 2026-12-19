import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import Navbar from '../components/Navbar';
import EndScreen from '../components/EndScreen';
import { Spinner } from '../components/ui';
import { api } from '../lib/api';
import { useCatalog } from '../lib/catalog';

export default function Results() {
  const { code } = useParams();
  const catalog = useCatalog();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api(`/results/${code}`).then(setData).catch((e) => setError(e.message));
  }, [code]);

  return (
    <div>
      <Navbar />
      {error && (
        <div className="py-24 text-center text-white/60">
          {error}. <Link className="text-gold underline" to="/">Go home</Link>
        </div>
      )}
      {!data && !error && <Spinner label="Loading results…" />}
      {data && (
        <EndScreen
          auctionName={data.result.auctionName}
          code={code}
          teams={data.result.leaderboard}
          weights={data.result.weights}
          catalog={catalog}
          celebrate={false}
          history={data.history.map((h) => ({
            lotNo: h.lotNo,
            title: h.title,
            basePrice: h.basePrice,
            status: h.status,
            price: h.finalPrice,
            winnerTeam: h.winnerTeamName,
            bidCount: h.bidCount,
          }))}
        />
      )}
    </div>
  );
}
