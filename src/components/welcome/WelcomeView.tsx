import { useState, type ReactNode } from 'react';
import './welcome.css';

const FEATURES = [
  ['Guest calculator', 'Check your attendance percentage without creating an account.', 'M6 3h12v18H6zM9 7h6M9 12h0M15 12h0M9 16h0M15 16h0'],
  ['Semester by semester', 'Keep subject attendance organised around your current term.', 'M12 6c-2-2-5-2-9-1v14c4-1 7-1 9 1 2-2 5-2 9-1V5c-4-1-7-1-9 1zM12 6v14'],
  ['Private by default', 'Your attendance record is linked to your own account.', 'M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6zM9 12l2 2 4-4'],
  ['Holidays left out', 'Declared holidays never lower your percentage.', 'M4 5h16v16H4zM4 10h16M8 3v4M16 3v4'],
];

const TARGET = 75;

function calcMessage(total: number, attended: number) {
  if (!(total > 0) || !(attended >= 0) || attended > total) return 'Enter your class numbers.';
  const percent = ((attended / total) * 100).toFixed(1);
  if (attended * 100 >= TARGET * total) {
    const canMiss = Math.floor((attended * 100) / TARGET - total);
    return `${percent}%. You can miss ${canMiss} more classes and stay at ${TARGET}%.`;
  }
  const needed = Math.ceil((TARGET * total - 100 * attended) / (100 - TARGET));
  return `${percent}%. Attend the next ${needed} classes to reach ${TARGET}%.`;
}

export function WelcomeView({ children }: { children: ReactNode }) {
  const toLogin = () => {
    setMenuOpen(false);
    document.getElementById('login')?.scrollIntoView({ behavior: 'smooth' });
  };
  const base = import.meta.env.BASE_URL;
  const [showCalc, setShowCalc] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [total, setTotal] = useState('');
  const [attended, setAttended] = useState('');

  return (
    <main className="wl">
      <header className="wl-head">
        <div className="wl-in wl-brand">
          <img src={`${base}icons/icon-192.png?v=3`} alt="" />
          <span>
            Attendance
            <small>B.TECH ATTENDANCE</small>
          </span>
          <button
            type="button"
            className="wl-menu-btn"
            aria-label="Menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((v) => !v)}
          >
            {menuOpen ? '✕' : '☰'}
          </button>
        </div>
        {menuOpen && (
          <nav className="wl-in wl-menu">
            <button type="button" onClick={toLogin}>Sign in</button>
            <button type="button" onClick={() => { setShowCalc(true); setMenuOpen(false); }}>
              Calculate attendance
            </button>
          </nav>
        )}
      </header>

      <div className="wl-hero">
      <div className="wl-in">
        <p className="wl-kicker">FOR ENGINEERING STUDENTS ACROSS INDIA</p>
        <h1>
          Every class, counted.
          <br />
          Every day, on record.
        </h1>
        <p className="wl-lead">
          Mark attendance in seconds, track your percentage semester by semester, and never be
          caught short before the exam hall.
        </p>
        <div className="wl-actions">
          <button type="button" className="wl-btn" onClick={toLogin}>
            Sign in ↓
          </button>
          <button
            type="button"
            className="wl-btn alt"
            aria-expanded={showCalc}
            onClick={() => setShowCalc((v) => !v)}
          >
            Calculate attendance
          </button>
        </div>
        {showCalc && (
          <div className="wl-calc">
            <label>
              Total classes held
              <input type="number" inputMode="numeric" min="1" value={total} onChange={(e) => setTotal(e.target.value)} />
            </label>
            <label>
              Classes you attended
              <input type="number" inputMode="numeric" min="0" value={attended} onChange={(e) => setAttended(e.target.value)} />
            </label>
            <p className="wl-result" aria-live="polite">
              {calcMessage(Number(total), attended === '' ? NaN : Number(attended))}
            </p>
          </div>
        )}
      </div>

      <div id="login" className="wl-in">
        <div className="wl-login">{children}</div>
      </div>

      <div className="wl-in">
      <img className="wl-photo" src={`${base}img/students.jpg`} alt="Three college students studying with a laptop" width={720} height={409} />
      </div>
      </div>

      <div className="wl-in">
        <ul>
          {FEATURES.map(([title, text, icon]) => (
            <li key={title}>
              <span className="wl-ico" aria-hidden="true">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d={icon} />
                </svg>
              </span>
              <span>
                <b>{title}</b>
                <span className="t">{text}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>

      <p className="wl-foot">✨ Created by Naveen</p>
    </main>
  );
}
