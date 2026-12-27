import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Activity, ArrowRight, ChevronRight, Radio, Shield, Wifi, WifiOff } from 'lucide-react';
import { api } from '../api';
import { Page, Score, SourceBadge } from '../components';
import { ballClass, ballLabel } from '../format';
import { useMatch } from '../useMatch';

function ProviderBoard() {
  const [matches, setMatches] = useState([]);
  const [status, setStatus] = useState('loading');
  const [checkedAt, setCheckedAt] = useState(null);
  const [showAll, setShowAll] = useState(false);
  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const { data } = await api.get('/provider/matches');
        if (!active) return;
        setMatches(data.matches || []);
        setCheckedAt(data.checkedAt);
        setStatus(data.configured ? 'ready' : 'unconfigured');
      } catch { if (active) setStatus('error'); }
    };
    load();
    const timer = setInterval(load, 5 * 60_000);
    return () => { active = false; clearInterval(timer); };
  }, []);

  const label = { ready: 'CRICKETDATA · REAL SCORES', loading: 'CONNECTING', unconfigured: 'NOT CONFIGURED', error: 'FEED UNAVAILABLE' }[status];
  return (
    <section className="provider-board" id="real-matches">
      <div className="provider-board-head">
        <div><span className="eyebrow">THE WORLD GAME · PROVIDER FEED</span><h2>Real cricket scores</h2></div>
        <span className={`provider-live ${status}`}><i />{label}</span>
      </div>
      {status === 'loading' && <div className="empty" aria-busy="true">Loading fixtures…</div>}
      {status === 'unconfigured' && <div className="provider-note">No provider key loaded. Add <code>CRICKET_DATA_API_KEY</code> to the backend environment.</div>}
      {status === 'error' && <div className="provider-note">Provider request failed. Check subscription, quota and connectivity.</div>}
      {status === 'ready' && !matches.length && <div className="provider-note">Provider connected; no fixtures currently returned.</div>}
      <div className="provider-grid">
        {matches.slice(0, showAll ? matches.length : 4).map(match => (
          <Link className="provider-card" key={match.id} to={`/real-match/${encodeURIComponent(match.id)}`}>
            <div className="provider-card-top"><span>{match.matchType.toUpperCase()}</span><SourceBadge real /></div>
            <h3>{match.teams?.join('  v  ') || match.name}</h3>
            <p>{match.name}</p>
            <div className="provider-scores">
              {match.score.length ? match.score.map((innings, index) => (
                <div key={index}><span>{innings.inning}</span><b>{innings.runs}/{innings.wickets}</b><small>{innings.overs} ov</small></div>
              )) : <span>No score yet</span>}
            </div>
            <div className="provider-card-foot"><span>{match.venue || 'Venue unavailable'}</span><b>{match.status}</b></div>
            <span className="provider-open">SCORECARD <ArrowRight size={13} /></span>
          </Link>
        ))}
      </div>
      {matches.length > 4 && <button type="button" className="show-more" onClick={() => setShowAll(value => !value)}>{showAll ? 'Show fewer' : `Show all ${matches.length} matches`}</button>}
      <p className="provider-footnote">{checkedAt ? `Provider snapshot from ${new Date(checkedAt).toLocaleTimeString()}` : 'Provider scores are cached'}. The free plan may lag live action.</p>
    </section>
  );
}

export default function Home() {
  const { match, connected, balls, error } = useMatch();
  const state = match?.state;
  return (
    <>
      <Page className="shell">
        {error && <div className="site-alert" role="status">{error}</div>}
        <section className="hero">
          <div className="hero-copy">
            <div className="eyebrow"><span className="pulse" /> THE SIMULATOR</div>
            <h1>Practice the<br /><span>match rhythm.</span></h1>
            <p>A simulated T20 match with ball-by-ball updates, predictions and fan chat.</p>
            <Link to="/match/demo" className="hero-link">Open match centre <ArrowRight size={16} /></Link>
          </div>
          <div className="feature-score" id="demo">
            <div className="feature-head">
              <small>DEMO MATCH · CYCLE {state?.cycle || 1}</small>
              <div className={`connection ${connected ? '' : 'off'}`}>{connected ? <Wifi size={16} /> : <WifiOff size={16} />}<span>{connected ? 'SIMULATOR LIVE' : 'RECONNECTING'}</span></div>
            </div>
            <div className="teams">
              <div><div className="team-crest">M</div><strong>Metro<br />Strikers</strong></div>
              <div className="vs">VS</div>
              <div><div className="team-crest hawks">H</div><strong>Harbour<br />Hawks</strong></div>
            </div>
            <Score state={state} />
            <div className="latest">
              <div className="latest-label"><span>RECENT</span><b>DELIVERIES</b></div>
              <div className="deliveries">
                {balls.length ? balls.slice(0, 6).reverse().map(ball => <span key={ball.seq} className={ballClass(ball)}>{ballLabel(ball)}</span>) : <span className="wait">Waiting for first ball</span>}
              </div>
            </div>
            <Link className="match-open" to="/match/demo">SCORECARD, PREDICT &amp; CHAT <ChevronRight size={15} /></Link>
          </div>
          <div className="hero-side">
            <div className="side-index">PRACTICE</div>
            <div className="side-note">
              <div className="orbit"><Activity size={25} /></div>
              <p>Prediction play,<br />without false data.</p>
              <span className="side-foot">SIMULATED · NOT REAL SCORES</span>
            </div>
            <div className="ticker"><span>DEMO ONLY</span><b>ALWAYS IN PLAY</b></div>
          </div>
        </section>
        <ProviderBoard />
        <section className="value-row" id="features">
          <div><Radio /><b>Real provider feed</b><span>Fixtures and scorecards, only when supplied.</span></div>
          <div><Shield /><b>Source clarity</b><span>Real and simulated figures are labelled separately.</span></div>
          <div><Activity /><b>Live demo stream</b><span>Ball-by-ball updates for predictions and chat.</span></div>
        </section>
      </Page>
      <footer><span>KRIKBUZZ LIVE</span><span>CRICKET, IN THE MOMENT.</span><span>REAL FEED + SEPARATE DEMO</span></footer>
    </>
  );
}
