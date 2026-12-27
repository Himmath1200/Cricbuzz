import { useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { clearSession, getUser } from './api';
import { overs, rate } from './format';

export function Header() {
  const [user] = useState(getUser);
  return (
    <header className="top">
      <Link className="brand" to="/"><span className="brandmark">K</span><span>KRIKBUZZ <b>LIVE</b></span></Link>
      <nav aria-label="Main">
        <NavLink to="/" end>Live scores</NavLink>
        <NavLink to="/match/demo">Match centre</NavLink>
      </nav>
      <div className="head-actions">
        {user ? (
          <>
            <span className="user-chip" title={user.name}>{user.name?.slice(0, 1).toUpperCase()}</span>
            {user.role === 'admin' && <Link className="plain" to="/admin">Admin</Link>}
            <button type="button" className="plain" onClick={() => { clearSession(); location.assign('/'); }}>Sign out</button>
          </>
        ) : (
          <>
            <Link className="plain" to="/login">Log in</Link>
            <Link className="signup" to="/signup">Join free <ArrowRight size={15} /></Link>
          </>
        )}
      </div>
    </header>
  );
}

export function SourceBadge({ real = false }) {
  return <span className={`source-badge ${real ? 'source-real' : 'source-demo'}`}><i />{real ? 'PROVIDER DATA' : 'SIMULATED DEMO'}</span>;
}

export function Connection({ connected }) {
  return <span className={`connection ${connected ? '' : 'off'}`} role="status">{connected ? '● LIVE' : '○ RECONNECTING'}</span>;
}

export function Score({ state }) {
  if (!state) return <div className="loading">Syncing simulated feed…</div>;
  const striker = state.striker || 0;
  return (
    <>
      <SourceBadge />
      <div className="innings-line"><span>INNINGS {state.innings}</span><span>{state.battingTeam?.toUpperCase()} BATTING</span></div>
      <div className="big-score" key={`${state.runs}-${state.wickets}`}>
        {state.runs}<i>/</i>{state.wickets}<small>{overs(state.legalBalls)} <em>OV</em></small>
      </div>
      <div className="score-under">
        <span>CRR <b>{rate(state.runs, state.legalBalls)}</b></span>
        {state.innings === 2 && <span>NEED <b>{Math.max(0, state.target - state.runs)} off {Math.max(0, 120 - state.legalBalls)}</b></span>}
        <span>PARTNERSHIP <b>{state.partnership}</b></span>
      </div>
      <div className="player-line">
        <span>BATTING <b>{state.batters?.[striker] || '—'}* · {state.batters?.[1 - striker] || '—'}</b></span>
        <span>BOWLER <b>{state.bowlerId || '—'}</b></span>
      </div>
    </>
  );
}

export const Page = ({ children, className = 'match-page' }) => (
  <>
    <Header />
    <main className={className}>{children}</main>
  </>
);
