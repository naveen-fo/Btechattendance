import './welcome.css';

const FEATURES = [
  ['Present by default', 'Every scheduled class counts as present. Mark only the subject or day you missed.'],
  ['Subject and total percentage', 'See each subject and your overall attendance, up to today.'],
  ['Your own timetable', 'Classes follow your branch, semester and section, Monday to Friday.'],
  ['Holidays left out', 'Days declared as holidays never lower your percentage.'],
  ['Monthly report', 'Look back at your attendance month by month.'],
  ['Easy sign in', 'Use your Google account or your email.'],
];

export function WelcomeView({ onStart }: { onStart: () => void }) {
  const base = import.meta.env.BASE_URL;
  return (
    <main className="wl">
      <header className="wl-top">
        <div className="wl-in">
          <div className="wl-brand">
            <img src={`${base}icons/icon-192.png?v=2`} alt="" />
            <div>
              <p className="wl-name">Attendance</p>
              <p className="wl-tag">B.TECH ATTENDANCE</p>
            </div>
          </div>
          <h1>
            Every class, counted.
            <br />
            Every day, on record.
          </h1>
          <p className="wl-lead">
            Mark attendance in seconds, track your percentage semester by semester, and never be
            caught short before the exam hall.
          </p>
          <img
            className="wl-art"
            src={`${base}img/campus.svg`}
            alt="Students on a college campus"
            width={640}
            height={420}
          />
        </div>
      </header>

      <section className="wl-body">
        <div className="wl-in">
          <h2>What you get</h2>
          <ul>
            {FEATURES.map(([title, text]) => (
              <li key={title}>
                <b>{title}</b>
                <span>{text}</span>
              </li>
            ))}
          </ul>
          <h2>How it works</h2>
          <ul>
            <li>
              <b>1. Sign in</b>
              <span>Create your account or continue with Google.</span>
            </li>
            <li>
              <b>2. Choose your class</b>
              <span>Pick your branch, semester and section.</span>
            </li>
            <li>
              <b>3. Mark absences</b>
              <span>Your percentage updates for you.</span>
            </li>
          </ul>
        </div>
      </section>

      <div className="wl-bar">
        <button type="button" onClick={onStart}>
          Get started
        </button>
        <p>✨ Created by Naveen</p>
      </div>
    </main>
  );
}
