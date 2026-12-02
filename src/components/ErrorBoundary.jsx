import React from 'react';
import { getLanguage } from '../i18n/index.js';

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error, info) {
    console.error('Barra UI error:', error, info);
    try {
      localStorage.setItem('last_ui_error', JSON.stringify({
        message: String(error?.message || error),
        stack: String(error?.stack || '').slice(0, 1500),
        at: new Date().toISOString()
      }));
    } catch {}
  }

  render() {
    if (!this.state.failed) return this.props.children;
    const en = getLanguage() === 'en';
    return (
      <div className="crash" role="alert">
        <h2>{en ? 'Something went wrong' : 'Algo ha fallado'}</h2>
        <p>
          {en
            ? 'Wen hit an unexpected error. Reload the bar to keep using it.'
            : 'Wen encontró un error inesperado. Recarga la barra para seguir usándola.'}
        </p>
        <button onClick={() => window.location.reload()}>{en ? 'Reload' : 'Recargar'}</button>
      </div>
    );
  }
}
