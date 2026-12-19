import { useRef } from 'react';
import { TeamLogo } from './ui';

export const LOGO_PRESETS = ['🎬', '🦁', '🔥', '👑', '⚔️', '🐯', '🦅', '💎', '🌟', '🎭', '🚀', '🐉', '⚡', '🏆', '🎯', '🌪️'];

// Downscale an uploaded image to a small square data URL so it travels cheaply.
function resizeImage(file, size = 128) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = c.height = size;
      const ctx = c.getContext('2d');
      const s = Math.min(img.width, img.height);
      ctx.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = reject;
    img.src = url;
  });
}

export default function TeamIdentity({ name, onName, nameLabel = 'Your name', teamName, onTeamName, logo, onLogo }) {
  const fileRef = useRef(null);
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="pname">{nameLabel}</label>
          <input id="pname" className="input" value={name} onChange={(e) => onName(e.target.value)} maxLength={30} placeholder="e.g. Charan" required />
        </div>
        <div>
          <label className="label" htmlFor="tname">Team name</label>
          <input id="tname" className="input" value={teamName} onChange={(e) => onTeamName(e.target.value)} maxLength={30} placeholder="e.g. Mass Maharajas" required />
        </div>
      </div>
      <div>
        <span className="label">Team logo (optional)</span>
        <div className="flex flex-wrap items-center gap-2">
          <TeamLogo logo={logo} size={56} className="mr-2 border-gold" />
          {LOGO_PRESETS.map((l) => (
            <button
              type="button"
              key={l}
              onClick={() => onLogo(l)}
              className={`flex h-10 w-10 items-center justify-center rounded-full border text-xl transition ${logo === l ? 'border-gold bg-gold/15' : 'border-white/10 bg-white/5 hover:border-white/30'}`}
              aria-label={`Logo ${l}`}
            >
              {l}
            </button>
          ))}
          <button type="button" onClick={() => fileRef.current?.click()} className="btn-ghost h-10 px-3 py-0 text-xs">
            ⬆ Upload
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f) onLogo(await resizeImage(f));
              e.target.value = '';
            }}
          />
        </div>
      </div>
    </div>
  );
}
