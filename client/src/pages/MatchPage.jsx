import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Connection, Page, Score } from '../components';
import { ballClass, ballLabel } from '../format';
import { AskTab, ChatTab, LeaderboardTab, LiveTab, PredictTab, ScorecardTab, StatsTab } from '../match/tabs';
import { useMatch } from '../useMatch';

const TABS = ['Live', 'Scorecard', 'Stats', 'Predict', 'Leaderboard', 'Fan chat', 'Ask'];
const slug = name => name.toLowerCase().replace(' ', '-');

export default function MatchPage() {
  const { id } = useParams();
  const { match, connected, balls, error, live } = useMatch(id);
  const [params, setParams] = useSearchParams();
  const tab = TABS.find(name => slug(name) === params.get('tab')) || 'Live';
  const state = match?.state;
  // Refresh tables when an over completes, a wicket falls or the innings changes.
  const version = state ? `${state.cycle}-${state.innings}-${Math.floor(state.legalBalls / 6)}-${state.wickets}` : '';

  return (
    <Page>
      <Link className="back" to="/">← ALL MATCHES</Link>
      {error && <div className="site-alert" role="status">{error}</div>}
      <section className="match-score">
        <div className="teams compact">
          <div><div className="team-crest">M</div><strong>METRO<br />STRIKERS</strong></div>
          <div className="vs">VS</div>
          <div><div className="team-crest hawks">H</div><strong>HARBOUR<br />HAWKS</strong></div>
        </div>
        <div className="match-main-score"><Score state={state} /></div>
        <div className="match-meta"><span>CYCLE {state?.cycle || 1}</span><Connection connected={connected} /></div>
      </section>

      <div className="tabs" role="tablist" aria-label="Match sections">
        {TABS.map(name => (
          <button type="button" role="tab" key={name} aria-selected={tab === name} className={tab === name ? 'selected' : ''} onClick={() => setParams(name === 'Live' ? {} : { tab: slug(name) }, { replace: true })}>{name}</button>
        ))}
      </div>

      <div className="match-grid">
        <section className="match-content" role="tabpanel">
          <div className="content-heading"><h2>{tab === 'Live' ? 'Ball by ball' : tab}</h2></div>
          {tab === 'Live' && <LiveTab balls={balls} />}
          {tab === 'Scorecard' && <ScorecardTab matchId={id} version={version} />}
          {tab === 'Stats' && <StatsTab matchId={id} version={version} />}
          {tab === 'Predict' && <PredictTab matchId={id} state={state} />}
          {tab === 'Leaderboard' && <LeaderboardTab matchId={id} live={live.leaderboard} />}
          {tab === 'Fan chat' && <ChatTab matchId={id} incoming={live.chat} />}
          {tab === 'Ask' && <AskTab matchId={id} />}
        </section>
        <aside className="match-aside">
          <div className="aside-card">
            <span className="eyebrow">LAST SIX BALLS</span>
            <div className="deliveries">{balls.slice(0, 6).reverse().map(ball => <span key={ball.seq} className={ballClass(ball)}>{ballLabel(ball)}</span>)}</div>
            {state?.lastWicket && <><h3>Last wicket</h3><p>{state.lastWicket.batter} · {state.lastWicket.score} in {state.lastWicket.over} ov</p></>}
            {state?.innings === 2 && <><h3>Target</h3><p>{state.target}</p></>}
          </div>
        </aside>
      </div>
    </Page>
  );
}
