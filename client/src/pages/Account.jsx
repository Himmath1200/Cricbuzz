import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, errorText, saveSession } from '../api';
import { Page } from '../components';

export function AuthPage({ signup = false }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const submit = async event => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const { data } = await api.post(`/auth/${signup ? 'signup' : 'login'}`, Object.fromEntries(new FormData(event.currentTarget)));
      saveSession(data);
      navigate('/match/demo');
    } catch (failure) {
      setError(errorText(failure, 'The server could not be reached. Please try again.'));
      setBusy(false);
    }
  };
  return (
    <Page className="auth-page">
      <div className="auth-art">
        <span className="eyebrow">FAN ACCOUNT</span>
        <h1>{signup ? 'Join the stands' : 'Welcome back'}</h1>
        <p>Predict overs, climb the leaderboard and chat with other fans.</p>
      </div>
      <form className="auth-form" onSubmit={submit} key={signup ? 'signup' : 'login'}>
        {signup && <label>Name<input name="name" required maxLength="60" autoComplete="name" /></label>}
        <label>Email<input name="email" type="email" required autoComplete="email" /></label>
        <label>Password<input name="password" type="password" required minLength={signup ? 8 : 1} maxLength="128" autoComplete={signup ? 'new-password' : 'current-password'} /></label>
        {signup && <small className="muted-copy">At least 8 characters.</small>}
        {error && <p className="form-error" role="alert">{error}</p>}
        <button disabled={busy}>{busy ? 'Please wait…' : signup ? 'Create account' : 'Log in'}</button>
        <p>{signup ? 'Already registered? ' : 'New fan? '}<Link to={signup ? '/login' : '/signup'} onClick={() => setError('')}>{signup ? 'Log in' : 'Create an account'}</Link></p>
      </form>
    </Page>
  );
}

export function AdminPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(() => api.get('/admin')
    .then(response => { setData(response.data); setError(''); })
    .catch(failure => setError(errorText(failure, 'Administrator login required'))), []);
  useEffect(() => { load(); }, [load]);
  return (
    <Page>
      <h1>Operations</h1>
      {error && <div role="alert" className="provider-note">{error}</div>}
      {data && (
        <>
          <div className="stat-grid">{Object.entries(data).map(([key, value]) => <div key={key}><span>{key}</span><b>{String(value)}</b></div>)}</div>
          <button type="button" className="show-more" onClick={() => api.post('/matches/demo/simulate').then(load).catch(failure => setError(errorText(failure, 'Could not bowl a ball.')))}>Bowl one ball now</button>
        </>
      )}
    </Page>
  );
}
