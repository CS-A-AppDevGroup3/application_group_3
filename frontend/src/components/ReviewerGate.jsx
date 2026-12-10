import { Link } from 'react-router-dom';
import AppShell from './AppShell.jsx';

/**
 * What the reviewer and flashcard pages show while there is no reviewer to show:
 * loading, an error, or "generate it first".
 */
export default function ReviewerGate({ reviewer, id }) {
  const { status, file, message, notFound, generate, generating, genError } = reviewer;

  if (status === 'loading') {
    return (
      <AppShell>
        <p className="center-note" role="status">Loading your reviewer…</p>
      </AppShell>
    );
  }

  if (status === 'error') {
    return (
      <AppShell>
        <Link className="crumb" to="/files">← My files</Link>
        <h1>{notFound ? 'File not found' : 'Something went wrong'}</h1>
        <p className="alert" role="alert">{message}</p>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <Link className="crumb" to="/files">← My files</Link>
      <h1>{file.originalName}</h1>
      <section className="empty">
        <h2>The reviewer is not ready yet</h2>
        <p>{message}</p>
        <p>The reviewer is built only from the text of this file. Check the text first if you want to fix anything.</p>
        {genError && <p className="alert" role="alert">{genError}</p>}
        <div className="row">
          <button className="btn" onClick={generate} disabled={generating}>
            {generating ? 'Generating…' : 'Generate reviewer'}
          </button>
          <Link className="btn btn-quiet" to={`/files/${id}`}>Check the text</Link>
        </div>
      </section>
    </AppShell>
  );
}
