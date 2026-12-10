// Marks every place a search term appears inside a snippet of the student's own text.
export default function Highlight({ text, term }) {
  const escaped = term.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
  if (!escaped) return text;
  const parts = text.split(new RegExp(`(${escaped}(?:s|es)?)`, 'gi'));
  return parts.map((part, i) => (i % 2 === 1 ? <mark key={i}>{part}</mark> : part));
}
