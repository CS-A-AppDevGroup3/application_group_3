import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import AppShell from '../components/AppShell.jsx';
import { useAuth } from '../context/AuthContext';
import { fileApi } from '../services/api';
import { STATUS_LABEL, TYPE_LABEL, formatDate } from '../utils/format';

// Modules from the project proposal. `to` is set once a module is built.
const MODULES = [
  { name: 'Upload files', text: 'Add a PDF, DOCX, PPTX or TXT handout.', to: '/files' },
  { name: 'Reviewer', text: 'Summaries and key points, each linked to its source section.', to: '/files' },
  { name: 'Flashcards', text: 'Terms, definitions and facts taken from your file.', to: '/files' },
  { name: 'Quiz', text: 'Multiple choice, true or false, identification and fill-in-the-blank.' },
  { name: 'Progress', text: 'Scores per attempt and the topics you miss most.' },
];

export default function Dashboard() {
  const { user } = useAuth();
  const firstName = user.name.split(' ')[0];
  const since = new Date(user.createdAt).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
  const [files, setFiles] = useState(null);

  useEffect(() => {
    let cancelled = false;
    fileApi
      .list()
      .then((d) => !cancelled && setFiles(d.files))
      .catch(() => !cancelled && setFiles([]));
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <AppShell>
      <h1>Welcome, {firstName}</h1>
      <p className="muted">Everything you review here comes from the files you upload. Nothing is added from outside.</p>

      {files && files.length === 0 && (
        <section className="empty">
          <h2>You have no files yet</h2>
          <p>Upload a handout to turn it into a summary, key points and flashcards.</p>
          <Link className="btn" to="/files">Upload a file</Link>
        </section>
      )}

      {files && files.length > 0 && (
        <section className="recent">
          <div className="page-head">
            <h2>Recent files</h2>
            <Link className="btn btn-small" to="/files">Upload a file</Link>
          </div>
          <ul className="file-list">
            {files.slice(0, 3).map((f) => (
              <li key={f.id}>
                <div className="file-main">
                  <Link className="file-name" to={f.status === 'generated' ? `/files/${f.id}/reviewer` : `/files/${f.id}`}>
                    {f.originalName}
                  </Link>
                  <p className="file-meta">
                    <span className="badge">{TYPE_LABEL[f.fileType]}</span>
                    <span className={`status status-${f.status}`}>{STATUS_LABEL[f.status]}</span>
                    <span>{formatDate(f.uploadedAt)}</span>
                  </p>
                </div>
              </li>
            ))}
          </ul>
          {files.length > 3 && <p className="hint"><Link to="/files">See all {files.length} files</Link></p>}
        </section>
      )}

      <div className="dash-cols">
        <section>
          <h2>Modules</h2>
          <ul className="modules">
            {MODULES.map((m) => (
              <li key={m.name}>
                <div>
                  <strong>{m.to ? <Link to={m.to}>{m.name}</Link> : m.name}</strong>
                  <span>{m.text}</span>
                </div>
                {m.to ? <em className="ready">Ready</em> : <em>Not built yet</em>}
              </li>
            ))}
          </ul>
        </section>

        <aside>
          <h2>Your account</h2>
          <dl className="account">
            <dt>Name</dt><dd>{user.name}</dd>
            <dt>Email</dt><dd>{user.email}</dd>
            <dt>Member since</dt><dd>{since}</dd>
          </dl>
        </aside>
      </div>
    </AppShell>
  );
}
