import { useEffect, useMemo, useState } from 'react';
import './season.css';

// Muốn đổi ngày bật/tắt: sửa from/to (định dạng năm-tháng-ngày), hai đầu đều tính.
// key: 'xmas' (Giáng sinh) hoặc 'tet' (Tết). Hết ngày thì tự về giao diện thường.
const SEASONS = [
  { key: 'xmas', from: '2026-12-22', to: '2026-12-27' },
  { key: 'tet', from: '2027-02-01', to: '2027-02-28' },
];

const FLAKES: Record<string, string[]> = {
  xmas: ['❄', '❅', '❆'],
  tet: ['✿', '❀'],
};
const COLORS: Record<string, string> = { xmas: '#9fc4ee', tet: '#f2b800' };

function todayVN() {
  return new Date().toLocaleDateString('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
  });
}

function currentSeason() {
  const t = todayVN();
  return SEASONS.find((s) => t >= s.from && t <= s.to)?.key ?? '';
}

export default function Season() {
  const [season, setSeason] = useState(currentSeason());

  useEffect(() => {
    const check = () => setSeason(currentSeason());
    const id = window.setInterval(check, 10 * 60 * 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (season) root.dataset.season = season;
    else delete root.dataset.season;
    return () => {
      delete root.dataset.season;
    };
  }, [season]);

  const flakes = useMemo(
    () =>
      Array.from({ length: 28 }, (_, i) => ({
        id: i,
        left: Math.random() * 100,
        size: 10 + Math.random() * 14,
        dur: 7 + Math.random() * 9,
        delay: -Math.random() * 14,
      })),
    []
  );

  if (!season) return null;

  const chars = FLAKES[season];

  return (
    <div className="season-snow" aria-hidden="true">
      {flakes.map((f) => (
        <b
          key={f.id}
          style={{
            left: `${f.left}%`,
            fontSize: f.size,
            color: COLORS[season],
            animationDuration: `${f.dur}s`,
            animationDelay: `${f.delay}s`,
          }}
        >
          {chars[f.id % chars.length]}
        </b>
      ))}
    </div>
  );
}
