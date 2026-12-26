const endpoint = 'https://api.cricapi.com/v1/currentMatches';
const cache = { at: 0, matches: [] };
const ttl = Math.max(60_000, Number(process.env.CRICKET_DATA_CACHE_MS) || 60_000);
const detailCache = new Map();

export async function currentMatches() {
  const key = process.env.CRICKET_DATA_API_KEY;
  if (!key) return { configured: false, matches: [], checkedAt: null };
  if (Date.now() - cache.at < ttl) return { configured: true, matches: cache.matches, checkedAt: new Date(cache.at).toISOString() };
  const url = new URL(endpoint);
  url.searchParams.set('apikey', key);
  url.searchParams.set('offset', '0');
  const response = await fetch(url, { signal: AbortSignal.timeout(10_000), headers: { accept: 'application/json' } });
  if (!response.ok) throw new Error(`Cricket provider returned HTTP ${response.status}`);
  const body = await response.json();
  if (body.status !== 'success' || !Array.isArray(body.data)) throw new Error('Cricket provider response was not successful');
  cache.at = Date.now();
  cache.matches = body.data.map(match => ({
    id: String(match.id),
    name: String(match.name || `${(match.teams || []).join(' vs ')}`),
    matchType: String(match.matchType || ''),
    status: String(match.status || ''),
    venue: String(match.venue || ''),
    date: match.date || null,
    teams: Array.isArray(match.teams) ? match.teams.map(String) : [],
    score: Array.isArray(match.score) ? match.score.map(innings => ({ inning: String(innings.inning || ''), runs: Number(innings.r || 0), wickets: Number(innings.w || 0), overs: Number(innings.o || 0) })) : [],
  }));
  return { configured: true, matches: cache.matches, checkedAt: new Date(cache.at).toISOString() };
}

export async function matchDetails(id) {
  if (!process.env.CRICKET_DATA_API_KEY) throw new Error('Cricket provider is not configured');
  const cached=detailCache.get(id);
  if(cached&&Date.now()-cached.at<ttl)return cached.data;
  const fetchResource=async resource=>{
    const url=new URL(`https://api.cricapi.com/v1/${resource}`);
    url.searchParams.set('apikey',process.env.CRICKET_DATA_API_KEY);
    url.searchParams.set('offset','0');
    url.searchParams.set('id',id);
    const response=await fetch(url,{signal:AbortSignal.timeout(10_000),headers:{accept:'application/json'}});
    if(!response.ok)throw new Error(`Provider returned HTTP ${response.status}`);
    const body=await response.json();
    if(body.status!=='success'||!Array.isArray(body.data))throw new Error('Provider detail response unavailable');
    return body.data;
  };
  const [scorecard,squad,listing]=await Promise.allSettled([fetchResource('match_scorecard'),fetchResource('match_squad'),currentMatches()]);
  const value={id,match:listing.status==='fulfilled'?listing.value.matches.find(match=>match.id===id)||null:null,scorecard:scorecard.status==='fulfilled'&&Array.isArray(scorecard.value)?scorecard.value:null,squad:squad.status==='fulfilled'&&Array.isArray(squad.value)?squad.value:null};
  if(!value.match&&!value.scorecard&&!value.squad)throw new Error('Provider detail endpoints unavailable');
  detailCache.set(id,{at:Date.now(),data:value});
  return value;
}
