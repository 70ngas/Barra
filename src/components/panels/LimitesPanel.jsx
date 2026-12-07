import React from 'react';
import { Gauge } from 'lucide-react';
import { t } from '../../i18n/index.js';
import { localizeError } from '../../utils/errors.js';

export default function LimitesPanel({ limits, error, lang }) {
  const L = key => t(lang, key);
  const en = lang === 'en';
  const pct = (value, limit) => (limit ? Math.max(0, Math.min(100, Math.round((value / limit) * 100))) : 0);

  return (
    <>
      <h2>
        <Gauge size={18} color="var(--accent)" /> {L('limits')} <span className="badge">API</span>
      </h2>
      <div className="sub">{en ? 'Real limits of your API key' : 'Límites reales de tu clave API'}</div>
      {error && <div className="sub">{localizeError(error, lang)}</div>}
      {!error && !limits && <div className="sub">{L('loading')}</div>}
      {limits && (
        <>
          <div className="meterRow">
            <span>{en ? 'Requests' : 'Peticiones'}</span>
            <div className="meter"><i style={{ width: pct(limits.requests_remaining, limits.requests_limit) + '%' }} /></div>
            <span>{limits.requests_remaining ?? '—'}/{limits.requests_limit ?? '—'}</span>
          </div>
          <div className="meterRow">
            <span>Tokens</span>
            <div className="meter"><i style={{ width: pct(limits.tokens_remaining, limits.tokens_limit) + '%' }} /></div>
            <span>{limits.tokens_remaining ?? '—'}/{limits.tokens_limit ?? '—'}</span>
          </div>
          <div className="row"><span>{en ? 'Request reset' : 'Reinicio de peticiones'}</span><span>{limits.reset_requests || '—'}</span></div>
          <div className="row"><span>{en ? 'Token reset' : 'Reinicio de tokens'}</span><span>{limits.reset_tokens || '—'}</span></div>
        </>
      )}
    </>
  );
}
