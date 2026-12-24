import { Routes, Route, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import Home from './pages/Home';
import CreateAuction from './pages/CreateAuction';
import JoinAuction from './pages/JoinAuction';
import Room from './pages/Room';
import Results from './pages/Results';
import NotFound from './pages/NotFound';
import Footer from './components/Footer';

export default function App() {
  const location = useLocation();
  return (
    <div className="film-grain min-h-screen">
      <AnimatePresence mode="wait">
        <motion.div
          key={location.pathname.split('/')[1] || 'home'}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25 }}
          className="flex min-h-screen flex-col"
        >
          <div className="flex-1">
            <Routes location={location}>
              <Route path="/" element={<Home />} />
              <Route path="/create" element={<CreateAuction />} />
              <Route path="/join" element={<JoinAuction />} />
              <Route path="/join/:code" element={<JoinAuction />} />
              <Route path="/room/:code" element={<Room />} />
              <Route path="/results/:code" element={<Results />} />
              <Route path="*" element={<NotFound />} />
            </Routes>
          </div>
          {/* the room shows its own footer, but not while bidding is live */}
          {!location.pathname.startsWith('/room/') && <Footer />}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
