const OWNER = 'Akhil Bulusu';

export default function Footer() {
  return (
    <footer className="border-t border-white/5 px-5 py-8 text-center">
      <p className="text-sm text-white/70">
        Designed &amp; built by <span className="font-bold text-gold">{OWNER}</span>
      </p>
      <p className="mt-1.5 text-xs text-white/50">
        © {new Date().getFullYear()} {OWNER}. Tollywood Auction League is my own application, created and developed by me.
      </p>
      <p className="mt-3 text-xs text-white/35">
        A fan-made game. Movie data is for entertainment; posters and songs © their respective owners. Posters via Wikipedia, songs via YouTube.
      </p>
    </footer>
  );
}
