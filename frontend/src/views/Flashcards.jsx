import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import AppShell from '../components/AppShell.jsx';
import ReviewerGate from '../components/ReviewerGate.jsx';
import SourceLabel from '../components/SourceLabel.jsx';
import useReviewer from '../hooks/useReviewer';

const TYPE_NAME = { definition: 'Definition', term: 'Acronym', fact: 'Fill in the blank' };
const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'definition', label: 'Definitions' },
  { key: 'term', label: 'Acronyms' },
  { key: 'fact', label: 'Facts' },
];

function shuffled(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Fact cards contain "_____" where a word was removed. Show it as a clear blank.
function CardText({ text }) {
  return text.split('_____').flatMap((part, i, arr) =>
    i < arr.length - 1
      ? [part, <span className="blank" key={i} role="img" aria-label="blank">&nbsp;</span>]
      : [part]
  );
}

function Deck({ cards, fileId, fileType }) {
  const [filter, setFilter] = useState('all');
  const [shuffle, setShuffle] = useState(false);
  const [order, setOrder] = useState(null);
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);

  const counts = useMemo(() => {
    const c = { all: cards.length, definition: 0, term: 0, fact: 0 };
    cards.forEach((card) => (c[card.type] += 1));
    return c;
  }, [cards]);

  const deck = useMemo(() => {
    const pool = filter === 'all' ? cards : cards.filter((c) => c.type === filter);
    if (!shuffle || !order) return pool;
    const rank = new Map(order.map((id, i) => [id, i]));
    return [...pool].sort((a, b) => rank.get(a.id) - rank.get(b.id));
  }, [cards, filter, shuffle, order]);

  const card = deck[index];

  function go(delta) {
    setFlipped(false);
    setIndex((i) => Math.min(deck.length - 1, Math.max(0, i + delta)));
  }

  function changeFilter(key) {
    setFilter(key);
    setIndex(0);
    setFlipped(false);
  }

  function toggleShuffle() {
    if (!shuffle) setOrder(shuffled(cards).map((c) => c.id));
    setShuffle(!shuffle);
    setIndex(0);
    setFlipped(false);
  }

  // Arrow keys move between cards on a keyboard. Space or Enter flips the focused card.
  useEffect(() => {
    function onKey(e) {
      if (e.target.closest('input, select, textarea')) return;
      if (e.key === 'ArrowRight') go(1);
      if (e.key === 'ArrowLeft') go(-1);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <>
      <div className="chips" role="group" aria-label="Card type">
        {FILTERS.filter((f) => f.key === 'all' || counts[f.key] > 0).map((f) => (
          <button
            key={f.key}
            type="button"
            className={`chip${filter === f.key ? ' is-on' : ''}`}
            aria-pressed={filter === f.key}
            onClick={() => changeFilter(f.key)}
          >
            {f.label} ({counts[f.key]})
          </button>
        ))}
        <button type="button" className={`chip${shuffle ? ' is-on' : ''}`} aria-pressed={shuffle} onClick={toggleShuffle}>
          Shuffle
        </button>
      </div>

      {card && (
        <div className="fc">
          <p className="fc-count" aria-live="polite">Card {index + 1} of {deck.length}</p>
          <div className="bar" aria-hidden="true"><span style={{ width: `${((index + 1) / deck.length) * 100}%` }} /></div>

          <div className="fc-card">
            <button
              type="button"
              key={`${card.id}-${flipped}`}
              className={`fc-face${flipped ? ' is-back' : ''}`}
              onClick={() => setFlipped(!flipped)}
              aria-label={flipped ? 'Answer shown. Press to show the question again.' : 'Press to show the answer.'}
            >
              <span className="fc-side">{flipped ? 'Answer' : TYPE_NAME[card.type]}</span>
              <span className="fc-text"><CardText text={flipped ? card.back : card.front} /></span>
              <span className="fc-hint">{flipped ? 'Tap to flip back' : 'Tap to flip'}</span>
            </button>
            <div className="fc-source">
              <SourceLabel source={card.source} fileType={fileType} fileId={fileId} />
            </div>
          </div>

          <div className="fc-controls">
            <button className="btn btn-quiet" onClick={() => go(-1)} disabled={index === 0}>← Back</button>
            <button className="btn" onClick={() => setFlipped(!flipped)}>Flip</button>
            <button className="btn btn-quiet" onClick={() => go(1)} disabled={index === deck.length - 1}>Next →</button>
          </div>
          {index === deck.length - 1 && <p className="hint center">That was the last card.</p>}
        </div>
      )}
    </>
  );
}

export default function Flashcards() {
  const { id } = useParams();
  const reviewer = useReviewer(id);
  if (reviewer.status !== 'ready') return <ReviewerGate reviewer={reviewer} id={id} />;

  const { file, flashcards } = reviewer.data;
  return (
    <AppShell>
      <Link className="crumb" to="/files">← My files</Link>
      <div className="page-head fc-head">
        <div>
          <h1>Flashcards</h1>
          <p className="muted">{file.originalName}</p>
        </div>
        <div className="row">
          <Link className="btn btn-quiet btn-small" to={`/files/${id}/reviewer`}>Reviewer</Link>
        </div>
      </div>

      {flashcards.length === 0 ? (
        <section className="empty">
          <h2>No flashcards could be made from this file</h2>
          <p>
            Flashcards are built only from definitions, acronyms, and facts that the file states clearly. Notes written
            as short fragments may not have any. Read the summary and key points in the reviewer instead.
          </p>
          <Link className="btn" to={`/files/${id}/reviewer`}>Open reviewer</Link>
        </section>
      ) : (
        <Deck cards={flashcards} fileId={id} fileType={file.fileType} />
      )}
    </AppShell>
  );
}
